/* Feed the actual receiver two DATA segments merged by UDP_GRO.
 * The shorter last datagram finishes the tick. */
#define main drain_main
#include "../research/scaling/udp_drain.c"
#undef main
#include <assert.h>

int main(void) {
    unsigned char packet[48 + 42] = {
        [0]=5, [1]=3, [9]=74, [18]=2,
        [21]=20, [23]=0x82, [24]=74, [28]=1, /* one 13-byte STATE row */
        [48]=5, [49]=3, [57]=74, [65]=1, [66]=2,
        [69]=19, [71]=0x87, [72]=74
    };
    struct stream good = {0};
    _Alignas(struct cmsghdr) unsigned char control[CMSG_SPACE(sizeof(int))] = {0};
    struct mmsghdr m = {.msg_len = sizeof packet};
    m.msg_hdr.msg_control = control;
    m.msg_hdr.msg_controllen = sizeof control;
    struct cmsghdr *c = CMSG_FIRSTHDR(&m.msg_hdr);
    c->cmsg_level = IPPROTO_UDP;
    c->cmsg_type = UDP_GRO;
    c->cmsg_len = CMSG_LEN(sizeof(int));
    int width = 48;
    memcpy(CMSG_DATA(c), &width, sizeof width);
    assert(audit_receive(&good, &m, packet));
    assert(good.rows == 1 && good.packets == 2 && good.ends == 1);
    assert(!audit_receive(&good, &m, packet)); /* duplicate */
    packet[9] = packet[24] = packet[57] = packet[72] = 76;
    assert(!audit_receive(&good, &m, packet)); /* skipped a tick */
    packet[9] = packet[24] = packet[57] = packet[72] = 75;
    assert(audit_receive(&good, &m, packet));
    /* Partial headers, rows and final frames, including a missing part. */
    for (unsigned n = 0; n < sizeof packet; ++n) {
        struct stream s = {0};
        m.msg_len = n;
        int accepted = audit_receive(&s, &m, packet);
        assert(!accepted || (!s.ends && s.part));
    }
    m.msg_len = sizeof packet;
    /* Flip the end tick, session, segment count, name-chunk count,
     * row count and padding separately. Byte totals alone would agree. */
    unsigned at[] = {72,49,66,19,28,45};
    for (unsigned i = 0; i < sizeof at / sizeof *at; ++i) {
        struct stream s = {0};
        packet[at[i]] ^= 1;
        assert(!audit_receive(&s, &m, packet));
        packet[at[i]] ^= 1;
    }
    m.msg_hdr.msg_flags = MSG_CTRUNC;
    struct stream s = {0};
    assert(!audit_receive(&s, &m, packet));
    m.msg_hdr.msg_flags = 0;
    width = 0;
    memcpy(CMSG_DATA(c), &width, sizeof width);
    assert(!audit_receive(&s, &m, packet));
    puts("UDP segment boundaries, tick gaps, duplicates and short tails passed.");
}
