'use strict';

const H = require('./load-core.js');
const { check, rng, randomBytes, bytesOf } = require('./harness.js');

const PROSE = bytesOf(('It was the best of times, it was the worst of times, it was the age of wisdom. ').repeat(30));

function counts(bytes) {
  return H.byteFreqs(bytes).join(',');
}

{
  check('entropy of an empty table is 0', H.entropy([0, 0], 0) === 0);
  check('entropy of one symbol is 0', H.entropy([0, 9, 0], 9) === 0);
  check('entropy of two equal symbols is 1 bit', H.entropy([4, 4], 8) === 1);
  check('entropy of 256 equal symbols is 8 bits', Math.abs(H.entropy(new Array(256).fill(3), 768) - 8) < 1e-12);
  check('entropy of 1/2, 1/4, 1/4 is 1.5 bits', H.entropy([2, 1, 1], 4) === 1.5);
}

{
  const a = H.analyze(new Uint8Array(0));
  check('empty input: N 0, no symbols', a.N === 0 && a.k === 0 && a.H0 === 0);
  check('empty input: both modes round trip', a.char.roundTrip && a.word.roundTrip);
  check('empty input: average length 0, no table', a.char.avgLen === 0 && a.char.table.length === 0);
  check('empty input: header only', a.char.fileBytes === H.HEADER_FIXED && a.char.payloadBytes === 0);
}

{
  const a = H.analyze(bytesOf('a'));
  check('one byte: one symbol, 1-bit code', a.k === 1 && a.char.avgLen === 1 && a.char.table[0].bits === '0');
  check('one byte: fixed baseline uses 1 bit', a.fixedBits === 1);
  check('one byte: round trips', a.char.roundTrip && a.word.roundTrip);
}

{
  const a = H.analyze(PROSE);
  check('prose: both modes round trip', a.char.roundTrip && a.word.roundTrip);
  check('prose: H0 <= average length < H0 + 1', a.H0 <= a.char.avgLen && a.char.avgLen < a.H0 + 1);
  check('prose: fixed bits = ceil(log2 k)', a.fixedBits === Math.ceil(Math.log2(a.k)));
  check('prose: fixed-length size = payload + k-byte alphabet', a.fixedLogBytes === Math.ceil((a.N * a.fixedBits) / 8) + a.k);
  check('prose: entropy bound in bytes', a.entropyBytes === Math.ceil((a.N * a.H0) / 8));
  check('prose: Huffman beats both fixed-length codes', a.char.fileBytes < a.fixedLogBytes && a.char.fileBytes < a.fixed8Bytes);
  check('prose: header + payload = file', a.char.headerBytes + a.char.payloadBytes === a.char.fileBytes);
  check('prose: table has one row per distinct byte', a.char.table.length === a.k);
  check('prose: table is in canonical order', a.char.table.every((r, i) => i === 0 || r.len >= a.char.table[i - 1].len));
  check('prose: length histogram counts every symbol', Object.values(a.char.lengthHist).reduce((s, n) => s + n, 0) === a.k);
  check('prose: k leaves take k - 1 merges', a.char.merges === a.k - 1);
  check('prose: top words sorted by count', a.word.top.every((w, i) => i === 0 || w.freq <= a.word.top[i - 1].freq));
  check('prose: word codes beat byte codes on repetitive text', a.word.fileBytes < a.char.fileBytes);
  check('prose: files returned match the sizes', a.charFile.length === a.char.fileBytes && a.wordFile.length === a.word.fileBytes);
}

{
  const big = new Uint8Array(256 * 80);
  for (let i = 0; i < big.length; i++) {
    big[i] = i % 256;
  }
  const a = H.analyze(big);
  check('uniform bytes: H0 = 8 and 8-bit codes', Math.abs(a.H0 - 8) < 1e-9 && a.char.avgLen === 8);
  check('uniform bytes: Huffman cannot beat 8 bits', a.char.fileBytes > a.fixed8Bytes);
}

{
  const words = [];
  for (let i = 0; i < 400; i++) {
    words.push('w' + i);
  }
  const a = H.analyze(bytesOf(words.join(' ')));
  check('top words list is capped at 150', a.word.top.length === 150 && a.word.vocab > 150);
}

{
  const r = rng(14);
  const b = randomBytes(r, 50000, 60, 2);
  const original = b.slice();
  const s1 = H.shuffled(b, 482);
  const s2 = H.shuffled(b, 482);
  check('shuffle keeps the length', s1.length === b.length);
  check('shuffle keeps every byte count', counts(s1) === counts(b));
  check('shuffle is repeatable for one seed', H.equalBytes(s1, s2));
  check('shuffle changes the order', !H.equalBytes(s1, b));
  check('different seeds give different orders', !H.equalBytes(s1, H.shuffled(b, 7)));
  check('shuffle does not modify its input', H.equalBytes(b, original));
  check('shuffle of an empty input is empty', H.shuffled(new Uint8Array(0), 1).length === 0);
  check('shuffle of one byte is that byte', H.shuffled(Uint8Array.from([42]), 1)[0] === 42);
  check('byte Huffman size is unchanged by shuffling', H.compressBytes(s1).file.length === H.compressBytes(b).file.length);
}
