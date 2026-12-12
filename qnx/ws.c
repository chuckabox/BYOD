#include "ws.h"
#include <netdb.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>
#include <sys/socket.h>
#include <unistd.h>
#include <openssl/err.h>
#include <openssl/evp.h>
#include <openssl/rand.h>
#include <openssl/x509v3.h>

static int io_write(ws_t *ws, const void *p, size_t n) {
    const char *c = p;
    while (n > 0) {
        int k = ws->ssl ? SSL_write(ws->ssl, c, (int)n) : (int)send(ws->fd, c, n, 0);
        if (k <= 0) return -1;
        c += k;
        n -= (size_t)k;
    }
    return 0;
}

static int io_read(ws_t *ws, void *p, size_t n) {
    char *c = p;
    while (n > 0) {
        int k = ws->ssl ? SSL_read(ws->ssl, c, (int)n) : (int)recv(ws->fd, c, n, 0);
        if (k <= 0) return -1;
        c += k;
        n -= (size_t)k;
    }
    return 0;
}

static int send_frame(ws_t *ws, int op, const void *data, size_t n) {
    unsigned char h[14], mask[4];
    size_t hl = 2;
    h[0] = 0x80 | (unsigned char)op; // FIN
    if (n < 126) h[1] = 0x80 | (unsigned char)n; // clients always mask
    else if (n < 65536) { h[1] = 0x80 | 126; h[2] = (unsigned char)(n >> 8); h[3] = (unsigned char)n; hl = 4; }
    else return -1; // the relay caps messages at 4 KB
    if (RAND_bytes(mask, 4) != 1) return -1;
    memcpy(h + hl, mask, 4);
    hl += 4;
    unsigned char *m = malloc(n ? n : 1);
    if (!m) return -1;
    for (size_t i = 0; i < n; i++) m[i] = ((const unsigned char *)data)[i] ^ mask[i & 3];
    int r = io_write(ws, h, hl) || io_write(ws, m, n) ? -1 : 0;
    free(m);
    return r;
}

int ws_send(ws_t *ws, const char *text) { return send_frame(ws, 1, text, strlen(text)); }

int ws_recv(ws_t *ws, char *buf, size_t cap) {
    {
        unsigned char h[2];
        if (io_read(ws, h, 2)) return -1;
        int op = h[0] & 0x0f;
        uint64_t n = h[1] & 0x7f;
        if (n == 126) { unsigned char e[2]; if (io_read(ws, e, 2)) return -1; n = (uint64_t)e[0] << 8 | e[1]; }
        else if (n == 127) { unsigned char e[8]; if (io_read(ws, e, 8)) return -1; n = 0; for (int i = 0; i < 8; i++) n = n << 8 | e[i]; }
        if (h[1] & 0x80 || n >= cap) return -1; // servers never mask; anything bigger than buf is not ours
        if (io_read(ws, buf, (size_t)n)) return -1;
        buf[n] = 0;
        if (op == 1) return (int)n;           // text
        if (op == 9) return send_frame(ws, 10, buf, (size_t)n) ? -1 : 0; // ping -> pong
        if (op == 8) return -1;               // close
        return 0;                             // pong, binary, continuation: the relay doesn't use them
    }
}

static int dial(const char *host, const char *port) {
    struct addrinfo hints = {.ai_socktype = SOCK_STREAM}, *res, *a;
    int e = getaddrinfo(host, port, &hints, &res);
    if (e) { fprintf(stderr, "ws: %s: %s\n", host, gai_strerror(e)); return -1; }
    int fd = -1;
    for (a = res; a; a = a->ai_next) {
        fd = socket(a->ai_family, a->ai_socktype, a->ai_protocol);
        if (fd >= 0 && connect(fd, a->ai_addr, a->ai_addrlen) == 0) break;
        if (fd >= 0) close(fd);
        fd = -1;
    }
    freeaddrinfo(res);
    if (fd < 0) fprintf(stderr, "ws: can't connect to %s:%s\n", host, port);
    return fd;
}

int ws_open(ws_t *ws, const char *url, const char *cafile) {
    memset(ws, 0, sizeof *ws);
    ws->fd = -1;
    int tls;
    const char *p;
    if (!strncmp(url, "wss://", 6)) { tls = 1; p = url + 6; }
    else if (!strncmp(url, "ws://", 5)) { tls = 0; p = url + 5; }
    else { fprintf(stderr, "ws: url must start with ws:// or wss://\n"); return -1; }

    char host[256], port[8], path[512];
    size_t hl = strcspn(p, ":/");
    if (hl == 0 || hl >= sizeof host) { fprintf(stderr, "ws: bad host in %s\n", url); return -1; }
    memcpy(host, p, hl);
    host[hl] = 0;
    p += hl;
    char hosthdr[sizeof host + 8]; // Host keeps a non-default port: the relay builds the phone link from it
    if (*p == ':') { size_t pl = strcspn(++p, "/"); snprintf(port, sizeof port, "%.*s", (int)pl, p); p += pl; }
    else strcpy(port, tls ? "443" : "80");
    snprintf(hosthdr, sizeof hosthdr, strcmp(port, tls ? "443" : "80") ? "%s:%s" : "%s", host, port);
    snprintf(path, sizeof path, "%s", *p ? p : "/");

    if ((ws->fd = dial(host, port)) < 0) return -1;
    if (tls) {
        ws->ctx = SSL_CTX_new(TLS_client_method());
        if (!ws->ctx || SSL_CTX_load_verify_locations(ws->ctx, cafile, NULL) != 1) {
            fprintf(stderr, "ws: can't load CA bundle %s\n", cafile);
            goto fail;
        }
        SSL_CTX_set_verify(ws->ctx, SSL_VERIFY_PEER, NULL);
        ws->ssl = SSL_new(ws->ctx);
        SSL_set_tlsext_host_name(ws->ssl, host); // SNI: Render serves many sites on one address
        SSL_set1_host(ws->ssl, host);            // the certificate must name this host
        SSL_set_fd(ws->ssl, ws->fd);
        if (SSL_connect(ws->ssl) != 1) {
            fprintf(stderr, "ws: TLS to %s failed: %s\n", host, ERR_error_string(ERR_get_error(), NULL));
            goto fail;
        }
    }

    unsigned char nonce[16];
    char key[32], req[1024];
    RAND_bytes(nonce, sizeof nonce);
    EVP_EncodeBlock((unsigned char *)key, nonce, sizeof nonce);
    int rl = snprintf(req, sizeof req,
                      "GET %s HTTP/1.1\r\nHost: %s\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                      "Sec-WebSocket-Key: %s\r\nSec-WebSocket-Version: 13\r\n\r\n",
                      path, hosthdr, key);
    if (io_write(ws, req, (size_t)rl)) goto fail;

    // Read the response headers a byte at a time, so no frame bytes are eaten after them.
    char res[2048];
    size_t n = 0;
    while (n < sizeof res - 1) {
        if (io_read(ws, res + n, 1)) goto fail;
        res[++n] = 0;
        if (n >= 4 && !memcmp(res + n - 4, "\r\n\r\n", 4)) break;
    }
    // ponytail: checks the 101 only, not Sec-WebSocket-Accept; the TLS check already proves who answered.
    if (strncmp(res, "HTTP/1.1 101", 12)) {
        fprintf(stderr, "ws: server said %.*s\n", (int)strcspn(res, "\r"), res);
        goto fail;
    }
    return 0;
fail:
    ws_close(ws);
    return -1;
}

void ws_close(ws_t *ws) {
    if (ws->ssl) { SSL_shutdown(ws->ssl); SSL_free(ws->ssl); }
    if (ws->ctx) SSL_CTX_free(ws->ctx);
    if (ws->fd >= 0) close(ws->fd);
    memset(ws, 0, sizeof *ws);
    ws->fd = -1;
}
