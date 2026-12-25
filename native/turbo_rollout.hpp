/*
 * Public C-compatible API for parallel mini-rollouts over GNU Backgammon 1.08.003.
 * Uses pthread workers + xoshiro256** (splitmix64-seeded) with Common Random Numbers:
 * each trial's RNG seed depends ONLY on (base_seed, trial_idx), never on candidate_idx.
 * Compiles cleanly as C11 or C++17 with ANDROID_STL=none (no STL/exceptions/RTTI).
 */

#ifndef GNUBG_TURBO_ROLLOUT_HPP
#define GNUBG_TURBO_ROLLOUT_HPP

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef struct TurboRolloutConfig {
    int num_threads;          /* 0 = auto (online CPUs), clamped to [1, 8] */
    int num_trials;           /* CRN trials per candidate (must be >= 1) */
    int max_plies_per_trial;  /* half-moves simulated before truncation (e.g. 6..16) */
    int truncation_plies;     /* GNUbg eval depth at truncation (0 = 0-ply NN / bearoff) */
    uint64_t base_seed;       /* 0 = auto-seed from OS entropy (getrandom / /dev/urandom) */
    int time_budget_ms;       /* 0 = unlimited; >0 = soft stop between completed trials */
    int eval_cache_pow2;      /* per-thread cache exponent (0 = default 16 -> 64K entries) */
} TurboRolloutConfig;

typedef struct TurboCandidateResult {
    double sum_eq;            /* sum of trial equities (candidate-maker perspective) */
    double sum_eq2;           /* sum of squared trial equities (for variance / std_err) */
    double wins;              /* expected/accumulated win count across trials_done */
    double gammons;           /* expected/accumulated gammon count across trials_done */
    double backgammons;       /* expected/accumulated backgammon count across trials_done */
    int trials_done;          /* number of completed CRN trials for this candidate */
    double mean_eq;           /* sum_eq / trials_done */
    double std_err;           /* sample standard error of mean_eq */
} TurboCandidateResult;

/*
 * Returns a 64-bit seed from OS entropy (getrandom -> /dev/urandom fallback).
 */
uint64_t turbo_rollout_entropy_seed(void);

/*
 * Runs parallel CRN mini-rollouts over candidate_boards[0..num_candidates-1].
 *
 * Board convention (GNUbg TanBoard, post-candidate-move):
 *   Each board represents the position AFTER the player made a candidate move
 *   and sides were swapped, so board[1] is the OPPONENT on roll and board[0]
 *   is the candidate-maker.
 *
 * turn_to_move: GNUbg fMove for the OPPONENT on roll (0 or 1).
 * match_len:    0 for money game, or match length (1..MAXSCORE).
 * score:        match score { score_p0, score_p1 }.
 * cube:         current cube value (1, 2, 4, ...).
 * cube_owner:   -1 centered, 0 or 1 owner index matching turn_to_move.
 * jacoby:       1 to enable Jacoby rule (money game only), 0 otherwise.
 * crawford:     1 if Crawford game, 0 otherwise.
 *
 * Threading requirement:
 *   Caller must hold the global engine mutex (e.g. g_mu in gnubg_api.c) so no
 *   concurrent call mutates global cEval/cCache while turbo_rollout_eval runs.
 *   All output metrics in out_results[] are from the candidate-maker's perspective.
 *
 * Returns 0 on success, negative value on invalid arguments or init failure.
 */
int turbo_rollout_eval(
    const unsigned int candidate_boards[][2][25],
    int num_candidates,
    int turn_to_move,
    int match_len,
    const int score[2],
    int cube,
    int cube_owner,
    int jacoby,
    int crawford,
    const TurboRolloutConfig *cfg,
    TurboCandidateResult *out_results);

#ifdef __cplusplus
}
#endif

#endif /* GNUBG_TURBO_ROLLOUT_HPP */
