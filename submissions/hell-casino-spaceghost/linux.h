#ifndef METEOR_LINUX_H
#define METEOR_LINUX_H
#include <stdint.h>
#include <string.h>
#define NET_RX_BATCH 64
int net_open(void);
int net_read(int port);
uint8_t *net_bytes(int index);
int net_size(int index);
uint64_t net_peer(int index);
typedef struct { int size; uint8_t *bytes; } WireSegment;
WireSegment *net_segments(int port);
void net_send_snapshot(int port, uint64_t peer, WireSegment *parts, int count);
void net_send(int port, uint64_t peer, const uint8_t *bytes, int size);
/* Protocol integers are at most eight bytes and may start at any address.
 * The fixed-width calls compile to unaligned loads and stores on x86. */
static inline uint64_t wire_read_le(const uint8_t *src, int size) {
    if (size <= 0) return 0;
    uint64_t value = 0;
    size_t bytes = (size_t)size < sizeof value ? (size_t)size : sizeof value;
    memcpy(&value, src, bytes);
#if __BYTE_ORDER__ == __ORDER_BIG_ENDIAN__
    value = __builtin_bswap64(value);
#endif
    return value;
}

static inline void wire_write_le(uint8_t *dst, uint64_t value, int size) {
    if (size <= 0) return;
    size_t bytes = (size_t)size < sizeof value ? (size_t)size : sizeof value;
#if __BYTE_ORDER__ == __ORDER_BIG_ENDIAN__
    value = __builtin_bswap64(value);
#endif
    memcpy(dst, &value, bytes);
    if (bytes < (size_t)size) memset(dst + bytes, 0, (size_t)size - bytes);
}

static inline float wire_read_float(const uint8_t *src) {
    uint32_t bits = (uint32_t)wire_read_le(src, 4);
    float value;
    memcpy(&value, &bits, sizeof value);
    return value;
}

static inline void wire_write_float(uint8_t *dst, float value) {
    uint32_t bits;
    memcpy(&bits, &value, sizeof bits);
    wire_write_le(dst, bits, 4);
}

/* Fixed sizes keep short edge runs inline. Long interior runs use libc. */
static inline void copy_wire_rows(uint8_t *dst, const uint8_t *src, int rows) {
    switch (rows) {
    case 1: memcpy(dst, src, 13); break;
    case 2: memcpy(dst, src, 26); break;
    case 3: memcpy(dst, src, 39); break;
    case 4: memcpy(dst, src, 52); break;
    default: memcpy(dst, src, (size_t)rows * 13); break;
    }
}

/* Compact a visibility mask into adjacent complete wire records. Both
 * backing arrays have an extra row, permitting a 16-byte overlapping copy
 * for each selected 13-byte record. Only the first count * 13 bytes are emitted. */
static inline int gather_wire_rows(uint8_t *dst, const uint8_t *src, uint32_t mask) {
    int count = 0;
    while (mask) {
        unsigned index = (unsigned)__builtin_ctz(mask);
        memcpy(dst + (size_t)count * 13, src + (size_t)index * 13, 16);
        ++count;
        mask &= mask - 1;
    }
    return count;
}

typedef void (*PortJob)(int worker, int port);
void net_fanout(PortJob job, int online);
void net_flush_port(int port);
uint64_t net_cookie(int port, uint64_t peer, uint64_t nonce, uint64_t epoch);
uint64_t net_now(void);
void net_wait(uint64_t deadline);
uint64_t world_seed(void);
float get_float(const uint8_t *bytes);
void put_float(uint8_t *bytes, float value);
#endif
