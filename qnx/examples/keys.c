// keys: a to d play four notes, like piano keys. Each new press plays its note on the phone's own speaker, so QNX
// reads a button and answers with a sound. The playground runs it from "a to d play notes".
//   keys [phone]
// The same in the shell (a only, as a loop):
//   while true; do case $(cat /dev/phone/1/buttons) in *a*) echo 262 200 > /dev/phone/1/sound;; esac; sleep 0.05; done
#include "../byod.h"
#include <stdlib.h>

int main(int argc, char **argv) {
    setvbuf(stdout, NULL, _IOLBF, 0); // a line at a time, even into a log or a pipe
    int phone = argc > 1 ? atoi(argv[1]) : 1, was = 0;
    static const int notes[4] = {262, 330, 392, 523}; // C4, E4, G4, C5: any order of them sounds right
    for (;;) {
        int down = byod_buttons(phone);
        if (down < 0) {
            if (errno != EHOSTDOWN) { perror("keys"); return 1; }
            printf("phone %d is gone, waiting for it\n", phone);
            if (byod_wait(phone)) { perror("keys"); return 1; }
            was = 0;
            continue;
        }
        for (int i = 0; i < 4; i++) {
            if (!(down & ~was & (1 << i))) continue; // only a new press, not a key held down
            printf("%c: %d Hz\n", 'a' + i, notes[i]);
            byod_sound(phone, notes[i], 250);
        }
        was = down;
        usleep(50 * 1000); // fast enough that a note follows the tap
    }
}
