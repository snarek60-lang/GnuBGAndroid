/*
 * Host smoke test for GNU Backgammon mobile headless C API.
 * Usage: smoke_test <data_dir>
 *   where <data_dir> contains gnubg.wd (or gnubg.weights) and optional .bd bearoff DBs.
 */

#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "gnubg_api.h"

static int parse_move_json(const char *json, int out_move[8]) {
    const char *p = strstr(json, "\"move\":[");
    if (!p) return -1;
    p += 8;
    for (int i = 0; i < 8; ++i) {
        char *end = NULL;
        long v = strtol(p, &end, 10);
        if (end == p) return -1;
        out_move[i] = (int)v;
        p = end;
        if (i < 7) {
            if (*p != ',') return -1;
            ++p;
        }
    }
    return (*p == ']') ? 0 : -1;
}

static int run_best_move_check(int plies, char *buf, int cap, int out_move[8]) {
    if (gnubg_best_move(plies, buf, cap) != 0) {
        fprintf(stderr, "FAIL: gnubg_best_move(%d) failed\n", plies);
        return -1;
    }
    printf("best_move(%d): %s\n", plies, buf);
    if (parse_move_json(buf, out_move) != 0) {
        fprintf(stderr, "FAIL: could not parse move array from best_move(%d) JSON\n", plies);
        return -1;
    }
    return 0;
}

int main(int argc, char **argv) {
    if (argc < 2 || !argv[1][0]) {
        fprintf(stderr, "Usage: %s <data_dir>\n", argc > 0 ? argv[0] : "smoke_test");
        return 1;
    }

    const char *data_dir = argv[1];
    char state_buf[GNUBG_STATE_JSON_CAP];
    char eval_buf[GNUBG_EVAL_JSON_CAP];
    char *moves_buf = (char *)malloc(GNUBG_MOVES_JSON_CAP);
    if (!moves_buf) {
        fprintf(stderr, "FAIL: out of memory\n");
        return 1;
    }

    int rc = 1;
    int initialized = 0;

    if (gnubg_init(data_dir) != 0) {
        fprintf(stderr, "FAIL: gnubg_init(%s) failed\n", data_dir);
        goto cleanup;
    }
    initialized = 1;

    if (gnubg_new_game(0, 1, 1, 0) != 0) {
        fprintf(stderr, "FAIL: gnubg_new_game failed\n");
        goto cleanup;
    }

    if (gnubg_roll_dice(3, 1) != 0) {
        fprintf(stderr, "FAIL: gnubg_roll_dice(3, 1) failed\n");
        goto cleanup;
    }

    if (gnubg_get_state(state_buf, (int)sizeof(state_buf)) != 0) {
        fprintf(stderr, "FAIL: gnubg_get_state (initial) failed\n");
        goto cleanup;
    }
    printf("state(init): %s\n", state_buf);

    int legal_count = gnubg_get_legal_moves(moves_buf, GNUBG_MOVES_JSON_CAP);
    if (legal_count <= 0) {
        fprintf(stderr, "FAIL: gnubg_get_legal_moves returned %d\n", legal_count);
        goto cleanup;
    }
    printf("legal_moves_count: %d\n", legal_count);

    int move0[8] = {-1, -1, -1, -1, -1, -1, -1, -1};
    int move1[8] = {-1, -1, -1, -1, -1, -1, -1, -1};
    if (run_best_move_check(0, eval_buf, (int)sizeof(eval_buf), move0) != 0)
        goto cleanup;
    if (run_best_move_check(1, eval_buf, (int)sizeof(eval_buf), move1) != 0)
        goto cleanup;

    /* Expected classic opening 3-1 play in 0-based GNUbg coords: 8/5 6/5 -> [7,4,5,4] */
    printf("applying best_move(1): [%d,%d,%d,%d,%d,%d,%d,%d]\n",
           move1[0], move1[1], move1[2], move1[3],
           move1[4], move1[5], move1[6], move1[7]);

    if (gnubg_make_move(move1) != 0) {
        fprintf(stderr, "FAIL: gnubg_make_move failed\n");
        goto cleanup;
    }

    if (gnubg_get_state(state_buf, (int)sizeof(state_buf)) != 0) {
        fprintf(stderr, "FAIL: gnubg_get_state (after move) failed\n");
        goto cleanup;
    }
    printf("state(after): %s\n", state_buf);

    if (gnubg_evaluate_position(0, eval_buf, (int)sizeof(eval_buf)) != 0) {
        fprintf(stderr, "FAIL: gnubg_evaluate_position(0) failed\n");
        goto cleanup;
    }
    printf("eval(0): %s\n", eval_buf);

    printf("PASS: gnubg smoke test succeeded\n");
    rc = 0;

cleanup:
    if (initialized) gnubg_shutdown();
    free(moves_buf);
    return rc;
}
