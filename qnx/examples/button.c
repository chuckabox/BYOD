// Hardware 101, step 2: read a button. Tap a to d on the phone and QNX counts each press, then shows the count on
// the phone's own screen. Checks five times a second; a tap between checks still counts (byodd keeps it for this program's next read).
//   button [phone]
// The same in the shell (prints "a down" or "none down"):
//   while true; do cat /dev/phone/1/buttons; sleep 0.2; done
#include "../byod.h"
#include <stdlib.h>

int main(int argc, char **argv) {
    setvbuf(stdout, NULL, _IOLBF, 0); // a line at a time, even into a log or a pipe
    int phone = argc > 1 ? atoi(argv[1]) : 1, was = 0, count[4] = {0};
    for (;;) {
        int down = byod_buttons(phone);
        if (down < 0) {
            if (errno != EHOSTDOWN) { perror("button"); return 1; }
            printf("phone %d is gone, waiting for it\n", phone);
            if (byod_wait(phone)) { perror("button"); return 1; }
            was = 0;
            continue;
        }
        for (int i = 0; i < 4; i++) {
            if (!(down & ~was & (1 << i))) continue; // only a new press, not a key held down
            count[i]++;
            char text[64];
            snprintf(text, sizeof text, "%c pressed %d time%s", 'a' + i, count[i], count[i] == 1 ? "" : "s");
            printf("%s\n", text);
            byod_screen(phone, text);
        }
        was = down;
        usleep(200 * 1000);
    }
}
