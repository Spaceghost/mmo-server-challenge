/* Reuse the syscall descriptors; keep each port's receive queue independent.
 * The application sees just the numeric IPv4 endpoint and the UDP payload. */
#define DRIFT_READ_N 64
#define DRIFT_READ_CAP 16384
struct drift_reader {
  struct sockaddr_in addr[DRIFT_READ_N];
  unsigned char buf[DRIFT_READ_N][1401];
#ifdef __linux__
  struct mmsghdr msg[DRIFT_READ_N];
  struct iovec iov[DRIFT_READ_N];
#endif
  Term items[DRIFT_READ_CAP];
  int ready;
};
static _Thread_local struct drift_reader drift_rx;

static Term drift_read(Env e, Term *f, IoWork *w) {
  struct drift_reader *b = &drift_rx;
  int fd = (int)io_hand_v(f[0]);
  unsigned count = 0;
#ifdef __linux__
  if (!b->ready) {
    for (unsigned i = 0; i < DRIFT_READ_N; ++i) {
      b->iov[i] = (struct iovec){.iov_base=b->buf[i], .iov_len=sizeof(b->buf[i])};
      b->msg[i].msg_hdr = (struct msghdr){.msg_name=&b->addr[i], .msg_namelen=sizeof(b->addr[i]),
        .msg_iov=&b->iov[i], .msg_iovlen=1};
    }
    b->ready = 1;
  }
#endif
  for (unsigned pulled = 0; pulled < DRIFT_READ_CAP;) {
#ifdef __linux__
    unsigned room = DRIFT_READ_CAP - pulled;
    unsigned limit = room < DRIFT_READ_N ? room : DRIFT_READ_N;
    int n = recvmmsg(fd, b->msg, limit, MSG_DONTWAIT | MSG_TRUNC, NULL);
#else
    unsigned limit = 1;
    socklen_t alen = sizeof(b->addr[0]);
    ssize_t size = recvfrom(fd, b->buf[0], sizeof(b->buf[0]), MSG_DONTWAIT,
      (struct sockaddr *)&b->addr[0], &alen);
    int n = size < 0 ? -1 : 1;
#endif
    if (n < 0 && errno == EINTR) continue;
    if (n <= 0) break;
    pulled += (unsigned)n;
    for (int i = 0; i < n; ++i) {
#ifdef __linux__
      unsigned size = b->msg[i].msg_len;
#endif
      if (size == 0 || size > 1400) continue;
      Term payload = io_list(e, (const char *)b->buf[i], size);
      u64 at = heap_alloc(e, cls_fit(3));
      e.mem[at] = ntohl(b->addr[i].sin_addr.s_addr);
      e.mem[at + 1] = ntohs(b->addr[i].sin_port);
      e.mem[at + 2] = io_seal(e, payload, CID(From));
      b->items[count++] = term_ctr(CID(From), at);
    }
    if ((unsigned)n < limit) break;
  }
  Term list = term_pak(CID(Nil), 0);
  while (count) list = io_node(e, CID(Con), b->items[--count], list);
  return io_tup(e, f[0], list);
}

static Term drift_tune(Env e, Term *f, IoWork *w) {
  int fd = (int)io_hand_v(f[0]), rx = 4*1024*1024, tx = 1024*1024;
  setsockopt(fd, SOL_SOCKET, SO_RCVBUF, &rx, sizeof(rx));
  setsockopt(fd, SOL_SOCKET, SO_SNDBUF, &tx, sizeof(tx));
  return f[0];
}
static void __attribute__((constructor)) drift_read_register(void) {
  io_eff(CID(tune), drift_tune);
  io_eff(CID(read_batch), drift_read);
}
