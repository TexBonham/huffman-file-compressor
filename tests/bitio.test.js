'use strict';

const H = require('./load-core.js');
const { check, throws, rng } = require('./harness.js');

function bitString(bytes) {
  return Array.from(bytes, (b) => b.toString(2).padStart(8, '0')).join('');
}

{
  const out = new H.ByteOut(0);
  const u8s = [0, 1, 127, 128, 255];
  const u32s = [0, 1, 255, 256, 65535, 2147483648, 4294967295];
  const u64s = [0, 1, 4294967295, 4294967296, Number.MAX_SAFE_INTEGER];
  const varints = [0, 1, 127, 128, 255, 16383, 16384, 2097151, 2097152, Math.pow(2, 40) + 3];
  u8s.forEach((v) => out.u8(v));
  u32s.forEach((v) => out.u32(v));
  u64s.forEach((v) => out.u64(v));
  varints.forEach((v) => out.varint(v));
  out.bytes(Uint8Array.from([9, 8, 7]));
  const r = new H.ByteIn(out.result());
  check('u8 round trip', u8s.every((v) => r.u8() === v));
  check('u32 round trip, including 2^32 - 1', u32s.every((v) => r.u32() === v));
  check('u64 round trip, up to 2^53 - 1', u64s.every((v) => r.u64() === v));
  check('varint round trip, 1 to 6 bytes', varints.every((v) => r.varint() === v));
  check('raw bytes round trip', Array.from(r.bytes(3)).join(',') === '9,8,7');
  check('reader ends exactly at the end', r.p === out.p);
}

{
  const out = new H.ByteOut(1);
  out.u32(0x01020304);
  check('u32 is big-endian', Array.from(out.result()).join(',') === '1,2,3,4');
  const v = new H.ByteOut(1);
  v.varint(300);
  check('varint 300 = AC 02', Array.from(v.result()).join(',') === '172,2');
}

{
  const out = new H.ByteOut(1);
  for (let i = 0; i < 100000; i++) {
    out.u8(i);
  }
  const res = out.result();
  check('buffer grows past its starting size', res.length === 100000 && res[99999] === (99999 & 255));
  check('u8 keeps only the low byte', res[256] === 0 && res[257] === 1);
}

{
  throws('u8 past the end throws', () => new H.ByteIn(new Uint8Array(0)).u8(), /truncated/);
  throws('u32 with 3 bytes left throws', () => new H.ByteIn(new Uint8Array(3)).u32(), /truncated/);
  throws('bytes(n) past the end throws', () => new H.ByteIn(new Uint8Array(2)).bytes(3), /truncated/);
  throws('unfinished varint throws', () => new H.ByteIn(Uint8Array.from([0x80, 0x80])).varint(), /truncated/);
}

{
  // Codes 0, 10, 11 for symbols 0, 1, 2.
  const codeOf = [0, 2, 3];
  const lenOf = [1, 2, 2];
  const out = new H.ByteOut(0);
  const pad = H.packBits([0, 1, 2], 3, codeOf, lenOf, 5, out);
  check('pack "0 10 11" -> 01011000', bitString(out.result()) === '01011000');
  check('3 padding bits reported', pad === 3);
}

{
  const out = new H.ByteOut(0);
  const pad = H.packBits([1, 1, 1, 1], 4, [0, 2], [1, 2], 8, out);
  check('exactly 8 bits: one byte, no padding', out.result().length === 1 && pad === 0 && out.result()[0] === 0b10101010);
}

{
  const out = new H.ByteOut(0);
  const pad = H.packBits([], 0, [], [], 0, out);
  check('no symbols: no bytes, no padding', out.result().length === 0 && pad === 0);
}

{
  const out = new H.ByteOut(0);
  out.u8(0xff);
  H.packBits([0], 1, [1], [3], 3, out);
  check('packing appends after existing bytes', bitString(out.result()) === '1111111100100000');
}

{
  const r = rng(6);
  let ok = true;
  for (let t = 0; t < 300; t++) {
    const k = 1 + Math.floor(r() * 20);
    const lenOf = Array.from({ length: k }, () => 1 + Math.floor(r() * 48));
    const codeOf = lenOf.map((l) => Math.floor(r() * Math.pow(2, l)));
    const count = Math.floor(r() * 200);
    const symbols = Array.from({ length: count }, () => Math.floor(r() * k));
    let expected = '';
    let totalBits = 0;
    for (const s of symbols) {
      expected += codeOf[s].toString(2).padStart(lenOf[s], '0');
      totalBits += lenOf[s];
    }
    const out = new H.ByteOut(0);
    const pad = H.packBits(symbols, count, codeOf, lenOf, totalBits, out);
    const got = bitString(out.result());
    if (got !== expected + '0'.repeat(pad) || got.length !== Math.ceil(totalBits / 8) * 8) {
      ok = false;
    }
  }
  check('random codes up to 48 bits pack bit-exactly (300 cases)', ok);
}
