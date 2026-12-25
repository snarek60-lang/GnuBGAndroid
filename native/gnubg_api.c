/*
 * Thread-safe Headless C API implementation over GNU Backgammon 1.08.003 core.
 */

#include "config.h"
#define GNUBG_INTERNAL_IMPL
#include "gnubg_api.h"
#include <glib.h>
#include <fcntl.h>
#include <pthread.h>
#include <stdint.h>
#include <string.h>
#include <sys/syscall.h>
#include <time.h>
#include <unistd.h>
#include "isaac.h"
#include "matchequity.h"
#include "multithread.h"
#include "positionid.h"
#include "util.h"

extern void gnubg_init_builtin_met(void);
static pthread_mutex_t g_mu = PTHREAD_MUTEX_INITIALIZER;
static gnubg_session_t g_s; static randctx g_rng;
#define UNLOCK_RET(val) do { pthread_mutex_unlock(&g_mu); return (val); } while (0)

gnubg_session_t *gnubg_internal_lock_session(void) { pthread_mutex_lock(&g_mu); return &g_s; }
void gnubg_internal_unlock_session(void) { pthread_mutex_unlock(&g_mu); }

static uint64_t os_entropy_u64(void) {
    uint64_t seed = 0;
#ifdef SYS_getrandom
    if (syscall(SYS_getrandom, &seed, sizeof(seed), 0) == (long)sizeof(seed) && seed) return seed;
#endif
    int fd = open("/dev/urandom", O_RDONLY);
    if (fd >= 0) {
        ssize_t n = read(fd, &seed, sizeof(seed));
        close(fd);
        if (n == (ssize_t)sizeof(seed) && seed) return seed;
    }
    struct timespec ts = {0, 0};
    clock_gettime(CLOCK_REALTIME, &ts);
    seed = ((uint64_t)ts.tv_sec << 32) ^ (uint64_t)ts.tv_nsec ^ (uintptr_t)&g_s;
    return seed ? seed : 0xA5A5A5A55A5A5A5AULL;
}

static uint64_t smix64(uint64_t *st) {
    uint64_t z = (*st += 0x9e3779b97f4a7c15ULL);
    z = (z ^ (z >> 30)) * 0xbf58476d1ce4e5b9ULL;
    z = (z ^ (z >> 27)) * 0x94d049bb133111ebULL;
    return z ^ (z >> 31);
}

static int roll_die_unbiased(void) {
    const ub4 limit = 0xFFFFFFFFu - (0xFFFFFFFFu % 6u);
    ub4 r;
    do { r = irand(&g_rng); } while (r >= limit);
    return (int)(r % 6u) + 1;
}

static void reset_game_locked(int match_len, int use_cube, int jacoby, int crawford) {
    PositionFromID(g_s.board, "4HPwATDgc/ABMA");
    g_s.game_over = 0; g_s.winner = -1; g_s.win_type = 0; g_s.turn = 0;
    g_s.dice[0] = 0; g_s.dice[1] = 0; g_s.score[0] = 0; g_s.score[1] = 0;
    g_s.match_len = (match_len > 0) ? (match_len > MAXSCORE ? MAXSCORE : match_len) : 0;
    g_s.cube = 1; g_s.cube_owner = -1;
    g_s.use_cube = use_cube ? 1 : 0; g_s.jacoby = jacoby ? 1 : 0; g_s.crawford = crawford ? 1 : 0;
}
static movefilter (*pick_filter(int plies))[MAX_FILTER_PLIES] {
    /* GNUbg eval.c: [2]=NORMAL (2-ply WC), [3]=LARGE (3/4-ply GM/Supremo) */
    return aaamfMoveFilterSettings[plies >= 3 ? 3 : 2];
}
static int setup_eval_locked(int n_plies, cubeinfo *ci, evalcontext *ec) {
    int plies = (n_plies < 0) ? 0 : (n_plies > 4 ? 4 : n_plies);
    if (SetCubeInfo(ci, g_s.use_cube ? g_s.cube : 1, g_s.use_cube ? g_s.cube_owner : -1,
                    g_s.turn, g_s.match_len, g_s.score, g_s.crawford, g_s.jacoby, 0, VARIATION_STANDARD) != 0)
        SetCubeInfoMoney(ci, 1, -1, g_s.turn, g_s.jacoby, 0, VARIATION_STANDARD);
    *ec = ecBasic;
    ec->fCubeful = g_s.use_cube ? 1u : 0u;
    ec->nPlies = (unsigned int)plies;
    ec->fUsePrune = (plies >= 1) ? 1u : 0u;
    ec->fDeterministic = 1u; ec->rNoise = 0.0f;
    return plies;
}

int gnubg_init(const char *data_dir) {
    pthread_mutex_lock(&g_mu);
    if (g_s.initialized) UNLOCK_RET(0);
    if (!data_dir || !*data_dir) UNLOCK_RET(-1);
    char *wd_path = g_build_filename(data_dir, "gnubg.wd", NULL);
    char *wt_path = g_build_filename(data_dir, "gnubg.weights", NULL);
    int has_wd = g_file_test(wd_path, G_FILE_TEST_IS_REGULAR);
    int has_wt = g_file_test(wt_path, G_FILE_TEST_IS_REGULAR);
    if (!has_wd && !has_wt) { g_free(wd_path); g_free(wt_path); UNLOCK_RET(-1); }
    g_free(datadir); g_free(pkg_datadir);
    datadir = g_strdup(data_dir); pkg_datadir = g_strdup(data_dir);
    EvalInitialise(has_wt ? wt_path : NULL, has_wd ? wd_path : NULL, FALSE, NULL);
    g_free(wd_path); g_free(wt_path);
    if (!cEval.entries) CacheCreate(&cEval, 1u << CACHE_SIZE_DEFAULT);
    if (EvalCacheResize(1u << 20) < 0 && !cEval.entries) EvalCacheResize(1u << CACHE_SIZE_DEFAULT);
    if (!cpEval.entries) CacheCreate(&cpEval, 0x1 << 16);
    MT_InitThreads();
    gnubg_init_builtin_met();
    uint64_t ent = os_entropy_u64();
    for (int i = 0; i < RANDSIZ; ++i) g_rng.randrsl[i] = (ub4)smix64(&ent);
    irandinit(&g_rng, TRUE);
    g_s.initialized = 1;
    reset_game_locked(0, 1, 1, 0);
    UNLOCK_RET(0);
}

int gnubg_new_game(int match_len, int use_cube, int jacoby, int crawford) {
    pthread_mutex_lock(&g_mu);
    if (!g_s.initialized) UNLOCK_RET(-1);
    reset_game_locked(match_len, use_cube, jacoby, crawford);
    UNLOCK_RET(0);
}

int gnubg_roll_dice(int d1, int d2) {
    pthread_mutex_lock(&g_mu);
    if (!g_s.initialized || g_s.game_over) UNLOCK_RET(-1);
    if (d1 == 0 && d2 == 0) { d1 = roll_die_unbiased(); d2 = roll_die_unbiased(); }
    else if (d1 < 1 || d1 > 6 || d2 < 1 || d2 > 6) UNLOCK_RET(-1);
    g_s.dice[0] = d1; g_s.dice[1] = d2;
    UNLOCK_RET(0);
}

int gnubg_get_legal_moves(char *out_json, int out_cap) {
    pthread_mutex_lock(&g_mu);
    if (!g_s.initialized || g_s.game_over || g_s.dice[0] < 1) UNLOCK_RET(-1);
    movelist ml = {0};
    GenerateMoves(&ml, (ConstTanBoard)g_s.board, g_s.dice[0], g_s.dice[1], FALSE);
    UNLOCK_RET(gnubg_json_write_moves(&g_s, &ml, out_json, out_cap));
}

int gnubg_make_move(const int moves[8]) {
    pthread_mutex_lock(&g_mu);
    if (!g_s.initialized || g_s.game_over || g_s.dice[0] < 1 || !moves) UNLOCK_RET(-1);
    movelist ml = {0};
    GenerateMoves(&ml, (ConstTanBoard)g_s.board, g_s.dice[0], g_s.dice[1], FALSE);
    if (ml.cMoves == 0) {
        if (moves[0] >= 0) UNLOCK_RET(-1);
        SwapSides(g_s.board); g_s.turn ^= 1; g_s.dice[0] = g_s.dice[1] = 0;
        UNLOCK_RET(0);
    }
    if (moves[0] < 0) UNLOCK_RET(-1);
    TanBoard tmp;
    memcpy(tmp, g_s.board, sizeof(TanBoard));
    if (ApplyMove(tmp, moves, TRUE) != 0) UNLOCK_RET(-1);
    positionkey key;
    PositionKey((ConstTanBoard)tmp, &key);
    int matched = 0;
    for (unsigned int i = 0; i < ml.cMoves; ++i)
        if (EqualKeys(key, ml.amMoves[i].key)) { matched = 1; break; }
    if (!matched) UNLOCK_RET(-1);
    memcpy(g_s.board, tmp, sizeof(TanBoard));
    g_s.dice[0] = g_s.dice[1] = 0;
    int gs = GameStatus((ConstTanBoard)g_s.board, VARIATION_STANDARD);
    if (gs > 0) {
        if (g_s.match_len == 0 && g_s.jacoby && (!g_s.use_cube || (g_s.cube == 1 && g_s.cube_owner == -1)) && gs > 1)
            gs = 1;
        g_s.game_over = 1; g_s.winner = g_s.turn; g_s.win_type = gs;
        g_s.score[g_s.winner] += gs * (g_s.use_cube ? g_s.cube : 1);
    } else {
        SwapSides(g_s.board); g_s.turn ^= 1;
    }
    UNLOCK_RET(0);
}

int gnubg_evaluate_position(int n_plies, char *out_json, int out_cap) {
    pthread_mutex_lock(&g_mu);
    if (!g_s.initialized) UNLOCK_RET(-1);
    cubeinfo ci; evalcontext ec;
    int plies = setup_eval_locked(n_plies, &ci, &ec);
    float ar[NUM_ROLLOUT_OUTPUTS] = {0};
    if (GeneralEvaluationE(ar, (ConstTanBoard)g_s.board, &ci, &ec) != 0) UNLOCK_RET(-1);
    float cf_eq = ec.fCubeful ? (ci.nMatchTo ? mwc2eq(ar[OUTPUT_CUBEFUL_EQUITY], &ci) : ar[OUTPUT_CUBEFUL_EQUITY]) : ar[OUTPUT_EQUITY];
    float mwc = ci.nMatchTo ? (ec.fCubeful ? ar[OUTPUT_CUBEFUL_EQUITY] : eq2mwc(ar[OUTPUT_EQUITY], &ci)) : ar[OUTPUT_WIN];
    UNLOCK_RET(gnubg_json_write_eval(g_s.turn, plies, ar, cf_eq, mwc, out_json, out_cap));
}

int gnubg_best_move(int n_plies, char *out_json, int out_cap) {
    pthread_mutex_lock(&g_mu);
    if (!g_s.initialized || g_s.game_over || g_s.dice[0] < 1) UNLOCK_RET(-1);
    cubeinfo ci; evalcontext ec;
    int plies = setup_eval_locked(n_plies, &ci, &ec);
    movelist ml = {0};
    if (FindnSaveBestMoves(&ml, g_s.dice[0], g_s.dice[1], (ConstTanBoard)g_s.board,
                           NULL, 0.0f, &ci, &ec, pick_filter(plies)) < 0) {
        g_free(ml.amMoves); UNLOCK_RET(-1);
    }
    int rc = gnubg_json_write_best(&g_s, plies, &ml, out_json, out_cap);
    g_free(ml.amMoves); UNLOCK_RET(rc);
}
int gnubg_get_state(char *out_json, int out_cap) {
    pthread_mutex_lock(&g_mu);
    UNLOCK_RET(gnubg_json_write_state(&g_s, out_json, out_cap));
}
void gnubg_shutdown(void) {
    pthread_mutex_lock(&g_mu);
    if (g_s.initialized) {
        MT_Close(); td.tld = NULL; EvalShutdown();
        pbc1 = pbc2 = pbcOS = pbcTS = NULL;
        for (int i = 0; i < 3; ++i) apbcHyper[i] = NULL;
        cEval.entries = cpEval.entries = NULL;
        g_free(datadir); g_free(pkg_datadir); datadir = pkg_datadir = NULL;
        memset(&g_s, 0, sizeof(g_s));
    }
    pthread_mutex_unlock(&g_mu);
}
