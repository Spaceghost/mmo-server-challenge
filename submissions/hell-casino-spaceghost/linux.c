#define _GNU_SOURCE
#include "linux.h"
#include <arpa/inet.h>
#include <errno.h>
#include <pthread.h>
#include <stdatomic.h>
#include <openssl/hmac.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/random.h>
#include <sys/socket.h>
#include <time.h>

enum { PORTS = 16, BATCH = 32, MTU = 1400 };
static int fds[PORTS];
static unsigned char secret[32];
typedef struct {
    uint8_t bytes[BATCH][MTU];
    struct sockaddr_in addr[BATCH];
    struct iovec iov[BATCH];
    struct mmsghdr msg[BATCH];
    int used;
} Batch;
static Batch rx, tx[PORTS];

static pthread_mutex_t lock = PTHREAD_MUTEX_INITIALIZER;
static pthread_cond_t ready = PTHREAD_COND_INITIALIZER, finished = PTHREAD_COND_INITIALIZER;
static unsigned generation;
static int worker_count, outstanding, worker_ids[PORTS];
static atomic_int next_port;
static PortJob port_job;

static void claim_ports(int worker) {
    int port;
    while ((port = atomic_fetch_add_explicit(&next_port, 1, memory_order_relaxed)) < PORTS)
        port_job(worker, port);
}

static void *worker_loop(void *arg) {
    const int worker = *(const int *)arg;
    unsigned observed = 0;
    pthread_mutex_lock(&lock);
    for (;;) {
        while (observed == generation) pthread_cond_wait(&ready, &lock);
        observed = generation;
        pthread_mutex_unlock(&lock);
        claim_ports(worker);
        pthread_mutex_lock(&lock);
        if (--outstanding == 0) pthread_cond_signal(&finished);
    }
    return NULL;
}

void net_fanout(PortJob job, int online) {
    if (worker_count == 1 || online < BATCH * 2) {
        for (int port = 0; port < PORTS; ++port) job(0, port);
        return;
    }
    pthread_mutex_lock(&lock);
    port_job = job;
    outstanding = worker_count - 1;
    atomic_store_explicit(&next_port, 0, memory_order_relaxed);
    ++generation;
    pthread_cond_broadcast(&ready);
    pthread_mutex_unlock(&lock);
    claim_ports(0);
    pthread_mutex_lock(&lock);
    while (outstanding) pthread_cond_wait(&finished, &lock);
    pthread_mutex_unlock(&lock);
}

static uint64_t env_uint(const char *name, uint64_t fallback, uint64_t max) {
    const char *value = getenv(name);
    if (!value) return fallback;
    char *end;
    errno = 0;
    unsigned long long result = strtoull(value, &end, 10);
    if (*value < '0' || *value > '9' || *end || errno || result > max) {
        fprintf(stderr, "Invalid %s\n", name);
        exit(1);
    }
    return result;
}

uint64_t world_seed(void) { return env_uint("HOTSPOT_SEED", 42, UINT64_MAX); }

int net_open(void) {
    int base = (int)env_uint("PORT", 7000, 65520);
    if (!base || getrandom(secret, sizeof secret, 0) != sizeof secret) return -1;
    struct in_addr bind_addr = {.s_addr = htonl(INADDR_ANY)};
    const char *address = getenv("BIND_ADDRESS");
    if (address && inet_pton(AF_INET, address, &bind_addr) != 1) {
        fprintf(stderr, "Invalid IPv4 BIND_ADDRESS\n");
        return -1;
    }
    for (int i = 0; i < PORTS; ++i) {
        fds[i] = socket(AF_INET, SOCK_DGRAM | SOCK_NONBLOCK | SOCK_CLOEXEC, 0);
        struct sockaddr_in addr = {.sin_family = AF_INET, .sin_port = htons(base + i), .sin_addr = bind_addr};
        if (fds[i] < 0 || bind(fds[i], (struct sockaddr *)&addr, sizeof addr) < 0) {
            perror("bind UDP");
            return -1;
        }
        int size = 4 << 20;
        setsockopt(fds[i], SOL_SOCKET, SO_RCVBUF, &size, sizeof size);
        setsockopt(fds[i], SOL_SOCKET, SO_SNDBUF, &size, sizeof size);
    }
    worker_count = (int)env_uint("FANOUT_WORKERS", 2, PORTS);
    if (worker_count < 1) { fputs("Invalid FANOUT_WORKERS\n", stderr); return -1; }
    for (int worker = 1; worker < worker_count; ++worker) {
        pthread_t thread;
        worker_ids[worker] = worker;
        int err = pthread_create(&thread, NULL, worker_loop, &worker_ids[worker]);
        if (err) { fprintf(stderr, "Fanout worker: %s\n", strerror(err)); return -1; }
        pthread_detach(thread);
    }
    return 0;
}

static void prepare(Batch *b, int i, int size) {
    b->iov[i] = (struct iovec){b->bytes[i], size};
    b->msg[i] = (struct mmsghdr){.msg_hdr = {
        .msg_name = &b->addr[i], .msg_namelen = sizeof b->addr[i],
        .msg_iov = &b->iov[i], .msg_iovlen = 1,
    }};
}

int net_read(int port) {
    for (int i = 0; i < BATCH; ++i) prepare(&rx, i, MTU);
    return recvmmsg(fds[port], rx.msg, BATCH, MSG_DONTWAIT, NULL);
}

uint8_t *net_bytes(int i) { return rx.bytes[i]; }
int net_size(int i) {
    return rx.msg[i].msg_hdr.msg_flags & MSG_TRUNC ? 0 : (int)rx.msg[i].msg_len;
}
uint64_t net_peer(int i) {
    return ((uint64_t)rx.addr[i].sin_addr.s_addr << 16) | rx.addr[i].sin_port;
}

void net_flush_port(int port) {
    Batch *b = &tx[port];
    int offset = 0;
    while (offset < b->used) {
        int sent = sendmmsg(fds[port], b->msg + offset, b->used - offset, MSG_DONTWAIT);
        if (sent > 0) offset += sent;
        else if (errno == EINTR) continue;
        else if (errno == EAGAIN || errno == ENOBUFS) break;
        else ++offset;
    }
    b->used = 0;
}

void net_send(int port, uint64_t peer, const uint8_t *bytes, int size) {
    Batch *b = &tx[port];
    int i = b->used++;
    b->addr[i] = (struct sockaddr_in){
        .sin_family = AF_INET, .sin_port = (uint16_t)peer,
        .sin_addr.s_addr = (uint32_t)(peer >> 16),
    };
    prepare(b, i, size);
    memcpy(b->bytes[i], bytes, size);
    if (b->used == BATCH) net_flush_port(port);
}

uint64_t net_cookie(int port, uint64_t peer, uint64_t nonce, uint64_t epoch) {
    uint64_t input[] = {peer, nonce, epoch, (uint64_t)port};
    unsigned char digest[EVP_MAX_MD_SIZE];
    unsigned int size;
    if (!HMAC(EVP_sha256(), secret, sizeof secret, (void *)input, sizeof input, digest, &size)) abort();
    uint64_t cookie;
    memcpy(&cookie, digest, sizeof cookie);
    return cookie;
}

uint64_t net_now(void) {
    struct timespec now;
    clock_gettime(CLOCK_MONOTONIC, &now);
    return (uint64_t)now.tv_sec * 1000000000 + now.tv_nsec;
}

void net_wait(uint64_t deadline) {
    struct timespec target = {deadline / 1000000000, deadline % 1000000000};
    while (clock_nanosleep(CLOCK_MONOTONIC, TIMER_ABSTIME, &target, NULL) == EINTR) {}
}

float get_float(const uint8_t *bytes) {
    uint32_t bits = (uint32_t)bytes[0] | (uint32_t)bytes[1] << 8 |
        (uint32_t)bytes[2] << 16 | (uint32_t)bytes[3] << 24;
    float value;
    memcpy(&value, &bits, sizeof value);
    return value;
}

void put_float(uint8_t *bytes, float value) {
    uint32_t bits;
    memcpy(&bits, &value, sizeof bits);
    for (int i = 0; i < 4; ++i) bytes[i] = bits >> (8 * i);
}
