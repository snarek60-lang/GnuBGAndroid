/*
 * Exact deterministic parallel Expectiminimax (1/2/3-ply) over GNUbg 1.08.003 core.
 * Averages over all 21 distinct dice rolls (doubles w=1, non-doubles w=2, sum=36).
 * C++17 without STL, exceptions, or RTTI (ANDROID_STL=none compatible).
 */
#include "turbo_exact.hpp"
#include "turbo_movegen.hpp"
#include <math.h>
#include <pthread.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>
extern "C" {
#include "config.h"
#include "eval.h"
#include "positionid.h"
#include "lib/cache.h"
}
namespace {
static const int kRolls[21][3] = {
    {1,1,1},{2,2,1},{3,3,1},{4,4,1},{5,5,1},{6,6,1},
    {2,1,2},{3,1,2},{4,1,2},{5,1,2},{6,1,2},{3,2,2},{4,2,2},{5,2,2},{6,2,2},
    {4,3,2},{5,3,2},{6,3,2},{5,4,2},{6,4,2},{6,5,2}
};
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
struct RollOut { double eq, w, g, bg; int weight; uint8_t done; };
struct TopSlot { float eq0; uint32_t key[7]; };
struct Shared {
    const unsigned int (*boards)[2][25];
    int num_cand, depth, reply_k, inner_k, turn_opp, cand_turn, cache_pow2;
    float thresh;
    int64_t deadline_ms;
    int total_tasks, next_task, stop_flag;
    evalcontext ec0; cubeinfo ci_pair[2]; int eval_keys[2];
    RollOut *outs;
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
static void eval_roll(const Shared *sh, TurboMoveList *ml_pool, evalCache *cache,
                      const unsigned int board[2][25], int turn, int d0, int d1,
                      int rem_plies, float out_ar[NUM_OUTPUTS]);
static void eval_node(const Shared *sh, TurboMoveList *ml_pool, evalCache *cache,
                      const unsigned int board[2][25], int turn, int rem_plies, float out_ar[NUM_OUTPUTS]) {
    if (rem_plies <= 0 || GameStatus((ConstTanBoard)board, VARIATION_STANDARD) > 0) {
        eval_cached(cache, sh, board, turn, out_ar); return;
    }
    double acc[NUM_OUTPUTS] = {0, 0, 0, 0, 0};
    for (int r = 0; r < 21; ++r) {
        float ar_r[NUM_OUTPUTS];
        eval_roll(sh, ml_pool, cache, board, turn, kRolls[r][0], kRolls[r][1], rem_plies, ar_r);
        double w = (double)kRolls[r][2];
        for (int j = 0; j < NUM_OUTPUTS; ++j) acc[j] += w * (double)ar_r[j];
    }
    for (int j = 0; j < NUM_OUTPUTS; ++j) out_ar[j] = (float)(acc[j] / 36.0);
}
static void eval_roll(const Shared *sh, TurboMoveList *ml_pool, evalCache *cache,
                      const unsigned int board[2][25], int turn, int d0, int d1,
                      int rem_plies, float out_ar[NUM_OUTPUTS]) {
    TurboMoveList *ml = &ml_pool[rem_plies - 1];
    int nm = turbo_generate_moves(ml, board, d0, d1), nt = turn ^ 1;
    if (nm <= 1) {
        unsigned int nx[2][25];
        if (nm == 0) { memcpy(nx, board, sizeof(nx)); SwapSides(nx); }
        else turbo_position_from_key_swapped(nx, ml->items[0].key);
        eval_node(sh, ml_pool, cache, nx, nt, rem_plies - 1, out_ar);
        invert_eval(out_ar); return;
    }
    if (rem_plies <= 1) {
        unsigned int cand[2][25]; float best_eq = -1e30f, best_ar[NUM_OUTPUTS] = {0};
        for (int i = 0; i < nm; ++i) {
            turbo_position_from_key_swapped(cand, ml->items[i].key);
            float ar_n[NUM_OUTPUTS]; eval_cached(cache, sh, cand, nt, ar_n);
            float eq = -UtilityME(ar_n, &sh->ci_pair[nt]);
            if (eq > best_eq) { best_eq = eq; memcpy(best_ar, ar_n, sizeof(best_ar)); }
        }
        invert_eval(best_ar); memcpy(out_ar, best_ar, sizeof(best_ar)); return;
    }
    int kmax = (rem_plies >= 3) ? sh->reply_k : sh->inner_k;
    if (kmax > 16) kmax = 16;
    if (kmax > nm) kmax = nm;
    TopSlot top[16]; int ntop = 0; unsigned int cand[2][25];
    for (int i = 0; i < nm; ++i) {
        turbo_position_from_key_swapped(cand, ml->items[i].key);
        float ar_n[NUM_OUTPUTS]; eval_cached(cache, sh, cand, nt, ar_n);
        float eq = -UtilityME(ar_n, &sh->ci_pair[nt]);
        int pos = (ntop < kmax) ? ntop++ : (eq > top[kmax - 1].eq0 ? kmax - 1 : -1);
        if (pos < 0) continue;
        while (pos > 0 && eq > top[pos - 1].eq0) { top[pos] = top[pos - 1]; --pos; }
        top[pos].eq0 = eq; memcpy(top[pos].key, ml->items[i].key, sizeof(top[pos].key));
    }
    float best_eq = -1e30f, best_ar[NUM_OUTPUTS] = {0}, floor_eq = top[0].eq0 - sh->thresh;
    for (int i = 0; i < ntop; ++i) {
        if (i >= 1 && top[i].eq0 < floor_eq) break;
        turbo_position_from_key_swapped(cand, top[i].key);
        float ar_n[NUM_OUTPUTS]; eval_node(sh, ml_pool, cache, cand, nt, rem_plies - 1, ar_n);
        float eq = -UtilityME(ar_n, &sh->ci_pair[nt]);
        if (eq > best_eq) { best_eq = eq; memcpy(best_ar, ar_n, sizeof(best_ar)); }
    }
    invert_eval(best_ar); memcpy(out_ar, best_ar, sizeof(best_ar));
}
static void *worker_fn(void *arg) {
    Shared *sh = (Shared *)arg;
    TurboMoveList *ml_pool = (TurboMoveList *)calloc((size_t)sh->depth, sizeof(TurboMoveList));
    evalCache cache; memset(&cache, 0, sizeof(cache));
    if (!ml_pool || CacheCreate(&cache, 1u << sh->cache_pow2) != 0) { free(ml_pool); return NULL; }
    for (;;) {
        if (__atomic_load_n(&sh->stop_flag, __ATOMIC_ACQUIRE)) break;
        if (sh->deadline_ms > 0 && now_ms() >= sh->deadline_ms) { __atomic_store_n(&sh->stop_flag, 1, __ATOMIC_RELEASE); break; }
        int idx = __atomic_fetch_add(&sh->next_task, 1, __ATOMIC_RELAXED);
        if (idx >= sh->total_tasks) break;
        int c = idx % sh->num_cand, r = idx / sh->num_cand; float ar[NUM_OUTPUTS];
        if (GameStatus((ConstTanBoard)sh->boards[c], VARIATION_STANDARD) > 0) eval_cached(&cache, sh, sh->boards[c], sh->turn_opp, ar);
        else eval_roll(sh, ml_pool, &cache, sh->boards[c], sh->turn_opp, kRolls[r][0], kRolls[r][1], sh->depth, ar);
        invert_eval(ar); /* turn_opp -> cand_turn */
        RollOut *o = &sh->outs[(size_t)c * 21u + (size_t)r];
        o->eq = (double)UtilityME(ar, &sh->ci_pair[sh->cand_turn]);
        o->w = (double)ar[OUTPUT_WIN]; o->g = (double)ar[OUTPUT_WINGAMMON]; o->bg = (double)ar[OUTPUT_WINBACKGAMMON];
        o->weight = kRolls[r][2]; o->done = 1;
    }
    CacheDestroy(&cache); free(ml_pool); return NULL;
}
} // namespace
extern "C" int turbo_exact_eval(
    const unsigned int candidate_boards[][2][25], int num_candidates, int turn_to_move,
    int match_len, const int score[2], int cube, int cube_owner, int jacoby, int crawford,
    const TurboExactConfig *cfg, TurboCandidateResult *out_results) {
    if (!candidate_boards || !cfg || !out_results || !score || num_candidates <= 0) return -1;
    Shared sh; memset(&sh, 0, sizeof(sh));
    sh.boards = candidate_boards; sh.num_cand = num_candidates;
    sh.depth = (cfg->depth < 1) ? 1 : (cfg->depth > 3 ? 3 : cfg->depth);
    sh.reply_k = (cfg->reply_filter_k > 0) ? cfg->reply_filter_k : (sh.depth >= 3 ? 2 : 3);
    sh.inner_k = (sh.depth >= 3) ? 1 : sh.reply_k;
    sh.thresh = (sh.depth >= 3) ? 0.06f : 0.10f;
    sh.turn_opp = turn_to_move & 1; sh.cand_turn = sh.turn_opp ^ 1;
    int pow2 = (cfg->eval_cache_pow2 > 0) ? cfg->eval_cache_pow2 : 16;
    sh.cache_pow2 = (pow2 < 10) ? 10 : (pow2 > 18 ? 18 : pow2);
    sh.deadline_ms = (cfg->time_budget_ms > 0) ? (now_ms() + cfg->time_budget_ms) : 0;
    sh.total_tasks = num_candidates * 21;
    sh.ec0 = ecBasic; sh.ec0.fCubeful = 0u; sh.ec0.nPlies = 0u; sh.ec0.fUsePrune = 0u; sh.ec0.fDeterministic = 1u; sh.ec0.rNoise = 0.0f;
    for (int s = 0; s < 2; ++s) { make_ci(&sh.ci_pair[s], s, match_len, score, cube, cube_owner, jacoby, crawford); sh.eval_keys[s] = EvalKey(&sh.ec0, 0, &sh.ci_pair[s], 0); }
    sh.outs = (RollOut *)calloc((size_t)sh.total_tasks, sizeof(RollOut)); if (!sh.outs) return -2;
    int nt = cfg->num_threads > 0 ? cfg->num_threads : (int)sysconf(_SC_NPROCESSORS_ONLN);
    nt = (nt < 1) ? 1 : (nt > 6 ? 6 : nt); if (nt > sh.total_tasks) nt = sh.total_tasks;
    unsigned int saved_cache = cCache; cCache = 0u;
    pthread_t threads[6]; int spawned = 0;
    for (int i = 1; i < nt; ++i) if (pthread_create(&threads[i], NULL, worker_fn, &sh) == 0) spawned |= (1 << i);
    worker_fn(&sh);
    for (int i = 1; i < nt; ++i) if (spawned & (1 << i)) pthread_join(threads[i], NULL);
    cCache = saved_cache;
    for (int c = 0; c < num_candidates; ++c) {
        TurboCandidateResult res; memset(&res, 0, sizeof(res)); const RollOut *row = &sh.outs[(size_t)c * 21u]; int wsum = 0;
        for (int r = 0; r < 21; ++r) {
            if (!row[r].done) continue; double w = (double)row[r].weight; wsum += row[r].weight;
            res.sum_eq += w * row[r].eq; res.sum_eq2 += w * row[r].eq * row[r].eq;
            res.wins += w * row[r].w; res.gammons += w * row[r].g; res.backgammons += w * row[r].bg;
        }
        res.trials_done = wsum; if (wsum > 0) res.mean_eq = res.sum_eq / wsum; res.std_err = 0.0; out_results[c] = res;
    }
    free(sh.outs); return 0;
}
