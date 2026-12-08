#ifndef METEOR_LINUX_H
#define METEOR_LINUX_H
#include <stdint.h>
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
