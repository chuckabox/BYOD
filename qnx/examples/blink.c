// Hardware 101, step 1: blink an LED. The phone's torch is the LED: on for half a second, off for half a second.
//   blink [phone]          (phone: its number under /dev/phone, 1 if left out)
// The same in the shell:
//   while true; do echo 1 > /dev/phone/1/torch; sleep 0.5; echo 0 > /dev/phone/1/torch; sleep 0.5; done
#include "../byod.h"
#include <signal.h>
#include <stdlib.h>

static volatile sig_atomic_t stop;
static void on_stop(int sig) { stop = 1; }

int main(int argc, char **argv) {
    setvbuf(stdout, NULL, _IOLBF, 0); // a line at a time, even into a log or a pipe
    int phone = argc > 1 ? atoi(argv[1]) : 1;
    signal(SIGINT, on_stop); // Ctrl-C (or slay) leaves the torch off, not stuck on
    signal(SIGTERM, on_stop);
    for (int on = 1; !stop; on = !on) {
        if (byod_torch(phone, on)) {
            if (errno != EHOSTDOWN) { perror("blink: torch"); return 1; }
            printf("phone %d is gone, waiting for it\n", phone);
            if (byod_wait(phone)) { perror("blink"); return 1; }
            printf("phone %d is back\n", phone);
            continue;
        }
        usleep(500 * 1000);
    }
    byod_torch(phone, 0);
    return 0;
}
