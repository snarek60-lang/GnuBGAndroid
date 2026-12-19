/*
 * Headless C11 / POSIX / Android NDK (arm64-v8a) configuration for GNU Backgammon 1.08.003.
 * Desktop UI and heavy optional dependencies are intentionally left undefined (#undef).
 */

#ifndef GNUBG_ANDROID_COMPAT_CONFIG_H
#define GNUBG_ANDROID_COMPAT_CONFIG_H

/* Package metadata */
#define PACKAGE "gnubg"
#define PACKAGE_NAME "GNU Backgammon"
#define PACKAGE_TARNAME "gnubg"
#define PACKAGE_VERSION "1.08.003"
#define PACKAGE_STRING "GNU Backgammon 1.08.003"
#define PACKAGE_BUGREPORT "bug-gnubg@gnu.org"
#define PACKAGE_URL "https://www.gnu.org/software/gnubg/"
#define VERSION "1.08.003"
#define BUILD_DATE 20240428

/* Default runtime directory placeholders (overridden at init via pkg_datadir) */
#define AC_DATADIR "."
#define AC_PKGDATADIR "."
#define AC_DOCDIR "."

/* Standard C11 / POSIX headers */
#define STDC_HEADERS 1
#define HAVE_STDINT_H 1
#define HAVE_INTTYPES_H 1
#define HAVE_STDLIB_H 1
#define HAVE_STDIO_H 1
#define HAVE_STDARG_H 1
#define HAVE_STRING_H 1
#define HAVE_STRINGS_H 1
#define HAVE_UNISTD_H 1
#define HAVE_LOCALE_H 1
#define HAVE_SYS_TYPES_H 1
#define HAVE_SYS_STAT_H 1
#define HAVE_SYS_TIME_H 1
#define HAVE_LIBM 1
#define HAVE_CLOCK_GETTIME 1
#define HAVE_POSIX_MEMALIGN 1

/* GCC / Clang attributes & builtins */
#if defined(__GNUC__) || defined(__clang__)
#define HAVE___ATTRIBUTE__ 1
#define HAVE_FUNC_ATTRIBUTE_UNUSED 1
#define HAVE_FUNC_ATTRIBUTE_FORMAT 1
#define HAVE_FUNC_ATTRIBUTE_PURE 1
#define HAVE_FUNC_ATTRIBUTE_CONST 1
#define HAVE_FUNC_ATTRIBUTE_FALLTHROUGH 1
#define HAVE___BUILTIN_EXPECT 1
#define HAVE___BUILTIN_CLZ 1
#endif

/* Native ARM64 NEON SIMD acceleration (mandatory in arm64-v8a; no SIGILL probe needed) */
#if defined(__aarch64__) || defined(__ARM_NEON)
#define USE_SIMD_INSTRUCTIONS 1
#define HAVE_NEON 1
#define USE_NEON 1
#define DISABLE_SIMD_TEST 1
#endif

/* Single-threaded deterministic evaluation core */
#define MAX_NUMTHREADS 1

/* Explicitly disabled desktop / external subsystems (must remain #undef for #ifdef checks) */
#undef USE_GTK
#undef USE_BOARD3D
#undef USE_MULTITHREAD
#undef USE_PYTHON
#undef USE_SQLITE
#undef USE_GRESOURCE
#undef ENABLE_NLS
#undef HAVE_GETTEXT
#undef HAVE_DCGETTEXT
#undef HAVE_CAIRO
#undef HAVE_PANGOCAIRO
#undef HAVE_FREETYPE
#undef HAVE_CANBERRA
#undef HAVE_LIBPNG
#undef HAVE_LIBGMP
#undef HAVE_LIBCURL
#undef HAVE_LIB_READLINE
#undef HAVE_SOCKETS
#undef HAVE_SIGACTION
#undef HAVE_SIGVEC

#endif /* GNUBG_ANDROID_COMPAT_CONFIG_H */
