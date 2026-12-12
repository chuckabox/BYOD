// Hardware 101, step 3: a tilt alarm. Tip the phone past 30 degrees any way and it buzzes and says so on its screen;
// level it again and the screen says level. Writes the screen only when that changes.
//   tilt_alarm [phone] [degrees]
// The same in the shell (forward and back only):
//   while true; do set -- $(cat /dev/phone/1/tilt); [ "${1%.*}" -gt 30 ] && echo 300 > /dev/phone/1/buzz; sleep 0.2; done
#include "../byod.h"
#include <math.h>
#include <stdlib.h>

int main(int argc, char **argv) {
    setvbuf(stdout, NULL, _IOLBF, 0); // a line at a time, even into a log or a pipe
    int phone = argc > 1 ? atoi(argv[1]) : 1, alarmed = -1;
    double limit = argc > 2 ? atof(argv[2]) : 30; // a calibration knob: how far counts as tipped
    for (;;) {
        double beta, gamma;
        if (byod_tilt(phone, &beta, &gamma)) {
            if (errno != EHOSTDOWN) { perror("tilt_alarm"); return 1; }
            printf("phone %d is gone, waiting for it\n", phone);
            if (byod_wait(phone)) { perror("tilt_alarm"); return 1; }
            alarmed = -1;
            continue;
        }
        int tipped = fabs(beta) > limit || fabs(gamma) > limit;
        if (tipped) byod_buzz(phone, 300);
        if (tipped != alarmed) {
            char text[64];
            snprintf(text, sizeof text, tipped ? "tilted! %.0f %.0f" : "level", beta, gamma);
            printf("%s\n", text);
            byod_screen(phone, text);
            alarmed = tipped;
        }
        usleep(tipped ? 400 * 1000 : 200 * 1000);
    }
}
