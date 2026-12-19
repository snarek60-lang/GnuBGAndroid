/*
 * Lightweight C11/POSIX shim replacing <glib.h>, <glib/gstdio.h>, <glib/gprintf.h>,
 * <glib/gi18n.h>, and <glib-object.h> for GNU Backgammon 1.08.003 headless core.
 */

#ifndef GNUBG_ANDROID_COMPAT_GLIB_H
#define GNUBG_ANDROID_COMPAT_GLIB_H

#include <assert.h>
#include <inttypes.h>
#include <stdarg.h>
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

#ifdef __cplusplus
extern "C" {
#endif

#define GLIB_CHECK_VERSION(maj, min, mic) 1

#ifndef FALSE
#define FALSE 0
#endif
#ifndef TRUE
#define TRUE (!FALSE)
#endif

#define G_PI 3.14159265358979323846
#define G_PI_2 1.57079632679489661923
#define G_GINT64_FORMAT PRId64
#define G_GSIZE_FORMAT "zu"
#define G_STRLOC __FILE__
#define G_DIR_SEPARATOR '/'
#define G_DIR_SEPARATOR_S "/"

#undef MIN
#define MIN(a, b) (((a) < (b)) ? (a) : (b))
#undef MAX
#define MAX(a, b) (((a) > (b)) ? (a) : (b))
#undef ABS
#define ABS(a) (((a) < 0) ? -(a) : (a))
#undef CLAMP
#define CLAMP(x, low, high) (((x) > (high)) ? (high) : (((x) < (low)) ? (low) : (x)))

/* i18n no-op macros (<glib/gi18n.h> compatibility) */
#define _(s) (s)
#define N_(s) (s)
#define Q_(s) (s)
#define gettext(s) (s)
#define dgettext(d, s) (s)

/* Primitive GLib types */
typedef int gboolean;
typedef char gchar;
typedef unsigned char guchar;
typedef short gshort;
typedef unsigned short gushort;
typedef int gint;
typedef unsigned int guint;
typedef long glong;
typedef unsigned long gulong;
typedef int8_t gint8;
typedef uint8_t guint8;
typedef int16_t gint16;
typedef uint16_t guint16;
typedef int32_t gint32;
typedef uint32_t guint32;
typedef int64_t gint64;
typedef uint64_t guint64;
typedef float gfloat;
typedef double gdouble;
typedef size_t gsize;
typedef ptrdiff_t gssize;
typedef void *gpointer;
typedef const void *gconstpointer;
typedef void (*GDestroyNotify)(gpointer data);

/* Minimal GLib container & thread placeholder types */
typedef struct _GError { guint32 domain; gint code; gchar *message; } GError;
typedef struct _GList { gpointer data; struct _GList *next; struct _GList *prev; } GList;
typedef struct _GString { gchar *str; gsize len; gsize allocated_len; } GString;
typedef struct { int dummy; } GMutex;
typedef struct { int dummy; } GCond;
typedef struct { void *p; } GPrivate;
typedef struct _GMappedFile GMappedFile;

typedef enum {
    G_FILE_TEST_IS_REGULAR = 1 << 0,
    G_FILE_TEST_EXISTS     = 1 << 4
} GFileTest;

/* GMarkup types (used by matchequity.c; falls back to built-in Zadeh/Kazaross MET) */
typedef struct _GMarkupParseContext GMarkupParseContext;
typedef enum { G_MARKUP_DEFAULT_FLAGS = 0 } GMarkupParseFlags;
typedef struct _GMarkupParser {
    void (*start_element)(GMarkupParseContext *, const gchar *, const gchar **, const gchar **, gpointer, GError **);
    void (*end_element)(GMarkupParseContext *, const gchar *, gpointer, GError **);
    void (*text)(GMarkupParseContext *, const gchar *, gsize, gpointer, GError **);
    void (*passthrough)(GMarkupParseContext *, const gchar *, gsize, gpointer, GError **);
    void (*error)(GMarkupParseContext *, GError *, gpointer);
} GMarkupParser;

/* Memory & string helpers */
static inline gpointer g_malloc(gsize n) { return n ? malloc(n) : NULL; }
static inline gpointer g_malloc0(gsize n) { return n ? calloc(1, n) : NULL; }
static inline void g_free(gpointer p) { free(p); }
#define g_new(type, n) ((type *)g_malloc(sizeof(type) * (gsize)(n)))
#define g_new0(type, n) ((type *)g_malloc0(sizeof(type) * (gsize)(n)))
#define g_alloca(n) __builtin_alloca(n)

static inline gpointer g_memdup2(gconstpointer mem, gsize byte_size) {
    if (!mem || !byte_size) return NULL;
    gpointer p = malloc(byte_size);
    if (p) memcpy(p, mem, byte_size);
    return p;
}
#define g_memdup(mem, sz) g_memdup2((mem), (gsize)(sz))

static inline gchar *g_strdup(const gchar *s) {
    return s ? (gchar *)g_memdup2(s, strlen(s) + 1) : NULL;
}

static inline void g_error_free(GError *err) {
    if (err) { free(err->message); free(err); }
}

#define g_ascii_strtod(s, end) strtod((s), (end))
#define g_ascii_strtoull(s, end, base) strtoull((s), (end), (base))
#define g_strerror(e) strerror(e)
#define g_fopen(path, mode) fopen((path), (mode))

/* Logging & assertions */
#define g_print(...) printf(__VA_ARGS__)
#define g_printerr(...) fprintf(stderr, __VA_ARGS__)
#define g_warning(...) do { fputs("WARN: ", stderr); fprintf(stderr, __VA_ARGS__); } while (0)
#define g_error(...) do { fputs("FATAL: ", stderr); fprintf(stderr, __VA_ARGS__); fputc('\n', stderr); abort(); } while (0)
#define g_assert(expr) assert(expr)
#define g_assert_not_reached() abort()
#define g_return_val_if_fail(expr, val) do { if (!(expr)) return (val); } while (0)
#define g_return_if_fail(expr) do { if (!(expr)) return; } while (0)

/* Functions implemented in native/gnubg_stubs.c */
gint g_ascii_strcasecmp(const gchar *s1, const gchar *s2);
gint g_ascii_strncasecmp(const gchar *s1, const gchar *s2, gsize n);
gchar *g_build_filename(const gchar *first_element, ...);
gboolean g_file_test(const gchar *filename, GFileTest test);
gboolean g_file_get_contents(const gchar *filename, gchar **contents, gsize *length, GError **error);
GMappedFile *g_mapped_file_new(const gchar *filename, gboolean writable, GError **error);
gchar *g_mapped_file_get_contents(GMappedFile *file);
void g_mapped_file_unref(GMappedFile *file);
GMarkupParseContext *g_markup_parse_context_new(const GMarkupParser *parser, GMarkupParseFlags flags,
                                                gpointer user_data, GDestroyNotify user_data_dnotify);
gboolean g_markup_parse_context_parse(GMarkupParseContext *context, const gchar *text, gssize text_len, GError **error);
void g_markup_parse_context_free(GMarkupParseContext *context);

#ifdef __cplusplus
}
#endif

#endif /* GNUBG_ANDROID_COMPAT_GLIB_H */
