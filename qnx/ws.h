// A small blocking WebSocket client (RFC 6455) for QNX: ws:// over a plain socket, wss:// over OpenSSL 3.
// Text frames only, which is all the relay sends (JSON, at most 4 KB).
#pragma once
#include <stddef.h>
#include <openssl/ssl.h>

typedef struct {
    int fd;
    SSL *ssl; // NULL for ws://
    SSL_CTX *ctx;
} ws_t;

// url: ws://host[:port]/path or wss://... ; cafile: PEM bundle to verify wss with (ignored for ws://).
// Returns 0, or -1 with a message on stderr.
int ws_open(ws_t *ws, const char *url, const char *cafile);
int ws_send(ws_t *ws, const char *text);
// Reads one frame. A text message returns its length (buf is NUL-terminated). Any other frame returns 0: a ping
// is answered first, so a caller in an event loop is never stuck waiting here for the next real message.
// Returns -1 when the connection closed or failed.
int ws_recv(ws_t *ws, char *buf, size_t cap);
void ws_close(ws_t *ws);
