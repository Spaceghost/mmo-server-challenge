let driftReceiver;
function driftReceivePool(sys) {
  const slots = 64, stride = 1401;
  const bytes = new Uint8Array(slots * stride), addrs = new Uint8Array(slots * 16);
  const vecs = new Uint8Array(slots * 16), msgs = new Uint8Array(slots * 64);
  const iov = new DataView(vecs.buffer), hdr = new DataView(msgs.buffer);
  const dest = new DataView(addrs.buffer), addrLen = new Uint32Array(1);
  const bp = sys.ptr(bytes), ap = sys.ptr(addrs), mp = sys.ptr(msgs);
  let many;
  if (process.platform === "linux" && ["x64", "arm64"].includes(process.arch)) {
    many = require("bun:ffi").dlopen("libc.so.6",
      {recvmmsg:{args:["i32","ptr","u32","i32","ptr"],returns:"i32"}}).symbols.recvmmsg;
    for (let i = 0; i < slots; ++i) {
      iov.setBigUint64(16*i, BigInt(bp + i*stride), true);
      iov.setUint32(i*16 + 8, stride, true);
      hdr.setBigUint64(64*i, BigInt(ap + i*16), true);
      hdr.setUint32(64*i + 8, 16, true);
      hdr.setBigUint64(64*i + 16, BigInt(sys.ptr(vecs) + i*16), true);
      hdr.setUint32(64*i + 24, 1, true);
    }
  }
  return {slots, stride, bytes, addrs, vecs, msgs, hdr, dest, addrLen, mp, bp, ap, many, items:[]};
}
function driftRead(fd) {
  const sys = io_sys(), p = driftReceiver || (driftReceiver = driftReceivePool(sys));
  const items = p.items;
  for (let pulled = 0; pulled < 16384;) {
    const limit = p.many ? Math.min(p.slots, 16384 - pulled) : 1;
    let size = 0, n;
    if (p.many) {
      n = p.many(fd, p.mp, limit, 0x40 | 0x20, null);
    } else {
      p.addrLen[0] = 16;
      size = Number(sys.recvfrom(fd, p.bp, p.stride, 0, p.ap, sys.ptr(p.addrLen)));
      n = size < 0 ? -1 : 1;
    }
    if (n < 0 && sys.errno() === 4) continue;
    if (n <= 0) break;
    pulled += n;
    for (let i = 0; i < n; ++i) {
      if (p.many) size = p.hdr.getUint32(64*i + 56, true);
      if (!size || size > 1400) continue;
      const offset = i*p.stride;
      let payload = {$:CID(Nil)};
      for (let j = offset + size - 1; j >= offset; --j) {
        payload = {$:CID(Con), head:p.bytes[j], tail:payload};
      }
      items.push({$:CID(From), ip:p.dest.getUint32(i*16 + 4), port:p.dest.getUint16(i*16 + 2), bytes:payload});
    }
    if (n < limit) break;
  }
  let list = {$:CID(Nil)};
  while (items.length) list = {$:CID(Con), head:items.pop(), tail:list};
  return io_tup(fd, list);
}
function driftTune(fd) {
  const sys = io_sys(), size = new Int32Array([4*1024*1024]), ptr = sys.ptr(size);
  const level = sys.mac ? 0xffff : 1;
  sys.setsockopt(fd, level, sys.mac ? 0x1002 : 8, ptr, 4);
  size[0] = 1024*1024;
  sys.setsockopt(fd, level, sys.mac ? 0x1001 : 7, ptr, 4);
  return fd;
}
io_eff(CID(read_batch), driftRead);
io_eff(CID(tune), driftTune);
