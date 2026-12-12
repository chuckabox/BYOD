// theremin: tip the phone and it plays a tune, low notes lying back, high notes tipped forward. QNX reads the tilt
// and picks a note from one scale (A minor pentatonic, so any order sounds fine), about two a second, each held
// until the next. The playground runs it from "slide whistle".
//   theremin [phone]
// The same in the shell (a slide, not a scale):
//   while true; do set -- $(cat /dev/phone/1/tilt); echo $(( 300 + ${1%.*} * 4 )) 530 > /dev/phone/1/sound; sleep 0.55; done
#include "../byod.h"
#include <math.h>
#include <stdlib.h>

static const int STEPS[] = {0, 3, 5, 7, 10, 12, 15, 17, 19, 22, 24}; // semitones above A3: two octaves of the scale
#define NOTES (int)(sizeof STEPS / sizeof STEPS[0])
#define GAP_MS 550 // a calibration knob: how fast the tune goes (faster felt like an alarm)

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
        double t = fmin(fmax(beta, -30), 120);       // a phone in a hand lives between lying back and tipped up
        int note = (int)((t + 30) / 150 * (NOTES - 1) + 0.5);
        int hz = (int)(220 * pow(2, STEPS[note] / 12.0)); // A3 (220 Hz) to A5 (880 Hz)
        printf("%.0f degrees: note %d, %d Hz\n", beta, note + 1, hz);
        byod_sound(phone, hz, GAP_MS - 20); // a short breath between notes, so each one is heard
        usleep(GAP_MS * 1000);
    }
}
