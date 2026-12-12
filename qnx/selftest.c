// A self-check of byodd on a real QNX, against a scripted phone (scripts/selftest-phone.mjs on the PC, which joins
// the same board, taps a twice, then goes quiet without leaving). Run it as root as soon as the phone has joined:
//   selftest [phone]
// Checks: the phone reads live; tilt reads two numbers; select() wakes on a new sample; a tap shows on buttons; a
// write from user 100 is refused and allowed once granted byod/write; and once the phone goes quiet, its files say
// "Host is down" within byodd's timeout (1.5 s) and one check (100 ms). Prints ok or FAIL per check; exits 1 on any FAIL.
#include "byod.h"
#include <stdlib.h>
#include <stdint.h>
#include <time.h>
#include <sys/select.h>

static int fails;
static void check(int ok, const char *what) {
    printf("%s  %s\n", ok ? "ok  " : "FAIL", what);
    if (!ok) fails++;
}

static uint64_t now_ms(void) {
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return (uint64_t)t.tv_sec * 1000 + (uint64_t)t.tv_nsec / 1000000;
}

int main(int argc, char **argv) {
    setvbuf(stdout, NULL, _IOLBF, 0);
    int phone = argc > 1 ? atoi(argv[1]) : 1;
    char path[64], line[64], what[160];

    uint64_t t0 = now_ms();
    while (byod_live(phone) != 1 && now_ms() - t0 < 30000) usleep(100 * 1000);
    snprintf(what, sizeof what, "phone %d reads live", phone);
    check(byod_live(phone) == 1, what);
    byod_buttons(phone); // this program is now a reader of buttons, so the taps to come count for it

    double beta, gamma;
    check(byod_tilt(phone, &beta, &gamma) == 0, "tilt reads two numbers");

    snprintf(path, sizeof path, "/dev/phone/%d/tilt", phone);
    int fd = open(path, O_RDONLY);
    read(fd, line, sizeof line); // this open has now read the latest sample
    fd_set r;
    FD_ZERO(&r);
    FD_SET(fd, &r);
    struct timeval wait = {2, 0};
    t0 = now_ms();
    int woke = select(fd + 1, &r, NULL, NULL, &wait) == 1;
    snprintf(what, sizeof what, "select() woke on a new tilt sample (after %u ms)", (unsigned)(now_ms() - t0));
    check(woke, woke ? what : "select() woke on a new tilt sample");
    close(fd);

    snprintf(what, sizeof what, "on -u 100 sh -c 'echo 1 > /dev/phone/%d/torch' 2>/dev/null", phone);
    check(system(what) != 0, "a write from user 100 is refused");
    snprintf(what, sizeof what, "on -u 100 -A nonroot,allow,able=byod/write sh -c 'echo 0 > /dev/phone/%d/torch'", phone);
    check(system(what) == 0, "the same write is allowed once granted byod/write");

    int tapped = 0;
    for (t0 = now_ms(); !tapped && now_ms() - t0 < 8000; usleep(200 * 1000)) {
        int down = byod_buttons(phone);
        tapped = down > 0 && (down & BYOD_A);
    }
    check(tapped, "a tap on a shows on buttons");

    // Waits for the phone to go quiet: the moment of its last new sample, then the moment its files say gone.
    char last[64] = "", now[64];
    uint64_t last_new = now_ms(), gone = 0;
    for (t0 = now_ms(); now_ms() - t0 < 20000; usleep(10 * 1000)) {
        if (byod_read(phone, "tilt", now, sizeof now)) {
            if (errno == EHOSTDOWN) gone = now_ms();
            break;
        }
        if (strcmp(now, last)) strcpy(last, now), last_new = now_ms();
    }
    snprintf(what, sizeof what, "a quiet phone reads \"Host is down\" %u ms after its last sample (limit 1600)",
             (unsigned)(gone - last_new));
    check(gone && gone - last_new <= 1600, gone ? what : "a quiet phone reads \"Host is down\"");
    check(byod_live(phone) == 0, "and its status says gone");

    printf("%s\n", fails ? "selftest: FAILED" : "selftest: all passed");
    return fails != 0;
}
