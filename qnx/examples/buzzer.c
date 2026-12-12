// Hardware 101, step 4: a buzzer. Plays a scale up and back down on the phone's speaker, the way a first board plays
// notes on a piezo buzzer, then gives one short vibration to say it's done.
//   buzzer [phone]
// The same in the shell:
//   for hz in 262 294 330 349 392 440 494 523; do echo $hz 250 > /dev/phone/1/sound; sleep 0.3; done
#include "../byod.h"
#include <stdlib.h>

int main(int argc, char **argv) {
    setvbuf(stdout, NULL, _IOLBF, 0); // a line at a time, even into a log or a pipe
    int phone = argc > 1 ? atoi(argv[1]) : 1;
    static const int notes[] = {262, 294, 330, 349, 392, 440, 494, 523, 494, 440, 392, 349, 330, 294, 262}; // C4 to C5 and back
    if (byod_wait(phone)) { perror("buzzer"); return 1; }
    for (size_t i = 0; i < sizeof notes / sizeof notes[0]; i++) {
        if (byod_sound(phone, notes[i], 250)) { perror("buzzer: sound"); return 1; }
        printf("%d Hz\n", notes[i]);
        usleep(300 * 1000);
    }
    byod_buzz(phone, 150);
    return 0;
}
