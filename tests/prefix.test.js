'use strict';

// Checks the claims in docs/prefix-property-proof.md on real code tables.

const H = require('./load-core.js');
const { check, rng } = require('./harness.js');

function isPrefixFree(strings) {
  const sorted = strings.slice().sort();
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].startsWith(sorted[i - 1])) {
      return false;
    }
  }
  return true;
}

function entropy(freqs) {
  const total = freqs.reduce((a, b) => a + b, 0);
  let h = 0;
  for (const f of freqs) {
    if (f > 0) {
      h -= (f / total) * Math.log2(f / total);
    }
  }
  return h;
}

function codeStrings(code) {
  return code.codes.map((c, i) => H.codeString(c, code.orderLens[i]));
}

function randomFreqs(r) {
  const k = 1 + Math.floor(r() * 256);
  const skew = r() * 5;
  return Array.from({ length: k }, () => Math.floor(Math.pow(r(), skew + 1) * 10000));
}

// Reads left to right and emits a symbol the moment the bits match a codeword.
function greedyParse(bits, table) {
  const out = [];
  let cur = '';
  for (const bit of bits) {
    cur += bit;
    if (table.has(cur)) {
      out.push(table.get(cur));
      cur = '';
    }
  }
  return { out, leftover: cur };
}

{
  const r = rng(9);
  let prefixFree = true;
  let full = true;
  let bounds = true;
  let tables = 0;
  for (let t = 0; t < 400; t++) {
    const freqs = randomFreqs(r);
    const total = freqs.reduce((a, b) => a + b, 0);
    if (total === 0) {
      continue;
    }
    tables += 1;
    const code = H.buildCode(freqs);
    if (!isPrefixFree(codeStrings(code))) {
      prefixFree = false;
    }
    const kraft = code.orderLens.reduce((s, l) => s + Math.pow(2, -l), 0);
    if (code.order.length >= 2 && kraft !== 1) {
      full = false;
    }
    const h0 = entropy(freqs);
    const avg = code.totalBits / total;
    if (code.order.length >= 2 && !(h0 <= avg + 1e-9 && avg < h0 + 1)) {
      bounds = false;
    }
  }
  check(`no codeword is a prefix of another (${tables} random tables)`, prefixFree);
  check('Kraft sum is exactly 1, so the code tree is full', full);
  check('H0 <= average length < H0 + 1', bounds);
}

{
  // The interval identity behind the canonical-code proof: code_i / 2^l_i = sum over j < i of 2^-l_j.
  const r = rng(10);
  let ok = true;
  for (let t = 0; t < 200; t++) {
    const code = H.buildCode(randomFreqs(r));
    let sum = 0;
    code.codes.forEach((c, i) => {
      if (c / Math.pow(2, code.orderLens[i]) !== sum) {
        ok = false;
      }
      sum += Math.pow(2, -code.orderLens[i]);
    });
  }
  check('canonical code i starts where codes 0..i-1 end (200 tables)', ok);
}

{
  const r = rng(11);
  let ok = true;
  for (let t = 0; t < 200; t++) {
    const freqs = randomFreqs(r);
    const code = H.buildCode(freqs);
    if (code.order.length === 0) {
      continue;
    }
    const strings = codeStrings(code);
    const table = new Map(strings.map((s, i) => [s, code.order[i]]));
    const message = Array.from({ length: 300 }, () => code.order[Math.floor(r() * code.order.length)]);
    const codeOf = new Map(code.order.map((s, i) => [s, strings[i]]));
    const bits = message.map((s) => codeOf.get(s)).join('');
    const parsed = greedyParse(bits, table);
    if (parsed.leftover !== '' || parsed.out.join(',') !== message.join(',')) {
      ok = false;
    }
  }
  check('greedy left-to-right parsing recovers every message exactly (200 codes)', ok);
}

{
  const notPrefixFree = new Map([['0', 'a'], ['01', 'b'], ['1', 'c']]);
  const parsed = greedyParse('01', notPrefixFree);
  check('control: without the prefix property, greedy parsing misreads "b" as "a" then "c"', parsed.out.join('') === 'ac');
  check('control: that code is detected as not prefix-free', !isPrefixFree(Array.from(notPrefixFree.keys())));
}

{
  const one = H.buildCode([0, 0, 12]);
  check('one symbol: a single 1-bit codeword', codeStrings(one).join(',') === '0');
  check('one symbol: Kraft sum 1/2 still satisfies Kraft', one.orderLens.reduce((s, l) => s + Math.pow(2, -l), 0) === 0.5);
}

{
  const f = [1, 1];
  while (f.length < 40) {
    f.push(f[f.length - 1] + f[f.length - 2]);
  }
  const code = H.buildCode(f);
  check('deepest possible tree (39-bit codes) is prefix-free', isPrefixFree(codeStrings(code)));
  check('deepest possible tree is full', code.orderLens.reduce((s, l) => s + Math.pow(2, -l), 0) === 1);
}
