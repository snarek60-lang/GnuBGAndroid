/*
 * Headless runtime stubs, minimal GLib POSIX functions (mmap/path/strings),
 * and built-in Kazaross-XG2 Match Equity Table initializer for GNUbg 1.08.003.
 */

#include "config.h"
#include <glib.h>
#include <ctype.h>
#include <errno.h>
#include <fcntl.h>
#include <sys/mman.h>
#include <sys/stat.h>
#include <unistd.h>
#ifdef __ANDROID__
#include <android/log.h>
#endif
#include "matchequity.h"
#include "output.h"
#include "util.h"

/* --- GLib string, path, file, mmap, and markup shims --- */
static void set_gerror(GError **err, const char *msg) {
    if (!err) return;
    *err = g_new0(GError, 1);
    if (*err) (*err)->message = g_strdup(msg ? msg : "error");
}

gint g_ascii_strcasecmp(const gchar *s1, const gchar *s2) {
    if (s1 == s2) return 0;
    if (!s1 || !s2) return s1 ? 1 : -1;
    while (*s1 && *s2) {
        int c1 = tolower((unsigned char)*s1++), c2 = tolower((unsigned char)*s2++);
        if (c1 != c2) return c1 - c2;
    }
    return tolower((unsigned char)*s1) - tolower((unsigned char)*s2);
}

gint g_ascii_strncasecmp(const gchar *s1, const gchar *s2, gsize n) {
    if (n == 0 || s1 == s2) return 0;
    if (!s1 || !s2) return s1 ? 1 : -1;
    while (n-- > 0 && (*s1 || *s2)) {
        int c1 = tolower((unsigned char)*s1++), c2 = tolower((unsigned char)*s2++);
        if (c1 != c2) return c1 - c2;
    }
    return 0;
}

gchar *g_build_filename(const gchar *first_element, ...) {
    if (!first_element) return g_strdup("");
    char buf[1024];
    size_t len = 0;
    va_list ap;
    va_start(ap, first_element);
    for (const char *seg = first_element; seg != NULL; seg = va_arg(ap, const char *)) {
        if (!*seg) continue;
        if (len > 0 && buf[len - 1] != '/' && seg[0] != '/' && len + 1 < sizeof(buf))
            buf[len++] = '/';
        size_t slen = strlen(seg);
        if (len + slen >= sizeof(buf)) slen = sizeof(buf) - 1 - len;
        memcpy(buf + len, seg, slen);
        len += slen;
    }
    va_end(ap);
    buf[len] = '\0';
    return g_strdup(buf);
}

gboolean g_file_test(const gchar *filename, GFileTest test) {
    struct stat st;
    if (!filename || stat(filename, &st) != 0) return FALSE;
    return (test & G_FILE_TEST_IS_REGULAR) ? (S_ISREG(st.st_mode) ? TRUE : FALSE) : TRUE;
}

gboolean g_file_get_contents(const gchar *filename, gchar **contents, gsize *length, GError **error) {
    if (contents) *contents = NULL;
    if (length) *length = 0;
    set_gerror(error, filename ? "XML MET loading disabled" : "NULL filename");
    return FALSE;
}

struct _GMappedFile { gchar *data; gsize length; };
GMappedFile *g_mapped_file_new(const gchar *filename, gboolean writable, GError **error) {
    (void)writable;
    if (!filename) { set_gerror(error, "NULL filename"); return NULL; }
    int fd = open(filename, O_RDONLY);
    if (fd < 0) { set_gerror(error, strerror(errno)); return NULL; }
    struct stat st;
    if (fstat(fd, &st) != 0 || st.st_size <= 0) {
        set_gerror(error, "Invalid bearoff file size");
        close(fd);
        return NULL;
    }
    void *ptr = mmap(NULL, (size_t)st.st_size, PROT_READ, MAP_PRIVATE, fd, 0);
    close(fd);
    if (ptr == MAP_FAILED) { set_gerror(error, strerror(errno)); return NULL; }
    GMappedFile *mf = g_new0(GMappedFile, 1);
    mf->data = (gchar *)ptr;
    mf->length = (gsize)st.st_size;
    return mf;
}
gchar *g_mapped_file_get_contents(GMappedFile *file) { return file ? file->data : NULL; }
void g_mapped_file_unref(GMappedFile *file) {
    if (!file) return;
    if (file->data && file->length) munmap(file->data, file->length);
    g_free(file);
}

struct _GMarkupParseContext { gpointer user_data; GDestroyNotify dnotify; };
GMarkupParseContext *g_markup_parse_context_new(const GMarkupParser *p, GMarkupParseFlags f,
                                                gpointer ud, GDestroyNotify dn) {
    (void)p; (void)f;
    GMarkupParseContext *ctx = g_new0(GMarkupParseContext, 1);
    ctx->user_data = ud;
    ctx->dnotify = dn;
    return ctx;
}
gboolean g_markup_parse_context_parse(GMarkupParseContext *c, const gchar *t, gssize l, GError **e) {
    (void)c; (void)t; (void)l;
    set_gerror(e, "GMarkup disabled");
    return FALSE;
}
void g_markup_parse_context_free(GMarkupParseContext *ctx) {
    if (!ctx) return;
    if (ctx->dnotify) ctx->dnotify(ctx->user_data);
    g_free(ctx);
}

/* --- GNUbg util.h, output.h, multithread.h runtime symbols & built-in MET --- */
char *prefsdir = NULL, *datadir = NULL, *pkg_datadir = NULL, *docdir = NULL;
int cOutputDisabled = 0, cOutputPostponed = 0, foutput_on = 0, asyncRet = 0;
char *getDataDir(void) { return datadir ? datadir : (char *)AC_DATADIR; }
char *getPkgDataDir(void) { return pkg_datadir ? pkg_datadir : (char *)AC_PKGDATADIR; }
char *getDocDir(void) { return docdir ? docdir : (char *)AC_DOCDIR; }
void MT_CloseThreads(void) {}
void PrintError(const char *msg) { fprintf(stderr, "%s: %s\n", msg, strerror(errno)); }
void PrintSystemError(const char *msg) { PrintError(msg); }
void output_initialize(void) {}
void output(const char *sz) { (void)sz; }
void outputl(const char *sz) { (void)sz; }
void outputc(const char ch) { (void)ch; }
void outputf(const char *sz, ...) { (void)sz; }
void outputv(const char *sz, va_list val) { (void)sz; (void)val; }
void outputx(void) {}
void outputpostpone(void) {}
void outputresume(void) {}
void outputnew(void) {}
void outputoff(void) {}
void outputon(void) {}
void outputerr(const char *sz) { fprintf(stderr, "%s: %s\n", sz ? sz : "", strerror(errno)); }
void outputerrv(const char *sz, va_list val) {
#ifdef __ANDROID__
    __android_log_vprint(ANDROID_LOG_ERROR, "GnuBGCore", sz, val);
#else
    vfprintf(stderr, sz, val);
#endif
}
void outputerrf(const char *sz, ...) { va_list v; va_start(v, sz); outputerrv(sz, v); va_end(v); }

/* Built-in Kazaross-XG2 7pt MET overlay on top of Zadeh analytic table */
void gnubg_init_builtin_met(void) {
    static const float kxg2_7[7][7] = {
        {0.5000f,0.6774f,0.7511f,0.8139f,0.8485f,0.8866f,0.9073f},
        {0.3226f,0.5000f,0.5990f,0.6694f,0.7432f,0.7991f,0.8350f},
        {0.2489f,0.4010f,0.5000f,0.5706f,0.6484f,0.7110f,0.7615f},
        {0.1861f,0.3306f,0.4294f,0.5000f,0.5773f,0.6431f,0.6994f},
        {0.1515f,0.2568f,0.3516f,0.4227f,0.5000f,0.5661f,0.6257f},
        {0.1134f,0.2009f,0.2890f,0.3569f,0.4339f,0.5000f,0.5598f},
        {0.0927f,0.1650f,0.2385f,0.3006f,0.3743f,0.4402f,0.5000f}
    };
    InitMatchEquity(NULL);
    for (int i = 0; i < 7; ++i)
        for (int j = 0; j < 7; ++j)
            aafMET[i][j] = kxg2_7[i][j];
    invertMET();
    invertMET();
}
