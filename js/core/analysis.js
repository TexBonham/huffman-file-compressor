(function (H) {
  'use strict';

  const TOP_WORDS = 150;

  function entropy(freq, total) {
    if (total === 0) {
      return 0;
    }
    let h = 0;
    for (const f of freq) {
      if (f > 0) {
        const p = f / total;
        h -= p * Math.log2(p);
      }
    }
    return h;
  }

  function perUnit(value, units) {
    if (units === 0) {
      return 0;
    }
    return value / units;
  }

  function now() {
    if (typeof performance !== 'undefined') {
      return performance.now();
    }
    return Date.now();
  }

  function byteTable(ch, freq) {
    return ch.code.order.map((s, i) => ({
      sym: s,
      freq: freq[s],
      len: ch.code.orderLens[i],
      bits: H.codeString(ch.code.codes[i], ch.code.orderLens[i]),
    }));
  }

  function topWords(wd, tok) {
    const positions = wd.code.order.map((s, i) => i);
    positions.sort((a, b) => tok.freq[wd.code.order[b]] - tok.freq[wd.code.order[a]]);
    return positions.slice(0, TOP_WORDS).map((i) => {
      const s = wd.code.order[i];
      return {
        token: tok.vocab[s],
        freq: tok.freq[s],
        len: wd.code.orderLens[i],
        bits: H.codeString(wd.code.codes[i], wd.code.orderLens[i]),
      };
    });
  }

  function lengthHistogram(ch) {
    const hist = {};
    for (const len of ch.code.orderLens) {
      hist[len] = (hist[len] || 0) + 1;
    }
    return hist;
  }

  function analyze(bytes) {
    const N = bytes.length;
    const freq = H.byteFreqs(bytes);
    let k = 0;
    for (const f of freq) {
      if (f > 0) {
        k += 1;
      }
    }
    const H0 = entropy(freq, N);

    const t0 = now();
    const ch = H.compressBytes(bytes, freq);
    const t1 = now();
    const chBack = H.decompress(ch.file);
    const t2 = now();
    const tok = H.tokenize(bytes);
    const wd = H.compressWords(bytes, tok);
    const wdBack = H.decompress(wd.file);

    const fixedBits = Math.max(1, Math.ceil(Math.log2(Math.max(k, 2))));
    const Hw = entropy(tok.freq, tok.count);

    return {
      N,
      k,
      H0,
      fixed8Bytes: N,
      fixedBits,
      // Payload plus a k-byte table saying which byte each fixed code stands for.
      fixedLogBytes: Math.ceil((N * fixedBits) / 8) + k,
      entropyBytes: Math.ceil((N * H0) / 8),
      char: {
        fileBytes: ch.file.length,
        headerBytes: ch.headerBytes,
        payloadBytes: ch.payloadBytes,
        padBits: ch.padBits,
        avgLen: perUnit(ch.code.totalBits, N),
        maxLen: Math.max(0, ...ch.code.orderLens),
        merges: ch.code.merges,
        roundTrip: H.equalBytes(chBack.bytes, bytes),
        encodeMs: t1 - t0,
        decodeMs: t2 - t1,
        table: byteTable(ch, freq),
        lengthHist: lengthHistogram(ch),
      },
      word: {
        fileBytes: wd.file.length,
        headerBytes: wd.headerBytes,
        payloadBytes: wd.payloadBytes,
        tokens: tok.count,
        vocab: tok.vocab.length,
        Hw,
        entropyBytes: Math.ceil((tok.count * Hw) / 8),
        bitsPerByte: perUnit(wd.file.length * 8, N),
        roundTrip: H.equalBytes(wdBack.bytes, bytes),
        top: topWords(wd, tok),
      },
      charFile: ch.file,
      wordFile: wd.file,
    };
  }

  // Seeded xorshift Fisher-Yates: the shuffle test must be repeatable.
  function shuffled(bytes, seed) {
    const a = bytes.slice();
    let x = (seed >>> 0) || 0x9e3779b9;
    for (let i = a.length - 1; i > 0; i--) {
      x ^= x << 13;
      x >>>= 0;
      x ^= x >>> 17;
      x ^= x << 5;
      x >>>= 0;
      const j = x % (i + 1);
      const t = a[i];
      a[i] = a[j];
      a[j] = t;
    }
    return a;
  }

  Object.assign(H, { entropy, analyze, shuffled });
})(globalThis.HuffCore = globalThis.HuffCore || {});
