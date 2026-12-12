# Huffman File Compressor: quick reference

Static browser app: no build step, no backend, no npm dependencies. COMP 482, Group 4.
Session cost log: `docs/cost-log.md`.

## Key constants

| Name | Value | File |
|---|---|---|
| `MAGIC` | `48 55 46 31` ("HUF1") | js/core/huf-format.js |
| `MODE_BYTE` / `MODE_WORD` | 0 / 1 | js/core/huf-format.js |
| `HEADER_FIXED` | 25 bytes | js/core/huf-format.js |
| `LOOKUP_BITS` | 11 (decoder fast-table width) | js/core/huf-format.js |
| `MAX_CODE_LEN` | 48 bits (JS Number exactness) | js/core/huffman-tree.js |
| `MAX_TOKEN` | 64 bytes | js/core/word-mode.js |
| `TOP_WORDS` | 150 | js/core/analysis.js |
| `SHUFFLE_SEED` | 482 | js/experiments.js |
| `SMALL_FILE` | 4096 bytes (gap-note threshold) | js/experiments.js |
| `TREE_MAX_LEAVES` | 96 | js/app.js |
| `PREVIEW_BYTES` | 2400 | js/app.js |
| `BIT_VIEW_CHARS` / `BIT_STREAM_BITS` | 64 / 360 | js/app.js |

## .huf layout (big-endian)

| Offset | Size | Field |
|---:|---|---|
| 0 | 4 | `HUF1` |
| 4 | 1 | mode (0 bytes, 1 words) |
| 5 | 8 | original length |
| 13 | 8 | symbol count |
| 21 | 4 | table entries n |
| 25 | . | entries, canonical order. Mode 0: `[sym u8][len u8]`. Mode 1: `[len u8][size varint][bytes]` |
| . | . | payload, MSB-first, zero-padded |

Full spec and worked example: `docs/file-format.md`.

## Script load order

`heap → huffman-tree → bitio → huf-format → word-mode → analysis`, then `tasks` (page and worker), then `app` and `experiments` (page only).
Three places must agree: `index.html` script tags, `js/worker.js` importScripts, `tests/load-core.js`.

## Worker requests (`HuffTasks.run`, js/tasks.js)

| type | Input | Returns |
|---|---|---|
| `analyze` | `bytes` | `HuffCore.analyze` result, with `charFile` and `wordFile` copied to their own buffers |
| `decompress` | `bytes` (a .huf) | `{bytes, payloadBytes, header: {mode, origLen, symCount, n, headerBytes, maxLen}}` |
| `compress` | `bytes`, `mode` | `{fileBytes}` |

## Page hooks (`HuffApp.on`, js/app.js)

| Event | Fires | Argument |
|---|---|---|
| `start` | on DOMContentLoaded, before the example is analyzed | none |
| `analyzed` | after every analysis, shown or not | `item {name, bytes, a}`; handlers may add fields (experiments adds `gzip`) |
| `render` | after an item becomes the one shown | `item` |

## Where to find X

| Task | Files, in order |
|---|---|
| Change tree building or tie-breaking | js/core/huffman-tree.js, tests/tree.test.js |
| Change the file format | js/core/huf-format.js, docs/file-format.md, index.html (format table), tests/format.test.js |
| Change tokenizing | js/core/word-mode.js, tests/word-mode.test.js |
| Add a metric | js/core/analysis.js, js/experiments.js, tests/analysis.test.js |
| Add a worker request | js/tasks.js |
| Add a results section | index.html, css/style.css, a module that calls `HuffApp.on` |
| Add a core module | the new file, then all three load-order places above |
| Proof or its checks | docs/prefix-property-proof.md, tests/prefix.test.js |

## Team sections

| Member | Section | Main files |
|---|---|---|
| Tex Bonham | min-heap, tree, canonical codes | js/core/heap.js, js/core/huffman-tree.js |
| Jay Patel | bit packing, .huf format, decoder, tests | js/core/bitio.js, js/core/huf-format.js |
| Jordan Freedman | prefix-property proof, word-level Huffman | docs/prefix-property-proof.md, js/core/word-mode.js |
| Ryan Hadzinsky | corpora, experiments, gzip, charts | js/core/analysis.js, js/experiments.js |
| Avery Lopez | web interface, Web Worker, deployment | index.html, css/style.css, js/app.js, js/tasks.js, js/worker.js |

## Conventions

- Braces on every control-flow body, no `var`, no `?:` ternaries, comments only for a non-obvious why.
- `npm test` runs every `tests/*.test.js`; random inputs use the seeded `rng` in tests/harness.js.
