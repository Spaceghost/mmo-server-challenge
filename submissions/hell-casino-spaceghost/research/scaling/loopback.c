#define _GNU_SOURCE
#include <arpa/inet.h>
#include <errno.h>
#include <linux/udp.h>
#include <sys/epoll.h>
#include <sys/socket.h>
#include <unistd.h>
#include "guest.h"

enum { PORTS = 16, BATCH = 16 };
static struct sockaddr_in server[PORTS], source[BATCH];
static struct mmsghdr rx[BATCH];
static struct iovec rxbuf[BATCH];
static uint8_t bytes[BATCH][65536];
static union {
    struct cmsghdr alignment;
    char data[64];
} ancillary[BATCH];
static Guest *guests;
static int *sockets;
static unsigned port, count, offset, step;
static void die(const char *what) {
    perror(what);
    exit(2);
}
static void send_group(unsigned group, unsigned limit) {
    struct mmsghdr msgs[PORTS];
    struct iovec iov[PORTS];
    uint8_t data[PORTS][96];
    int n = 0;
    for (unsigned i = group * PORTS; i < limit && i < (group + 1) * PORTS; i++) {
        int len = guest_output(&guests[i], step, data[n]);
        if (!len)
            continue;
        iov[n] = (struct iovec){data[n], (size_t)len};
        msgs[n] = (struct mmsghdr){.msg_hdr = {.msg_name = &server[i % PORTS],
                                               .msg_namelen = sizeof *server,
                                               .msg_iov = &iov[n],
                                               .msg_iovlen = 1}};
        n++;
    }
    for (int i = 0; i < n;) {
        int sent = sendmmsg(sockets[group], msgs + i, n - i, MSG_DONTWAIT);
        if (sent > 0)
            i += sent;
        else if (errno != EINTR)
            break;
    }
}
static void read_group(unsigned group, int measured) {
    for (unsigned pass = 0; pass < 4; pass++) {
        for (int i = 0; i < BATCH; i++)
            rx[i].msg_hdr.msg_controllen = sizeof ancillary[i].data;
        int n = recvmmsg(sockets[group], rx, BATCH, MSG_DONTWAIT, NULL);
        if (n < 0) {
            if (errno == EINTR)
                continue;
            if (errno != EAGAIN && errno != EWOULDBLOCK)
                die("recvmmsg");
            return;
        }
        for (int i = 0; i < n; i++) {
            unsigned p = (unsigned)ntohs(source[i].sin_port) - port;
            if (p >= PORTS || source[i].sin_addr.s_addr != htonl(INADDR_LOOPBACK))
                continue;
            unsigned index = group * PORTS + p;
            if (index >= count)
                continue;
            struct msghdr *m = &rx[i].msg_hdr;
            if (m->msg_flags & (MSG_TRUNC | MSG_CTRUNC)) {
                guests[index].errors++;
                continue;
            }
            unsigned left = rx[i].msg_len, width = left;
            for (struct cmsghdr *c = CMSG_FIRSTHDR(m); c; c = CMSG_NXTHDR(m, c))
                if (c->cmsg_level == IPPROTO_UDP && c->cmsg_type == UDP_GRO)
                    width = u16(CMSG_DATA(c));
            if (!width)
                continue;
            uint8_t *data = bytes[i];
            while (left) {
                unsigned size = left < width ? left : width;
                guest_input(&guests[index], data, size, measured);
                left -= size;
                data += size;
            }
        }
        if (n < BATCH)
            return;
    }
}
int main(int argc, char **argv) {
    if (argc < 5 || argc > 6) {
        fprintf(stderr, "PORT CLIENTS SECONDS CHASE_PERCENT [INDEX_OFFSET]\n");
        return 2;
    }
    port = atoi(argv[1]);
    count = atoi(argv[2]);
    unsigned seconds = atoi(argv[3]), chase = atoi(argv[4]);
    if (argc == 6)
        offset = atoi(argv[5]);
    if (!port || port > 65520 || !count || count > 65000 || !seconds || chase > 100)
        return 2;
    unsigned groups = (count + PORTS - 1) / PORTS;
    guests = calloc(count, sizeof *guests);
    sockets = calloc(groups, sizeof *sockets);
    if (!guests || !sockets)
        die("calloc");
    for (unsigned i = 0; i < count; i++)
        guest_init(&guests[i], i + offset, chase);
    for (unsigned i = 0; i < PORTS; i++)
        server[i] = (struct sockaddr_in){.sin_family = AF_INET,
                                         .sin_addr.s_addr = htonl(INADDR_LOOPBACK),
                                         .sin_port = htons(port + i)};
    int sweep = getenv("CROWD_SWEEP") != NULL;
    int poller = sweep ? -1 : epoll_create1(EPOLL_CLOEXEC);
    if (!sweep && poller < 0)
        die("epoll_create1");
    struct sockaddr_in local = {.sin_family = AF_INET, .sin_addr.s_addr = htonl(INADDR_LOOPBACK)};
    for (unsigned i = 0; i < groups; i++) {
        int fd = socket(AF_INET, SOCK_DGRAM | SOCK_NONBLOCK, 0);
        if (fd < 0 || bind(fd, (void *)&local, sizeof local) < 0)
            die("bind");
        sockets[i] = fd;
        int size = 1 << 20, gro = 1;
        setsockopt(fd, SOL_SOCKET, SO_RCVBUF, &size, sizeof size);
        setsockopt(fd, IPPROTO_UDP, UDP_GRO, &gro, sizeof gro);
        struct epoll_event e = {.events = EPOLLIN, .data.u32 = i};
        if (!sweep && epoll_ctl(poller, EPOLL_CTL_ADD, fd, &e) < 0)
            die("epoll_ctl");
    }
    for (int i = 0; i < BATCH; i++) {
        rxbuf[i] = (struct iovec){bytes[i], sizeof bytes[i]};
        rx[i].msg_hdr = (struct msghdr){.msg_iov = &rxbuf[i],
                                        .msg_iovlen = 1,
                                        .msg_name = &source[i],
                                        .msg_namelen = sizeof source[i],
                                        .msg_control = ancillary[i].data,
                                        .msg_controllen = sizeof ancillary[i].data};
    }
    uint64_t start = ns_now(), measure = 0, now = start;
    unsigned limit = 0, previous = 0, online = 0, report_second = 0;
    while (!measure || now - measure < (uint64_t)seconds * 1000000000) {
        now = ns_now();
        step = (unsigned)((now - start) / 50000000) + 1;
        if (step != previous) {
            previous = step;
            limit += 48;
            if (limit > count)
                limit = count;
            for (unsigned i = 0; i * PORTS < limit; i++)
                send_group(i, limit);
            if (step / 20 != report_second) {
                report_second = step / 20;
                online = 0;
                for (unsigned i = 0; i < count; i++)
                    online += guests[i].stage == 3;
                if (!measure && online == count && step > 120) {
                    measure = now;
                    fprintf(stderr, "%u online; measuring %u seconds\n", online, seconds);
                }
                if (report_second % 10 == 0)
                    fprintf(stderr, "%.1fs online %u/%u\n", (now - start) / 1e9, online, count);
            }
            if (!measure && now - start > 180000000000ULL)
                break;
        }
        if (sweep) {
            for (unsigned i = 0; i * PORTS < limit; i++)
                read_group(i, measure != 0);
            const struct timespec pause = {.tv_nsec = 1000000};
            nanosleep(&pause, NULL);
            continue;
        }
        struct epoll_event ready[128];
        int n = epoll_wait(poller, ready, 128, 3);
        if (n < 0 && errno != EINTR)
            die("epoll_wait");
        for (int i = 0; i < n; i++)
            read_group(ready[i].data.u32, measure != 0);
    }
    uint64_t ends = 0, gaps = 0, partial = 0, errors = 0, records = 0, uses = 0, total = 0;
    uint64_t minimum = UINT64_MAX;
    online = 0;
    for (unsigned i = 0; i < count; i++) {
        Guest *g = &guests[i];
        online += g->stage == 3;
        ends += g->ends;
        if (g->ends < minimum)
            minimum = g->ends;
        gaps += g->gaps;
        partial += g->partial;
        errors += g->errors;
        records += g->records;
        uses += g->results;
        total += g->bytes;
    }
    double duration = measure ? (ns_now() - measure) / 1e9 : 0,
           hz = duration ? ends / duration / count : 0, slowest = duration ? minimum / duration : 0;
    printf("{\"transport\":\"loopback UDP\",\"players\":%u,\"online\":%u,\"seconds\":%.2f,"
           "\"mean_hz\":%.3f,\"slowest_hz\":%.3f,\"tick_ends\":%llu,\"tick_gaps\":%llu,"
           "\"incomplete\":%llu,\"errors\":%"
           "llu,"
           "\"state_records\":%llu,\"use_results\":%llu,\"bytes_per_player_s\":%.1f}\n",
           count, online, duration, hz, slowest, (unsigned long long)ends, (unsigned long long)gaps,
           (unsigned long long)partial, (unsigned long long)errors, (unsigned long long)records,
           (unsigned long long)uses, duration ? total / duration / count : 0);
    return online != count || errors || slowest < 19.9 ||
           (ends && (double)(gaps + partial) / ends > .005);
}
