// theremin: tip the phone and its speaker's pitch follows, low lying back, high tipped forward. QNX reads the tilt
// and answers with a tone, eight times a second. The playground runs it from "tilt to play a tone".
//   theremin [phone]
// The same in the shell:
//   while true; do set -- $(cat /dev/phone/1/tilt); echo $(( 400 + ${1%.*} * 5 )) 150 > /dev/phone/1/sound; sleep 0.12; done
#include "../byod.h"
#include <math.h>
#include <stdlib.h>

int main(int argc, char **argv) {
    setvbuf(stdout, NULL, _IOLBF, 0); // a line at a time, even into a log or a pipe
    int phone = argc > 1 ? atoi(argv[1]) : 1;
    for (;;) {
        double beta, gamma;
        if (byod_tilt(phone, &beta, &gamma)) {
            if (errno != EHOSTDOWN) { perror("theremin"); return 1; }
            printf("phone %d is gone, waiting for it\n", phone);
            if (byod_wait(phone)) { perror("theremin"); return 1; }
            continue;
        }
        double t = fmin(fmax(beta, -30), 120);               // a phone in a hand lives between lying back and tipped up
        int hz = (int)(220 * pow(2, (t + 30) / 150 * 2.5)); // 220 Hz to about 1240 Hz, even steps to the ear
        printf("%.0f degrees: %d Hz\n", beta, hz);
        byod_sound(phone, hz, 150); // a little longer than the gap, so the notes run together
        usleep(120 * 1000);
    }
}
