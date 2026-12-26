/*
 * Public C-compatible API for exact deterministic parallel Expectiminimax (1/2/3-ply)
 * over all 21 distinct dice rolls (weight 1 for doubles, 2 for non-doubles, sum = 36).
 * Uses pthread workers + per-thread lock-free evalCache + GNUbg 0-ply NN/bearoff leaves.
 * Compiles cleanly as C11 or C++17 with ANDROID_STL=none (no STL/exceptions/RTTI).
 */

#ifndef GNUBG_TURBO_EXACT_HPP
#define GNUBG_TURBO_EXACT_HPP

#include "turbo_rollout.hpp"

#ifdef __cplusplus
extern "C" {
#endif

typedef struct TurboExactConfig {
    int num_threads;      /* 0 = auto (online CPUs), clamped to [1, 6] */
    int depth;            /* 1 = exact 1-ply, 2 = exact 2-ply, 3 = exact 3-ply */
    int reply_filter_k;   /* top replies kept by 0-ply at depth>=2 (0 = auto default) */
    int time_budget_ms;   /* 0 = unlimited; >0 = soft stop between (cand, roll) tasks */
    int eval_cache_pow2;  /* per-thread cache exponent (0 = default 16 -> 64K entries) */
} TurboExactConfig;

/*
 * Evaluates candidate_boards[0..num_candidates-1] using exact 21-roll Expectiminimax.
 *
 * Board convention matches turbo_rollout_eval():
 *   Each board is post-candidate-move and swapped (board[1] = opponent on roll,
 *   board[0] = candidate-maker). turn_to_move is opponent's GNUbg fMove (0 or 1).
 *
 * All returned metrics in out_results[] are from the candidate-maker's perspective,
 * with std_err = 0.0 and trials_done = weighted roll count completed (36 = full).
 *
 * Threading requirement:
 *   Caller must hold the global engine mutex (e.g. g_mu in gnubg_api.c) because
 *   cCache is temporarily set to 0 during parallel execution.
 *
 * Returns 0 on success, negative value on invalid arguments or allocation failure.
 */
int turbo_exact_eval(
    const unsigned int candidate_boards[][2][25],
    int num_candidates,
    int turn_to_move,
    int match_len,
    const int score[2],
    int cube,
    int cube_owner,
    int jacoby,
    int crawford,
    const TurboExactConfig *cfg,
    TurboCandidateResult *out_results);

#ifdef __cplusplus
}
#endif

#endif /* GNUBG_TURBO_EXACT_HPP */
