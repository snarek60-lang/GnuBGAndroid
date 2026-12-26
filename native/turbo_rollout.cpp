/*
 * Parallel CRN mini-rollout engine over GNU Backgammon 1.08.003 core.
 * C++17 without STL, exceptions, or RTTI (ANDROID_STL=none compatible).
 */
#include "turbo_rollout.hpp"
#include "turbo_movegen.hpp"
#include <fcntl.h>
#include <math.h>
#include <pthread.h>
#include <stdlib.h>
#include <string.h>
#include <sys/syscall.h>
#include <time.h>
#include <unistd.h>
extern "C" {
#include "config.h"
#include "eval.h"
#include "positionid.h"
#include "lib/cache.h"
}
namespace {
struct Rng { uint64_t s[4]; };
static inline uint64_t rotl64(uint64_t x, int k) { return (x << k) | (x >> (64 - k)); }
static inline uint64_t splitmix64(uint64_t *st) {
    uint64_t z = (*st += 0x9e3779b97f4a7c15ULL);
    z = (z ^ (z >> 30)) * 0xbf58476d1ce4e5b9ULL;
    z = (z ^ (z >> 27)) * 0x94d049bb133111ebULL;
    return z ^ (z >> 31);
}
static inline void rng_seed_crn(Rng *r, uint64_t base_seed, uint64_t trial_idx) {
    /* Strict Common Random Numbers: seed depends ONLY on (base_seed, trial_idx). */
    uint64_t st = base_seed ^ (trial_idx * 0x9e3779b97f4a7c15ULL + 0x517cc1b727220a95ULL);
    for (int i = 0; i < 4; ++i) r->s[i] = splitmix64(&st);
}
static inline uint64_t rng_next(Rng *r) {
    const uint64_t res = rotl64(r->s[1] * 5u, 7) * 9u, t = r->s[1] << 17;
    r->s[2] ^= r->s[0]; r->s[3] ^= r->s[1]; r->s[1] ^= r->s[2]; r->s[0] ^= r->s[3];
    r->s[2] ^= t; r->s[3] = rotl64(r->s[3], 45); return res;
}
static inline int roll_die(Rng *r) {
    const uint64_t limit = UINT64_MAX - (UINT64_MAX % 6u);
    uint64_t v; do { v = rng_next(r); } while (v >= limit); return (int)(v % 6u) + 1;
}
static inline int64_t now_ms() {
    struct timespec ts = {0, 0}; clock_gettime(CLOCK_MONOTONIC, &ts);
    return (int64_t)ts.tv_sec * 1000LL + (int64_t)(ts.tv_nsec / 1000000LL);
}
static void make_ci(cubeinfo *ci, int turn, int match_len, const int score[2],
                    int cube, int cube_owner, int jacoby, int crawford) {
    int c = (cube > 0) ? cube : 1;
    if (SetCubeInfo(ci, c, cube_owner, turn, match_len, (int *)score, crawford, jacoby, 0, VARIATION_STANDARD) != 0)
        SetCubeInfoMoney(ci, c, cube_owner, turn, jacoby, 0, VARIATION_STANDARD);
}
static inline void invert_eval(float ar[NUM_OUTPUTS]) {
    ar[OUTPUT_WIN] = 1.0f - ar[OUTPUT_WIN];
    float t = ar[OUTPUT_WINGAMMON]; ar[OUTPUT_WINGAMMON] = ar[OUTPUT_LOSEGAMMON]; ar[OUTPUT_LOSEGAMMON] = t;
    t = ar[OUTPUT_WINBACKGAMMON]; ar[OUTPUT_WINBACKGAMMON] = ar[OUTPUT_LOSEBACKGAMMON]; ar[OUTPUT_LOSEBACKGAMMON] = t;
}
struct TrialOut { float eq, w, g, bg; uint8_t done; };
struct Shared {
    const unsigned int (*boards)[2][25];
    int num_cand, num_trials, max_plies, turn_opp, cand_turn, cache_pow2;
    int match_len, score[2], cube, cube_owner, jacoby, crawford;
    uint64_t base_seed; int64_t deadline_ms;
    int total_tasks, next_task, stop_flag;
    evalcontext ec0; cubeinfo ci_pair[2]; int eval_keys[2];
    TrialOut *outs;
};
static inline void eval_cached(evalCache *cache, const Shared *sh,
                               const unsigned int board[2][25], int turn, float ar[NUM_OUTPUTS]) {
    cacheNodeDetail e; turbo_position_key(board, e.key.data);
    e.nEvalContext = sh->eval_keys[turn & 1];
    uint32_t l = CacheLookupNoLocking(cache, &e, ar, NULL);
    if (l == CACHEHIT) return;
    cubeinfo ci = sh->ci_pair[turn & 1];
    EvaluatePosition(NULL, (ConstTanBoard)board, ar, &ci, &sh->ec0);
    memcpy(e.ar, ar, sizeof(float) * NUM_OUTPUTS); e.ar[5] = 0.0f;
    CacheAddNoLocking(cache, &e, l);
}
static void run_trial(const Shared *sh, TurboMoveList *ml, evalCache *cache, int c, int t) {
    unsigned int board[2][25], cand[2][25], best[2][25];
    memcpy(board, sh->boards[c], sizeof(board));
    int turn = sh->turn_opp; Rng rng; rng_seed_crn(&rng, sh->base_seed, (uint64_t)t);
    if (GameStatus((ConstTanBoard)board, VARIATION_STANDARD) == 0) {
        for (int p = 0; p < sh->max_plies; ++p) {
            int d0 = roll_die(&rng), d1 = roll_die(&rng);
            int nm = turbo_generate_moves(ml, board, d0, d1);
            if (nm == 0) { SwapSides(board); turn ^= 1; continue; }
            if (nm == 1) { turbo_position_from_key_swapped(board, ml->items[0].key); turn ^= 1; }
            else {
                int nt = turn ^ 1; float best_eq = -1e30f;
                for (int i = 0; i < nm; ++i) {
                    turbo_position_from_key_swapped(cand, ml->items[i].key);
                    float ar_n[NUM_OUTPUTS]; eval_cached(cache, sh, cand, nt, ar_n);
                    float eq = -UtilityME(ar_n, &sh->ci_pair[nt]);
                    if (eq > best_eq) { best_eq = eq; memcpy(best, cand, sizeof(best)); }
                }
                memcpy(board, best, sizeof(board)); turn = nt;
            }
            if (GameStatus((ConstTanBoard)board, VARIATION_STANDARD) > 0) break;
        }
    }
    float ar[NUM_OUTPUTS]; eval_cached(cache, sh, board, turn, ar);
    if (turn != sh->cand_turn) invert_eval(ar);
    TrialOut *o = &sh->outs[(size_t)c * (size_t)sh->num_trials + (size_t)t];
    o->eq = UtilityME(ar, &sh->ci_pair[sh->cand_turn]);
    o->w = ar[OUTPUT_WIN]; o->g = ar[OUTPUT_WINGAMMON]; o->bg = ar[OUTPUT_WINBACKGAMMON]; o->done = 1;
}
static void *worker_fn(void *arg) {
    Shared *sh = (Shared *)arg;
    TurboMoveList *ml = (TurboMoveList *)calloc(1, sizeof(TurboMoveList));
    evalCache cache; memset(&cache, 0, sizeof(cache));
    if (!ml || CacheCreate(&cache, 1u << sh->cache_pow2) != 0) { free(ml); return NULL; }
    for (;;) {
        if (__atomic_load_n(&sh->stop_flag, __ATOMIC_ACQUIRE)) break;
        if (sh->deadline_ms > 0 && now_ms() >= sh->deadline_ms) { __atomic_store_n(&sh->stop_flag, 1, __ATOMIC_RELEASE); break; }
        int idx = __atomic_fetch_add(&sh->next_task, 1, __ATOMIC_RELAXED);
        if (idx >= sh->total_tasks) break;
        run_trial(sh, ml, &cache, idx % sh->num_cand, idx / sh->num_cand);
    }
    CacheDestroy(&cache); free(ml); return NULL;
}
} // namespace
extern "C" uint64_t turbo_rollout_entropy_seed(void) {
    uint64_t seed = 0;
#ifdef SYS_getrandom
    if (syscall(SYS_getrandom, &seed, sizeof(seed), 0) == (long)sizeof(seed) && seed) return seed;
#endif
    int fd = open("/dev/urandom", O_RDONLY);
    if (fd >= 0) { ssize_t n = read(fd, &seed, sizeof(seed)); close(fd); if (n == (ssize_t)sizeof(seed) && seed) return seed; }
    struct timespec ts = {0, 0}; clock_gettime(CLOCK_REALTIME, &ts);
    seed = ((uint64_t)ts.tv_sec << 32) ^ (uint64_t)ts.tv_nsec ^ (uintptr_t)&seed;
    return seed ? seed : 0xA5A5A5A55A5A5A5AULL;
}
extern "C" int turbo_rollout_eval(
    const unsigned int candidate_boards[][2][25], int num_candidates, int turn_to_move,
    int match_len, const int score[2], int cube, int cube_owner, int jacoby, int crawford,
    const TurboRolloutConfig *cfg, TurboCandidateResult *out_results) {
    if (!candidate_boards || !cfg || !out_results || !score || num_candidates <= 0 || cfg->num_trials <= 0) return -1;
    Shared sh; memset(&sh, 0, sizeof(sh));
    sh.boards = candidate_boards; sh.num_cand = num_candidates; sh.num_trials = cfg->num_trials;
    sh.max_plies = (cfg->max_plies_per_trial > 0) ? cfg->max_plies_per_trial : 8;
    sh.turn_opp = turn_to_move & 1; sh.cand_turn = sh.turn_opp ^ 1;
    sh.match_len = match_len; sh.score[0] = score[0]; sh.score[1] = score[1];
    sh.cube = cube; sh.cube_owner = cube_owner; sh.jacoby = jacoby; sh.crawford = crawford;
    int pow2 = (cfg->eval_cache_pow2 > 0) ? cfg->eval_cache_pow2 : 16;
    sh.cache_pow2 = (pow2 < 10) ? 10 : (pow2 > 18 ? 18 : pow2);
    sh.base_seed = cfg->base_seed ? cfg->base_seed : turbo_rollout_entropy_seed();
    sh.deadline_ms = (cfg->time_budget_ms > 0) ? (now_ms() + cfg->time_budget_ms) : 0;
    sh.total_tasks = num_candidates * cfg->num_trials;
    sh.ec0 = ecBasic; sh.ec0.fCubeful = 0u; sh.ec0.nPlies = 0u;
    sh.ec0.fUsePrune = 0u; sh.ec0.fDeterministic = 1u; sh.ec0.rNoise = 0.0f;
    for (int s = 0; s < 2; ++s) {
        make_ci(&sh.ci_pair[s], s, match_len, sh.score, cube, cube_owner, jacoby, crawford);
        sh.eval_keys[s] = EvalKey(&sh.ec0, 0, &sh.ci_pair[s], 0);
    }
    sh.outs = (TrialOut *)calloc((size_t)sh.total_tasks, sizeof(TrialOut));
    if (!sh.outs) return -2;
    int nt = cfg->num_threads > 0 ? cfg->num_threads : (int)sysconf(_SC_NPROCESSORS_ONLN);
    nt = (nt < 1) ? 1 : (nt > 8 ? 8 : nt); if (nt > sh.total_tasks) nt = sh.total_tasks;
    unsigned int saved_cache = cCache; cCache = 0u; /* disable global cEval during parallel rollout */
    pthread_t threads[8]; int spawned = 0;
    for (int i = 1; i < nt; ++i) if (pthread_create(&threads[i], NULL, worker_fn, &sh) == 0) spawned |= (1 << i);
    worker_fn(&sh);
    for (int i = 1; i < nt; ++i) if (spawned & (1 << i)) pthread_join(threads[i], NULL);
    cCache = saved_cache;
    for (int c = 0; c < num_candidates; ++c) {
        TurboCandidateResult r; memset(&r, 0, sizeof(r));
        const TrialOut *row = &sh.outs[(size_t)c * (size_t)sh.num_trials];
        for (int t = 0; t < sh.num_trials; ++t) {
            if (!row[t].done) continue;
            double e = (double)row[t].eq; r.sum_eq += e; r.sum_eq2 += e * e;
            r.wins += row[t].w; r.gammons += row[t].g; r.backgammons += row[t].bg; r.trials_done++;
        }
        if (r.trials_done > 0) {
            r.mean_eq = r.sum_eq / r.trials_done;
            if (r.trials_done > 1) { double v = (r.sum_eq2 - r.trials_done * r.mean_eq * r.mean_eq) / (r.trials_done - 1); r.std_err = v > 0.0 ? sqrt(v / r.trials_done) : 0.0; }
        }
        out_results[c] = r;
    }
    free(sh.outs); return 0;
}
