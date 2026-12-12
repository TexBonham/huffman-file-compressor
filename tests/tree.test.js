'use strict';

const H = require('./load-core.js');
const { check, throws, rng } = require('./harness.js');

function kraft(lengths) {
  let sum = 0;
  for (const l of lengths) {
    if (l > 0) {
      sum += Math.pow(2, -l);
    }
  }
  return sum;
}

function cost(freqs, lengths) {
  let total = 0;
  for (let i = 0; i < freqs.length; i++) {
    total += freqs[i] * lengths[i];
  }
  return total;
}

// Smallest sum of f*l over every length assignment that a prefix code allows (Kraft <= 1).
function bruteForceOptimal(freqs) {
  const k = freqs.length;
  const lengths = new Array(k).fill(1);
  let best = Infinity;
  for (;;) {
    if (kraft(lengths) <= 1) {
      best = Math.min(best, cost(freqs, lengths));
    }
    let i = 0;
    while (i < k && lengths[i] === k - 1) {
      lengths[i] = 1;
      i += 1;
    }
    if (i === k) {
      return best;
    }
    lengths[i] += 1;
  }
}

function fibonacci(n) {
  const f = [1, 1];
  while (f.length < n) {
    f.push(f[f.length - 1] + f[f.length - 2]);
  }
  return f.slice(0, n);
}

function isPrefixFree(strings) {
  const sorted = strings.slice().sort();
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].startsWith(sorted[i - 1])) {
      return false;
    }
  }
  return true;
}

{
  const r = H.codeLengths([]);
  check('empty alphabet: no lengths', r.lengths.length === 0 && r.merges === 0);
  const z = H.codeLengths([0, 0, 0]);
  check('all-zero counts: every length 0', Array.from(z.lengths).join(',') === '0,0,0' && z.merges === 0);
}

{
  const r = H.codeLengths([0, 5, 0]);
  check('one symbol gets a 1-bit code', r.lengths[1] === 1 && r.merges === 0);
  check('one symbol: others stay 0', r.lengths[0] === 0 && r.lengths[2] === 0);
}

{
  const r = H.codeLengths([3, 9]);
  check('two symbols: both 1 bit', r.lengths[0] === 1 && r.lengths[1] === 1 && r.merges === 1);
}

{
  // The CLRS example: a:45 b:13 c:12 d:16 e:9 f:5 gives lengths 1,3,3,3,4,4 and cost 224.
  const freqs = [45, 13, 12, 16, 9, 5];
  const r = H.codeLengths(freqs);
  check('CLRS example lengths', Array.from(r.lengths).join(',') === '1,3,3,3,4,4', Array.from(r.lengths).join(','));
  check('CLRS example merges', r.merges === 5);
  check('CLRS example cost 224', H.buildCode(freqs).totalBits === 224);
}

{
  const r = rng(3);
  let mergesOk = true;
  let kraftOk = true;
  let costOk = true;
  for (let t = 0; t < 300; t++) {
    const k = 2 + Math.floor(r() * 255);
    const freqs = Array.from({ length: k }, () => 1 + Math.floor(Math.pow(r(), 3) * 1000));
    const code = H.buildCode(freqs);
    if (code.merges !== k - 1) {
      mergesOk = false;
    }
    if (kraft(code.lengths) !== 1) {
      kraftOk = false;
    }
    if (code.totalBits !== cost(freqs, code.lengths)) {
      costOk = false;
    }
  }
  check('k symbols take k - 1 merges (300 random tables)', mergesOk);
  check('Kraft sum is exactly 1: the tree is full (300 random tables)', kraftOk);
  check('totalBits equals the sum of count x length', costOk);
}

{
  const r = rng(4);
  let ok = true;
  for (let t = 0; t < 150; t++) {
    const k = 2 + Math.floor(r() * 5);
    const freqs = Array.from({ length: k }, () => 1 + Math.floor(r() * 50));
    if (H.buildCode(freqs).totalBits !== bruteForceOptimal(freqs)) {
      ok = false;
    }
  }
  check('cost matches a brute-force optimum (150 tables of 2-6 symbols)', ok);
}

{
  const lengths = Uint8Array.from([3, 0, 1, 3, 2, 0, 3, 3]);
  check('canonical order: by length, then symbol', H.canonicalOrder(lengths).join(',') === '2,4,0,3,6,7');
  check('canonical order skips unused symbols', H.canonicalOrder(Uint8Array.from([0, 0])).length === 0);
}

{
  const codes = H.canonicalCodes([1, 2, 3, 3]);
  check('canonical codes for lengths 1,2,3,3', codes.map((c, i) => H.codeString(c, [1, 2, 3, 3][i])).join(',') === '0,10,110,111');
  check('no lengths, no codes', H.canonicalCodes([]).length === 0);
  check('codeString pads with leading zeros', H.codeString(5, 6) === '000101');
}

{
  const r = rng(5);
  let fits = true;
  let prefixFree = true;
  let firstZero = true;
  for (let t = 0; t < 200; t++) {
    const k = 2 + Math.floor(r() * 120);
    const freqs = Array.from({ length: k }, () => 1 + Math.floor(Math.pow(r(), 4) * 5000));
    const code = H.buildCode(freqs);
    const strings = code.codes.map((c, i) => H.codeString(c, code.orderLens[i]));
    if (code.codes[0] !== 0) {
      firstZero = false;
    }
    code.codes.forEach((c, i) => {
      if (c >= Math.pow(2, code.orderLens[i])) {
        fits = false;
      }
    });
    if (!isPrefixFree(strings)) {
      prefixFree = false;
    }
  }
  check('first canonical code is all zeros', firstZero);
  check('every code fits in its length', fits);
  check('canonical codes are prefix-free (200 random tables)', prefixFree);
}

{
  const freqs = [9, 1, 4, 4, 0, 7, 2];
  const a = H.buildCode(freqs);
  const b = H.buildCode(freqs.slice());
  check('same counts give the same code', a.codes.join(',') === b.codes.join(',') && a.order.join(',') === b.order.join(','));
}

{
  const freqs = [5, 5, 5, 5];
  check('equal counts: balanced tree', Array.from(H.codeLengths(freqs).lengths).join(',') === '2,2,2,2');
}

{
  const r = H.codeLengths(fibonacci(30));
  check('Fibonacci counts make a 29-bit code', Math.max(...r.lengths) === 29);
  throws('codes over 48 bits are refused', () => H.codeLengths(fibonacci(50)), /exceeds 48/);
}

{
  const r = H.codeLengths([Math.pow(2, 40), 1, Math.pow(2, 40)]);
  check('very large counts still work', r.lengths[1] === 2 && r.lengths[0] + r.lengths[2] === 3);
}
