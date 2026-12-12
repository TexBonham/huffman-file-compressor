# js/core: Huffman core

No DOM. Each file is an IIFE that adds exports to `globalThis.HuffCore`; later files use earlier ones through that namespace, so load order matters (see the root CLAUDE.md).

## heap.js

| Export | Contract |
|---|---|
| `new MinHeap(less)` | `less(a, b)` true when `a` comes out first |
| `push(x)`, `pop()`, `peek()`, `size` | O(log n) push/pop; `pop()` on empty returns `undefined` |

## huffman-tree.js

| Export | Contract |
|---|---|
| `MAX_CODE_LEN` | 48 |
| `codeLengths(freqs)` | `{lengths: Uint8Array, merges}`; zero counts get length 0, a lone symbol gets 1; ties break by node id; throws past 48 bits |
| `canonicalOrder(lengths)` | used symbols sorted by (length, symbol) |
| `canonicalCodes(orderLens)` | codes for lengths already in canonical order |
| `codeString(code, len)` | zero-padded binary string |
| `buildCode(freq)` | `{lengths, order, orderLens, codes, codeOf, totalBits, merges}` |

## bitio.js

| Export | Contract |
|---|---|
| `new ByteOut(capacity)` | growable; `u8`, `u32`, `u64` (to 2^53), `varint`, `bytes(arr)`, `result()`; `.p` is the write position |
| `new ByteIn(bytes)` | same readers plus `bytes(n)`; throws "truncated" past the end; `.p` is the read position |
| `packBits(symbols, count, codeOf, lenOf, totalBits, out)` | appends codewords MSB-first, returns padding bits |

## huf-format.js

| Export | Contract |
|---|---|
| `MAGIC`, `MODE_BYTE`, `MODE_WORD`, `HEADER_FIXED`, `LOOKUP_BITS` | format constants |
| `writeHeader(out, mode, origLen, symCount, n)` | the 25 fixed bytes |
| `byteFreqs(bytes)` | 256 counts |
| `compressBytes(bytes, freq?)` | `{file, headerBytes, payloadBytes, padBits, code}` |
| `compress(bytes, mode)` | dispatches to byte or word mode |
| `readHeader(file)` | `{mode, origLen, symCount, n, orderLens, symbols, headerBytes}`; validates signature, mode, truncation |
| `buildDecoder(orderLens)` | validates lengths, order and Kraft sum; builds the `LOOKUP_BITS` fast table |
| `unpackSymbols(payload, count, dec, onSymbol)` | calls `onSymbol(tableIndex)` per symbol |
| `decompress(file)` | `{bytes, header, payloadBytes}`; throws on any inconsistency |
| `equalBytes(a, b)` | byte-wise equality |

## word-mode.js

| Export | Contract |
|---|---|
| `MAX_TOKEN` | 64 |
| `byteClass(b)` | 0 word (letters, digits, `_`, bytes ≥ 128), 1 whitespace, 2 punctuation |
| `tokenize(bytes)` | `{ids, count, vocab, freq}`; vocab ids in first-appearance order; joining tokens gives the input back |
| `compressWords(bytes, tokens?)` | same shape as `compressBytes`, plus `tok` |

## analysis.js

| Export | Contract |
|---|---|
| `entropy(freq, total)` | order-0 entropy in bits; 0 when total is 0 |
| `analyze(bytes)` | both modes, round-trip checks, fixed-length baselines, code table, top 150 words, `charFile`, `wordFile` |
| `shuffled(bytes, seed)` | seeded Fisher-Yates copy; input untouched |
