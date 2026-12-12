(() => {
  'use strict';

  const app = window.HuffApp;
  const H = window.HuffCore;
  if (!app) {
    return;
  }

  const $ = (s) => document.querySelector(s);
  const { fmtInt, fmtBytes, bpc, esc } = app.format;
  const enc = new TextEncoder();
  const SHUFFLE_SEED = 482;
  const SMALL_FILE = 4096;

  // ===== gzip baseline =======================================================

  let gzipLabel = 'gzip -9';

  async function gzipSize(bytes) {
    if (window.pako) {
      return window.pako.gzip(bytes, { level: 9 }).length;
    }
    if ('CompressionStream' in window) {
      // The built-in stream uses the browser's default level, not -9.
      gzipLabel = 'gzip (browser)';
      const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
      return (await new Response(stream).arrayBuffer()).byteLength;
    }
    gzipLabel = 'gzip (unavailable)';
    return null;
  }

  // ===== Sample corpora ======================================================

  // Seeded so every visitor gets the same corpora and the same numbers.
  function rng(seed) {
    let s = seed;
    return () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function choose(r, list) {
    return list[Math.floor(r() * list.length)];
  }

  function httpStatus(level, r) {
    if (level === 'ERROR') {
      return 500;
    }
    if (level === 'WARN') {
      if (r() < 0.5) {
        return 404;
      }
      return 429;
    }
    if (r() < 0.9) {
      return 200;
    }
    return 201;
  }

  function requestPath(path, r) {
    if (path === '/health') {
      return path;
    }
    return path + '/' + Math.floor(r() * 90000 + 10000);
  }

  function serverLog() {
    const r = rng(7);
    const services = ['api-gateway', 'auth', 'orders', 'payments', 'search', 'inventory'];
    const paths = ['/v1/orders', '/v1/users', '/v1/cart', '/v1/search', '/v1/items', '/health'];
    const levels = ['INFO', 'INFO', 'INFO', 'INFO', 'INFO', 'INFO', 'DEBUG', 'WARN', 'ERROR'];
    const methods = ['GET', 'GET', 'GET', 'POST', 'PUT', 'DELETE'];
    let t = Date.UTC(2026, 9, 31, 14, 0, 0);
    let s = '';
    for (let i = 0; i < 2400; i++) {
      t += Math.floor(r() * 900);
      const level = choose(r, levels);
      const path = requestPath(choose(r, paths), r);
      const status = httpStatus(level, r);
      const ms = Math.floor(r() * r() * 900 + 2);
      const req = Math.floor(r() * 4294967295).toString(16).padStart(8, '0');
      s += `${new Date(t).toISOString()} ${level.padEnd(5)} [${choose(r, services)}] ${choose(r, methods)} ${path} ${status} ${ms}ms req=${req}\n`;
    }
    return enc.encode(s);
  }

  function sensorStatus(r) {
    if (r() < 0.96) {
      return 'ok';
    }
    return 'check';
  }

  function sensorCsv() {
    const r = rng(11);
    let s = 'station_id,timestamp,temp_c,humidity_pct,pressure_hpa,status\n';
    let t = Date.UTC(2026, 9, 1);
    for (let i = 0; i < 2600; i++) {
      t += 300000;
      const station = 'ST-' + String(100 + Math.floor(r() * 12)).padStart(4, '0');
      const temp = (14 + r() * 12).toFixed(1);
      const humidity = Math.floor(35 + r() * 50);
      const pressure = (1005 + r() * 20).toFixed(1);
      s += `${station},${new Date(t).toISOString().slice(0, 16)},${temp},${humidity},${pressure},${sensorStatus(r)}\n`;
    }
    return enc.encode(s);
  }

  function randomBytes() {
    const r = rng(3);
    const b = new Uint8Array(32768);
    for (let i = 0; i < b.length; i++) {
      b[i] = Math.floor(r() * 256);
    }
    return b;
  }

  async function sourceCode() {
    const res = await fetch('js/app.js');
    if (!res.ok) {
      throw new Error('not reachable');
    }
    return new Uint8Array(await res.arrayBuffer());
  }

  const SAMPLES = [
    { name: app.exampleName, label: 'English prose', make: () => enc.encode(app.exampleText) },
    { name: 'sample-server.log', label: 'Server log', make: serverLog },
    { name: 'sample-sensors.csv', label: 'CSV data', make: sensorCsv },
    { name: 'sample-random.bin', label: 'Random bytes', make: randomBytes },
    { name: 'app.js', label: 'Source code (this app)', make: sourceCode },
  ];

  // ===== Size by method ======================================================

  function methodRows(item) {
    const a = item.a;
    return [
      { name: 'Fixed 8-bit', sub: 'one byte per character', v: a.fixed8Bytes, cls: '' },
      { name: `Fixed ${a.fixedBits}-bit`, sub: `⌈log₂ ${a.k}⌉ bits each, plus a ${a.k}-byte alphabet`, v: a.fixedLogBytes, cls: '' },
      { name: 'Entropy bound H₀', sub: 'best possible for any byte-by-byte code', v: a.entropyBytes, cls: 'bound' },
      { name: 'Huffman, byte codes', sub: `${fmtInt(a.char.headerBytes)} B table + ${fmtInt(a.char.payloadBytes)} B payload`, v: a.char.fileBytes, cls: 'huff' },
      { name: 'Huffman, word codes', sub: `${fmtInt(a.word.vocab)} tokens: ${fmtInt(a.word.headerBytes)} B table + ${fmtInt(a.word.payloadBytes)} B`, v: a.word.fileBytes, cls: 'word' },
      { name: gzipLabel, sub: 'LZ77 back-references + Huffman', v: item.gzip, cls: 'gzip' },
    ];
  }

  function barRow(row, max, N) {
    let width = 0;
    if (row.v !== null && row.v !== undefined) {
      width = (row.v / max) * 100;
    }
    let valClass = 'val';
    if ((row.cls === 'huff' || row.cls === 'gzip') && width > 38) {
      valClass = 'val on-dark';
    }
    return `<div class="bar-row"><div class="name">${esc(row.name)}<small>${esc(row.sub)}</small></div>
      <div class="track"><div class="fill ${row.cls}" style="width:${width.toFixed(2)}%"></div>
      <span class="${valClass}">${fmtBytes(row.v)} · ${bpc(row.v, N)} bits/char</span></div></div>`;
  }

  function wordNote(a) {
    const diff = a.word.fileBytes - a.char.fileBytes;
    const pct = ((Math.abs(diff) / a.char.fileBytes) * 100).toFixed(1);
    if (diff < 0) {
      return `Word codes are ${pct}% smaller than byte codes: a frequent word becomes one short codeword. The ${fmtInt(a.word.vocab)}-token vocabulary costs ${fmtBytes(a.word.headerBytes)} of that file.`;
    }
    return `Word codes are ${pct}% larger here: storing ${fmtInt(a.word.vocab)} distinct tokens (${fmtBytes(a.word.headerBytes)}) costs more than the payload saves.`;
  }

  function gzipNote(a, g) {
    if (g >= a.char.fileBytes) {
      return 'gzip is not smaller here: there is little repetition for it to reuse, and its own headers and block overhead remain.';
    }
    let bound = 'close to the entropy bound';
    if (g < a.entropyBytes) {
      bound = 'even beats the order-0 entropy bound';
    }
    return `gzip is ${((1 - g / a.char.fileBytes) * 100).toFixed(1)}% smaller than byte Huffman and ${bound}, because it reuses repeated strings, which a byte-by-byte code never sees. Run the shuffle test to measure that part.`;
  }

  function gapNotes(item) {
    const a = item.a;
    const N = a.N;
    if (N === 0) {
      return [];
    }
    const notes = [];
    notes.push(`Byte Huffman spends ${a.char.avgLen.toFixed(3)} bits per character on the payload, ${(a.char.avgLen - a.H0).toFixed(3)} above the entropy bound of ${a.H0.toFixed(3)}. That small gap is the cost of whole-bit codewords.`);
    let smallFile = '';
    if (N < SMALL_FILE) {
      smallFile = ', which matters on a file this small';
    }
    notes.push(`The code table adds ${fmtInt(a.char.headerBytes)} bytes (${((a.char.headerBytes * 8) / N).toFixed(3)} bits per character)${smallFile}.`);
    if (a.char.fileBytes >= N) {
      notes.push('Huffman cannot shrink this file: its bytes are close to uniform, so every code is about 8 bits and the table only adds size.');
    }
    notes.push(wordNote(a));
    if (item.gzip !== null && item.gzip !== undefined) {
      notes.push(gzipNote(a, item.gzip));
    }
    return notes;
  }

  function renderBars(item) {
    const rows = methodRows(item);
    let max = 1;
    for (const row of rows) {
      if (row.v) {
        max = Math.max(max, row.v);
      }
    }
    $('#bars').innerHTML = rows.map((row) => barRow(row, max, item.a.N)).join('');
    $('#gapNotes').innerHTML = gapNotes(item).map((n) => `<p>${esc(n)}</p>`).join('');
  }

  // ===== Shuffle test ========================================================

  function percentChange(from, to) {
    if (!from) {
      return '—';
    }
    return '+' + (((to - from) / from) * 100).toFixed(0) + '%';
  }

  function shuffleRow(label, huff, gzip, N) {
    return `<tr><td>${label}</td><td class="n">${fmtBytes(huff)}<br><small>${bpc(huff, N)} b/c</small></td><td class="n">${fmtBytes(gzip)}<br><small>${bpc(gzip, N)} b/c</small></td></tr>`;
  }

  function shuffleResult(cur, huffShuffled, gzipShuffled) {
    const a = cur.a;
    const g1 = cur.gzip;
    let note = `Byte Huffman changed by ${fmtInt(Math.abs(huffShuffled - a.char.fileBytes))} bytes, because every count is the same.`;
    if (g1 !== null && g1 !== undefined && gzipShuffled !== null) {
      note += ` gzip grew from ${fmtBytes(g1)} to ${fmtBytes(gzipShuffled)} (${percentChange(g1, gzipShuffled)}): that is the part of its advantage that came from order and repeated strings.`;
      if (gzipShuffled > a.char.fileBytes) {
        note += ' Without them, gzip is worse than plain Huffman.';
      }
    }
    const table = `<div class="scroll" style="max-height:none;max-width:36rem"><table><thead><tr><th>Input</th><th class="n">Huffman bytes</th><th class="n">${esc(gzipLabel)}</th></tr></thead><tbody>${shuffleRow('Original order', a.char.fileBytes, g1, a.N)}${shuffleRow('Characters shuffled', huffShuffled, gzipShuffled, a.N)}</tbody></table></div>`;
    return `${table}<p class="lead" style="margin-top:.7rem">${esc(note)}</p>`;
  }

  async function runShuffle() {
    const cur = app.getCurrent();
    if (!cur || cur.a.N === 0) {
      return;
    }
    const btn = $('#runShuffle');
    btn.disabled = true;
    $('#shuffleOut').innerHTML = '<p class="muted">Shuffling and compressing…</p>';
    try {
      const mixed = H.shuffled(cur.bytes, SHUFFLE_SEED);
      const res = await app.call({ type: 'compress', mode: H.MODE_BYTE, bytes: mixed });
      const g2 = await gzipSize(mixed);
      $('#shuffleOut').innerHTML = shuffleResult(cur, res.fileBytes, g2);
    } catch (e) {
      $('#shuffleOut').innerHTML = `<p class="status err">Shuffle test failed: ${esc(e.message)}</p>`;
    }
    btn.disabled = false;
  }

  // ===== Corpus results ======================================================

  const rows = [];

  function upsertRow(item) {
    const a = item.a;
    const row = {
      name: item.name, N: a.N, k: a.k, H0: a.H0,
      fixed8: a.fixed8Bytes, fixedBits: a.fixedBits, fixedLog: a.fixedLogBytes, entropy: a.entropyBytes,
      huff: a.char.fileBytes, word: a.word.fileBytes, gzip: item.gzip,
      ok: a.char.roundTrip && a.word.roundTrip,
    };
    const i = rows.findIndex((r) => r.name === item.name);
    if (i >= 0) {
      rows[i] = row;
    } else {
      rows.push(row);
    }
  }

  function corpusCell(v, N, best) {
    let cls = 'n';
    if (v === best) {
      cls = 'n best';
    }
    return `<td class="${cls}">${fmtBytes(v)}<br><small>${bpc(v, N)} b/c</small></td>`;
  }

  function corpusRow(r) {
    const outputs = [r.fixed8, r.fixedLog, r.huff, r.word, r.gzip].filter((v) => v !== null && v !== undefined);
    const best = Math.min(...outputs);
    let failed = '';
    if (!r.ok) {
      failed = ' <small style="color:var(--bad)">round trip failed</small>';
    }
    const cells = [r.fixed8, r.fixedLog, r.huff, r.word, r.gzip].map((v) => corpusCell(v, r.N, best)).join('');
    return `<tr><td>${esc(r.name)}${failed}</td><td class="n">${fmtBytes(r.N)}</td><td class="n">${r.k}</td><td class="n">${r.H0.toFixed(3)}</td>${cells}</tr>`;
  }

  function renderCorpus() {
    if (rows.length === 0) {
      $('#corpus').innerHTML = '<p class="empty-note">Analyze a file or a sample to add the first row.</p>';
      return;
    }
    $('#corpus').innerHTML = `<table><thead><tr><th>File</th><th class="n">Size</th><th class="n">Symbols</th><th class="n">H₀ (bits)</th><th class="n">Fixed 8-bit</th><th class="n">Fixed ⌈log₂ k⌉</th><th class="n">Huffman bytes</th><th class="n">Huffman words</th><th class="n">${esc(gzipLabel)}</th></tr></thead><tbody>${rows.map(corpusRow).join('')}</tbody></table>`;
  }

  function csv() {
    const head = 'file,original_bytes,distinct_symbols,entropy_bits_per_char,fixed8_bytes,fixed_log2k_bits,fixed_log2k_bytes,huffman_byte_bytes,huffman_word_bytes,gzip9_bytes,entropy_bound_bytes';
    const lines = rows.map((r) => [JSON.stringify(r.name), r.N, r.k, r.H0.toFixed(4), r.fixed8, r.fixedBits, r.fixedLog, r.huff, r.word, r.gzip ?? '', r.entropy].join(','));
    return [head, ...lines].join('\n') + '\n';
  }

  async function copyCsv() {
    const text = csv();
    try {
      await navigator.clipboard.writeText(text);
      app.toast('Copied ' + rows.length + ' rows as CSV.');
    } catch (e) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        app.toast('Copied ' + rows.length + ' rows as CSV.');
      } catch (e2) {
        app.toast('Copy is blocked here. Use Save CSV instead.');
      }
      ta.remove();
    }
  }

  // ===== Wiring ==============================================================

  $('#runShuffle').addEventListener('click', runShuffle);
  $('#copyCsv').addEventListener('click', copyCsv);
  $('#saveCsv').addEventListener('click', () => app.saveFile('huffman-results.csv', csv()));
  $('#clearRows').addEventListener('click', () => {
    rows.length = 0;
    renderCorpus();
  });

  for (const sample of SAMPLES) {
    const b = document.createElement('button');
    b.className = 'chip';
    b.textContent = sample.label;
    b.id = 'sample-' + sample.name.replace(/\W+/g, '-');
    b.addEventListener('click', async () => {
      try {
        await app.analyzeFile(sample.name, await sample.make());
      } catch (e) {
        app.setStatus(`${sample.label} is not available here (${e.message}).`, true);
      }
    });
    $('#sampleRow').appendChild(b);
  }

  app.on('analyzed', async (item) => {
    item.gzip = await gzipSize(item.bytes);
    upsertRow(item);
    renderCorpus();
  });

  app.on('render', (item) => {
    renderBars(item);
    $('#shuffleOut').innerHTML = '';
    $('#runShuffle').disabled = item.a.N === 0;
  });

  app.on('start', async () => {
    $('#runShuffle').disabled = true;
    renderCorpus();
    for (const sample of SAMPLES.slice(1)) {
      try {
        await app.analyzeFile(sample.name, await sample.make(), false);
      } catch (e) {
        // The source-code sample needs the page served over http(s); skip it from file://.
      }
    }
  });
})();
