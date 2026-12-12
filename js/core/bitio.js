(function (H) {
  'use strict';

  const TWO_32 = 4294967296;

  class ByteOut {
    constructor(capacity) {
      this.b = new Uint8Array(Math.max(64, capacity | 0));
      this.p = 0;
    }

    need(n) {
      if (this.p + n <= this.b.length) {
        return;
      }
      let c = this.b.length * 2;
      while (c < this.p + n) {
        c *= 2;
      }
      const nb = new Uint8Array(c);
      nb.set(this.b.subarray(0, this.p));
      this.b = nb;
    }

    u8(v) {
      this.need(1);
      this.b[this.p] = v & 255;
      this.p += 1;
    }

    u32(v) {
      this.u8(v >>> 24);
      this.u8(v >>> 16);
      this.u8(v >>> 8);
      this.u8(v);
    }

    u64(v) {
      this.u32(Math.floor(v / TWO_32));
      this.u32(v >>> 0);
    }

    // 7 bits per byte, low bits first; the high bit marks "more bytes follow".
    varint(v) {
      let rest = v;
      while (rest >= 128) {
        this.u8((rest & 127) | 128);
        rest = Math.floor(rest / 128);
      }
      this.u8(rest);
    }

    bytes(arr) {
      this.need(arr.length);
      this.b.set(arr, this.p);
      this.p += arr.length;
    }

    result() {
      return this.b.subarray(0, this.p);
    }
  }

  class ByteIn {
    constructor(b) {
      this.b = b;
      this.p = 0;
    }

    check(n) {
      if (this.p + n > this.b.length) {
        throw new Error('File is truncated (header ends early)');
      }
    }

    u8() {
      this.check(1);
      const v = this.b[this.p];
      this.p += 1;
      return v;
    }

    u32() {
      this.check(4);
      const b = this.b;
      const p = this.p;
      this.p += 4;
      return ((b[p] << 24) >>> 0) + (b[p + 1] << 16) + (b[p + 2] << 8) + b[p + 3];
    }

    u64() {
      const hi = this.u32();
      const lo = this.u32();
      return hi * TWO_32 + lo;
    }

    varint() {
      let v = 0;
      let scale = 1;
      let x = 128;
      while (x & 128) {
        x = this.u8();
        v += (x & 127) * scale;
        scale *= 128;
      }
      return v;
    }

    bytes(n) {
      this.check(n);
      const r = this.b.subarray(this.p, this.p + n);
      this.p += n;
      return r;
    }
  }

  // Writes codewords MSB-first. Codes longer than 24 bits go out in pieces so the
  // 32-bit accumulator never overflows. Returns the zero padding bits in the last byte.
  function packBits(symbols, count, codeOf, lenOf, totalBits, out) {
    out.need(Math.ceil(totalBits / 8));
    const buf = out.b;
    let pos = out.p;
    let acc = 0;
    let n = 0;
    for (let i = 0; i < count; i++) {
      const s = symbols[i];
      let code = codeOf[s];
      let len = lenOf[s];
      while (len > 0) {
        const take = Math.min(len, 24);
        const shift = len - take;
        const scale = Math.pow(2, shift);
        const part = Math.floor(code / scale);
        code -= part * scale;
        len = shift;
        acc = (acc << take) | part;
        n += take;
        while (n >= 8) {
          n -= 8;
          buf[pos] = (acc >>> n) & 255;
          pos += 1;
        }
        acc &= (1 << n) - 1;
      }
    }
    if (n > 0) {
      buf[pos] = (acc << (8 - n)) & 255;
      pos += 1;
    }
    out.p = pos;
    return (8 - (totalBits % 8)) % 8;
  }

  Object.assign(H, { ByteOut, ByteIn, packBits });
})(globalThis.HuffCore = globalThis.HuffCore || {});
