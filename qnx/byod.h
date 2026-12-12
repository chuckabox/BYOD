// byod.h: your phone's parts from a C program on QNX, through the files byodd serves under /dev/phone/<n>/.
// Header only: #include "byod.h", nothing to link. Each call opens one file, reads or writes one line, and closes
// it, so a program can do exactly what the shell does with cat and echo.
//
// Every call returns -1 on failure with errno set. A phone that locked, lost signal or left fails with EHOSTDOWN:
// its last numbers are never handed back as if they were fresh (BYOD's honesty rule). byod_wait() sleeps until it's
// back: byodd wakes it (select() on the phone's status file), so it never polls.
//
//   int byod_live(int phone);                                       1 live, 0 gone
//   int byod_wait(int phone);                                       returns once the phone is live (it must have joined once)
//   int byod_tilt(int phone, double *beta, double *gamma);          degrees: tip forward and back, side to side
//   int byod_motion(int phone, double *ax, double *ay, double *az); m/s^2, gravity included
//   int byod_buttons(int phone);                                    bit 0 is a ... bit 3 is d (BYOD_A to BYOD_D)
//   int byod_torch(int phone, int on);
//   int byod_buzz(int phone, int ms);                               1 to 2000
//   int byod_sound(int phone, int hz, int ms);                      20 to 20000 Hz, 1 to 2000 ms
//   int byod_screen(int phone, const char *text);                   up to 8 lines of 32 characters
#ifndef BYOD_H
#define BYOD_H

#include <errno.h>
#include <fcntl.h>
#include <stdio.h>
#include <string.h>
#include <unistd.h>
#include <sys/select.h>

enum { BYOD_A = 1, BYOD_B = 2, BYOD_C = 4, BYOD_D = 8 };

// Reads /dev/phone/<phone>/<file> into line. Returns 0, or -1 with errno set.
static inline int byod_read(int phone, const char *file, char *line, size_t cap) {
    char path[64];
    snprintf(path, sizeof path, "/dev/phone/%d/%s", phone, file);
    int fd = open(path, O_RDONLY);
    if (fd == -1) return -1;
    ssize_t n = read(fd, line, cap - 1);
    int err = errno;
    close(fd);
    if (n < 0) { errno = err; return -1; }
    line[n] = 0;
    return 0;
}

// Writes text to /dev/phone/<phone>/<file>. Returns 0, or -1 with errno set.
static inline int byod_write(int phone, const char *file, const char *text) {
    char path[64];
    snprintf(path, sizeof path, "/dev/phone/%d/%s", phone, file);
    int fd = open(path, O_WRONLY);
    if (fd == -1) return -1;
    size_t len = strlen(text);
    ssize_t n = write(fd, text, len);
    int err = errno;
    close(fd);
    if (n != (ssize_t)len) { errno = n < 0 ? err : EIO; return -1; }
    return 0;
}

static inline int byod_live(int phone) {
    char line[16];
    if (byod_read(phone, "status", line, sizeof line)) return -1;
    return strncmp(line, "live", 4) == 0;
}

// Reads status, and while it says gone, sleeps in select() until byodd says it changed. Returns 0 once live.
static inline int byod_wait(int phone) {
    char path[64], line[16];
    snprintf(path, sizeof path, "/dev/phone/%d/status", phone);
    int fd = open(path, O_RDONLY);
    if (fd == -1) return -1;
    for (;;) {
        ssize_t n = lseek(fd, 0, SEEK_SET) == -1 ? -1 : read(fd, line, sizeof line - 1);
        if (n < 0) break;
        line[n] = 0;
        if (!strncmp(line, "live", 4)) { close(fd); return 0; }
        fd_set ready;
        FD_ZERO(&ready);
        FD_SET(fd, &ready);
        if (select(fd + 1, &ready, NULL, NULL, NULL) == -1) break;
    }
    int err = errno;
    close(fd);
    errno = err;
    return -1;
}

static inline int byod_tilt(int phone, double *beta, double *gamma) {
    char line[64];
    if (byod_read(phone, "tilt", line, sizeof line)) return -1;
    if (sscanf(line, "%lf %lf", beta, gamma) != 2) { errno = EIO; return -1; }
    return 0;
}

static inline int byod_motion(int phone, double *ax, double *ay, double *az) {
    char line[64];
    if (byod_read(phone, "motion", line, sizeof line)) return -1;
    if (sscanf(line, "%lf %lf %lf", ax, ay, az) != 3) { errno = EIO; return -1; }
    return 0;
}

// The file says "a c down" or "none down"; a tap since this program's last read counts as down once.
static inline int byod_buttons(int phone) {
    char line[64];
    if (byod_read(phone, "buttons", line, sizeof line)) return -1;
    int down = 0;
    for (char *w = strtok(line, " \n"); w; w = strtok(NULL, " \n"))
        if (w[1] == 0 && w[0] >= 'a' && w[0] <= 'd') down |= 1 << (w[0] - 'a');
    return down;
}

static inline int byod_torch(int phone, int on) { return byod_write(phone, "torch", on ? "1" : "0"); }

static inline int byod_buzz(int phone, int ms) {
    char text[16];
    snprintf(text, sizeof text, "%d", ms);
    return byod_write(phone, "buzz", text);
}

static inline int byod_sound(int phone, int hz, int ms) {
    char text[32];
    snprintf(text, sizeof text, "%d %d", hz, ms);
    return byod_write(phone, "sound", text);
}

static inline int byod_screen(int phone, const char *text) { return byod_write(phone, "screen", text); }

#endif
