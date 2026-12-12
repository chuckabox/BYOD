// watch: keeps an eye on several phones at once, the QNX way. It asks byodd, with ionotify(), to send a pulse
// when a phone's status changes, then sleeps in MsgReceivePulse() until one arrives: no polling, no threads.
// Lock one phone and it says so within byodd's -t ms (1.5 s by default); the others carry on, and when the phone
// is back it says that too. Phones that haven't joined yet are skipped.
//
//   watch [phone ...]     (default: 1 2)
#include <errno.h>
#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>
#include <sys/iomgr.h>
#include <sys/neutrino.h>

#define MAX 32

static double now_s(void) {
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return t.tv_sec + t.tv_nsec / 1e9;
}

int main(int argc, char **argv) {
    int phone[MAX], fd[MAX], n = 0;
    struct sigevent ev[MAX];
    char seen[MAX][8] = {{0}};
    setvbuf(stdout, NULL, _IOLBF, 0); // a line at a time, even into a log
    int chid = ChannelCreate(_NTO_CHF_PRIVATE), coid = ConnectAttach(0, 0, chid, _NTO_SIDE_CHANNEL, 0);
    if (chid == -1 || coid == -1) { perror("watch: channel"); return 1; }

    for (int i = 1; i < argc || (argc == 1 && i <= 2); i++) {
        int p = argc == 1 ? i : atoi(argv[i]);
        char path[64];
        snprintf(path, sizeof path, "/dev/phone/%d/status", p);
        if (n == MAX || (fd[n] = open(path, O_RDONLY)) == -1) { printf("phone %d hasn't joined, skipped\n", p); continue; }
        phone[n] = p;
        // A pulse whose code says which phone. Registered with byodd's connection, as QNX 8 asks; updateable,
        // because ionotify() puts the conditions that fired in its value.
        SIGEV_PULSE_INIT(&ev[n], coid, SIGEV_PULSE_PRIO_INHERIT, _PULSE_CODE_MINAVAIL + n, 0);
        SIGEV_MAKE_UPDATEABLE(&ev[n]);
        if (MsgRegisterEvent(&ev[n], fd[n]) == -1) { perror("watch: MsgRegisterEvent"); return 1; }
        n++;
    }
    if (!n) return 1;

    double since = now_s();
    for (int ready = -1;;) {
        // Read each phone that has news (all of them the first time round), then ask for a pulse on its next change.
        for (int i = 0; i < n; i++) {
            if (ready != -1 && ready != i) continue;
            for (;;) {
                char line[16] = {0};
                if (lseek(fd[i], 0, SEEK_SET) == -1 || read(fd[i], line, sizeof line - 1) < 0) { perror("watch: read"); return 1; }
                line[strcspn(line, "\n")] = 0;
                if (strcmp(line, seen[i])) {
                    printf("%6.1f s  phone %d is %s\n", now_s() - since, phone[i], line);
                    snprintf(seen[i], sizeof seen[i], "%s", line);
                }
                // POLLARM: if something changed since that read, say so now (loop and read again), else arm.
                int met = ionotify(fd[i], _NOTIFY_ACTION_POLLARM, _NOTIFY_COND_INPUT, &ev[i]);
                if (met == -1) { perror("watch: ionotify"); return 1; }
                if (!(met & _NOTIFY_COND_INPUT)) break;
            }
        }
        struct _pulse pulse;
        if (MsgReceivePulse(chid, &pulse, sizeof pulse, NULL) == -1) { perror("watch: MsgReceivePulse"); return 1; }
        ready = pulse.code - _PULSE_CODE_MINAVAIL;
        if (ready < 0 || ready >= n) ready = -1;
    }
}
