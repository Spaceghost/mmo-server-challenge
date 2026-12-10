#ifndef HELLCASINO_CAPACITY_H
#define HELLCASINO_CAPACITY_H

#include <errno.h>
#include <fcntl.h>
#include <net/if.h>
#include <poll.h>
#include <stdatomic.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <time.h>
#include <sys/resource.h>
#include <unistd.h>

/* Sample the network interface and this process off the tick threads. The
 * upstream runner retains stderr for each hold, along with its ENA counters. */
static atomic_uint capacity_ticks, capacity_online;

static int capacity_counter(const char *device, const char *name) {
    char path[128];
    snprintf(path, sizeof path, "/sys/class/net/%s/statistics/%s", device, name);
    return open(path, O_RDONLY | O_CLOEXEC);
}

static int capacity_read(int fd, uint64_t *value) {
    char buf[40];
    ssize_t n;
    do { n = pread(fd, buf, sizeof buf - 1, 0); } while (n < 0 && errno == EINTR);
    if (n <= 0) return -1;
    buf[n] = 0;
    char *end;
    *value = strtoull(buf, &end, 10);
    return end == buf ? -1 : 0;
}

static double capacity_seconds(struct timeval v) { return v.tv_sec + v.tv_usec * 1e-6; }
static double capacity_clock(void) {
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC_RAW, &t);
    return t.tv_sec + t.tv_nsec * 1e-9;
}

static void *sample_capacity(void *arg) {
    char device[IF_NAMESIZE] = "lo";
    if (!arg) {
        FILE *routes = fopen("/proc/net/route", "r");
        if (!routes) return NULL;
        char line[512];
        unsigned dest, flags;
        int found = 0;
        while (fgets(line, sizeof line, routes)) {
            if (sscanf(line, "%15s %x %*s %x", device, &dest, &flags) == 3 && !dest && (flags & 1)) {
                found = 1;
                break;
            }
        }
        fclose(routes);
        if (!found) return NULL;
    }
    int bytes_fd = capacity_counter(device, "tx_bytes");
    int packets_fd = capacity_counter(device, "tx_packets");
    uint64_t last_bytes, packets, bytes;
    struct rusage before, after;
    if (capacity_read(bytes_fd, &last_bytes) || capacity_read(packets_fd, &packets) ||
        getrusage(RUSAGE_SELF, &before)) goto done;
    uint64_t start_bytes = last_bytes, start_packets = packets;
    double start = capacity_clock(), last = start, peak = 0;
    unsigned start_ticks = atomic_load_explicit(&capacity_ticks, memory_order_relaxed);
    for (;;) {
        if (poll(NULL, 0, 1000) < 0) {
            if (errno == EINTR) continue;
            break;
        }
        if (capacity_read(bytes_fd, &bytes) || capacity_read(packets_fd, &packets)) break;
        double now = capacity_clock();
        if (now <= last || bytes < last_bytes || packets < start_packets) break;
        double rate = (bytes-last_bytes) * 8e-9 / (now-last);
        if (rate > peak) peak = rate;
        last = now;
        last_bytes = bytes;
        double seconds = now-start;
        if (seconds < 10) continue;
        if (getrusage(RUSAGE_SELF, &after)) break;
        unsigned online = atomic_load_explicit(&capacity_online, memory_order_relaxed);
        unsigned ticks = atomic_load_explicit(&capacity_ticks, memory_order_relaxed);
        if (online) {
            fprintf(stderr, "capacity dev=%s players=%u ticks_Hz=%.2f seconds=%.2f tx_Gbps=%.3f tx_sample_peak_Gbps=%.3f "
                "tx_kpps=%.1f user_cores=%.2f system_cores=%.2f peak_RSS_MiB=%.1f\n",
                device, online, (ticks-start_ticks)/seconds, seconds, (bytes-start_bytes)*8e-9/seconds, peak,
                (packets-start_packets)*1e-3/seconds,
                (capacity_seconds(after.ru_utime)-capacity_seconds(before.ru_utime))/seconds,
                (capacity_seconds(after.ru_stime)-capacity_seconds(before.ru_stime))/seconds,
                after.ru_maxrss / 1024.0);
        }
        start_ticks = ticks;
        start = now;
        start_bytes = bytes;
        start_packets = packets;
        peak = 0;
        before = after;
    }
done:
    if (bytes_fd >= 0) close(bytes_fd);
    if (packets_fd >= 0) close(packets_fd);
    return NULL;
}
#endif
