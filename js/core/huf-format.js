// .huf layout, integers big-endian:
//   0   4  magic "HUF1"
//   4   1  mode: 0 = byte symbols, 1 = word tokens
//   5   8  original length in bytes
//   13  8  number of encoded symbols
//   21  4  number of table entries n
//   25  .  n entries in canonical order (code length, then symbol)
//            mode 0: [symbol u8][length u8]
//            mode 1: [length u8][token size varint][token bytes]
//   .   .  payload: codewords MSB-first, last byte zero-padded
// Only code lengths are stored; the decoder rebuilds the canonical codes from
// them, so the file is self-contained and needs no separate tree.
(function (H) {
  'use strict';

  const MAGIC = [0x48, 0x55, 0x46, 0x31];
  const MODE_BYTE = 0;
  const MODE_WORD = 1;
  const HEADER_FIXED = 25;
  const LOOKUP_BITS = 11;

  function writeHeader(out, mode, origLen, symCount, n) {
    out.bytes(MAGIC);
    out.u8(mode);
    out.u64(origLen);
    out.u64(symCount);
    out.u32(n);
  }

  function byteFreqs(bytes) {
    const f = new Array(256).fill(0);
    for (let i = 0; i < bytes.length; i++) {
      f[bytes[i]] += 1;
    }
    return f;
  }

  function compressBytes(bytes, freq) {
    const counts = freq || byteFreqs(bytes);
    const code = H.buildCode(counts);
    const out = new H.ByteOut(HEADER_FIXED + 2 * code.order.length + Math.ceil(code.totalBits / 8));
    writeHeader(out, MODE_BYTE, bytes.length, bytes.length, code.order.length);
    for (let i = 0; i < code.order.length; i++) {
      out.u8(code.order[i]);
      out.u8(code.orderLens[i]);
    }
    const headerBytes = out.p;
    const padBits = H.packBits(bytes, bytes.length, code.codeOf, code.lengths, code.totalBits, out);
    return { file: out.result(), headerBytes, payloadBytes: out.p - headerBytes, padBits, code };
  }

  function compress(bytes, mode) {
    if (mode === MODE_WORD) {
      return H.compressWords(bytes);
    }
    return compressBytes(bytes);
  }

  function readHeader(file) {
    const r = new H.ByteIn(file);
    for (let i = 0; i < MAGIC.length; i++) {
      if (r.u8() !== MAGIC[i]) {
        throw new Error('Not a .huf file (missing "HUF1" signature)');
      }
    }
    const mode = r.u8();
    if (mode !== MODE_BYTE && mode !== MODE_WORD) {
      throw new Error('Unknown mode ' + mode);
    }
    const origLen = r.u64();
    const symCount = r.u64();
    const n = r.u32();
    const orderLens = new Array(n);
    const symbols = new Array(n);
    for (let i = 0; i < n; i++) {
      if (mode === MODE_BYTE) {
        symbols[i] = r.u8();
        orderLens[i] = r.u8();
      } else {
        orderLens[i] = r.u8();
        symbols[i] = r.bytes(r.varint()).slice();
      }
    }
    if (symCount > 0 && n === 0) {
      throw new Error('File has symbols but an empty code table');
    }
    return { mode, origLen, symCount, n, orderLens, symbols, headerBytes: r.p };
  }

  function buildDecoder(orderLens) {
    let maxLen = 0;
    for (let i = 0; i < orderLens.length; i++) {
      const len = orderLens[i];
      if (len < 1 || len > H.MAX_CODE_LEN) {
        throw new Error('Invalid code length ' + len + ' in table');
      }
      if (i > 0 && len < orderLens[i - 1]) {
        throw new Error('Table is not in canonical order');
      }
      maxLen = Math.max(maxLen, len);
    }
    const counts = new Array(maxLen + 1).fill(0);
    let kraft = 0;
    for (const len of orderLens) {
      counts[len] += 1;
      kraft += Math.pow(2, -len);
    }
    // Lengths that over-fill the code space cannot come from any prefix code,
    // so a damaged table is caught here instead of decoding garbage.
    if (kraft > 1) {
      throw new Error('Code-length table is not a valid prefix code');
    }
    const T = Math.min(maxLen, LOOKUP_BITS);
    const tSym = new Int32Array(1 << T).fill(-1);
    const tLen = new Uint8Array(1 << T);
    const codes = H.canonicalCodes(orderLens);
    for (let i = 0; i < orderLens.length; i++) {
      const len = orderLens[i];
      if (len <= T) {
        const span = 1 << (T - len);
        const start = codes[i] * span;
        tSym.fill(i, start, start + span);
        tLen.fill(len, start, start + span);
      }
    }
    return { counts, maxLen, T, tSym, tLen };
  }

  function readBit(payload, bitPos) {
    return (payload[bitPos >> 3] >> (7 - (bitPos & 7))) & 1;
  }

  // Codes up to LOOKUP_BITS long resolve with one table lookup; longer ones fall
  // back to the canonical bit-by-bit walk (the method zlib's "puff" uses).
  function unpackSymbols(payload, count, dec, onSymbol) {
    const { counts, maxLen, T, tSym, tLen } = dec;
    const totalBits = payload.length * 8;
    const mask = (1 << T) - 1;
    let bitPos = 0;
    for (let k = 0; k < count; k++) {
      const bi = bitPos >> 3;
      const window24 = ((payload[bi] | 0) << 16) | ((payload[bi + 1] | 0) << 8) | (payload[bi + 2] | 0);
      const peek = (window24 >>> (24 - (bitPos & 7) - T)) & mask;
      let idx = tSym[peek];
      if (idx >= 0) {
        bitPos += tLen[peek];
      } else {
        let code = 0;
        let first = 0;
        let index = 0;
        idx = -1;
        for (let len = 1; len <= maxLen && idx < 0; len++) {
          code += readBit(payload, bitPos);
          bitPos += 1;
          const c = counts[len];
          if (code - first < c) {
            idx = index + (code - first);
          } else {
            index += c;
            first = (first + c) * 2;
            code *= 2;
          }
        }
        if (idx < 0) {
          throw new Error('Invalid codeword in payload');
        }
      }
      if (bitPos > totalBits) {
        throw new Error('Payload ends before all symbols were decoded');
      }
      onSymbol(idx);
    }
    return bitPos;
  }

  function decompress(file) {
    const h = readHeader(file);
    const out = new Uint8Array(h.origLen);
    const payload = file.subarray(h.headerBytes);
    if (h.symCount === 0) {
      return { bytes: out, header: h, payloadBytes: payload.length };
    }
    const dec = buildDecoder(h.orderLens);
    let p = 0;
    if (h.mode === MODE_BYTE) {
      const syms = Uint8Array.from(h.symbols);
      unpackSymbols(payload, h.symCount, dec, (i) => {
        out[p] = syms[i];
        p += 1;
      });
    }
    if (h.mode === MODE_WORD) {
      unpackSymbols(payload, h.symCount, dec, (i) => {
        const token = h.symbols[i];
        if (p + token.length > out.length) {
          throw new Error('Decoded data is longer than the stored length');
        }
        out.set(token, p);
        p += token.length;
      });
    }
    if (p !== h.origLen) {
      throw new Error('Decoded ' + p + ' bytes but the header says ' + h.origLen);
    }
    return { bytes: out, header: h, payloadBytes: payload.length };
  }

  function equalBytes(a, b) {
    if (a.length !== b.length) {
      return false;
    }
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) {
        return false;
      }
    }
    return true;
  }

  Object.assign(H, {
    MAGIC, MODE_BYTE, MODE_WORD, HEADER_FIXED, LOOKUP_BITS,
    writeHeader, byteFreqs, compressBytes, compress, readHeader, buildDecoder, unpackSymbols, decompress, equalBytes,
  });
})(globalThis.HuffCore = globalThis.HuffCore || {});
