/* Bend supplies complete datagrams as endian fields. Consume each field once
 * into a bounded socket buffer. No game state or protocol is interpreted here. */
#include <sys/uio.h>
#define DRIFT_MTU 1400
#define DRIFT_BATCH 32

static inline void drift_take(Env e, Term t, unsigned count, Term *fields) {
  spare_free(e, cls_fit(count), ctr_take(e, t, count, fields));
}

static inline unsigned drift_little(unsigned char *dst, unsigned pos, u32 v, unsigned width) {
  if (pos > DRIFT_MTU - width) return DRIFT_MTU + 1;
  for (unsigned i = 0; i < width; ++i) dst[pos++] = (unsigned char)(v >> (8 * i));
  return pos;
}

static unsigned drift_span(Env e, Term span, unsigned char *dst, unsigned pos) {
  Term f[5];
  while (term_aux(span) != CID(Stop)) {
    switch (term_aux(span)) {
      case CID(Literal):
        drift_take(e, span, 1, f);
        for (Term list = f[0]; term_aux(list) == CID(Con); list = f[1]) {
          drift_take(e, list, 2, f);
          pos = drift_little(dst, pos, f[0], 1);
        }
        return pos;
      case CID(Chain):
        drift_take(e, span, 2, f);
        pos = drift_span(e, f[0], dst, pos);
        span = f[1];
        break;
      case CID(Little):
        drift_take(e, span, 3, f);
        pos = drift_little(dst, pos, f[1], f[0]);
        span = f[2];
        break;
      case CID(Words):
      case CID(TripleByte): {
        unsigned last = term_aux(span) == CID(Words) ? 4 : 1;
        drift_take(e, span, 5, f);
        pos = drift_little(dst, pos, f[0], 4);
        pos = drift_little(dst, pos, f[1], 4);
        pos = drift_little(dst, pos, f[2], 4);
        pos = drift_little(dst, pos, f[3], last);
        span = f[4];
        break;
      }
      default: abort();
    }
  }
  return pos;
}

struct drift_batch {
  unsigned count;
  struct sockaddr_in addr[DRIFT_BATCH];
  struct iovec vec[DRIFT_BATCH];
#ifdef __linux__
  struct mmsghdr msg[DRIFT_BATCH];
#endif
  unsigned char data[DRIFT_BATCH][DRIFT_MTU];
};

static void drift_flush(int fd, struct drift_batch *b) {
  for (unsigned i = 0; i < b->count;) {
#ifdef __linux__
    int sent = sendmmsg(fd, b->msg + i, b->count - i, 0);
#else
    int sent = sendto(fd, b->vec[i].iov_base, b->vec[i].iov_len, 0,
      (struct sockaddr *)&b->addr[i], sizeof(b->addr[i])) >= 0 ? 1 : -1;
#endif
    if (sent > 0) i += (unsigned)sent;
    else if (sent < 0 && errno == EINTR) continue;
    else if (sent < 0 && (errno == ENOBUFS || errno == EAGAIN || errno == EWOULDBLOCK)) break;
    else ++i;
  }
  b->count = 0;
}

static Term drift_send(Env e, Term *f, IoWork *w) {
  int fd = (int)io_hand_v(f[0]);
  struct drift_batch b;
  b.count = 0;
  for (Term peers = f[1]; term_aux(peers) == CID(Con);) {
    Term pair[2], delivery[3];
    drift_take(e, peers, 2, pair);
    peers = pair[1];
    drift_take(e, pair[0], 3, delivery);
    struct sockaddr_in addr = {0};
    addr.sin_family = AF_INET;
#ifdef __APPLE__
    addr.sin_len = sizeof(addr);
#endif
    addr.sin_port = htons((uint16_t)delivery[1]);
    addr.sin_addr.s_addr = htonl((u32)delivery[0]);
    for (Term packets = delivery[2]; term_aux(packets) == CID(Con);) {
      drift_take(e, packets, 2, pair);
      packets = pair[1];
      unsigned i = b.count, n = drift_span(e, pair[0], b.data[i], 0);
      if (n > DRIFT_MTU) continue;
      b.addr[i] = addr;
      b.vec[i] = (struct iovec){.iov_base=b.data[i], .iov_len=n};
#ifdef __linux__
      b.msg[i] = (struct mmsghdr){.msg_hdr={.msg_name=&b.addr[i], .msg_namelen=sizeof(addr),
        .msg_iov=&b.vec[i], .msg_iovlen=1}};
#endif
      if (++b.count == DRIFT_BATCH) drift_flush(fd, &b);
    }
  }
  drift_flush(fd, &b);
  return f[0];
}

static void __attribute__((constructor)) drift_send_register(void) {
  io_eff(CID(send_batch), drift_send);
}
