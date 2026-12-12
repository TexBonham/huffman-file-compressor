# js: page and worker

## tasks.js

`HuffTasks.run(msg)` runs one request (`analyze`, `decompress`, `compress`) against `HuffCore`. Loaded by both the page and the worker; add new requests here only.

## worker.js

`importScripts` the core and `tasks.js`, answers `{id, ...request}` with `{id, ok, result | error}`, and transfers `charFile`, `wordFile` and `bytes` buffers.

## app.js (Avery)

`window.HuffApp`:

| Member | Contract |
|---|---|
| `on(event, fn)` | register a `start`, `analyzed` or `render` hook (root CLAUDE.md) |
| `call(msg)` | runs a request in the worker, or on the main thread if no worker; the caller keeps its bytes |
| `analyzeFile(name, bytes, show = true)` | analyze, run hooks, show it unless `show === false` |
| `saveFile(name, data)` | downloads capability inside a claude.ai artifact, else an `<a download>` |
| `toast(msg)`, `setStatus(msg, isError)` | user messages |
| `usingWorker()`, `getCurrent()` | state |
| `exampleName`, `exampleText`, `format` | shared example and `{fmtInt, fmtBytes, bpc, esc}` |

Sections (read with `offset`, `limit 80`):

| Line | Section |
|---:|---|
| 25 | Formatting |
| 77 | Toast |
| 97 | Extension hooks |
| 107 | Core calls (worker and fallback) |
| 177 | Saving files (downloads capability, zip wrapper) |
| 329 | State and analysis |
| 361 | Rendering (tiles, code table, tree, bit view) |
| 545 | Decompress |
| 632 | Events |
| 719 | Public API and start |

## experiments.js (Ryan)

Uses only `HuffApp` and `HuffCore`. Hooks: `analyzed` adds `item.gzip` and a corpus row; `render` draws the size chart and gap notes; `start` analyzes the generated samples.

| Line | Section |
|---:|---|
| 16 | gzip baseline (pako, else CompressionStream) |
| 34 | Sample corpora (seeded) |
| 141 | Size by method and gap notes |
| 224 | Shuffle test |
| 270 | Corpus results and CSV |
| 345 | Wiring |
