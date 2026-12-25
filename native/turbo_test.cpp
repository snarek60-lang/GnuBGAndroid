/*
 * Verification & benchmark test for turbo_movegen.hpp and turbo_rollout.cpp.
 * Usage: turbo_test <data_dir>
 */

#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

#include "turbo_movegen.hpp"
#include "turbo_rollout.hpp"

extern "C" {
#include "config.h"
#include "eval.h"
#include "multithread.h"
#include "positionid.h"
#include "util.h"
extern void gnubg_init_builtin_met(void);
}

static int64_t now_us() {
    struct timespec ts = {0, 0};
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return (int64_t)ts.tv_sec * 1000000LL + (int64_t)(ts.tv_nsec / 1000LL);
}

static void add_pos_test(unsigned int out[][2][25], int *n, int maxn, const char *pid) {
    if (*n < maxn && PositionFromID(out[*n], pid)) (*n)++;
}

static void set_custom_board(unsigned int b[2][25], const int p1[][2], int n1, const int p0[][2], int n0) {
    memset(b, 0, sizeof(unsigned int) * 50);
    for (int i = 0; i < n1; ++i) b[1][p1[i][0]] = (unsigned int)p1[i][1];
    for (int i = 0; i < n0; ++i) b[0][p0[i][0]] = (unsigned int)p0[i][1];
}

static int test_movegen(TurboMoveList *tml) {
    unsigned int boards[64][2][25];
    int nb = 0;
    add_pos_test(boards, &nb, 64, "4HPwATDgc/ABMA"); /* opening */
    add_pos_test(boards, &nb, 64, "4HPwATDgc/ABMA");
    /* Construct bar, contact, bear-off, blocked-home, max-pip positions via random legal play */
    {
        unsigned int cur[2][25];
        PositionFromID(cur, "4HPwATDgc/ABMA");
        uint64_t st = 0x123456789ABCDEF0ULL;
        while (nb < 56) {
            st = st * 6364136223846793005ULL + 1442695040888963407ULL;
            int d0 = (int)((st >> 32) % 6u) + 1, d1 = (int)((st >> 40) % 6u) + 1;
            int c = turbo_generate_moves(tml, cur, d0, d1);
            if (c > 0) {
                memcpy(boards[nb++], cur, sizeof(cur));
                int pick = (int)((st >> 48) % (unsigned int)c);
                turbo_position_from_key_swapped(cur, tml->items[pick].key);
                if (GameStatus((ConstTanBoard)cur, VARIATION_STANDARD) > 0)
                    PositionFromID(cur, "4HPwATDgc/ABMA");
            } else {
                SwapSides(cur);
            }
        }
    }
    /* Explicit edge cases: bar blocked, bar double, bear-off, max-pip (only larger die playable) */
    const int e1_p1[][2] = {{24,1},{5,14}}, e1_p0[][2] = {{0,2},{1,2},{2,2},{3,2},{4,2},{5,5}};
    set_custom_board(boards[nb++], e1_p1, 2, e1_p0, 6);
    const int e2_p1[][2] = {{24,2},{12,13}}, e2_p0[][2] = {{0,1},{1,2},{2,1},{5,11}};
    set_custom_board(boards[nb++], e2_p1, 2, e2_p0, 4);
    const int e3_p1[][2] = {{5,3},{4,3},{3,3},{2,3},{0,3}}, e3_p0[][2] = {{4,2},{2,2},{1,2},{0,9}};
    set_custom_board(boards[nb++], e3_p1, 5, e3_p0, 4);
    const int e4_p1[][2] = {{6,1},{5,14}}, e4_p0[][2] = {{21,2},{20,2},{19,2},{18,2},{17,2},{16,5}};
    set_custom_board(boards[nb++], e4_p1, 2, e4_p0, 6);

    int checks = 0, fails = 0;
    const int rolls[][2] = {{3,1},{6,4},{5,2},{1,1},{2,2},{3,3},{4,4},{5,5},{6,6},{6,1}};
    for (int i = 0; i < nb; ++i) {
        for (int r = 0; r < 10; ++r) {
            movelist gl; memset(&gl, 0, sizeof(gl));
            int gn = GenerateMoves(&gl, (ConstTanBoard)boards[i], rolls[r][0], rolls[r][1], FALSE);
            int tn = turbo_generate_moves(tml, boards[i], rolls[r][0], rolls[r][1]);
            checks++;
            if (gn != tn) {
                fprintf(stderr, "FAIL movegen pos=%d roll=%d-%d: gnubg=%d turbo=%d\n",
                        i, rolls[r][0], rolls[r][1], gn, tn);
                fails++;
            }
        }
    }
    printf("movegen: %d positions x 10 rolls = %d checks, %d fails\n", nb, checks, fails);
    return fails;
}

static void apply_move_and_swap(unsigned int out[2][25], const unsigned int base[2][25], const int mv[8]) {
    memcpy(out, base, sizeof(unsigned int) * 50);
    if (ApplyMove(out, mv, TRUE) != 0) { fprintf(stderr, "ApplyMove failed\n"); exit(2); }
    SwapSides(out);
}

int main(int argc, char **argv) {
    if (argc < 2 || !argv[1][0]) { fprintf(stderr, "Usage: %s <data_dir>\n", argv[0]); return 1; }
    char wd[1024], wt[1024];
    snprintf(wd, sizeof(wd), "%s/gnubg.wd", argv[1]);
    snprintf(wt, sizeof(wt), "%s/gnubg.weights", argv[1]);
    FILE *fw = fopen(wd, "rb"); int has_wd = (fw != NULL); if (fw) fclose(fw);
    datadir = strdup(argv[1]); pkg_datadir = strdup(argv[1]);
    EvalInitialise(has_wd ? NULL : wt, has_wd ? wd : NULL, FALSE, NULL);
    MT_InitThreads();
    gnubg_init_builtin_met();
    TurboMoveList *tml = (TurboMoveList *)calloc(1, sizeof(TurboMoveList));
    if (!tml) return 1;

    int rc = 0;
    if (test_movegen(tml) != 0) rc = 1;

    unsigned int start[2][25], cands[2][2][25];
    PositionFromID(start, "4HPwATDgc/ABMA");
    const int good_mv[8] = {7, 4, 5, 4, -1, -1, -1, -1};   /* 8/5 6/5 */
    const int weak_mv[8] = {23, 22, 23, 20, -1, -1, -1, -1}; /* 24/23 24/21 */
    apply_move_and_swap(cands[0], start, good_mv);
    apply_move_and_swap(cands[1], start, weak_mv);

    int score[2] = {0, 0};
    TurboCandidateResult r1[2], r4[2];
    TurboRolloutConfig cfg = {1, 256, 8, 0, 0xCAFEBABE12345678ULL, 0, 16};

    int64_t t0 = now_us();
    if (turbo_rollout_eval(cands, 2, 1, 0, score, 1, -1, 1, 0, &cfg, r1) != 0) return 2;
    double dt1 = (now_us() - t0) / 1e6;

    cfg.num_threads = 4;
    t0 = now_us();
    if (turbo_rollout_eval(cands, 2, 1, 0, score, 1, -1, 1, 0, &cfg, r4) != 0) return 2;
    double dt4 = (now_us() - t0) / 1e6;

    int det_ok = 1;
    for (int i = 0; i < 2; ++i) {
        if (r1[i].trials_done != r4[i].trials_done || memcmp(&r1[i].mean_eq, &r4[i].mean_eq, sizeof(double)) != 0)
            det_ok = 0;
    }
    printf("determinism (1T vs 4T bit-exact): %s\n", det_ok ? "PASS" : "FAIL");
    printf("8/5 6/5:     mean_eq=%.5f se=%.5f wins=%.1f/%d\n", r4[0].mean_eq, r4[0].std_err, r4[0].wins, r4[0].trials_done);
    printf("24/23 24/21: mean_eq=%.5f se=%.5f wins=%.1f/%d\n", r4[1].mean_eq, r4[1].std_err, r4[1].wins, r4[1].trials_done);
    printf("speed: 1T=%.1f trials/s (%.3fs), 4T=%.1f trials/s (%.3fs), speedup=%.2fx\n",
           512.0 / dt1, dt1, 512.0 / dt4, dt4, dt1 / dt4);
    if (!det_ok || !(r4[0].mean_eq > r4[1].mean_eq + 0.1)) rc = 1;

    free(tml); MT_Close(); EvalShutdown();
    free(datadir); free(pkg_datadir);
    return rc;
}
