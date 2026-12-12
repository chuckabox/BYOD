// answer: ask the phone a yes or no question, shake it, and QNX writes an answer on its screen with a buzz. A shake is
// the phone's acceleration far from gravity's 9.8 m/s^2, or the phone whipping round fast (which the playground's
// demo phone does when you flick it). The playground runs it from "shake for an answer".
//   answer [phone]
#include "../byod.h"
#include <math.h>
#include <stdlib.h>
#include <time.h>
#include <unistd.h>

static const char *const ANSWERS[] = {
    "yes", "no", "maybe", "definitely", "not a chance", "ask again", "QNX says yes", "QNX says no",
    "too soon to tell", "yes, at top priority", "no, and that's final", "try again after a reboot",
};
#define COUNT (int)(sizeof ANSWERS / sizeof ANSWERS[0])
#define SHAKE_MS2 7.0   // a calibration knob: how far from gravity counts as a shake
#define WHIP_DEG 25.0   // the other knob: how far the tilt moves in one 40 ms look
#define LOOK_MS 40

int main(int argc, char **argv) {
    setvbuf(stdout, NULL, _IOLBF, 0); // a line at a time, even into a log or a pipe
    int phone = argc > 1 ? atoi(argv[1]) : 1, ready = 0, last = -1;
    double was_b = 0, was_g = 0;
    srand((unsigned)time(NULL) ^ (unsigned)getpid());
    for (;;) {
        double ax, ay, az, b, g;
        if (byod_motion(phone, &ax, &ay, &az) || byod_tilt(phone, &b, &g)) {
            if (errno != EHOSTDOWN) { perror("answer"); return 1; }
            printf("phone %d is gone, waiting for it\n", phone);
            if (byod_wait(phone)) { perror("answer"); return 1; }
            usleep(200 * 1000); // live but nothing sent yet (a phone with no motion sensor): look again shortly
            ready = 0;
            continue;
        }
        if (!ready) { // a fresh start: ask for a question, and take this look as the still phone to compare with
            byod_screen(phone, "ask a yes or no question\nthen shake me");
            ready = 1, was_b = b, was_g = g;
            continue;
        }
        double jolt = fabs(sqrt(ax * ax + ay * ay + az * az) - 9.81);
        double whip = fmax(fabs(remainder(b - was_b, 360)), fabs(remainder(g - was_g, 360))); // the short way round
        was_b = b, was_g = g;
        if (jolt > SHAKE_MS2 || whip > WHIP_DEG) {
            int i;
            do i = rand() % COUNT; while (i == last); // never the same answer twice in a row
            last = i;
            printf("shaken: %s\n", ANSWERS[i]);
            byod_buzz(phone, 200);
            byod_screen(phone, ANSWERS[i]);
            sleep(2); // let the answer be read before the next shake counts
            byod_tilt(phone, &was_b, &was_g);
            continue;
        }
        usleep(LOOK_MS * 1000);
    }
}
