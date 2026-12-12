'use strict';

const H = require('./load-core.js');
const { check, throws, rng, randomBytes, bytesOf } = require('./harness.js');

const TWO_32 = 4294967296;

function roundTrips(bytes) {
  return H.equalBytes(H.decompress(H.compressBytes(bytes).file).bytes, bytes);
}

// Written only from the documented layout, sharing no code with the real decoder.
function specDecode(file) {
  const dv = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const magic = String.fromCharCode(file[0], file[1], file[2], file[3]);
  const mode = file[4];
  const origLen = dv.getUint32(5) * TWO_32 + dv.getUint32(9);
  const symCount = dv.getUint32(13) * TWO_32 + dv.getUint32(17);
  const n = dv.getUint32(21);
  const table = new Map();
  let code = 0;
  let prev = 0;
  for (let i = 0; i < n; i++) {
    const sym = file[25 + 2 * i];
    const len = file[26 + 2 * i];
    if (i > 0) {
      code += 1;
    }
    code *= Math.pow(2, len - prev);
    prev = len;
    table.set(code.toString(2).padStart(len, '0'), sym);
  }
  let bits = '';
  for (const byte of file.subarray(25 + 2 * n)) {
    bits += byte.toString(2).padStart(8, '0');
  }
  const out = [];
  let cur = '';
  for (const bit of bits) {
    if (out.length === symCount) {
      break;
    }
    cur += bit;
    if (table.has(cur)) {
      out.push(table.get(cur));
      cur = '';
    }
  }
  return { magic, mode, origLen, symCount, n, bytes: Uint8Array.from(out) };
}

function setU64(file, offset, value) {
  const copy = file.slice();
  const dv = new DataView(copy.buffer);
  dv.setUint32(offset, Math.floor(value / TWO_32));
  dv.setUint32(offset + 4, value >>> 0);
  return copy;
}

function handMade(entries, symCount, origLen, payload) {
  const out = new H.ByteOut(0);
  H.writeHeader(out, H.MODE_BYTE, origLen, symCount, entries.length);
  for (const [sym, len] of entries) {
    out.u8(sym);
    out.u8(len);
  }
  out.bytes(Uint8Array.from(payload));
  return out.result();
}

function fibonacciBytes(n) {
  const f = [1, 1];
  while (f.length < n) {
    f.push(f[f.length - 1] + f[f.length - 2]);
  }
  const total = f.reduce((a, b) => a + b, 0);
  const b = new Uint8Array(total);
  let p = 0;
  f.forEach((count, sym) => {
    b.fill(sym, p, p + count);
    p += count;
  });
  return b;
}

{
  const all256 = new Uint8Array(768);
  for (let i = 0; i < all256.length; i++) {
    all256[i] = i % 256;
  }
  check('round trip: empty file', roundTrips(new Uint8Array(0)));
  check('round trip: one byte', roundTrips(bytesOf('a')));
  check('round trip: one repeated byte', roundTrips(bytesOf('a'.repeat(1000))));
  check('round trip: two symbols', roundTrips(bytesOf('abababbbbba')));
  check('round trip: all 256 byte values', roundTrips(all256));
  check('round trip: UTF-8 text', roundTrips(bytesOf('Ñandú, 日本語のテキスト, emoji 🙂🙂, ünïcödé.\n\tTabs and   spaces.')));
  check('round trip: only zero bytes', roundTrips(new Uint8Array(500)));
  check('round trip: only 0xFF bytes', roundTrips(new Uint8Array(500).fill(255)));
}

{
  const r = rng(7);
  let ok = true;
  for (let t = 0; t < 250; t++) {
    const b = randomBytes(r, Math.floor(r() * 6000), 1 + Math.floor(r() * 256), r() * 4);
    if (!roundTrips(b)) {
      ok = false;
    }
  }
  check('round trip: 250 random files of skewed bytes', ok);
  check('round trip: 1 MB of uniform random bytes', roundTrips(randomBytes(r, 1 << 20, 256, 0)));
}

{
  const b = fibonacciBytes(30);
  const c = H.compressBytes(b);
  check('Fibonacci counts use codes longer than the lookup table', Math.max(...c.code.orderLens) > H.LOOKUP_BITS);
  check('round trip: 29-bit codes take the slow decode path', roundTrips(b));
}

{
  const text = bytesOf('abracadabra alakazam abracadabra');
  const c = H.compressBytes(text);
  const s = specDecode(c.file);
  check('header: magic is HUF1', s.magic === 'HUF1');
  check('header: mode 0', s.mode === H.MODE_BYTE);
  check('header: original length', s.origLen === text.length);
  check('header: symbol count', s.symCount === text.length);
  check('header: one entry per distinct byte', s.n === new Set(text).size);
  check('a decoder written from the spec alone reads the file', H.equalBytes(s.bytes, text));
  check('file size = 25 + 2n + payload', c.file.length === 25 + 2 * s.n + Math.ceil(c.code.totalBits / 8));
  check('header + payload sizes add up', c.headerBytes + c.payloadBytes === c.file.length);
}

{
  const r = rng(8);
  let ok = true;
  for (let t = 0; t < 60; t++) {
    const b = randomBytes(r, 1 + Math.floor(r() * 3000), 2 + Math.floor(r() * 200), r() * 3);
    if (!H.equalBytes(specDecode(H.compressBytes(b).file).bytes, b)) {
      ok = false;
    }
  }
  check('spec-only decoder agrees on 60 random files', ok);
}

{
  const b = bytesOf('the same input twice');
  check('same input, same bytes', H.equalBytes(H.compressBytes(b).file, H.compressBytes(b).file));
  check('compress(bytes, MODE_BYTE) = compressBytes', H.equalBytes(H.compress(b, H.MODE_BYTE).file, H.compressBytes(b).file));
  const h = H.readHeader(H.compressBytes(b).file);
  check('readHeader: table is in canonical order', h.orderLens.every((l, i) => i === 0 || l >= h.orderLens[i - 1]));
}

{
  const good = H.compressBytes(bytesOf('hello hello hello world')).file;
  const badMagic = good.slice();
  badMagic[0] = 0x58;
  throws('wrong signature is rejected', () => H.decompress(badMagic), /HUF1/);
  const badMode = good.slice();
  badMode[4] = 7;
  throws('unknown mode is rejected', () => H.decompress(badMode), /mode 7/);
  throws('empty file is rejected', () => H.decompress(new Uint8Array(0)), /HUF1|truncated/);
  throws('truncated header is rejected', () => H.decompress(good.subarray(0, 20)), /truncated/);
  throws('truncated table is rejected', () => H.decompress(good.subarray(0, 28)), /truncated/);
  throws('truncated payload is rejected', () => H.decompress(good.subarray(0, good.length - 2)), /Payload ends/);
  throws('stored length shorter than the data is rejected', () => H.decompress(setU64(good, 5, 3)), /Decoded/);
  throws('stored length longer than the data is rejected', () => H.decompress(setU64(good, 5, 999)), /Decoded/);
}

{
  throws('table out of canonical order is rejected', () => H.decompress(handMade([[97, 2], [98, 1], [99, 2]], 3, 3, [0])), /canonical order/);
  throws('code length 0 is rejected', () => H.decompress(handMade([[97, 0], [98, 1]], 2, 2, [0])), /Invalid code length/);
  throws('code length over 48 is rejected', () => H.decompress(handMade([[97, 1], [98, 49]], 2, 2, [0])), /Invalid code length/);
  throws('lengths that over-fill the code space are rejected', () => H.decompress(handMade([[97, 1], [98, 1], [99, 1]], 3, 3, [0])), /not a valid prefix code/);
  throws('symbols with an empty table are rejected', () => H.decompress(handMade([], 4, 4, [0])), /empty code table/);
  check('an empty file with an empty table is fine', H.decompress(handMade([], 0, 0, [])).bytes.length === 0);
  const incomplete = H.decompress(handMade([[97, 2], [98, 2]], 3, 3, [0b00010000]));
  check('incomplete code space still decodes valid codewords', String.fromCharCode(...incomplete.bytes) === 'aba');
  throws('a codeword outside an incomplete code is rejected', () => H.decompress(handMade([[97, 2], [98, 2]], 1, 1, [0b11000000])), /Invalid codeword/);
}
