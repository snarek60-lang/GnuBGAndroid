/*
 * Top-K candidate selection + parallel CRN mini-rollout API for libgnubg_mobile.so.
 * Kept out of libgnubg_core.a so smoke_test.c remains pure C with zero C++ dependency.
 */

#include "config.h"
#define GNUBG_INTERNAL_IMPL
#include "gnubg_api.h"
#include "turbo_rollout.hpp"
#include "turbo_exact.hpp"

#include <glib.h>
#include <math.h>
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>
#include "positionid.h"

typedef struct { char *buf; int cap, pos, ovf; } tbuf_t;

static double tfin(double x) { return isfinite(x) ? x : 0.0; }

static int64_t now_ms(void) {
    struct timespec ts = {0, 0};
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return (int64_t)ts.tv_sec * 1000LL + (int64_t)(ts.tv_nsec / 1000000LL);
}

static void tput(tbuf_t *b, const char *fmt, ...) __attribute__((format(printf, 2, 3)));
static void tput(tbuf_t *b, const char *fmt, ...) {
    if (b->ovf || b->pos >= b->cap) { b->ovf = 1; return; }
    int rem = b->cap - b->pos;
    va_list ap; va_start(ap, fmt);
    int n = vsnprintf(b->buf + b->pos, (size_t)rem, fmt, ap);
    va_end(ap);
    if (n < 0 || n >= rem) { b->ovf = 1; b->pos = b->cap - 1; b->buf[b->pos] = '\0'; }
    else b->pos += n;
}

static void tput_move8(tbuf_t *b, const move *pm) {
    int lim = pm ? (int)(pm->cMoves * 2u) : 0;
    if (lim > 8) lim = 8;
    tput(b, "[");
    for (int i = 0; i < 8; ++i) tput(b, "%s%d", i ? "," : "", (pm && i < lim) ? pm->anMove[i] : -1);
    tput(b, "]");
}

static int resolve_threads(void) {
    long n = sysconf(_SC_NPROCESSORS_ONLN);
    int nt = (n > 0) ? (int)n : 1;
    return (nt < 1) ? 1 : (nt > 6 ? 6 : nt);
}

int gnubg_best_move_turbo(const char *pos_id, int d1, int d2,
                          int top_k, int num_trials, int time_budget_ms,
                          char *out_json, int out_cap) {
    if (!out_json || out_cap <= 1) return -1;
    out_json[0] = '\0';
    int64_t t0 = now_ms();

    gnubg_session_t *s = gnubg_internal_lock_session();
    if (!s->initialized) { gnubg_internal_unlock_session(); return -1; }

    TanBoard board;
    if (pos_id && pos_id[0]) {
        if (!PositionFromID(board, pos_id)) { gnubg_internal_unlock_session(); return -1; }
    } else {
        if (s->game_over) { gnubg_internal_unlock_session(); return -1; }
        memcpy(board, s->board, sizeof(TanBoard));
    }

    int use_d1 = (d1 >= 1 && d1 <= 6 && d2 >= 1 && d2 <= 6) ? d1 : s->dice[0];
    int use_d2 = (d1 >= 1 && d1 <= 6 && d2 >= 1 && d2 <= 6) ? d2 : s->dice[1];
    if (use_d1 < 1 || use_d1 > 6 || use_d2 < 1 || use_d2 > 6) {
        gnubg_internal_unlock_session(); return -1;
    }

    int k_lim = (top_k > 0) ? (top_k > 16 ? 16 : top_k) : 5;
    int exact_mode = (num_trials <= 0);
    int exact_depth = exact_mode ? (num_trials == -1 ? 1 : (num_trials <= -3 ? 3 : 2)) : 0;
    if (exact_mode && exact_depth >= 3 && k_lim > 3) k_lim = 3;
    int trials = exact_mode ? 36 : (num_trials < 16 ? 16 : (num_trials > 4096 ? 4096 : num_trials));
    int budget = (time_budget_ms > 0) ? (time_budget_ms > 60000 ? 60000 : time_budget_ms) : 0;
    int threads = resolve_threads();
    int use_cube = s->use_cube, cube = use_cube ? s->cube : 1;
    int cube_owner = use_cube ? s->cube_owner : -1;

    cubeinfo ci;
    if (SetCubeInfo(&ci, cube, cube_owner, s->turn, s->match_len, s->score,
                    s->crawford, s->jacoby, 0, VARIATION_STANDARD) != 0)
        SetCubeInfoMoney(&ci, 1, -1, s->turn, s->jacoby, 0, VARIATION_STANDARD);

    evalcontext ec0 = ecBasic;
    ec0.fCubeful = 0u; ec0.nPlies = 0u; ec0.fUsePrune = 0u;
    ec0.fDeterministic = 1u; ec0.rNoise = 0.0f;

    movelist ml = {0};
    if (FindnSaveBestMoves(&ml, use_d1, use_d2, (ConstTanBoard)board,
                           NULL, 0.0f, &ci, &ec0, aaamfMoveFilterSettings[2]) < 0) {
        g_free(ml.amMoves); gnubg_internal_unlock_session(); return -1;
    }

    tbuf_t jb = {out_json, out_cap, 0, 0};
    if (ml.cMoves == 0) {
        int64_t elapsed = now_ms() - t0;
        tput(&jb, "{\"turn\":%d,\"mode\":\"%s\",\"depth\":%d,\"count\":0,\"top_k\":0,\"trials\":0,\"threads\":1,\"elapsed_ms\":%lld,"
                  "\"move\":[-1,-1,-1,-1,-1,-1,-1,-1],\"mean_eq\":0.0,\"std_err\":0.0,"
                  "\"wins\":0.0,\"gammons\":0.0,\"backgammons\":0.0,\"trials_done\":0,\"candidates\":[]}",
             s->turn, exact_mode ? "exact" : "rollout", exact_depth, (long long)elapsed);
        g_free(ml.amMoves); gnubg_internal_unlock_session();
        return jb.ovf ? -1 : 0;
    }

    int k = ((int)ml.cMoves < k_lim) ? (int)ml.cMoves : k_lim;
    TurboCandidateResult res[16];
    memset(res, 0, sizeof(res));
    int used_threads = 1;

    if (k == 1) {
        const move *bm = &ml.amMoves[0];
        res[0].mean_eq = bm->rScore;
        res[0].wins = bm->arEvalMove[0];
        res[0].gammons = bm->arEvalMove[1];
        res[0].backgammons = bm->arEvalMove[2];
    } else {
        unsigned int cands[16][2][25];
        for (int i = 0; i < k; ++i) PositionFromKeySwapped(cands[i], &ml.amMoves[i].key);
        used_threads = threads;
        int rc = 0;
        if (exact_mode) {
            TurboExactConfig ecfg = {threads, exact_depth, 0, budget, 16};
            rc = turbo_exact_eval(cands, k, s->turn ^ 1, s->match_len, s->score,
                                  cube, cube_owner, s->jacoby, s->crawford, &ecfg, res);
        } else {
            TurboRolloutConfig rcfg = {threads, trials, 8, 0, 0ULL, budget, 16};
            rc = turbo_rollout_eval(cands, k, s->turn ^ 1, s->match_len, s->score,
                                    cube, cube_owner, s->jacoby, s->crawford, &rcfg, res);
        }
        if (rc != 0) { g_free(ml.amMoves); gnubg_internal_unlock_session(); return -1; }
    }

    int order[16];
    for (int i = 0; i < k; ++i) order[i] = i;
    for (int i = 0; i < k - 1; ++i) {
        for (int j = i + 1; j < k; ++j) {
            int a = order[i], b = order[j];
            if (res[b].mean_eq > res[a].mean_eq
                || (res[b].mean_eq == res[a].mean_eq && ml.amMoves[b].rScore > ml.amMoves[a].rScore)) {
                order[i] = b; order[j] = a;
            }
        }
    }

    int best = order[0];
    double bd = (res[best].trials_done > 0) ? (double)res[best].trials_done : 1.0;
    int64_t elapsed = now_ms() - t0;
    tput(&jb, "{\"turn\":%d,\"mode\":\"%s\",\"depth\":%d,\"count\":%u,\"top_k\":%d,\"trials\":%d,\"threads\":%d,\"elapsed_ms\":%lld,\"move\":",
         s->turn, exact_mode ? "exact" : "rollout", exact_depth, ml.cMoves, k, trials, used_threads, (long long)elapsed);
    tput_move8(&jb, &ml.amMoves[best]);
    tput(&jb, ",\"mean_eq\":%.6f,\"std_err\":%.6f,\"wins\":%.6f,\"gammons\":%.6f,\"backgammons\":%.6f,"
              "\"trials_done\":%d,\"candidates\":[",
         tfin(res[best].mean_eq), tfin(res[best].std_err),
         tfin(res[best].wins / bd), tfin(res[best].gammons / bd), tfin(res[best].backgammons / bd),
         res[best].trials_done);
    for (int i = 0; i < k; ++i) {
        int idx = order[i];
        double dn = (res[idx].trials_done > 0) ? (double)res[idx].trials_done : 1.0;
        if (i) tput(&jb, ",");
        tput(&jb, "{\"move\":");
        tput_move8(&jb, &ml.amMoves[idx]);
        tput(&jb, ",\"mean_eq\":%.6f,\"std_err\":%.6f,\"wins\":%.6f,\"gammons\":%.6f,"
                  "\"backgammons\":%.6f,\"trials_done\":%d,\"eval0\":%.6f}",
             tfin(res[idx].mean_eq), tfin(res[idx].std_err),
             tfin(res[idx].wins / dn), tfin(res[idx].gammons / dn), tfin(res[idx].backgammons / dn),
             res[idx].trials_done, tfin(ml.amMoves[idx].rScore));
    }
    tput(&jb, "]}");

    g_free(ml.amMoves);
    gnubg_internal_unlock_session();
    return jb.ovf ? -1 : 0;
}
