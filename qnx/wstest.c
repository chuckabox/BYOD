// PLAN piece 3: proves QNX reaches the relay. Connects, sends one message if given, prints what comes back.
// Joined as a board, it writes "hello from QNX" on each phone that joins.
//   wstest ws://192.168.56.1:3000/ws?role=board
//   wstest wss://echo.websocket.org/ "hello"
#include "ws.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

int main(int argc, char **argv) {
    if (argc < 2) { fprintf(stderr, "usage: wstest <ws-url> [message]\n"); return 2; }
    const char *ca = getenv("BYOD_CA") ? getenv("BYOD_CA") : "/data/byod/ca.pem";
    ws_t ws;
    if (ws_open(&ws, argv[1], ca)) return 1;
    printf("connected to %s\n", argv[1]);
    if (argc > 2 && ws_send(&ws, argv[2]) == 0) printf("sent: %s\n", argv[2]);
    alarm(30); // a test, not a daemon
    char buf[4096];
    int n;
    while ((n = ws_recv(&ws, buf, sizeof buf)) >= 0) {
        if (!n) continue; // a ping
        printf("got: %s\n", buf);
        fflush(stdout);
        char phone[16], out[128];
        const char *j = strstr(buf, "\"t\":\"joined\"");
        if (j && sscanf(strstr(buf, "\"phone\":\"") ? strstr(buf, "\"phone\":\"") : "", "\"phone\":\"%15[^\"]", phone) == 1) {
            snprintf(out, sizeof out, "{\"t\":\"screen\",\"phone\":\"%s\",\"text\":\"hello from QNX\"}", phone);
            if (ws_send(&ws, out) == 0) printf("sent: %s\n", out);
        }
    }
    printf("closed\n");
    ws_close(&ws);
    return 0;
}
