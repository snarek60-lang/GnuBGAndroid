package com.gnubg.mobile;

import android.app.Activity;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * JNI wrapper for libgnubg_mobile.so plus async @JavascriptInterface bridge for WebView.
 * All native method signatures match native/gnubg_jni.c (class com.gnubg.mobile.EngineBridge).
 */
public final class EngineBridge {
    static {
        System.loadLibrary("gnubg_mobile");
    }

    public static native int nativeInit(String dataDir);
    public static native int nativeNewGame(int matchLen, int useCube, int jacoby, int crawford);
    public static native int nativeRollDice(int d1, int d2);
    public static native String nativeGetLegalMoves();
    public static native int nativeMakeMove(int[] moves);
    public static native String nativeEvaluatePosition(int nPlies);
    public static native String nativeBestMove(int nPlies);
    public static native String nativeBestMoveTurbo(String posId, int d1, int d2, int topK, int numTrials, int timeBudgetMs);
    public static native String nativeGetState();
    public static native void nativeShutdown();

    private final Activity activity;
    private final WebView webView;
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private volatile boolean destroyed = false;

    public EngineBridge(Activity activity, WebView webView) {
        this.activity = activity;
        this.webView = webView;
    }

    private void runAsync(int reqId, Task task) {
        if (destroyed || executor.isShutdown()) {
            return;
        }
        executor.execute(() -> {
            String result;
            try {
                result = task.run();
            } catch (Throwable t) {
                result = "{\"error\":" + JSONObject.quote(String.valueOf(t.getMessage())) + "}";
            }
            if (destroyed) {
                return;
            }
            final String js = "window.__gnubgCallback && window.__gnubgCallback("
                    + reqId + "," + JSONObject.quote(result) + ");";
            activity.runOnUiThread(() -> {
                if (!destroyed && webView != null) {
                    webView.evaluateJavascript(js, null);
                }
            });
        });
    }

    @FunctionalInterface
    private interface Task {
        String run() throws Exception;
    }

    @JavascriptInterface
    public void init(int reqId) {
        runAsync(reqId, () -> {
            File engineDir = AssetExtractor.extractIfNeeded(activity.getApplicationContext());
            int rc = nativeInit(engineDir.getAbsolutePath());
            return "{\"rc\":" + rc + ",\"dir\":" + JSONObject.quote(engineDir.getAbsolutePath()) + "}";
        });
    }

    @JavascriptInterface
    public void newGame(int reqId, int matchLen, int useCube, int jacoby, int crawford) {
        runAsync(reqId, () -> {
            int rc = nativeNewGame(matchLen, useCube, jacoby, crawford);
            return "{\"rc\":" + rc + "}";
        });
    }

    @JavascriptInterface
    public void rollDice(int reqId, int d1, int d2) {
        runAsync(reqId, () -> {
            int rc = nativeRollDice(d1, d2);
            return "{\"rc\":" + rc + "}";
        });
    }

    @JavascriptInterface
    public void getLegalMoves(int reqId) {
        runAsync(reqId, EngineBridge::nativeGetLegalMoves);
    }

    @JavascriptInterface
    public void makeMove(int reqId, String movesJson) {
        runAsync(reqId, () -> {
            JSONArray arr = new JSONArray(movesJson);
            int[] moves = new int[8];
            for (int i = 0; i < 8; i++) {
                moves[i] = i < arr.length() ? arr.getInt(i) : -1;
            }
            int rc = nativeMakeMove(moves);
            return "{\"rc\":" + rc + "}";
        });
    }

    @JavascriptInterface
    public void evaluatePosition(int reqId, int nPlies) {
        runAsync(reqId, () -> nativeEvaluatePosition(nPlies));
    }

    @JavascriptInterface
    public void bestMove(int reqId, int nPlies) {
        runAsync(reqId, () -> nativeBestMove(nPlies));
    }

    @JavascriptInterface
    public void bestMoveTurbo(int reqId, String posId, int d1, int d2, int topK, int numTrials, int timeBudgetMs) {
        runAsync(reqId, () -> nativeBestMoveTurbo(posId, d1, d2, topK, numTrials, timeBudgetMs));
    }

    @JavascriptInterface
    public void getState(int reqId) {
        runAsync(reqId, EngineBridge::nativeGetState);
    }

    public void shutdown() {
        if (destroyed) {
            return;
        }
        destroyed = true;
        executor.execute(() -> {
            try {
                nativeShutdown();
            } catch (Throwable ignored) {
            }
        });
        executor.shutdown();
    }
}
