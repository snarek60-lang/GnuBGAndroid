/*
 * Overflow-safe JSON serializers for GNU Backgammon mobile C API.
 */

#include "config.h"
#define GNUBG_INTERNAL_IMPL
#include "gnubg_api.h"

#include <math.h>
#include <stdarg.h>
#include <stdio.h>

typedef struct {
    char *buf;
    int cap;
    int pos;
    int overflow;
} jbuf_t;

static float jfin(float x) { return isfinite(x) ? x : 0.0f; }

static int jinit(jbuf_t *b, char *out, int cap) {
    if (!out || cap <= 1) return -1;
    out[0] = '\0';
    b->buf = out;
    b->cap = cap;
    b->pos = 0;
    b->overflow = 0;
    return 0;
}

static void jput(jbuf_t *b, const char *fmt, ...) __attribute__((format(printf, 2, 3)));
static void jput(jbuf_t *b, const char *fmt, ...) {
    if (b->overflow || b->pos >= b->cap) { b->overflow = 1; return; }
    int rem = b->cap - b->pos;
    va_list ap;
    va_start(ap, fmt);
    int n = vsnprintf(b->buf + b->pos, (size_t)rem, fmt, ap);
    va_end(ap);
    if (n < 0 || n >= rem) {
        b->overflow = 1;
        b->pos = b->cap - 1;
        b->buf[b->pos] = '\0';
    } else {
        b->pos += n;
    }
}

static void jput_uarr25(jbuf_t *b, const unsigned int a[25]) {
    jput(b, "[");
    for (int i = 0; i < 25; ++i) jput(b, "%s%u", i ? "," : "", a[i]);
    jput(b, "]");
}

static void jput_move8(jbuf_t *b, const move *pm) {
    int lim = pm ? (int)(pm->cMoves * 2u) : 0;
    if (lim > 8) lim = 8;
    jput(b, "[");
    for (int k = 0; k < 8; ++k) {
        int v = (pm && k < lim) ? pm->anMove[k] : -1;
        jput(b, "%s%d", k ? "," : "", v);
    }
    jput(b, "]");
}

int gnubg_json_write_state(const gnubg_session_t *s, char *out, int cap) {
    jbuf_t jb;
    if (!s || jinit(&jb, out, cap) != 0) return -1;
    const unsigned int *p0 = (s->turn == 0) ? s->board[1] : s->board[0];
    const unsigned int *p1 = (s->turn == 1) ? s->board[1] : s->board[0];
    unsigned int sum0 = 0, sum1 = 0, raw_pips[2] = {0, 0};
    for (int i = 0; i < 25; ++i) { sum0 += p0[i]; sum1 += p1[i]; }
    int off0 = (sum0 <= 15) ? (int)(15 - sum0) : 0;
    int off1 = (sum1 <= 15) ? (int)(15 - sum1) : 0;
    PipCount((ConstTanBoard)s->board, raw_pips);
    unsigned int pips0 = (s->turn == 0) ? raw_pips[1] : raw_pips[0];
    unsigned int pips1 = (s->turn == 1) ? raw_pips[1] : raw_pips[0];

    jput(&jb, "{\"initialized\":%d,\"game_over\":%d,\"winner\":%d,\"win_type\":%d,"
              "\"turn\":%d,\"dice\":[%d,%d],\"match_len\":%d,\"score\":[%d,%d],"
              "\"cube\":%d,\"cube_owner\":%d,\"use_cube\":%d,\"jacoby\":%d,\"crawford\":%d,"
              "\"borne_off\":[%d,%d],\"pips\":[%u,%u],\"board_on_roll\":",
         s->initialized, s->game_over, s->winner, s->win_type,
         s->turn, s->dice[0], s->dice[1], s->match_len, s->score[0], s->score[1],
         s->cube, s->cube_owner, s->use_cube, s->jacoby, s->crawford,
         off0, off1, pips0, pips1);
    jput_uarr25(&jb, s->board[1]);
    jput(&jb, ",\"board_opponent\":");
    jput_uarr25(&jb, s->board[0]);
    jput(&jb, ",\"player0\":");
    jput_uarr25(&jb, p0);
    jput(&jb, ",\"player1\":");
    jput_uarr25(&jb, p1);
    jput(&jb, "}");
    return jb.overflow ? -1 : 0;
}

int gnubg_json_write_moves(const gnubg_session_t *s, const movelist *ml, char *out, int cap) {
    jbuf_t jb;
    if (!s || !ml || jinit(&jb, out, cap) != 0) return -1;
    jput(&jb, "{\"turn\":%d,\"dice\":[%d,%d],\"count\":%u,\"max_submoves\":%u,\"max_pips\":%u,\"moves\":[",
         s->turn, s->dice[0], s->dice[1], ml->cMoves, ml->cMaxMoves, ml->cMaxPips);
    for (unsigned int i = 0; i < ml->cMoves; ++i) {
        if (i) jput(&jb, ",");
        jput_move8(&jb, &ml->amMoves[i]);
    }
    jput(&jb, "]}");
    return jb.overflow ? -1 : (int)ml->cMoves;
}

int gnubg_json_write_eval(int turn, int plies, const float ar[7], float cf_eq, float mwc, char *out, int cap) {
    jbuf_t jb;
    if (!ar || jinit(&jb, out, cap) != 0) return -1;
    jput(&jb, "{\"turn\":%d,\"plies\":%d,\"win\":%.6f,\"win_gammon\":%.6f,\"win_bg\":%.6f,"
              "\"lose_gammon\":%.6f,\"lose_bg\":%.6f,\"cubeless_equity\":%.6f,"
              "\"cubeful_equity\":%.6f,\"mwc\":%.6f}",
         turn, plies, jfin(ar[0]), jfin(ar[1]), jfin(ar[2]),
         jfin(ar[3]), jfin(ar[4]), jfin(ar[5]), jfin(cf_eq), jfin(mwc));
    return jb.overflow ? -1 : 0;
}

int gnubg_json_write_best(const gnubg_session_t *s, int plies, const movelist *ml, char *out, int cap) {
    jbuf_t jb;
    if (!s || !ml || jinit(&jb, out, cap) != 0) return -1;
    const move *bm = (ml->cMoves > 0 && ml->amMoves) ? &ml->amMoves[ml->iMoveBest] : NULL;
    jput(&jb, "{\"turn\":%d,\"plies\":%d,\"count\":%u,\"move\":", s->turn, plies, ml->cMoves);
    jput_move8(&jb, bm);
    jput(&jb, ",\"equity\":%.6f,\"win\":%.6f,\"win_gammon\":%.6f,\"win_bg\":%.6f,"
              "\"lose_gammon\":%.6f,\"lose_bg\":%.6f}",
         bm ? jfin(bm->rScore) : 0.0f,
         bm ? jfin(bm->arEvalMove[0]) : 0.0f, bm ? jfin(bm->arEvalMove[1]) : 0.0f,
         bm ? jfin(bm->arEvalMove[2]) : 0.0f, bm ? jfin(bm->arEvalMove[3]) : 0.0f,
         bm ? jfin(bm->arEvalMove[4]) : 0.0f);
    return jb.overflow ? -1 : 0;
}
