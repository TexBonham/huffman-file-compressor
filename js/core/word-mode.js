(function (H) {
  'use strict';

  // Longer runs are split so one huge token cannot dominate the stored vocabulary.
  const MAX_TOKEN = 64;

  const WORD = 0;
  const SPACE = 1;
  const PUNCT = 2;

  // Bytes >= 128 count as word bytes so multi-byte UTF-8 letters stay inside words.
  function byteClass(b) {
    if ((b >= 48 && b <= 57) || (b >= 65 && b <= 90) || (b >= 97 && b <= 122) || b === 95 || b >= 128) {
      return WORD;
    }
    if (b === 32 || b === 9 || b === 10 || b === 13) {
      return SPACE;
    }
    return PUNCT;
  }

  // Runs of one class become tokens; joining vocab[ids[i]] gives back the input exactly.
  function tokenize(bytes) {
    const ids = new Uint32Array(Math.max(bytes.length, 1));
    const map = new Map();
    const vocab = [];
    const freq = [];
    let count = 0;
    let i = 0;
    while (i < bytes.length) {
      const c = byteClass(bytes[i]);
      let j = i + 1;
      while (j < bytes.length && j - i < MAX_TOKEN && byteClass(bytes[j]) === c) {
        j += 1;
      }
      const key = String.fromCharCode.apply(null, bytes.subarray(i, j));
      let id = map.get(key);
      if (id === undefined) {
        id = vocab.length;
        map.set(key, id);
        vocab.push(bytes.slice(i, j));
        freq.push(0);
      }
      freq[id] += 1;
      ids[count] = id;
      count += 1;
      i = j;
    }
    return { ids, count, vocab, freq };
  }

  function compressWords(bytes, tokens) {
    const tok = tokens || tokenize(bytes);
    const code = H.buildCode(tok.freq);
    const out = new H.ByteOut(H.HEADER_FIXED + Math.ceil(code.totalBits / 8) + 1024);
    H.writeHeader(out, H.MODE_WORD, bytes.length, tok.count, code.order.length);
    for (let i = 0; i < code.order.length; i++) {
      const token = tok.vocab[code.order[i]];
      out.u8(code.orderLens[i]);
      out.varint(token.length);
      out.bytes(token);
    }
    const headerBytes = out.p;
    const padBits = H.packBits(tok.ids, tok.count, code.codeOf, code.lengths, code.totalBits, out);
    return { file: out.result(), headerBytes, payloadBytes: out.p - headerBytes, padBits, code, tok };
  }

  Object.assign(H, { MAX_TOKEN, byteClass, tokenize, compressWords });
})(globalThis.HuffCore = globalThis.HuffCore || {});
