/* Run the shipping binary with in-process clients in place of kernel UDP and the tick sleep. */
#define _GNU_SOURCE
#include <arpa/inet.h>
#include <errno.h>
#include <linux/udp.h>
#include <sys/socket.h>
#include <unistd.h>
#define CROWD_ORACLE
#include "guest.h"

static Guest *guests;
static unsigned count, warm, sample, step, base, cursor[16], joined_limit;
static uint64_t start, *elapsed, *compute, io_time[16], reading;
static int ports[1024], reject_gso;
static unsigned reconnect_step, chase_percent;
static _Atomic unsigned fallback_count;
#include "audit.h"
static unsigned setting(const char *name, unsigned fallback) {
    const char *s = getenv(name);
    return s ? (unsigned)strtoul(s, NULL, 10) : fallback;
}
__attribute__((constructor)) static void init(void) {
    /* The deterministic oracle advances one tick only after every client callback.
     * Inline delivery joins the port workers at the production tick barrier. */
    if (setenv("FANOUT_SENDERS", "0", 1))
        abort();
    count = setting("CROWD", 20000);
    warm = setting("WARM_TICKS", 2400);
    sample = setting("SAMPLE_TICKS", 1200);
    base = setting("PORT", 19600);
    if (!count || count > 65000 || !sample || warm < 1)
        abort();
    guests = calloc(count, sizeof *guests);
    if (setting("AUDIT", 0)) {
        if (count > 512)
            abort();
        pairs = calloc((size_t)count * count, sizeof *pairs);
        owners = calloc(65536, sizeof *owners);
        if (!pairs || !owners)
            abort();
    }
    reject_gso = setting("REJECT_GSO", 0);
    elapsed = calloc(sample, sizeof *elapsed);
    compute = calloc(sample, sizeof *compute);
    if (!guests || !elapsed || !compute)
        abort();
    chase_percent = setting("CHASE_PERCENT", 40);
    reconnect_step = setting("RECONNECT_TICK", 0);
    unsigned tight = setting("TIGHT_CROWD", 0);
    for (unsigned i = 0; i < count; i++) {
        guest_init(&guests[i], i, chase_percent);
        if (tight)
            guests[i].offset_x = guests[i].offset_y = 0;
    }
    for (unsigned i = 0; i < 1024; i++)
        ports[i] = -1;
    joined_limit = count < 100 ? count : 100;
    start = ns_now();
}
static unsigned port_number(int fd) {
    if (fd < 0 || fd >= 1024)
        abort();
    if (ports[fd] < 0) {
        struct sockaddr_in local;
        socklen_t n = sizeof local;
        if (getsockname(fd, (void *)&local, &n) < 0)
            abort();
        int port = ntohs(local.sin_port) - (int)base;
        if (port < 0 || port >= 16 || local.sin_addr.s_addr != htonl(INADDR_LOOPBACK))
            abort();
        ports[fd] = port;
    }
    return ports[fd];
}
int recvmmsg(int fd, struct mmsghdr *ms, unsigned max, int flags, struct timespec *ts) {
    (void)flags;
    (void)ts;
    uint64_t t = ns_now();
    unsigned port = port_number(fd), n = 0;
    while (n < max) {
        unsigned i = cursor[port] * 16 + port;
        if (i >= joined_limit)
            break;
        ++cursor[port];
        struct msghdr *m = &ms[n].msg_hdr;
        uint8_t *data = m->msg_iov[0].iov_base;
        int size;
        if (reconnect_step && step == reconnect_step && i % 17 == 0 && guests[i].stage == 3) {
            uint32_t old = guests[i].session;
            memset(&guests[i], 0, sizeof guests[i]);
            guest_init(&guests[i], i, chase_percent);
            guests[i].nonce += count;
            if (pairs) {
                memset(&pairs[i * count], 0, count * sizeof *pairs);
                for (unsigned j = 0; j < count; j++) {
                    Pair *v = &pairs[j * count + i];
                    v->inside = v->outside = v->seen = 0;
                }
            }
            data[0] = 6;
            w32(data + 1, old);
            size = 5;
        } else
            size = guest_output(&guests[i], step, data);
        if (!size)
            continue;
        struct sockaddr_in *peer = m->msg_name;
        *peer = (struct sockaddr_in){.sin_family = AF_INET,
                                     .sin_addr.s_addr = htonl(INADDR_LOOPBACK),
                                     .sin_port = htons(10000 + i / 16)};
        m->msg_flags = 0;
        ms[n++].msg_len = size;
    }
    reading += ns_now() - t;
    if (!n) {
        errno = EAGAIN;
        return -1;
    }
    return (int)n;
}
static void receive(unsigned port, struct msghdr *m) {
    struct sockaddr_in *address = m->msg_name;
    unsigned index = ((unsigned)ntohs(address->sin_port) - 10000) * 16 + port;
    if (index >= count || !m->msg_iovlen)
        abort();
    if (m->msg_iovlen > 1) {
        struct cmsghdr *segment = CMSG_FIRSTHDR(m);
        if (!segment || segment->cmsg_type != UDP_SEGMENT)
            abort();
        for (size_t i = 0; i < m->msg_iovlen; i++)
            guest_input(&guests[index], m->msg_iov[i].iov_base, m->msg_iov[i].iov_len,
                        step >= warm);
        return;
    }
    unsigned remaining = m->msg_iov[0].iov_len, width = remaining;
    uint8_t *p = m->msg_iov[0].iov_base;
    if (m->msg_controllen) {
        struct cmsghdr *c = CMSG_FIRSTHDR(m);
        if (c->cmsg_type != UDP_SEGMENT)
            abort();
        width = u16(CMSG_DATA(c));
    }
    if (!width)
        abort();
    while (remaining) {
        unsigned n = remaining < width ? remaining : width;
        guest_input(&guests[index], p, n, step >= warm);
        remaining -= n;
        p += n;
    }
}
int sendmmsg(int fd, struct mmsghdr *ms, unsigned n, int flags) {
    (void)flags;
    uint64_t t = ns_now();
    unsigned port = port_number(fd);
    for (unsigned i = 0; i < n; i++) {
        if (reject_gso && ms[i].msg_hdr.msg_controllen) {
            if (i)
                return (int)i;
            ++fallback_count;
            errno = EOPNOTSUPP;
            return -1;
        }
        receive(port, &ms[i].msg_hdr);
        unsigned bytes = 0;
        for (size_t j = 0; j < ms[i].msg_hdr.msg_iovlen; j++)
            bytes += ms[i].msg_hdr.msg_iov[j].iov_len;
        ms[i].msg_len = bytes;
    }
    io_time[port] += ns_now() - t;
    return (int)n;
}
ssize_t sendmsg(int fd, const struct msghdr *m, int flags) {
    (void)flags;
    struct msghdr header = *m;
    receive(port_number(fd), &header);
    return (ssize_t)m->msg_iov[0].iov_len;
}
static int cmp(const void *a, const void *b) {
    uint64_t x = *(const uint64_t *)a, y = *(const uint64_t *)b;
    return (x > y) - (x < y);
}
int clock_nanosleep(clockid_t clk, int flags, const struct timespec *abs, struct timespec *rem) {
    (void)clk;
    (void)flags;
    (void)abs;
    (void)rem;
    uint64_t now = ns_now(), work = now - start, sink = 0;
    audit_tick(step);
    for (int p = 0; p < 16; p++) {
        sink += io_time[p];
        io_time[p] = 0;
    }
    if (step >= warm) {
        elapsed[step - warm] = work;
        compute[step - warm] = sink + reading;
    }
    if (++step == warm + sample) {
        uint64_t bytes = 0, ends = 0, gaps = 0, partial = 0, errors = 0, records = 0, uses = 0,
                 late = 0, sum = 0;
        unsigned online = 0;
        for (unsigned i = 0; i < count; i++) {
            Guest *g = &guests[i];
            online += g->stage == 3;
            ends += g->ends;
            gaps += g->gaps;
            partial += g->partial + (g->segments && g->parts != g->segments);
            records += g->records;
            bytes += g->bytes;
            errors += g->errors;
            uses += g->results;
        }
        for (unsigned i = 0; i < sample; i++) {
            late += elapsed[i] > 50000000;
            sum += compute[i];
        }
        qsort(elapsed, sample, sizeof *elapsed, cmp);
        printf("{\"transport\":\"memory\",\"players\":%u,\"online\":%u,\"warm_ticks\":%u,\"sample_"
               "ticks\":%u,"
               "\"tick_ends\":%llu,\"tick_gaps\":%llu,\"incomplete\":%llu,\"errors\":%llu,\"state_"
               "records\":%llu,\"use_results\":%llu,"
               "\"bytes_per_player_s\":%.1f,\"work_p50_ms\":%.3f,\"work_p95_ms\":%.3f,\"work_p99_"
               "ms\":%.3f,"
               "\"over_50ms\":%llu,\"client_callback_ms_per_tick\":%.3f}\n",
               count, online, warm, sample, (unsigned long long)ends, (unsigned long long)gaps,
               (unsigned long long)partial, (unsigned long long)errors, (unsigned long long)records,
               (unsigned long long)uses, bytes * 20.0 / count / sample, elapsed[sample / 2] / 1e6,
               elapsed[(sample - 1) * 95 / 100] / 1e6, elapsed[(sample - 1) * 99 / 100] / 1e6,
               (unsigned long long)late, sum * 1e-6 / sample);
        if (reject_gso)
            fprintf(stderr, "%u GSO fallbacks\n", fallback_count);
        if (pairs)
            fprintf(stderr, "%llu pair checks, %llu oracle errors\n",
                    (unsigned long long)comparisons, (unsigned long long)audit_errors);
        fflush(stdout);
        _Exit(online != count || ends != (uint64_t)count * sample || gaps || partial || errors ||
              audit_errors || (reject_gso && !fallback_count));
    }
    if (step % 600 == 0) {
        fprintf(stderr, "replay tick %u of %u\n", step, warm + sample);
    }
    if (joined_limit < count) {
        joined_limit += 100;
        if (joined_limit > count)
            joined_limit = count;
    }
    memset(cursor, 0, sizeof cursor);
    reading = 0;
    start = ns_now();
    return 0;
}
