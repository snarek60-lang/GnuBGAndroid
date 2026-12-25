/*
 * Thin JNI bridge for com.gnubg.mobile.EngineBridge over native/gnubg_api.h.
 */

#include <jni.h>
#include <stdlib.h>
#include "gnubg_api.h"

#if defined(__GNUC__) || defined(__clang__)
#define GNUBG_JNI_EXPORT __attribute__((visibility("default"))) JNIEXPORT
#else
#define GNUBG_JNI_EXPORT JNIEXPORT
#endif

static jstring json_or_err(JNIEnv *env, int ok, const char *buf, const char *err_json) {
    return (*env)->NewStringUTF(env, ok ? buf : err_json);
}

GNUBG_JNI_EXPORT jint JNICALL
Java_com_gnubg_mobile_EngineBridge_nativeInit(JNIEnv *env, jclass clazz, jstring jDataDir) {
    (void)clazz;
    if (!jDataDir) return -1;
    const char *dir = (*env)->GetStringUTFChars(env, jDataDir, NULL);
    if (!dir) return -1;
    int rc = gnubg_init(dir);
    (*env)->ReleaseStringUTFChars(env, jDataDir, dir);
    return (jint)rc;
}

GNUBG_JNI_EXPORT jint JNICALL
Java_com_gnubg_mobile_EngineBridge_nativeNewGame(JNIEnv *env, jclass clazz,
                                                 jint matchLen, jint useCube, jint jacoby, jint crawford) {
    (void)env; (void)clazz;
    return (jint)gnubg_new_game((int)matchLen, (int)useCube, (int)jacoby, (int)crawford);
}

GNUBG_JNI_EXPORT jint JNICALL
Java_com_gnubg_mobile_EngineBridge_nativeRollDice(JNIEnv *env, jclass clazz, jint d1, jint d2) {
    (void)env; (void)clazz;
    return (jint)gnubg_roll_dice((int)d1, (int)d2);
}

GNUBG_JNI_EXPORT jstring JNICALL
Java_com_gnubg_mobile_EngineBridge_nativeGetLegalMoves(JNIEnv *env, jclass clazz) {
    (void)clazz;
    char *buf = (char *)malloc(GNUBG_MOVES_JSON_CAP);
    if (!buf) return (*env)->NewStringUTF(env, "{\"error\":\"oom\"}");
    int count = gnubg_get_legal_moves(buf, GNUBG_MOVES_JSON_CAP);
    jstring res = json_or_err(env, count >= 0, buf, "{\"error\":\"get_legal_moves_failed\"}");
    free(buf);
    return res;
}

GNUBG_JNI_EXPORT jint JNICALL
Java_com_gnubg_mobile_EngineBridge_nativeMakeMove(JNIEnv *env, jclass clazz, jintArray jMoves) {
    (void)clazz;
    if (!jMoves) return -1;
    jsize len = (*env)->GetArrayLength(env, jMoves);
    if (len <= 0) return -1;
    jint raw[8] = {-1, -1, -1, -1, -1, -1, -1, -1};
    jsize copy_len = (len > 8) ? 8 : len;
    (*env)->GetIntArrayRegion(env, jMoves, 0, copy_len, raw);
    if ((*env)->ExceptionCheck(env)) return -1;
    int moves[8];
    for (int i = 0; i < 8; ++i) moves[i] = (int)raw[i];
    return (jint)gnubg_make_move(moves);
}

GNUBG_JNI_EXPORT jstring JNICALL
Java_com_gnubg_mobile_EngineBridge_nativeEvaluatePosition(JNIEnv *env, jclass clazz, jint nPlies) {
    (void)clazz;
    char buf[GNUBG_EVAL_JSON_CAP];
    int rc = gnubg_evaluate_position((int)nPlies, buf, (int)sizeof(buf));
    return json_or_err(env, rc == 0, buf, "{\"error\":\"evaluate_position_failed\"}");
}

GNUBG_JNI_EXPORT jstring JNICALL
Java_com_gnubg_mobile_EngineBridge_nativeBestMove(JNIEnv *env, jclass clazz, jint nPlies) {
    (void)clazz;
    char buf[GNUBG_EVAL_JSON_CAP];
    int rc = gnubg_best_move((int)nPlies, buf, (int)sizeof(buf));
    return json_or_err(env, rc == 0, buf, "{\"error\":\"best_move_failed\"}");
}

GNUBG_JNI_EXPORT jstring JNICALL
Java_com_gnubg_mobile_EngineBridge_nativeBestMoveTurbo(
    JNIEnv *env, jclass clazz, jstring jPosId,
    jint d1, jint d2, jint topK, jint numTrials, jint timeBudgetMs) {
    (void)clazz;
    const char *pos_id = NULL;
    if (jPosId) {
        pos_id = (*env)->GetStringUTFChars(env, jPosId, NULL);
        if (!pos_id) return (*env)->NewStringUTF(env, "{\"error\":\"pos_id_failed\"}");
    }
    char buf[GNUBG_TURBO_JSON_CAP];
    int rc = gnubg_best_move_turbo(pos_id, (int)d1, (int)d2,
                                   (int)topK, (int)numTrials, (int)timeBudgetMs,
                                   buf, (int)sizeof(buf));
    if (pos_id) (*env)->ReleaseStringUTFChars(env, jPosId, pos_id);
    return json_or_err(env, rc == 0, buf, "{\"error\":\"best_move_turbo_failed\"}");
}

GNUBG_JNI_EXPORT jstring JNICALL
Java_com_gnubg_mobile_EngineBridge_nativeGetState(JNIEnv *env, jclass clazz) {
    (void)clazz;
    char buf[GNUBG_STATE_JSON_CAP];
    int rc = gnubg_get_state(buf, (int)sizeof(buf));
    return json_or_err(env, rc == 0, buf, "{\"error\":\"get_state_failed\"}");
}

GNUBG_JNI_EXPORT void JNICALL
Java_com_gnubg_mobile_EngineBridge_nativeShutdown(JNIEnv *env, jclass clazz) {
    (void)env; (void)clazz;
    gnubg_shutdown();
}
