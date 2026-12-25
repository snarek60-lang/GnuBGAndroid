/*
 * Fully thread-local legal move generator for standard backgammon.
 * Matches GNU Backgammon 1.08.003 GenerateMoves/SaveMoves rules without td.tld->aMoves.
 * Compiles cleanly as C11 or C++17 with ANDROID_STL=none.
 */

#ifndef GNUBG_TURBO_MOVEGEN_HPP
#define GNUBG_TURBO_MOVEGEN_HPP

#include <stdint.h>
#include <string.h>

#ifdef __cplusplus
extern "C" {
#endif

#define TURBO_MG_MAX_MOVES 3875
#define TURBO_MG_HASH_SIZE 8192
#define TURBO_MG_HASH_MASK (TURBO_MG_HASH_SIZE - 1)

typedef struct TurboMove {
    uint32_t key[7];
    int8_t moves[8];      /* src, dst pairs (-1 = bear-off / end sentinel) */
    uint8_t c_moves;
    uint8_t c_pips;
} TurboMove;

/* Allocate per-thread via calloc (zero-initialized), NOT on small thread stacks. */
typedef struct TurboMoveList {
    TurboMove items[TURBO_MG_MAX_MOVES];
    uint16_t slot_idx[TURBO_MG_HASH_SIZE];
    uint32_t slot_gen[TURBO_MG_HASH_SIZE];
    uint32_t gen;
    int count;
    int max_moves;
    int max_pips;
} TurboMoveList;

static inline void turbo_position_key(const unsigned int board[2][25], uint32_t key[7]) {
    for (int i = 0, j = 0; i < 3; ++i, j += 8) {
        key[i] = board[1][j] | (board[1][j+1]<<4) | (board[1][j+2]<<8) | (board[1][j+3]<<12)
               | (board[1][j+4]<<16) | (board[1][j+5]<<20) | (board[1][j+6]<<24) | (board[1][j+7]<<28);
        key[i+3] = board[0][j] | (board[0][j+1]<<4) | (board[0][j+2]<<8) | (board[0][j+3]<<12)
                 | (board[0][j+4]<<16) | (board[0][j+5]<<20) | (board[0][j+6]<<24) | (board[0][j+7]<<28);
    }
    key[6] = board[0][24] | (board[1][24] << 4);
}

static inline void turbo_position_from_key_swapped(unsigned int board[2][25], const uint32_t key[7]) {
    for (int i = 0, j = 0; i < 3; ++i, j += 8) {
        uint32_t w0 = key[i], w1 = key[i + 3];
        for (int k = 0; k < 8; ++k) {
            board[0][j + k] = (w0 >> (k * 4)) & 0x0Fu;
            board[1][j + k] = (w1 >> (k * 4)) & 0x0Fu;
        }
    }
    board[1][24] = key[6] & 0x0Fu;
    board[0][24] = (key[6] >> 4) & 0x0Fu;
}

static inline int turbo_keys_equal(const uint32_t a[7], const uint32_t b[7]) {
    return a[0]==b[0] && a[1]==b[1] && a[2]==b[2] && a[3]==b[3]
        && a[4]==b[4] && a[5]==b[5] && a[6]==b[6];
}

static inline uint32_t turbo_key_hash(const uint32_t key[7]) {
    uint32_t h = 2166136261u;
    for (int i = 0; i < 7; ++i) { h ^= key[i]; h *= 16777619u; }
    return (h ^ (h >> 16)) & TURBO_MG_HASH_MASK;
}

static inline void turbo_mg_reset_hash(TurboMoveList *ml) {
    if (++ml->gen == 0u) {
        memset(ml->slot_gen, 0, sizeof(ml->slot_gen));
        ml->gen = 1u;
    }
}

static inline int turbo_is_legal_submove(const unsigned int board[2][25], int src, int die) {
    int dest = src - die;
    if (dest >= 0) return board[0][23 - dest] < 2u;
    int back = 0;
    for (int i = 24; i > 0; --i) {
        if (board[1][i] > 0u) { back = i; break; }
    }
    return (back <= 5 && (src == back || dest == -1));
}

static inline void turbo_apply_submove(unsigned int board[2][25], int src, int die) {
    int dest = src - die;
    board[1][src]--;
    if (dest < 0) return;
    if (board[0][23 - dest] == 1u) { board[0][23 - dest] = 0u; board[0][24]++; }
    board[1][dest]++;
}

static inline void turbo_save_move(
    TurboMoveList *ml, int c_moves, int c_pips,
    const int8_t cur[8], const unsigned int board[2][25]) {
    if (c_moves < ml->max_moves || c_pips < ml->max_pips) return;
    if (c_moves > ml->max_moves || c_pips > ml->max_pips) {
        ml->count = 0;
        turbo_mg_reset_hash(ml);
    }
    ml->max_moves = c_moves;
    ml->max_pips = c_pips;

    uint32_t key[7];
    turbo_position_key(board, key);
    uint32_t h = turbo_key_hash(key);
    while (ml->slot_gen[h] == ml->gen) {
        if (turbo_keys_equal(ml->items[ml->slot_idx[h]].key, key)) return;
        h = (h + 1u) & TURBO_MG_HASH_MASK;
    }
    if (ml->count >= TURBO_MG_MAX_MOVES) return;

    TurboMove *dst = &ml->items[ml->count];
    memcpy(dst->key, key, sizeof(key));
    for (int i = 0; i < c_moves * 2; ++i) dst->moves[i] = cur[i];
    if (c_moves < 4) dst->moves[c_moves * 2] = -1;
    dst->c_moves = (uint8_t)c_moves;
    dst->c_pips = (uint8_t)c_pips;
    ml->slot_idx[h] = (uint16_t)ml->count;
    ml->slot_gen[h] = ml->gen;
    ml->count++;
}

static inline int turbo_gen_sub(
    TurboMoveList *ml, const int roll[4], int depth, int i_pip,
    int c_pips, const unsigned int board[2][25], int8_t cur[8]) {
    if (depth > 3 || roll[depth] == 0) return 1;
    int die = roll[depth];
    unsigned int next[2][25];

    if (board[1][24] > 0u) {
        if (board[0][die - 1] >= 2u) return 1;
        cur[depth * 2] = 24;
        cur[depth * 2 + 1] = (int8_t)(24 - die);
        memcpy(next, board, sizeof(next));
        turbo_apply_submove(next, 24, die);
        if (turbo_gen_sub(ml, roll, depth + 1, 23, c_pips + die, next, cur))
            turbo_save_move(ml, depth + 1, c_pips + die, cur, next);
        return 0;
    }

    int used = 0;
    for (int i = i_pip; i >= 0; --i) {
        if (board[1][i] > 0u && turbo_is_legal_submove(board, i, die)) {
            int dest = i - die;
            cur[depth * 2] = (int8_t)i;
            cur[depth * 2 + 1] = (dest >= 0) ? (int8_t)dest : (int8_t)-1;
            memcpy(next, board, sizeof(next));
            turbo_apply_submove(next, i, die);
            int next_pip = (roll[0] == roll[1]) ? i : 23;
            if (turbo_gen_sub(ml, roll, depth + 1, next_pip, c_pips + die, next, cur))
                turbo_save_move(ml, depth + 1, c_pips + die, cur, next);
            used = 1;
        }
    }
    return !used;
}

static inline int turbo_generate_moves(
    TurboMoveList *ml, const unsigned int board[2][25], int d0, int d1) {
    ml->count = 0; ml->max_moves = 0; ml->max_pips = 0;
    turbo_mg_reset_hash(ml);
    if (d0 < 1 || d0 > 6 || d1 < 1 || d1 > 6) return 0;

    int roll[4] = { d0, d1, (d0 == d1) ? d0 : 0, (d0 == d1) ? d0 : 0 };
    int8_t cur[8] = { -1, -1, -1, -1, -1, -1, -1, -1 };
    turbo_gen_sub(ml, roll, 0, 23, 0, board, cur);
    if (d0 != d1) { roll[0] = d1; roll[1] = d0; turbo_gen_sub(ml, roll, 0, 23, 0, board, cur); }
    return ml->count;
}

#ifdef __cplusplus
}
#endif

#endif /* GNUBG_TURBO_MOVEGEN_HPP */
