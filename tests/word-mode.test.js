'use strict';

const H = require('./load-core.js');
const { check, throws, rng, randomBytes, bytesOf } = require('./harness.js');

const utf8 = new TextDecoder('utf-8');

function tokens(text) {
  const tok = H.tokenize(bytesOf(text));
  return Array.from(tok.ids.subarray(0, tok.count), (id) => utf8.decode(tok.vocab[id]));
}

function rejoins(bytes) {
  const tok = H.tokenize(bytes);
  const parts = [];
  for (let i = 0; i < tok.count; i++) {
    parts.push(...tok.vocab[tok.ids[i]]);
  }
  return H.equalBytes(Uint8Array.from(parts), bytes);
}

function wordRoundTrips(bytes) {
  return H.equalBytes(H.decompress(H.compressWords(bytes).file).bytes, bytes);
}

{
  check('splits words, spaces and punctuation', tokens('Hello, world!').join('|') === 'Hello|,| |world|!');
  check('digits and underscores stay in words', tokens('x_1 = 42;').join('|') === 'x_1| |=| |42|;');
  check('runs of whitespace are one token', tokens('a  \t\n b').join('|') === 'a|  \t\n |b');
  check('runs of punctuation are one token', tokens('wait...?!').join('|') === 'wait|...?!');
  check('UTF-8 letters stay inside words', tokens('naïve café 日本').join('|') === 'naïve| |café| |日本');
  check('empty input has no tokens', H.tokenize(new Uint8Array(0)).count === 0);
}

{
  check('byteClass: letter, digit, underscore are words', [65, 122, 48, 95].every((b) => H.byteClass(b) === 0));
  check('byteClass: space, tab, CR, LF are spaces', [32, 9, 13, 10].every((b) => H.byteClass(b) === 1));
  check('byteClass: other ASCII is punctuation', [33, 45, 64, 126, 0, 127].every((b) => H.byteClass(b) === 2));
  check('byteClass: bytes 128-255 are words', [128, 195, 255].every((b) => H.byteClass(b) === 0));
}

{
  const tok = H.tokenize(bytesOf('x'.repeat(1000)));
  check('a 1000-byte run splits into 64-byte tokens', tok.count === Math.ceil(1000 / H.MAX_TOKEN));
  check('no token is longer than MAX_TOKEN', tok.vocab.every((t) => t.length <= H.MAX_TOKEN));
  check('repeated tokens share one vocabulary entry', tok.vocab.length === 2);
}

{
  const tok = H.tokenize(bytesOf('the cat and the hat and the bat'));
  const the = tok.vocab.findIndex((t) => utf8.decode(t) === 'the');
  check('token counts are tallied', tok.freq[the] === 3);
}

{
  const r = rng(12);
  let ok = true;
  for (let t = 0; t < 200; t++) {
    if (!rejoins(randomBytes(r, Math.floor(r() * 4000), 256, r() * 3))) {
      ok = false;
    }
  }
  check('joining tokens gives back the input (200 random files)', ok);
  check('joining tokens works on UTF-8 text', rejoins(bytesOf('Ñandú 🙂 — ünïcödé, 日本語!\r\n')));
}

{
  check('word round trip: empty file', wordRoundTrips(new Uint8Array(0)));
  check('word round trip: one token', wordRoundTrips(bytesOf('aaaa')));
  check('word round trip: one repeated token', wordRoundTrips(bytesOf('ab '.repeat(500))));
  check('word round trip: only whitespace', wordRoundTrips(bytesOf(' \n\t \r\n ')));
  check('word round trip: UTF-8 text', wordRoundTrips(bytesOf('Ñandú, 日本語のテキスト, emoji 🙂🙂.\n')));
  check('word round trip: long runs', wordRoundTrips(bytesOf('y'.repeat(5000) + '!!!!' + ' '.repeat(300))));
  const r = rng(13);
  let ok = true;
  for (let t = 0; t < 150; t++) {
    if (!wordRoundTrips(randomBytes(r, Math.floor(r() * 5000), 1 + Math.floor(r() * 256), r() * 3))) {
      ok = false;
    }
  }
  check('word round trip: 150 random files', ok);
  check('word round trip: 256 KB random bytes', wordRoundTrips(randomBytes(r, 1 << 18, 256, 0)));
}

{
  const text = bytesOf('the cat sat on the mat. '.repeat(40));
  const c = H.compressWords(text);
  const h = H.readHeader(c.file);
  check('word file: mode byte is 1', c.file[4] === H.MODE_WORD && h.mode === H.MODE_WORD);
  check('word file: one table entry per distinct token', h.n === c.tok.vocab.length);
  check('word file: symbol count is the token count', h.symCount === c.tok.count);
  check('word file: original length', h.origLen === text.length);
  check('compress(bytes, MODE_WORD) uses word mode', H.compress(text, H.MODE_WORD).file[4] === H.MODE_WORD);
  check('repetitive text: word codes beat byte codes', c.file.length < H.compressBytes(text).file.length);
}

{
  const good = H.compressWords(bytesOf('one two three two one')).file;
  const short = good.slice();
  new DataView(short.buffer).setUint32(9, 5);
  throws('word data longer than the stored length is rejected', () => H.decompress(short), /longer than the stored length/);
  const badMode = good.slice();
  badMode[4] = 7;
  throws('modes other than 0 and 1 are still rejected', () => H.decompress(badMode), /Unknown mode 7/);
  throws('truncated token in the table is rejected', () => H.decompress(good.subarray(0, 30)), /truncated/);
}
