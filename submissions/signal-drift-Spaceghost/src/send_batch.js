// A single reusable buffer pool backs all socket writes in the JS event loop.
const driftMTU = 1400, driftBatch = 32;
let driftPool;
function driftBuffers(sys) {
  const bytes = new Uint8Array(driftBatch * driftMTU);
  const addrs = new Uint8Array(driftBatch * 16);
  const vecs = new Uint8Array(driftBatch * 16);
  const msgs = new Uint8Array(driftBatch * 64);
  const iov = new DataView(vecs.buffer), hdr = new DataView(msgs.buffer);
  const dataPtr = sys.ptr(bytes), addrPtr = sys.ptr(addrs);
  let sendMany;
  // Linux LP64 has 16-byte iovecs and 64-byte mmsghdrs.
  if (process.platform === "linux" && ["x64", "arm64"].includes(process.arch)) {
    const lib = require("bun:ffi").dlopen("libc.so.6", {sendmmsg: {args:["i32","ptr","u32","i32"],returns:"i32"}});
    sendMany = lib.symbols.sendmmsg;
    for (let i = 0; i < driftBatch; ++i) {
      iov.setBigUint64(16*i, BigInt(dataPtr + i*driftMTU), true);
      hdr.setBigUint64(64*i, BigInt(addrPtr + 16*i), true);
      hdr.setUint32(64*i + 8, 16, true);
      hdr.setBigUint64(64*i + 16, BigInt(sys.ptr(vecs) + 16*i), true);
      hdr.setUint32(64*i + 24, 1, true);
    }
  }
  return {bytes, addrs, vecs, msgs, dataPtr, addrPtr, sendMany, iov, hdr,
    addrView: new DataView(addrs.buffer), data: new DataView(bytes.buffer)};
}
function driftSpan(s, data, pos, limit) {
  while (s.$ !== CID(Stop)) {
    switch (s.$) {
      case CID(Literal):
        for (let t = s.bytes; t.$ === CID(Con); t = t.tail) {
          if (pos >= limit) return limit + 1;
          data.setUint8(pos++, t.head);
        }
        return pos;
      case CID(Chain):
        pos = driftSpan(s.left, data, pos, limit);
        s = s.right;
        break;
      case CID(Little):
        if (pos + s.width > limit) return limit + 1;
        if (s.width === 4) data.setUint32(pos, s.value, true);
        else if (s.width === 2) data.setUint16(pos, s.value, true);
        else data.setUint8(pos, s.value);
        pos += s.width;
        s = s.tail;
        break;
      default: {
        const four = s.$ === CID(Words);
        if (pos + (four ? 16 : 13) > limit) return limit + 1;
        data.setUint32(pos, s.a, true);
        data.setUint32(pos + 4, s.b, true);
        data.setUint32(pos + 8, s.c, true);
        if (four) data.setUint32(pos + 12, s.d, true);
        else data.setUint8(pos + 12, s.d);
        pos += four ? 16 : 13;
        s = s.tail;
      }
    }
  }
  return pos;
}
function driftFlush(sys, pool, fd, count) {
  const msgPtr = sys.ptr(pool.msgs);
  for (let i = 0; i < count;) {
    const sent = pool.sendMany
      ? pool.sendMany(fd, msgPtr + i*64, count-i, 0)
      : Number(sys.sendto(fd, pool.dataPtr + i*driftMTU, pool.iov.getUint32(i*16 + 8, true),
          0, pool.addrPtr + i*16, 16)) >= 0 ? 1 : -1;
    if (sent > 0) { i += sent; continue; }
    const code = sys.errno();
    if (code === 4) continue;
    if (code === 11 || code === 35 || code === 55 || code === 105) break;
    ++i;
  }
}
function driftSend(fd, deliveries) {
  if (deliveries.$ !== CID(Con)) return fd;
  const sys = io_sys(), pool = driftPool || (driftPool = driftBuffers(sys));
  let i = 0;
  for (let ds = deliveries; ds.$ === CID(Con); ds = ds.tail) {
    const {ip, port, packets} = ds.head;
    for (let ps = packets; ps.$ === CID(Con); ps = ps.tail) {
      const start = i * driftMTU, end = driftSpan(ps.head, pool.data, start, start + driftMTU);
      if (end > start + driftMTU) continue;
      pool.addrView.setUint16(i*16, sys.mac ? 0x1002 : 0x0200);
      pool.addrView.setUint16(i*16 + 2, port);
      pool.addrView.setUint32(i*16 + 4, ip);
      pool.iov.setUint32(i*16 + 8, end - start, true);
      if (++i === driftBatch) { driftFlush(sys, pool, fd, i); i = 0; }
    }
  }
  if (i) driftFlush(sys, pool, fd, i);
  return fd;
}
io_eff(CID(send_batch), driftSend);
