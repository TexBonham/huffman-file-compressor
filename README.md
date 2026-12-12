# Huffman File Compressor

COMP 482 · Group 4

A browser app that compresses and decompresses text files with Huffman codes. It builds the code greedily with a min-heap, stores it inside each `.huf` file as a canonical code-length table, and compares the result against fixed-length codes, a word-level Huffman code and gzip. The project proposal is in [docs/proposal.pdf](docs/proposal.pdf).

## Run it

- **GitHub Pages:** in the repository's Settings → Pages, choose *Deploy from a branch*, branch `main`, folder `/ (root)`. The site is static, so nothing else is needed.
- **Local server:** `npm run serve`, then open http://localhost:8000. This runs compression in a Web Worker and enables the "Source code" sample.
- **From disk:** open `index.html` directly. Browsers block Web Workers on `file://`, so compression runs on the main thread; everything else works.

## Use it

1. Drop one or more text files on **Compress**, or paste text. Each file is compressed in byte mode and word mode, and both are decoded again to verify the round trip.
2. **Save .huf (byte codes)** or **Save .huf (word codes)** writes the compressed file.
3. Drop a `.huf` file on **Decompress** to get the original back. The page shows the header fields and a SHA-256 of the output.
4. **Shuffle test** shuffles the file's characters and compresses it again with Huffman and gzip.
5. Every analyzed file is added to **Corpus results**; **Copy CSV** and **Save CSV** export the table for the report.

## Team

| Member | GitHub | Section |
|---|---|---|
| Tex Bonham | [TexBonham](https://github.com/TexBonham) | Min-heap, tree building and canonical codes |
| Jay Patel | [jaypatel17486](https://github.com/jaypatel17486) | Bit packing, `.huf` file format, decompressor and tests |
| Avery Lopez | [Obedozah](https://github.com/Obedozah) | Web interface, Web Worker and deployment |
| Jordan Freedman | [jordan-f-21](https://github.com/jordan-f-21) | Prefix-property proof and word-level Huffman |
| Ryan Hadzinsky | [ryanhadzinsky](https://github.com/ryanhadzinsky) | Corpora, experiments, gzip comparison and charts |

## Project layout

| Path | Contents | Section |
|---|---|---|
| `index.html`, `css/style.css` | Page markup and styles | Avery |
| `js/app.js` | Input, compress, decompress, saving files, results views | Avery |
| `js/tasks.js` | Requests the page sends to the core | Avery |
| `js/worker.js` | Runs the core in a Web Worker | Avery |
| `js/experiments.js` | Sample corpora, gzip baseline, size chart, shuffle test, corpus table | Ryan |
| `js/core/heap.js` | Binary min-heap | Tex |
| `js/core/huffman-tree.js` | Greedy tree building, code lengths, canonical codes | Tex |
| `js/core/bitio.js` | Byte buffers and bit packing | Jay |
| `js/core/huf-format.js` | `.huf` format, encoder and decoder | Jay |
| `js/core/word-mode.js` | Tokenizer and word-level Huffman | Jordan |
| `js/core/analysis.js` | Entropy, fixed-length baselines, shuffle | Ryan |
| `tests/` | One test file per module, plus the runner | Each section's owner |
| `docs/` | Proposal and written documentation | Team |
| `CLAUDE.md` files | Quick-reference tables for the code | Tex |

## Tests

```
npm test
```

Runs every `tests/*.test.js` file with Node 18 or later. Random inputs come from a seeded generator, so every run checks the same cases.

## The .huf format

A `.huf` file is self-contained: the code is stored in its header as a canonical code-length table, so any decoder that follows [docs/file-format.md](docs/file-format.md) can read it without a separate tree.

## Correctness

[docs/prefix-property-proof.md](docs/prefix-property-proof.md) proves that Huffman codes are prefix-free and therefore decode uniquely, that the canonical codes stored in a `.huf` file keep that property, and that Huffman's greedy choice gives an optimal prefix code. `tests/prefix.test.js` checks each claim on random code tables.

## Experiments

The page compares six sizes for every file: fixed 8-bit, fixed ⌈log₂ k⌉-bit, the order-0 entropy bound, byte-level Huffman, word-level Huffman and gzip -9. Four sample corpora (prose, a server log, CSV data, random bytes) are generated in the page from fixed seeds, and the app's own source is a fifth. The shuffle test permutes a file's characters with a fixed seed: Huffman's size cannot change, so gzip's growth measures how much of its advantage comes from repeated strings.
