package com.gnubg.mobile;

import android.content.Context;
import android.content.pm.PackageInfo;
import android.content.res.AssetManager;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * Copies GNUbg weights and bearoff databases from APK assets/engine/ into filesDir/engine/.
 * Uses a version stamp file so compressed APK assets are extracted only once per app version.
 */
public final class AssetExtractor {
    private static final String ASSET_DIR = "engine";
    private static final String STAMP_FILE = ".stamp";
    private static final String[] ENGINE_FILES = {
            "gnubg.wd",
            "gnubg_os0.bd",
            "gnubg_ts0.bd"
    };

    private AssetExtractor() {
    }

    public static File extractIfNeeded(Context context) throws IOException {
        File outDir = new File(context.getFilesDir(), ASSET_DIR);
        if (!outDir.exists() && !outDir.mkdirs()) {
            throw new IOException("Cannot create engine dir: " + outDir.getAbsolutePath());
        }

        String stamp = buildVersionStamp(context);
        File stampFile = new File(outDir, STAMP_FILE);
        if (isAlreadyExtracted(outDir, stampFile, stamp)) {
            return outDir;
        }

        AssetManager assets = context.getAssets();
        byte[] buffer = new byte[16384];
        for (String name : ENGINE_FILES) {
            File target = new File(outDir, name);
            File tmp = new File(outDir, name + ".tmp");
            copyAsset(assets, ASSET_DIR + "/" + name, tmp, buffer);
            if (target.exists() && !target.delete()) {
                throw new IOException("Cannot replace file: " + target.getAbsolutePath());
            }
            if (!tmp.renameTo(target)) {
                throw new IOException("Cannot rename temp file to: " + target.getAbsolutePath());
            }
        }

        writeStamp(stampFile, stamp);
        return outDir;
    }

    private static boolean isAlreadyExtracted(File outDir, File stampFile, String expectedStamp) {
        if (!expectedStamp.equals(readStamp(stampFile))) {
            return false;
        }
        for (String name : ENGINE_FILES) {
            File f = new File(outDir, name);
            if (!f.isFile() || f.length() <= 0L) {
                return false;
            }
        }
        return true;
    }

    private static void copyAsset(AssetManager assets, String assetPath, File dst, byte[] buf)
            throws IOException {
        try (InputStream in = assets.open(assetPath);
             OutputStream out = new FileOutputStream(dst, false)) {
            int n;
            while ((n = in.read(buf)) >= 0) {
                out.write(buf, 0, n);
            }
            out.flush();
        }
    }

    private static String buildVersionStamp(Context context) {
        try {
            PackageInfo info = context.getPackageManager().getPackageInfo(context.getPackageName(), 0);
            @SuppressWarnings("deprecation")
            long code = android.os.Build.VERSION.SDK_INT >= 28 ? info.getLongVersionCode() : info.versionCode;
            return info.versionName + ":" + code;
        } catch (Exception ignored) {
            return "unknown";
        }
    }

    private static String readStamp(File file) {
        if (!file.isFile() || file.length() > 128) {
            return "";
        }
        try (FileInputStream in = new FileInputStream(file)) {
            byte[] data = new byte[(int) file.length()];
            int n = in.read(data);
            return n > 0 ? new String(data, 0, n, StandardCharsets.UTF_8).trim() : "";
        } catch (IOException ignored) {
            return "";
        }
    }

    private static void writeStamp(File file, String value) throws IOException {
        try (FileOutputStream out = new FileOutputStream(file, false)) {
            out.write(value.getBytes(StandardCharsets.UTF_8));
            out.flush();
        }
    }
}
