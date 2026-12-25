/*
 * Public Headless C API for GNU Backgammon 1.08.003 Mobile Engine.
 *
 * Board & Move Coordinate Convention (GNUbg TanBoard standard):
 * - Always relative to the player currently on roll (turn: 0 or 1):
 *   - Points 0..23 : active player's 1-point (home) through 24-point (outer).
 *   - Point 24     : active player's bar (checkers moves 24 -> 23..18 -> ... -> 0 -> -1).
 *   - Destination -1 (when source >= 0): checker borne off.
 * - A full move is int moves[8] = {from0, to0, from1, to1, from2, to2, from3, to3}.
 *   Unused sub-move slots MUST have from = -1 (and to = -1).
 *   To pass turn when 0 legal moves exist (blocked/fanned), pass moves[0] = -1.
 */

#ifndef GNUBG_MOBILE_API_H
#define GNUBG_MOBILE_API_H

#ifdef __cplusplus
extern "C" {
#endif

/* Recommended JSON buffer capacities */
#define GNUBG_STATE_JSON_CAP 4096
#define GNUBG_EVAL_JSON_CAP  2048
#define GNUBG_TURBO_JSON_CAP 4096
#define GNUBG_MOVES_JSON_CAP 131072

/*
 * Initialize engine, caches, ISAAC RNG, built-in Kazaross-XG2 MET,
 * neural net weights (gnubg.wd or gnubg.weights), and bearoff DBs (.bd) from data_dir.
 * Safe to call multiple times (idempotent once initialized).
 * Returns 0 on success, -1 on missing weights or error.
 */
int gnubg_init(const char *data_dir);

/*
 * Start a new game (and reset match score if match_len >= 0).
 * - match_len : 0 for money session, >0 for match to match_len points.
 * - use_cube  : 1 to enable doubling cube equity, 0 for cubeless.
 * - jacoby    : 1 to enable Jacoby rule in money play (gammons count 1 if cube centered).
 * - crawford  : 1 if this game is the Crawford game in match play.
 * Returns 0 on success, -1 if engine is not initialized.
 */
int gnubg_new_game(int match_len, int use_cube, int jacoby, int crawford);

/*
 * Set or roll dice for the active player.
 * If d1 == 0 && d2 == 0, generates an unbiased pseudorandom roll (1..6, 1..6) via ISAAC.
 * Otherwise validates 1 <= d1 <= 6 and 1 <= d2 <= 6.
 * Returns 0 on success (encoding (d1 << 8) | d2 is also reflected in state), -1 on error.
 */
int gnubg_roll_dice(int d1, int d2);

/*
 * Generate all legal complete moves for the current board and rolled dice.
 * Writes JSON object {"turn", "dice", "count", "max_submoves", "max_pips", "moves":[[8 ints],...]}
 * Returns number of legal moves (>= 0) on success, or -1 on error / buffer overflow.
 */
int gnubg_get_legal_moves(char *out_json, int out_cap);

/*
 * Validate and apply a move int[8] for the active player.
 * Enforces full GNUbg legality (bar entry, using maximum dice / higher die, blot hits).
 * Updates game_over / winner / win_type (1=single, 2=gammon, 3=backgammon) and score,
 * or calls SwapSides() and advances turn to the other player.
 * Returns 0 on success, -1 if illegal move or invalid state.
 */
int gnubg_make_move(const int moves[8]);

/*
 * Evaluate the current board position at depth n_plies (clamped to 0..4).
 * Writes JSON {"turn", "plies", "win", "win_gammon", "win_bg", "lose_gammon", "lose_bg",
 *              "cubeless_equity", "cubeful_equity"}.
 * Returns 0 on success, -1 on error / buffer overflow.
 */
int gnubg_evaluate_position(int n_plies, char *out_json, int out_cap);

/*
 * Find the best legal move for the current board and rolled dice at n_plies (0..4)
 * without mutating the current board state.
 * Writes JSON {"count", "move":[8 ints], "equity", "win", "win_gammon", "win_bg",
 *              "lose_gammon", "lose_bg"}.
 * Returns 0 on success, -1 on error / dice not rolled / buffer overflow.
 */
int gnubg_best_move(int n_plies, char *out_json, int out_cap);

/*
 * Find the best legal move using parallel CRN mini-rollouts over the top-K
 * candidates from GNUbg FindnSaveBestMoves. Implemented in libgnubg_mobile.so
 * (gnubg_turbo.c + turbo_rollout.cpp), keeping libgnubg_core.a pure C.
 * Pass pos_id = NULL/"" and d1=d2=0 to use the current session board and dice.
 */
int gnubg_best_move_turbo(const char *pos_id, int d1, int d2,
                          int top_k, int num_trials, int time_budget_ms,
                          char *out_json, int out_cap);

/*
 * Serialize complete game & board snapshot to JSON:
 * includes turn, dice, game_over, winner, win_type, match_len, score, cube,
 * board_on_roll[25], board_opponent[25], player0[25], player1[25], borne_off[2], pips[2].
 * Returns 0 on success, -1 on buffer overflow.
 */
int gnubg_get_state(char *out_json, int out_cap);

/*
 * Release evaluation caches, neural network weights, mmap'd bearoff databases, and TLS buffers.
 */
void gnubg_shutdown(void);

#ifdef GNUBG_INTERNAL_IMPL
#include "eval.h"

typedef struct {
    int initialized;
    int game_over;
    int winner;      /* -1 if none, 0 or 1 when game_over */
    int win_type;    /* 0=none, 1=single, 2=gammon, 3=backgammon */
    int turn;        /* 0 or 1 (corresponds to board[1]) */
    int dice[2];     /* {0,0} when unrolled, else 1..6 */
    int match_len;   /* 0 for money game, >0 for match */
    int score[2];
    int cube;
    int cube_owner;  /* -1 centered, 0 or 1 owned */
    int use_cube;
    int jacoby;
    int crawford;
    TanBoard board;  /* board[1] = player on roll (turn), board[0] = opponent */
} gnubg_session_t;

gnubg_session_t *gnubg_internal_lock_session(void);
void gnubg_internal_unlock_session(void);
int gnubg_json_write_state(const gnubg_session_t *s, char *out, int cap);
int gnubg_json_write_moves(const gnubg_session_t *s, const movelist *ml, char *out, int cap);
int gnubg_json_write_eval(int turn, int plies, const float ar[7], float cf_eq, float mwc, char *out, int cap);
int gnubg_json_write_best(const gnubg_session_t *s, int plies, const movelist *ml, char *out, int cap);
#endif /* GNUBG_INTERNAL_IMPL */

#ifdef __cplusplus
}
#endif

#endif /* GNUBG_MOBILE_API_H */
