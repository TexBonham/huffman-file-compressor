(() => {
  'use strict';

  const $ = (s) => document.querySelector(s);
  const H = window.HuffCore;
  const enc = new TextEncoder();
  const utf8 = new TextDecoder('utf-8');
  const PREVIEW_BYTES = 2400;
  const BIT_VIEW_CHARS = 64;
  const BIT_STREAM_BITS = 360;
  const TREE_MAX_LEAVES = 96;

  const EXAMPLE_NAME = 'example-prose.txt';
  const EXAMPLE = `A file stored as plain text spends eight bits on every character, whether the character is a space that appears on every line or a letter that shows up once a month. That is simple, and it wastes room. If common characters got short codes and rare ones got long codes, the same text would fit in fewer bits.

The catch is reading it back. With codes of different lengths, the reader has to know where one code stops and the next begins. Huffman's answer is to give no character a code that starts another character's code. Then the reader can take bits one at a time and stop the moment the bits match a code, with no separators and no guessing.

The codes come from a greedy rule. Count how often each character appears. Put every character in a priority queue keyed by its count. Take out the two rarest, join them under a new node whose count is their sum, and put that node back. Repeat until one node is left. That node is the root of a binary tree, and each character's code is the path from the root down to it: a 0 for every left turn and a 1 for every right turn. Characters only ever sit on leaves, which is exactly why no code can be the start of another.

Among all codes that work one character at a time, this one is optimal. It is still not the end of the story. A tool like gzip looks for whole strings that repeat, such as a word that appears on every page, and replaces later copies with a short pointer back to the first. Huffman coding sees only how often each character appears, never the order they come in, so on text with a lot of repetition gzip pulls ahead.

This page lets you measure that gap on your own files: the fixed-length baseline, the entropy bound, Huffman over characters, Huffman over whole words, and gzip, side by side.
`;

  // ===== Formatting ==========================================================

  function fmtInt(n) {
    return Math.round(n).toLocaleString('en-US');
  }

  function fmtBytes(n) {
    if (n === null || n === undefined) {
      return '—';
    }
    if (n < 1024) {
      return fmtInt(n) + ' B';
    }
    if (n < 1048576) {
      return (n / 1024).toFixed(1) + ' KB';
    }
    return (n / 1048576).toFixed(2) + ' MB';
  }

  function bpc(bytes, N) {
    if (!N || bytes === null || bytes === undefined) {
      return '—';
    }
    return ((bytes * 8) / N).toFixed(2);
  }

  const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

  function esc(s) {
    return String(s).replace(/[&<>"]/g, (c) => ESCAPES[c]);
  }

  const NAMED_BYTES = { 32: '␣', 10: '↵', 13: '␍', 9: '⇥' };

  function glyph(b) {
    if (NAMED_BYTES[b]) {
      return NAMED_BYTES[b];
    }
    if (b > 32 && b < 127) {
      return String.fromCharCode(b);
    }
    return 'x' + b.toString(16).padStart(2, '0');
  }

  function tokenText(t) {
    return utf8.decode(t).replace(/ /g, '␣').replace(/\n/g, '↵').replace(/\r/g, '␍').replace(/\t/g, '⇥');
  }

  function hexPreview(bytes, n) {
    return Array.from(bytes.subarray(0, n), (x) => x.toString(16).padStart(2, '0')).join(' ');
  }

  // ===== Toast ===============================================================

  let toastTimer = null;

  function toast(msg) {
    let el = $('.toast');
    if (!el) {
      el = document.createElement('div');
      el.className = 'toast';
      el.setAttribute('role', 'status');
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.hidden = true;
    }, 5200);
  }

  // ===== Extension hooks =====================================================

  const hooks = { start: [], analyzed: [], render: [] };

  async function runHooks(name, item) {
    for (const fn of hooks[name]) {
      await fn(item);
    }
  }

  // ===== Core calls ==========================================================

  function runOnMainThread(msg) {
    return new Promise((resolve, reject) => {
      setTimeout(() => {
        try {
          resolve(window.HuffTasks.run(msg));
        } catch (e) {
          reject(e);
        }
      }, 0);
    });
  }

  let worker = null;
  let seq = 0;
  const pending = new Map();

  function startWorker() {
    try {
      worker = new Worker('js/worker.js');
    } catch (e) {
      // Pages opened from file:// may not start workers; the main thread still works.
      worker = null;
      return;
    }
    worker.onmessage = (e) => {
      const p = pending.get(e.data.id);
      if (!p) {
        return;
      }
      pending.delete(e.data.id);
      if (e.data.ok) {
        p.resolve(e.data.result);
      } else {
        p.reject(new Error(e.data.error));
      }
    };
    worker.onerror = (e) => {
      if (e && e.preventDefault) {
        e.preventDefault();
      }
      worker = null;
      for (const [id, p] of pending) {
        pending.delete(id);
        runOnMainThread(p.msg).then(p.resolve, p.reject);
      }
    };
  }

  function call(msg) {
    if (!worker) {
      return runOnMainThread(msg);
    }
    return new Promise((resolve, reject) => {
      seq += 1;
      const id = seq;
      pending.set(id, { resolve, reject, msg });
      // Transfer a copy so the caller keeps its own bytes.
      const copy = msg.bytes.slice();
      worker.postMessage(Object.assign({}, msg, { id, bytes: copy }), [copy.buffer]);
    });
  }

  function usingWorker() {
    return worker !== null;
  }

  startWorker();

  // ===== Saving files ========================================================

  const inFrame = (() => {
    try {
      return window.self !== window.top;
    } catch (e) {
      return true;
    }
  })();

  // Inside a claude.ai artifact the page saves through the viewer's downloads capability.
  function downloadsCapability() {
    if (window.claude && typeof window.claude.use === 'function') {
      return Promise.resolve(window.claude.use('downloads')).catch(() => null);
    }
    return Promise.resolve(null);
  }

  const dlReady = downloadsCapability();

  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) {
        if (c & 1) {
          c = 0xedb88320 ^ (c >>> 1);
        } else {
          c = c >>> 1;
        }
      }
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32(b) {
    let c = 0xffffffff;
    for (let i = 0; i < b.length; i++) {
      c = CRC_TABLE[(c ^ b[i]) & 255] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
  }

  // One stored (uncompressed) entry, so the .huf inside is byte-for-byte unchanged.
  function makeZip(name, data) {
    const nm = enc.encode(name);
    const crc = crc32(data);
    const size = data.length;
    const lh = new Uint8Array(30 + nm.length);
    const a = new DataView(lh.buffer);
    a.setUint32(0, 0x04034b50, true);
    a.setUint16(4, 20, true);
    a.setUint16(6, 0x0800, true);
    a.setUint16(12, 0x21, true);
    a.setUint32(14, crc, true);
    a.setUint32(18, size, true);
    a.setUint32(22, size, true);
    a.setUint16(26, nm.length, true);
    lh.set(nm, 30);
    const cd = new Uint8Array(46 + nm.length);
    const c = new DataView(cd.buffer);
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    c.setUint16(8, 0x0800, true);
    c.setUint16(14, 0x21, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, size, true);
    c.setUint32(24, size, true);
    c.setUint16(28, nm.length, true);
    cd.set(nm, 46);
    const end = new Uint8Array(22);
    const e = new DataView(end.buffer);
    e.setUint32(0, 0x06054b50, true);
    e.setUint16(8, 1, true);
    e.setUint16(10, 1, true);
    e.setUint32(12, cd.length, true);
    e.setUint32(16, lh.length + size, true);
    return new Blob([lh, data, cd, end]);
  }

  function readZip(bytes) {
    const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (d.getUint16(8, true) !== 0 || (d.getUint16(6, true) & 8)) {
      throw new Error('This .zip is compressed. Unzip it first and open the .huf inside.');
    }
    const size = d.getUint32(18, true);
    const nameLen = d.getUint16(26, true);
    const extraLen = d.getUint16(28, true);
    const start = 30 + nameLen + extraLen;
    return { name: utf8.decode(bytes.subarray(30, 30 + nameLen)), data: bytes.subarray(start, start + size) };
  }

  function isZip(bytes) {
    return bytes.length > 3 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 3 && bytes[3] === 4;
  }

  function reportSaveError(e) {
    const code = e && e.code;
    if (code === 'declined') {
      toast('Save cancelled.');
      return;
    }
    if (code === 'rate_limited') {
      toast('Another save prompt is already open.');
      return;
    }
    toast('Saving files is not available in this view. Open the standalone app to save files.');
  }

  async function saveWithCapability(dl, name, data) {
    let payload = data;
    if (data instanceof Uint8Array) {
      payload = data.slice();
    }
    try {
      await dl.save({ filename: name, data: payload });
      toast('Saved ' + name);
    } catch (e) {
      if (e && e.code === 'rejected_extension' && data instanceof Uint8Array) {
        try {
          await dl.save({ filename: name + '.zip', data: makeZip(name, data) });
          toast(`Saved ${name}.zip. This viewer only saves some file types, so ${name} is inside the zip.`);
        } catch (e2) {
          reportSaveError(e2);
        }
        return;
      }
      reportSaveError(e);
    }
  }

  async function saveFile(name, data) {
    const dl = await dlReady;
    if (dl) {
      await saveWithCapability(dl, name, data);
      return;
    }
    const url = URL.createObjectURL(new Blob([data]));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    if (inFrame) {
      toast('If nothing was saved, this view blocks downloads. The standalone app saves files directly.');
    }
  }

  // ===== State and analysis ==================================================

  let current = null;
  let lastHuf = null;
  let decoded = null;
  let codeView = 'byte';

  function setStatus(msg, isError) {
    const s = $('#status');
    s.textContent = msg || '';
    s.classList.toggle('err', Boolean(isError));
  }

  async function analyzeFile(name, bytes, show) {
    setStatus(`Analyzing ${name} (${fmtBytes(bytes.length)})…`);
    const t0 = performance.now();
    const a = await call({ type: 'analyze', bytes });
    const item = { name, bytes, a };
    await runHooks('analyzed', item);
    if (show !== false) {
      current = item;
      render();
      await runHooks('render', item);
    }
    let where = '';
    if (!usingWorker()) {
      where = ' (main thread)';
    }
    setStatus(`${name}: analyzed in ${(performance.now() - t0).toFixed(0)} ms${where}.`);
    return item;
  }

  // ===== Rendering ===========================================================

  function tile(label, big, sub) {
    return `<div class="tile"><span class="label">${esc(label)}</span><span class="big">${esc(big)}</span><span class="sub">${esc(sub)}</span></div>`;
  }

  function summaryTiles(a) {
    if (a.N === 0) {
      return [
        tile('Original', '0 B', 'empty input'),
        tile('Huffman file', fmtBytes(a.char.fileBytes), 'header only'),
        tile('Bits per character', '—', ''),
        tile('Tree', 'no symbols', ''),
      ];
    }
    const ratio = (a.char.fileBytes / a.N) * 100;
    return [
      tile('Original', fmtBytes(a.N), `${fmtInt(a.N)} bytes · ${a.k} distinct byte values`),
      tile('Huffman file', fmtBytes(a.char.fileBytes), `${ratio.toFixed(1)}% of original · table ${fmtInt(a.char.headerBytes)} B`),
      tile('Bits per character', a.char.avgLen.toFixed(3), `entropy bound H₀ = ${a.H0.toFixed(3)}`),
      tile('Tree', `${a.char.merges} merges`, `${a.k} leaves · longest code ${a.char.maxLen} bits`),
    ];
  }

  function render() {
    const a = current.a;
    $('#repName').textContent = current.name;
    if (a.char.roundTrip && a.word.roundTrip) {
      $('#badges').innerHTML = '<span class="badge ok">✓ Round trip verified, both modes</span>';
    } else {
      $('#badges').innerHTML = '<span class="badge fail">✗ Round trip failed</span>';
    }
    $('#tiles').innerHTML = summaryTiles(a).join('');
    renderCodes();
    renderTree();
    renderBits();
    $('#saveChar').disabled = false;
    $('#saveWord').disabled = false;
  }

  function renderByteCodes(a) {
    const rows = a.char.table.map((r) => `<tr><td><span class="glyph">${esc(glyph(r.sym))}</span></td><td class="n">${fmtInt(r.freq)}</td><td class="n">${((r.freq / a.N) * 100).toFixed(2)}%</td><td class="n">${r.len}</td><td><span class="bits">${r.bits}</span></td></tr>`);
    $('#codeTable').innerHTML = `<table><thead><tr><th>Symbol</th><th class="n">Count</th><th class="n">Share</th><th class="n">Bits</th><th>Codeword</th></tr></thead><tbody>${rows.join('')}</tbody></table>`;
    $('#codeNote').textContent = `${a.k} symbols in canonical order (shortest codes first). ␣ space, ↵ newline, xNN other bytes.`;
  }

  function renderWordCodes(a) {
    const rows = a.word.top.map((r) => `<tr><td><span class="glyph">${esc(tokenText(r.token).slice(0, 28))}</span></td><td class="n">${fmtInt(r.freq)}</td><td class="n">${r.len}</td><td><span class="bits">${r.bits}</span></td></tr>`);
    $('#codeTable').innerHTML = `<table><thead><tr><th>Token</th><th class="n">Count</th><th class="n">Bits</th><th>Codeword</th></tr></thead><tbody>${rows.join('')}</tbody></table>`;
    $('#codeNote').textContent = `Top ${a.word.top.length} of ${fmtInt(a.word.vocab)} tokens by count (${fmtInt(a.word.tokens)} tokens in the file). Tokens are runs of letters, spaces, or punctuation.`;
  }

  function renderCodes() {
    const a = current.a;
    $('#ctByte').setAttribute('aria-selected', String(codeView === 'byte'));
    $('#ctWord').setAttribute('aria-selected', String(codeView === 'word'));
    if (a.N === 0) {
      $('#codeTable').innerHTML = '<p class="empty-note">The input is empty, so there are no codes.</p>';
      $('#codeNote').textContent = '';
      return;
    }
    if (codeView === 'byte') {
      renderByteCodes(a);
    } else {
      renderWordCodes(a);
    }
  }

  function shortCount(f) {
    if (f > 999) {
      return Math.round(f / 1000) + 'k';
    }
    return String(f);
  }

  // Rebuilt from the canonical codewords, exactly the tree a decoder sees.
  function treeFromTable(table) {
    const root = { c: [null, null] };
    let maxDepth = 0;
    for (const r of table) {
      let n = root;
      for (const ch of r.bits) {
        const i = Number(ch);
        if (!n.c[i]) {
          n.c[i] = { c: [null, null] };
        }
        n = n.c[i];
      }
      n.leaf = r;
      maxDepth = Math.max(maxDepth, r.bits.length);
    }
    return { root, maxDepth };
  }

  function renderTree() {
    const a = current.a;
    const box = $('#tree');
    if (a.N === 0) {
      box.innerHTML = '<p class="empty-note">No symbols, no tree.</p>';
      return;
    }
    if (a.k > TREE_MAX_LEAVES) {
      box.innerHTML = `<p class="empty-note">This file uses ${a.k} distinct byte values. The tree is drawn for up to ${TREE_MAX_LEAVES} leaves; the code table lists every codeword.</p>`;
      return;
    }
    const { root, maxDepth } = treeFromTable(a.char.table);
    const GX = 30;
    const GY = 46;
    const PADX = 40;
    const PADY = 24;
    const EDGE_LABEL_DX = [-9, 3];
    let nextLeaf = 0;
    const place = (n, d) => {
      n.d = d;
      if (n.leaf) {
        n.x = PADX + nextLeaf * GX;
        nextLeaf += 1;
        return;
      }
      const kids = n.c.filter(Boolean);
      kids.forEach((k) => place(k, d + 1));
      n.x = kids.reduce((s, k) => s + k.x, 0) / kids.length;
    };
    place(root, 0);
    const W = PADX * 2 + Math.max(0, nextLeaf - 1) * GX;
    const Ht = PADY * 2 + maxDepth * GY + 30;
    const parts = [];
    for (let d = 1; d <= maxDepth; d++) {
      const y = PADY + d * GY;
      parts.push(`<line class="depth-line" x1="0" x2="${W}" y1="${y}" y2="${y}"/><text class="depth" x="4" y="${y - 4}">${d}</text>`);
    }
    const draw = (n) => {
      const y = PADY + n.d * GY;
      n.c.forEach((k, i) => {
        if (!k) {
          return;
        }
        const ky = PADY + k.d * GY;
        parts.push(`<line class="edge" x1="${n.x}" y1="${y}" x2="${k.x}" y2="${ky}"/>`);
        parts.push(`<text class="edge-label" x="${(n.x + k.x) / 2 + EDGE_LABEL_DX[i]}" y="${(y + ky) / 2}">${i}</text>`);
        draw(k);
      });
      if (n.leaf) {
        parts.push(`<rect class="leaf" x="${n.x - 11}" y="${y - 11}" width="22" height="22" rx="5"/>`);
        parts.push(`<text class="leaf-text" x="${n.x}" y="${y + 4}" text-anchor="middle">${esc(glyph(n.leaf.sym).slice(0, 3))}</text>`);
        parts.push(`<text class="leaf-count" x="${n.x}" y="${y + 23}" text-anchor="middle">${shortCount(n.leaf.freq)}</text>`);
      } else {
        parts.push(`<circle class="inner" cx="${n.x}" cy="${y}" r="4"/>`);
      }
    };
    draw(root);
    box.innerHTML = `<svg width="${W}" height="${Ht}" viewBox="0 0 ${W} ${Ht}" role="img" aria-label="Huffman tree with ${a.k} leaves and depth ${maxDepth}">${parts.join('')}</svg>`;
  }

  function renderBits() {
    const { a, bytes } = current;
    const codeOf = new Map(a.char.table.map((r) => [r.sym, r.bits]));
    const n = Math.min(bytes.length, BIT_VIEW_CHARS);
    let cells = '';
    let stream = '';
    let bitCount = 0;
    for (let i = 0; i < n; i++) {
      const bits = codeOf.get(bytes[i]);
      cells += `<div class="cell"><span class="g">${esc(glyph(bytes[i]))}</span><span class="b">${bits}</span></div>`;
      if (bitCount < BIT_STREAM_BITS) {
        stream += `<span>${bits}</span>`;
        bitCount += bits.length;
      }
    }
    if (n === 0) {
      $('#bitview').innerHTML = '<p class="empty-note">Nothing to show for an empty input.</p>';
      $('#stream').innerHTML = '';
      $('#stream').hidden = true;
      return;
    }
    let more = '';
    if (bitCount >= BIT_STREAM_BITS || n < bytes.length) {
      more = '…';
    }
    $('#bitview').innerHTML = cells;
    $('#stream').innerHTML = stream + more;
    $('#stream').hidden = false;
  }

  // ===== Decompress ==========================================================

  function decodedName(name) {
    const base = name.replace(/\.zip$/i, '').replace(/\.huf$/i, '').replace(/\.words$/i, '');
    if (base === '') {
      return 'decoded.txt';
    }
    if (base === name) {
      return name + '.out';
    }
    return base;
  }

  function modeLabel(mode) {
    if (mode === H.MODE_WORD) {
      return 'word tokens';
    }
    return 'byte symbols';
  }

  async function sha256Hex(bytes) {
    try {
      const buf = await crypto.subtle.digest('SHA-256', bytes);
      return Array.from(new Uint8Array(buf), (x) => x.toString(16).padStart(2, '0')).join('');
    } catch (e) {
      // crypto.subtle only exists on https and localhost pages.
      return '—';
    }
  }

  function previewText(bytes) {
    let text;
    try {
      // stream: true keeps a UTF-8 character cut at the preview edge from failing the decode.
      text = new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, PREVIEW_BYTES), { stream: true });
    } catch (e) {
      text = 'Binary data. First bytes: ' + hexPreview(bytes, 48);
    }
    if (bytes.length > PREVIEW_BYTES) {
      text += '\n…';
    }
    return text;
  }

  async function decompressFile(fileName, fileBytes) {
    const ds = $('#decStatus');
    ds.classList.remove('err');
    ds.textContent = `Decoding ${fileName}…`;
    let name = fileName;
    let bytes = fileBytes;
    try {
      if (isZip(bytes)) {
        const z = readZip(bytes);
        name = z.name;
        bytes = z.data;
      }
      const t0 = performance.now();
      const d = await call({ type: 'decompress', bytes });
      const ms = performance.now() - t0;
      const h = d.header;
      decoded = { name: decodedName(name), bytes: d.bytes };
      const sha = await sha256Hex(d.bytes);
      const rows = [
        ['Signature', 'HUF1'],
        ['Mode', modeLabel(h.mode)],
        ['Original size', `${fmtInt(h.origLen)} bytes`],
        ['Symbols decoded', fmtInt(h.symCount)],
        ['Code table', `${fmtInt(h.n)} entries, ${fmtInt(h.headerBytes)} B header, longest code ${h.maxLen} bits`],
        ['Payload', `${fmtInt(d.payloadBytes)} B`],
        ['SHA-256', sha],
      ];
      if (current && H.equalBytes(current.bytes, d.bytes)) {
        rows.push(['Matches', `✓ identical to ${current.name}`]);
      }
      $('#decInfo').innerHTML = rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('');
      $('#decPreview').textContent = previewText(d.bytes);
      $('#saveDecoded').textContent = `Save ${decoded.name}`;
      $('#decOut').hidden = false;
      ds.textContent = `Decoded ${fmtBytes(d.bytes.length)} in ${ms.toFixed(0)} ms.`;
    } catch (e) {
      $('#decOut').hidden = true;
      decoded = null;
      ds.classList.add('err');
      ds.textContent = `Could not decode ${name}: ${e.message}`;
    }
  }

  // ===== Events ==============================================================

  async function readFiles(list) {
    const files = Array.from(list);
    for (let i = 0; i < files.length; i++) {
      const isLast = i === files.length - 1;
      try {
        await analyzeFile(files[i].name, new Uint8Array(await files[i].arrayBuffer()), isLast);
      } catch (e) {
        setStatus(`Could not analyze ${files[i].name}: ${e.message}`, true);
      }
    }
  }

  function wireDrop(zone, input, onFiles) {
    for (const type of ['dragenter', 'dragover']) {
      zone.addEventListener(type, (e) => {
        e.preventDefault();
        zone.classList.add('over');
      });
    }
    for (const type of ['dragleave', 'drop']) {
      zone.addEventListener(type, (e) => {
        e.preventDefault();
        zone.classList.remove('over');
      });
    }
    zone.addEventListener('drop', (e) => {
      if (e.dataTransfer.files.length > 0) {
        onFiles(e.dataTransfer.files);
      }
    });
    input.addEventListener('change', () => {
      if (input.files.length > 0) {
        onFiles(input.files);
      }
      input.value = '';
    });
  }

  function selectInputTab(which) {
    $('#tabFile').setAttribute('aria-selected', String(which === 'file'));
    $('#tabText').setAttribute('aria-selected', String(which === 'text'));
    $('#paneFile').hidden = which !== 'file';
    $('#paneText').hidden = which !== 'text';
  }

  function selectCodeView(view) {
    codeView = view;
    if (current) {
      renderCodes();
    }
  }

  function saveCompressed(suffix, data) {
    if (!current) {
      return;
    }
    const name = current.name + suffix;
    lastHuf = { name, data };
    $('#useLast').disabled = false;
    saveFile(name, data);
  }

  wireDrop($('#dropIn'), $('#fileIn'), readFiles);
  wireDrop($('#dropHuf'), $('#hufIn'), async (files) => {
    const f = files[0];
    decompressFile(f.name, new Uint8Array(await f.arrayBuffer()));
  });
  $('#tabFile').addEventListener('click', () => selectInputTab('file'));
  $('#tabText').addEventListener('click', () => selectInputTab('text'));
  $('#analyzeText').addEventListener('click', () => analyzeFile('pasted-text.txt', enc.encode($('#textIn').value)));
  $('#ctByte').addEventListener('click', () => selectCodeView('byte'));
  $('#ctWord').addEventListener('click', () => selectCodeView('word'));
  $('#saveChar').addEventListener('click', () => saveCompressed('.huf', current && current.a.charFile));
  $('#saveWord').addEventListener('click', () => saveCompressed('.words.huf', current && current.a.wordFile));
  $('#useLast').addEventListener('click', () => {
    if (lastHuf) {
      decompressFile(lastHuf.name, lastHuf.data);
    }
  });
  $('#saveDecoded').addEventListener('click', () => {
    if (decoded) {
      saveFile(decoded.name, decoded.bytes);
    }
  });

  // ===== Public API and start ================================================

  window.HuffApp = {
    on(name, fn) {
      if (!Object.prototype.hasOwnProperty.call(hooks, name)) {
        throw new Error('Unknown event ' + name);
      }
      hooks[name].push(fn);
    },
    call,
    analyzeFile,
    saveFile,
    toast,
    setStatus,
    usingWorker,
    getCurrent() {
      return current;
    },
    exampleName: EXAMPLE_NAME,
    exampleText: EXAMPLE,
    format: { fmtInt, fmtBytes, bpc, esc },
  };

  async function start() {
    $('#saveChar').disabled = true;
    $('#saveWord').disabled = true;
    for (const fn of hooks.start) {
      try {
        await fn();
      } catch (e) {
        console.warn(e);
      }
    }
    try {
      await analyzeFile(EXAMPLE_NAME, enc.encode(EXAMPLE), true);
      setStatus('Showing an example. Drop your own files to compress them.');
    } catch (e) {
      setStatus('Could not analyze the example: ' + e.message, true);
    }
  }

  // Wait for every script on the page so later scripts can register hooks first.
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    setTimeout(start, 0);
  }
})();
