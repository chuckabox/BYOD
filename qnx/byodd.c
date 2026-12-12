// byodd: the BYOD resource manager. Joins the relay as a board and serves each phone that pairs as files:
//   /dev/phone/pair         read: the pairing code and the link to open on a phone
//   /dev/phone/<n>/status   read: "live" or "gone" (never an error, so a program can ask before it reads)
//   /dev/phone/<n>/tilt     read: "beta gamma" in degrees, the latest sample
//   /dev/phone/<n>/motion   read: "ax ay az" in m/s^2, gravity included, the latest sample
//   /dev/phone/<n>/buttons  read: which of a to d are down ("a c down", or "none down"); a tap since this reader's
//                           last read counts as down once, so a script polling every 0.2 s never misses one. A
//                           reader is a process group (a C program, or a shell loop of cats), so two programs
//                           reading the same phone each see every tap
//   /dev/phone/<n>/buzz     write: milliseconds to vibrate (1 to 2000)
//   /dev/phone/<n>/screen   write: text to show on the phone
//   /dev/phone/<n>/torch    write: 1 on, 0 off (a phone with no torch lights its screen instead)
//   /dev/phone/<n>/sound    write: "hz ms", a tone (20 to 20000 Hz, 1 to 2000 ms)
// A phone that left, or sent nothing for -t ms, reads as gone (EHOSTDOWN), never as old numbers (BYOD's honesty rule),
// and a write to it fails the same way, so a program that only writes (blink) learns it too.
// Every phone file works with select() and ionotify(): a program can sleep until something changes instead of
// polling. status wakes it when the phone goes gone or comes back (within -t ms plus a 100 ms check); tilt and
// motion on each new sample, buttons on each press or release, and all three when the phone goes gone too (their
// next read then says EHOSTDOWN). Reads never block, so cat on a gone phone says so at once.
// The playground (/play) can ask for writes on the phone that joined through it: buzz 300, "hello from QNX" on its
// screen, the torch flipped, or a 440 Hz beep. byodd does them through the same code as a write to those files.
//
// Anyone can read a phone, but only root, or a program granted the custom QNX ability "byod/write", can make it
// buzz, show text, light its torch or beep: a write from anyone else gets EPERM. byodd creates the ability at
// start (procmgr_ability_create) and checks it on each write (iofunc_client_info_able). To grant it to a program
// run as another user:  on -u 100 -A nonroot,allow,able=byod/write ./blink
//
//   byodd [-p] [-k file] [-t ms] [-P priority] [-c ca.pem] ws://192.168.56.1:3000      (or wss://<site>)
// -p: the site shows this board's QR (the demo board); without it the code stays on this QNX.
// -k: keep the code in this file and ask the relay for it again at the next start, so a restarted byodd (or a
// redeployed relay) keeps the same code, and its phones and printed QR carry on working.
// -P: the fixed round-robin priority of the loop and its timer pulse (default 20, above a normal program's 10), so
// a busy program on the same QNX can't hold up the dropout check. A message (a read, a write, a sample from the relay) is
// handled at its sender's priority, as QNX does for every message.
// One thread: the relay's socket is attached to the same dispatch loop as the file messages, so nothing is shared
// between threads.
#define RESMGR_OCB_T struct _iofunc_ocb // our handlers take the iofunc OCB, not void *
struct _iofunc_ocb;
#include "ws.h"
#include "qrcodegen.h"
#include <ctype.h>
#include <stddef.h>
#include <errno.h>
#include <signal.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <pthread.h>
#include <sched.h>
#include <unistd.h>
#include <sys/dispatch.h>
#include <sys/iofunc.h>
#include <sys/neutrino.h>
#include <sys/procmgr.h>
#include <sys/wait.h>
#include <fcntl.h>
#include <spawn.h>

#define MAX_PHONES 32 // at once: the relay gives a joining phone the lowest number not in use

enum kind { PAIR, STATUS, TILT, MOTION, BUTTONS, BUZZ, SCREEN, TORCH, SOUND };

struct file {
    iofunc_attr_t attr; // first, so the library's attr pointer is also ours
    enum kind kind;
    struct phone *phone;
    unsigned changes;          // goes up on every change a reader could want to wake for
    iofunc_notify_t notify[3]; // the select() and ionotify() requests waiting on this file
};

// Each open remembers which change it last read, so select() says "ready" only when there's something new for it,
// and keeps its own copy of what it's reading, so a slow reader never sees a line change mid-read.
struct ocb {
    iofunc_ocb_t ocb; // first, so the library's OCB pointer is also ours
    unsigned seen;
    char line[64];
    char *text; // pair only: the code and who has joined, as at this open's first read
};

// Who has read a phone's buttons, and the taps each one has been told of.
#define READERS 8
struct reader {
    pid_t group; // the reader's process group (0: unused)
    unsigned seen[4];
    uint64_t used_ms;
};

struct phone {
    int id; // 0: slot unused
    int live;
    int has_tilt, has_motion, torch;
    double beta, gamma, ax, ay, az;
    unsigned held;    // bit 0 is a, bit 3 is d
    unsigned taps[4]; // presses of a to d since the phone joined
    struct reader readers[READERS];
    uint64_t last_ms;
    int was_fresh; // what readers were last told: live or gone
    struct file status, tilt, motion, buttons, buzz, screen, torch_file, sound;
    pid_t prog_pid; // the codelab program the playground started for this phone, or 0
    char prog[16];  // its name
};

static ws_t ws;
static dispatch_t *dpp;
static resmgr_connect_funcs_t connect_funcs;
static resmgr_io_funcs_t io_funcs;
static struct file pair_file;
static struct phone phones[MAX_PHONES + 1];
static char pair_text[4096] = "waiting for the relay\n";
static unsigned timeout_ms = 1500; // a calibration knob: how long silence means a phone is gone
static int write_ability = -1;     // the "byod/write" ability's number, from procmgr_ability_create()

// The playground can also run one of the codelab's programs for its phone: these, from PROG_DIR, and only one at a
// time per phone. The same one asked again stops it. It runs as its own process like any QNX program, in its own
// process group (so stopping it stops all of it), at a normal program's priority 10, writing the same files.
#define PROG_DIR "/data/byod/hw101"
static const char *const PROGS[] = {"blink", "button", "tilt_alarm", "buzzer", "keys", "theremin"};
extern char **environ;

// Tells the playground which program runs on this phone ("" for none), so its button can say stop.
static void tell_running(struct phone *p) {
    char m[96];
    snprintf(m, sizeof m, "{\"t\":\"running\",\"phone\":\"%d\",\"prog\":\"%s\"}", p->id, p->prog);
    ws_send(&ws, m);
}

static void stop_prog(struct phone *p) {
    if (!p->prog_pid) return;
    kill(-p->prog_pid, SIGTERM); // blink catches it and leaves the torch off; on_tick reaps it
    printf("phone %d: stopped %s\n", p->id, p->prog);
    p->prog_pid = 0;
    p->prog[0] = 0;
}

static void stop_all(void) {
    for (int i = 1; i <= MAX_PHONES; i++) stop_prog(&phones[i]);
}

// Starts PROG_DIR/name for this phone. Returns 0, or an errno.
static int run_prog(struct phone *p, const char *name) {
    char path[64], arg[8];
    snprintf(path, sizeof path, PROG_DIR "/%s", name);
    snprintf(arg, sizeof arg, "%d", p->id);
    char *argv[] = {path, arg, NULL};
    posix_spawnattr_t a;
    posix_spawn_file_actions_t fa;
    sigset_t none, dflt;
    struct sched_param sp = {.sched_priority = 10};
    sigemptyset(&none);
    sigemptyset(&dflt);
    sigaddset(&dflt, SIGTERM);
    sigaddset(&dflt, SIGPIPE);
    posix_spawnattr_init(&a);
    posix_spawnattr_setflags(&a, POSIX_SPAWN_SETPGROUP | POSIX_SPAWN_SETSCHEDULER | POSIX_SPAWN_SETSCHEDPARAM |
                                     POSIX_SPAWN_SETSIGMASK | POSIX_SPAWN_SETSIGDEF);
    posix_spawnattr_setpgroup(&a, 0);
    posix_spawnattr_setschedpolicy(&a, SCHED_RR);
    posix_spawnattr_setschedparam(&a, &sp);
    posix_spawnattr_setsigmask(&a, &none);
    posix_spawnattr_setsigdefault(&a, &dflt);
    posix_spawn_file_actions_init(&fa);
    for (int fd = 0; fd <= 2; fd++) posix_spawn_file_actions_addopen(&fa, fd, "/dev/null", fd ? O_WRONLY : O_RDONLY, 0);
    pid_t pid;
    int err = posix_spawn(&pid, path, &fa, &a, argv, environ);
    posix_spawn_file_actions_destroy(&fa);
    posix_spawnattr_destroy(&a);
    if (err) return err;
    p->prog_pid = pid;
    snprintf(p->prog, sizeof p->prog, "%s", name);
    printf("phone %d: running %s (pid %d)\n", p->id, name, (int)pid);
    return 0;
}

static iofunc_ocb_t *ocb_calloc(resmgr_context_t *ctp, iofunc_attr_t *attr) {
    struct ocb *o = calloc(1, sizeof *o);
    return o ? &o->ocb : NULL;
}
static void ocb_free(iofunc_ocb_t *ocb) {
    free(((struct ocb *)ocb)->text);
    free(ocb);
}
static iofunc_funcs_t ocb_funcs = {_IOFUNC_NFUNCS, ocb_calloc, ocb_free};
static iofunc_mount_t files_mount = {.funcs = &ocb_funcs};

static int to_phone(struct phone *p, enum kind kind, char *data);

static uint64_t now_ms(void) {
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return (uint64_t)t.tv_sec * 1000 + (uint64_t)t.tv_nsec / 1000000;
}

// The relay's messages come from JSON.stringify: no spaces, and a key starts right after '{' or ','.
// Requiring that stops a quoted "phone": inside some string value from matching.
static const char *field(const char *json, const char *key) {
    char pat[32];
    snprintf(pat, sizeof pat, "\"%s\":", key);
    for (const char *p = strstr(json, pat); p; p = strstr(p + 1, pat))
        if (p > json && (p[-1] == '{' || p[-1] == ',')) return p + strlen(pat);
    return NULL;
}

static int str_field(const char *json, const char *key, char *out, size_t cap) {
    const char *p = field(json, key);
    if (!p || *p != '"') return -1;
    size_t n = strcspn(++p, "\"");
    if (n >= cap) return -1;
    memcpy(out, p, n);
    out[n] = 0;
    return 0;
}

static int num_field(const char *json, const char *key, double *out) {
    const char *p = field(json, key);
    char *end;
    if (!p) return -1;
    *out = strtod(p, &end);
    return end == p ? -1 : 0;
}

static struct phone *phone_of(const char *json) {
    char id[8];
    if (str_field(json, "phone", id, sizeof id)) return NULL;
    int n = atoi(id);
    return n >= 1 && n <= MAX_PHONES && phones[n].id ? &phones[n] : NULL;
}

static int fresh(const struct phone *p) { return p->live && now_ms() - p->last_ms <= timeout_ms; }

// Something changed in f: wake every select() and ionotify() waiting on it.
static void changed(struct file *f) {
    f->changes++;
    iofunc_notify_trigger(f->notify, 1, IOFUNC_NOTIFY_INPUT);
}

// Tells readers the moment a phone goes gone or comes back: its status changes, and tilt, motion and buttons wake
// too, so a program waiting on them learns from its next read (EHOSTDOWN) instead of waiting forever.
static void check(struct phone *p) {
    int now = fresh(p);
    if (now == p->was_fresh) return;
    p->was_fresh = now;
    changed(&p->status), changed(&p->tilt), changed(&p->motion), changed(&p->buttons);
    printf("phone %d is %s\n", p->id, now ? "live" : "gone");
}

static void attach(struct file *f, enum kind kind, struct phone *p, const char *path, mode_t mode) {
    iofunc_attr_init(&f->attr, S_IFNAM | mode, NULL, NULL);
    f->attr.mount = &files_mount; // our OCBs, with the change each open last read
    f->kind = kind;
    f->phone = p;
    if (resmgr_attach(dpp, NULL, path, _FTYPE_ANY, 0, &connect_funcs, &io_funcs, &f->attr) == -1)
        fprintf(stderr, "byodd: can't attach %s: %s\n", path, strerror(errno));
}

// Draws the link as a QR code for a terminal: two modules per character cell with half blocks, black on white
// whatever the terminal's own colours. In capitals the link fits a smaller code (QR's alphanumeric mode).
// Needs a UTF-8 terminal, such as an ssh session; the VirtualBox console can't draw the blocks.
static size_t draw_qr(char *out, size_t cap, const char *url) {
    char up[256];
    uint8_t qr[qrcodegen_BUFFER_LEN_MAX], tmp[qrcodegen_BUFFER_LEN_MAX];
    size_t i, o = 0;
    for (i = 0; url[i] && i < sizeof up - 1; i++) up[i] = (char)toupper((unsigned char)url[i]);
    up[i] = 0;
    if (!qrcodegen_encodeText(up, tmp, qr, qrcodegen_Ecc_LOW, qrcodegen_VERSION_MIN, qrcodegen_VERSION_MAX,
                              qrcodegen_Mask_AUTO, true))
        return 0;
    const int q = 2, size = qrcodegen_getSize(qr); // q: the light border round the code
    for (int y = -q; y < size + q; y += 2) {
        if (o + 256 >= cap) return 0;
        o += (size_t)snprintf(out + o, cap - o, "\033[30;107m");
        for (int x = -q; x < size + q; x++) {
            int top = qrcodegen_getModule(qr, x, y), bottom = qrcodegen_getModule(qr, x, y + 1);
            const char *c = top && bottom ? "█" : top ? "▀" : bottom ? "▄" : " ";
            o += (size_t)snprintf(out + o, cap - o, "%s", c);
        }
        o += (size_t)snprintf(out + o, cap - o, "\033[0m\n");
    }
    return o;
}

static const char *keep; // -k: where the code and its key are kept

static void on_message(const char *m) {
    char t[16];
    if (str_field(m, "t", t, sizeof t)) return;
    struct phone *p = phone_of(m);
    if (!strcmp(t, "code")) {
        char code[8], url[256];
        if (!str_field(m, "code", code, sizeof code) && !str_field(m, "url", url, sizeof url)) {
            size_t n = draw_qr(pair_text, sizeof pair_text, url);
            snprintf(pair_text + n, sizeof pair_text - n, "code %s\nscan it, or open %s on a phone\n", code, url);
            printf("%s", pair_text);
            char key[24];
            FILE *f = keep && !str_field(m, "key", key, sizeof key) ? fopen(keep, "w") : NULL;
            if (f) { fprintf(f, "%s %s\n", code, key); fclose(f); }
        }
    } else if (!strcmp(t, "joined")) {
        char id[8], path[64];
        if (str_field(m, "phone", id, sizeof id)) return;
        int n = atoi(id);
        if (n < 1 || n > MAX_PHONES || (phones[n].id && phones[n].live)) return;
        p = &phones[n];
        // A number freed by a phone that left goes to the next one to join. Its files stay; nothing of the old
        // phone's carries over to the new one.
        int reuse = p->id != 0;
        p->id = n;
        p->live = 1;
        p->has_tilt = p->has_motion = p->torch = 0;
        p->held = 0;
        memset(p->taps, 0, sizeof p->taps);
        memset(p->readers, 0, sizeof p->readers);
        p->last_ms = now_ms();
        static const struct { const char *name; enum kind kind; size_t at; mode_t mode; } files[] = {
            {"status", STATUS, offsetof(struct phone, status), 0444},   {"tilt", TILT, offsetof(struct phone, tilt), 0444},
            {"motion", MOTION, offsetof(struct phone, motion), 0444},   {"buttons", BUTTONS, offsetof(struct phone, buttons), 0444},
            {"buzz", BUZZ, offsetof(struct phone, buzz), 0222},         {"screen", SCREEN, offsetof(struct phone, screen), 0222},
            {"torch", TORCH, offsetof(struct phone, torch_file), 0222}, {"sound", SOUND, offsetof(struct phone, sound), 0222},
        };
        for (size_t i = 0; !reuse && i < sizeof files / sizeof files[0]; i++) {
            snprintf(path, sizeof path, "/dev/phone/%d/%s", n, files[i].name);
            attach((struct file *)((char *)p + files[i].at), files[i].kind, p, path, files[i].mode);
        }
        printf("phone %d joined\n", n);
        check(p);
        // Says so on the phone too, from QNX itself, so nobody wonders whether it worked.
        char hello[128];
        snprintf(hello, sizeof hello, "{\"t\":\"screen\",\"phone\":\"%d\",\"text\":\"connected to QNX\\nyou're phone %d\"}", n, n);
        ws_send(&ws, hello);
    } else if (!p) {
        return;
    } else if (!strcmp(t, "left")) {
        p->live = 0;
        stop_prog(p); // its program has no phone to drive now, and the number goes to the next phone
        printf("phone %d left\n", p->id);
        check(p);
    } else if (!strcmp(t, "motion")) {
        if (!num_field(m, "beta", &p->beta) && !num_field(m, "gamma", &p->gamma)) p->has_tilt = 1, changed(&p->tilt);
        if (!num_field(m, "ax", &p->ax) && !num_field(m, "ay", &p->ay) && !num_field(m, "az", &p->az)) p->has_motion = 1, changed(&p->motion);
        p->last_ms = now_ms();
        check(p);
    } else if (!strcmp(t, "ask")) {
        // The playground asks for one of these writes on the phone that joined through it (the relay checks that).
        char what[16], buzz[] = "300", hello[] = "hello from QNX", flip[] = "0", beep[] = "440 300";
        if (str_field(m, "what", what, sizeof what)) return;
        flip[0] = p->torch ? '0' : '1';
        for (size_t i = 0; i < sizeof PROGS / sizeof PROGS[0]; i++) {
            if (strcmp(what, PROGS[i])) continue;
            int again = !strcmp(p->prog, what), err = 0;
            stop_prog(p); // one program per phone: a new one replaces it, the same one again just stops it
            if (!again && (err = run_prog(p, what))) printf("phone %d: can't run %s: %s\n", p->id, what, strerror(err));
            tell_running(p);
            fflush(stdout);
            return;
        }
        int err = !strcmp(what, "buzz") ? to_phone(p, BUZZ, buzz) : !strcmp(what, "hello") ? to_phone(p, SCREEN, hello)
                : !strcmp(what, "torch") ? to_phone(p, TORCH, flip) : !strcmp(what, "beep") ? to_phone(p, SOUND, beep) : EINVAL;
        if (!strcmp(what, "say")) { // words typed on the playground; the relay sends printable text only, lines split by \n
            char text[300], *o = text;
            if (str_field(m, "text", text, sizeof text)) return;
            for (const char *i = text; *i; i++) *o++ = i[0] == '\\' && i[1] == 'n' ? (i++, '\n') : *i;
            *o = 0;
            err = to_phone(p, SCREEN, text);
        }
        printf("phone %d: the playground asked for %s: %s\n", p->id, what, err ? strerror(err) : "done");
    } else if (!strcmp(t, "button")) {
        char id[4];
        const char *down = field(m, "down");
        if (!str_field(m, "id", id, sizeof id) && id[0] >= 'A' && id[0] <= 'D' && down) {
            unsigned bit = 1u << (id[0] - 'A');
            if (!strncmp(down, "true", 4)) p->held |= bit, p->taps[id[0] - 'A']++;
            else p->held &= ~bit;
            changed(&p->buttons);
        }
        p->last_ms = now_ms();
        check(p);
    } else {
        p->last_ms = now_ms(); // any message from the phone shows it's still there
        check(p);
    }
    fflush(stdout);
}

// Every CHECK_MS a QNX timer sends a pulse into this same dispatch loop. Each one checks every phone for silence
// (check(), so a phone that locks is reported gone within -t ms plus CHECK_MS, with no one having to read it).
// A dropped network never sends a close, so byodd checks the link itself too: every TICK_S, byodd sends the relay a heartbeat, and the relay's answer (or anything else from
// it) counts as word from it. Silence for QUIET_S means the link is dead: byodd quits, and run.sh starts a fresh one
// (with the same code, given -k). The relay drops a board whose heartbeats stop, so the site stops saying live. (WebSocket pings
// can't do this job: Render's proxy answers them itself.)
#define CHECK_MS 100
#define TICK_S 5
#define QUIET_S 20
static uint64_t heard_ms;

static int on_tick(message_context_t *ctp, int code, unsigned flags, void *handle) {
    static unsigned ticks;
    for (int i = 1; i <= MAX_PHONES; i++)
        if (phones[i].id) check(&phones[i]);
    // A program that ended by itself (buzzer.c plays its scale and stops): reap it, and tell the playground.
    for (pid_t pid; (pid = waitpid(-1, NULL, WNOHANG)) > 0;)
        for (int i = 1; i <= MAX_PHONES; i++)
            if (phones[i].prog_pid == pid) {
                printf("phone %d: %s ended\n", i, phones[i].prog);
                phones[i].prog_pid = 0;
                phones[i].prog[0] = 0;
                tell_running(&phones[i]);
                fflush(stdout);
            }
    if (++ticks % (TICK_S * 1000 / CHECK_MS)) return 0;
    if (now_ms() - heard_ms > QUIET_S * 1000) {
        fprintf(stderr, "byodd: no word from the relay for %d s\n", QUIET_S);
        exit(1);
    }
    if (ws_send(&ws, "{\"t\":\"beat\"}")) {
        fprintf(stderr, "byodd: lost the relay\n");
        exit(1);
    }
    return 0;
}

static int on_relay(select_context_t *ctp, int fd, unsigned flags, void *handle) {
    char buf[4096];
    heard_ms = now_ms();
    do {
        int n = ws_recv(&ws, buf, sizeof buf);
        if (n < 0) {
            // The phones' links die with this board anyway, so quitting loses nothing; run.sh starts a new board.
            fprintf(stderr, "byodd: lost the relay\n");
            exit(1);
        }
        if (n) on_message(buf);
    } while (ws.ssl && SSL_pending(ws.ssl) > 0); // TLS may hold whole messages the socket no longer signals
    return 0;
}

// The reader behind a read of buttons: its process group, so every cat in one shell loop counts as one reader. A
// group that hasn't read before starts from now, with no old taps.
// ponytail: READERS groups per phone; a ninth takes the slot read longest ago, whose next read starts afresh.
static struct reader *reader_of(struct phone *p, pid_t pid) {
    pid_t group = getpgid(pid);
    if (group == -1) group = pid;
    struct reader *r = &p->readers[0];
    for (int i = 0; i < READERS; i++) {
        if (p->readers[i].group == group) { r = &p->readers[i]; goto found; }
        if (p->readers[i].used_ms < r->used_ms) r = &p->readers[i];
    }
    r->group = group;
    memcpy(r->seen, p->taps, sizeof r->seen);
found:
    r->used_ms = now_ms();
    return r;
}

static int reply_text(resmgr_context_t *ctp, io_read_t *msg, iofunc_ocb_t *ocb, const char *text) {
    if ((msg->i.xtype & _IO_XTYPE_MASK) != _IO_XTYPE_NONE) return ENOSYS;
    size_t len = strlen(text), off = (size_t)ocb->offset;
    size_t n = off < len ? len - off : 0;
    if (n > msg->i.nbytes) n = msg->i.nbytes;
    ocb->offset += n;
    MsgReply(ctp->rcvid, (long)n, text + off, n);
    return _RESMGR_NOREPLY;
}

static int io_read(resmgr_context_t *ctp, io_read_t *msg, iofunc_ocb_t *ocb) {
    int sts = iofunc_read_verify(ctp, msg, ocb, NULL);
    if (sts != EOK) return sts;
    struct file *f = (struct file *)ocb->attr;
    if (f->kind == PAIR) {
        // The code, then who has joined, so the QNX side shows a join as plainly as the phone does.
        struct ocb *o = (struct ocb *)ocb;
        size_t cap = sizeof pair_text + 512;
        if (ocb->offset == 0 && !o->text && !(o->text = malloc(cap))) return ENOMEM;
        if (!o->text) return EBADF; // read at an offset before any first read
        char *text = o->text;
        if (ocb->offset == 0) {
            size_t n = (size_t)snprintf(text, cap, "%s", pair_text);
            int any = 0;
            for (int i = 1; i <= MAX_PHONES && n + 40 < cap; i++) {
                if (!phones[i].id) continue;
                n += (size_t)snprintf(text + n, cap - n, "%s phone %d %s", any ? "," : "joined:", i,
                                      fresh(&phones[i]) ? "(live)" : "(gone)");
                any = 1;
            }
            snprintf(text + n, cap - n, "%s\n", any ? "" : "no phone has joined yet");
        }
        return reply_text(ctp, msg, ocb, text);
    }
    struct phone *p = f->phone;
    if (ocb->offset == 0) ((struct ocb *)ocb)->seen = f->changes; // this open has now been told the latest
    // Each open gets the sample as it was at its first read, so a slow reader never sees a line change mid-read.
    char *line = ((struct ocb *)ocb)->line;
    const size_t cap = sizeof ((struct ocb *)ocb)->line;
    if (f->kind == STATUS) {
        if (ocb->offset == 0) snprintf(line, cap, "%s\n", fresh(p) ? "live" : "gone");
        return reply_text(ctp, msg, ocb, line);
    }
    if (!fresh(p) || (f->kind == TILT && !p->has_tilt) || (f->kind == MOTION && !p->has_motion)) return EHOSTDOWN;
    if (f->kind == MOTION) {
        if (ocb->offset == 0) snprintf(line, cap, "%.2f %.2f %.2f\n", p->ax, p->ay, p->az);
    } else if (f->kind == TILT) {
        if (ocb->offset == 0) snprintf(line, cap, "%.1f %.1f\n", p->beta, p->gamma);
    } else if (f->kind == BUTTONS) {
        if (ocb->offset == 0) {
            struct reader *r = reader_of(p, ctp->info.pid);
            unsigned down = p->held;
            size_t o = 0;
            for (int i = 0; i < 4; i++) {
                if (p->taps[i] != r->seen[i]) down |= 1u << i;
                r->seen[i] = p->taps[i];
            }
            for (int i = 0; i < 4; i++)
                if (down & (1u << i)) o += (size_t)snprintf(line + o, cap - o, "%c ", 'a' + i);
            snprintf(line + o, cap - o, "%sdown\n", o ? "" : "none ");
        }
    } else {
        return EBADF;
    }
    return reply_text(ctp, msg, ocb, line);
}

// select() and ionotify(): ready to read when there's a change this open hasn't read yet (pair: always). Writable
// while the phone is live.
static int io_notify(resmgr_context_t *ctp, io_notify_t *msg, iofunc_ocb_t *ocb) {
    struct file *f = (struct file *)ocb->attr;
    int trig = 0;
    if (f->kind == PAIR || f->changes != ((struct ocb *)ocb)->seen) trig |= _NOTIFY_COND_INPUT;
    if (f->phone && fresh(f->phone)) trig |= _NOTIFY_COND_OUTPUT;
    return iofunc_notify(ctp, msg, f->notify, trig, NULL, NULL);
}

// A program closing a file it was waiting on: drop its requests, so nothing later wakes a program that's gone.
static int io_close_ocb(resmgr_context_t *ctp, void *reserved, iofunc_ocb_t *ocb) {
    iofunc_notify_remove(ctp, ((struct file *)ocb->attr)->notify);
    return iofunc_close_ocb_default(ctp, reserved, ocb);
}

// Escapes text for a JSON string value. Returns 0, or -1 if it doesn't fit.
static int json_str(char *out, size_t cap, const char *in, size_t n) {
    size_t o = 0;
    for (size_t i = 0; i < n; i++) {
        unsigned char c = (unsigned char)in[i];
        const char *esc = c == '"' ? "\\\"" : c == '\\' ? "\\\\" : c == '\n' ? "\\n" : NULL;
        if (!esc && c < 0x20) continue; // other control characters mean nothing on a phone screen
        size_t k = esc ? strlen(esc) : 1;
        if (o + k >= cap) return -1;
        if (esc) memcpy(out + o, esc, k);
        else out[o] = (char)c;
        o += k;
    }
    out[o] = 0;
    return 0;
}

// Asks the kernel whether the writer has "byod/write" (root does unless someone took it away; anyone else only if
// granted). Checked on the write itself, when the ability is needed, as QNX's docs advise.
static int may_write(resmgr_context_t *ctp) {
    struct _client_able able = {.ability = (unsigned)write_ability, .range_lo = 0, .range_hi = INT64_MAX};
    struct _client_info *info = NULL;
    if (write_ability < 0 || iofunc_client_info_able(ctp, 0, &info, 0, &able, 1) != EOK || !info) return 0;
    int ok = !(info->flags & _NTO_CI_UNABLE);
    iofunc_client_info_ext_free(&info);
    return ok;
}

static int io_write(resmgr_context_t *ctp, io_write_t *msg, iofunc_ocb_t *ocb) {
    int sts = iofunc_write_verify(ctp, msg, ocb, NULL);
    if (sts != EOK) return sts;
    if ((msg->i.xtype & _IO_XTYPE_MASK) != _IO_XTYPE_NONE) return ENOSYS;
    if (!may_write(ctp)) return EPERM;
    struct file *f = (struct file *)ocb->attr;
    size_t n = _IO_WRITE_GET_NBYTES(msg);
    char data[8 * 33 + 1]; // the screen holds 8 lines of 32 characters
    if (n >= sizeof data) return EFBIG;
    if (resmgr_msgget(ctp, data, n, sizeof msg->i) == -1) return errno;
    data[n] = 0;
    if ((sts = to_phone(f->phone, f->kind, data)) != EOK) return sts;
    _IO_SET_WRITE_NBYTES(ctp, n);
    return EOK;
}

// A write to a phone's buzz, screen, torch or sound file, sent on to the phone. The playground's asks come here
// too, so its "buzz it" does exactly what `echo 300 > /dev/phone/1/buzz` does.
static int to_phone(struct phone *p, enum kind kind, char *data) {
    if (!fresh(p)) return EHOSTDOWN; // a locked or silent phone fails like one that left, so a writer learns it
    char out[1024];
    if (kind == BUZZ) {
        long ms = strtol(data, NULL, 10);
        if (ms < 1 || ms > 2000) return EINVAL;
        snprintf(out, sizeof out, "{\"t\":\"buzz\",\"phone\":\"%d\",\"ms\":%ld}", p->id, ms);
    } else if (kind == SCREEN) {
        char text[1024 - 64];
        size_t n = strlen(data);
        if (n && data[n - 1] == '\n') data[--n] = 0; // echo adds one
        if (json_str(text, sizeof text, data, n)) return EFBIG;
        snprintf(out, sizeof out, "{\"t\":\"screen\",\"phone\":\"%d\",\"text\":\"%s\"}", p->id, text);
    } else if (kind == TORCH) {
        if ((data[0] != '0' && data[0] != '1') || (data[1] && data[1] != '\n')) return EINVAL;
        p->torch = data[0] == '1';
        snprintf(out, sizeof out, "{\"t\":\"torch\",\"phone\":\"%d\",\"on\":%s}", p->id, p->torch ? "true" : "false");
    } else if (kind == SOUND) {
        char *end;
        long hz = strtol(data, &end, 10), ms = strtol(end, NULL, 10);
        if (hz < 20 || hz > 20000 || ms < 1 || ms > 2000) return EINVAL;
        snprintf(out, sizeof out, "{\"t\":\"sound\",\"phone\":\"%d\",\"hz\":%ld,\"ms\":%ld}", p->id, hz, ms);
    } else {
        return EBADF;
    }
    return ws_send(&ws, out) ? EIO : EOK;
}

int main(int argc, char **argv) {
    const char *ca = getenv("BYOD_CA") ? getenv("BYOD_CA") : "/data/byod/ca.pem";
    int opt, open = 0, prio = 20;
    while ((opt = getopt(argc, argv, "pk:t:P:c:")) != -1) {
        if (opt == 'p') open = 1;
        else if (opt == 'k') keep = optarg;
        else if (opt == 't') timeout_ms = (unsigned)atoi(optarg);
        else if (opt == 'P') prio = atoi(optarg);
        else if (opt == 'c') ca = optarg;
        else return 2;
    }
    if (optind >= argc) {
        fprintf(stderr, "usage: byodd [-p] [-k file] [-t ms] [-P priority] [-c ca.pem] ws://host:port | wss://host\n");
        return 2;
    }
    char url[512];
    int n = snprintf(url, sizeof url, "%s/ws?role=board%s", argv[optind], open ? "&public=1" : "");
    char was[8], key[24]; // the code and key a byodd before this one kept
    FILE *f = keep ? fopen(keep, "r") : NULL;
    if (f && fscanf(f, "%7s %23s", was, key) == 2) snprintf(url + n, sizeof url - n, "&want=%s&key=%s", was, key);
    if (f) fclose(f);
    struct sched_param sp = {.sched_priority = prio};
    if ((errno = pthread_setschedparam(pthread_self(), SCHED_RR, &sp))) perror("byodd: priority");
    // Root has the ability by default; other users only when granted. Made once per boot: a restarted byodd gets
    // the same number back.
    if ((write_ability = procmgr_ability_create("byod/write", PROCMGR_ADN_ROOT)) < 0)
        fprintf(stderr, "byodd: can't create byod/write: %s\n", strerror(-write_ability));
    if (ws_open(&ws, url, ca)) return 1;
    fcntl(ws.fd, F_SETFD, FD_CLOEXEC); // the programs byodd runs never hold the relay's socket
    atexit(stop_all);                  // byodd quitting stops what it started
    heard_ms = now_ms();

    if (!(dpp = dispatch_create())) { perror("byodd: dispatch_create"); return 1; }
    iofunc_func_init(_RESMGR_CONNECT_NFUNCS, &connect_funcs, _RESMGR_IO_NFUNCS, &io_funcs);
    io_funcs.read = io_read;
    io_funcs.write = io_write;
    io_funcs.notify = io_notify;
    io_funcs.close_ocb = io_close_ocb;
    attach(&pair_file, PAIR, NULL, "/dev/phone/pair", 0444);
    if (select_attach(dpp, NULL, ws.fd, SELECT_FLAG_READ | SELECT_FLAG_REARM, on_relay, NULL) == -1) {
        perror("byodd: select_attach");
        return 1;
    }
    // The phones' dropout check and the link check: a repeating timer whose pulse arrives in this loop like any
    // other message.
    struct sigevent ev;
    timer_t tick;
    int code = pulse_attach(dpp, MSG_FLAG_ALLOC_PULSE, 0, on_tick, NULL), coid = message_connect(dpp, MSG_FLAG_SIDE_CHANNEL);
    SIGEV_PULSE_INIT(&ev, coid, prio, code, 0); // the pulse carries the loop's priority, whoever ran last
    struct itimerspec every = {{0, CHECK_MS * 1000000L}, {0, CHECK_MS * 1000000L}};
    if (code == -1 || coid == -1 || timer_create(CLOCK_MONOTONIC, &ev, &tick) || timer_settime(tick, 0, &every, NULL)) {
        perror("byodd: the link check's timer");
        return 1;
    }
    dispatch_context_t *ctp = dispatch_context_alloc(dpp);
    for (;;) {
        if (!(ctp = dispatch_block(ctp))) { perror("byodd: dispatch_block"); return 1; }
        dispatch_handler(ctp);
    }
}
