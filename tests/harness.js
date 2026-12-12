'use strict';

const state = { passed: 0, failed: 0, file: '' };

function check(name, cond, detail) {
  if (cond) {
    state.passed += 1;
    return;
  }
  state.failed += 1;
  let extra = '';
  if (detail !== undefined) {
    extra = ' (' + detail + ')';
  }
  console.log(`  FAIL ${state.file}: ${name}${extra}`);
}

function throws(name, fn, pattern) {
  let message = null;
  try {
    fn();
  } catch (e) {
    message = String(e && e.message);
  }
  if (message === null) {
    check(name, false, 'did not throw');
    return;
  }
  if (pattern && !pattern.test(message)) {
    check(name, false, 'wrong error: ' + message);
    return;
  }
  check(name, true);
}

// Seeded so every run tests exactly the same inputs.
function rng(seed) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomBytes(r, length, alphabet, skew) {
  const b = new Uint8Array(length);
  for (let i = 0; i < length; i++) {
    b[i] = Math.floor(Math.pow(r(), skew + 1) * alphabet);
  }
  return b;
}

function bytesOf(text) {
  return new Uint8Array(Buffer.from(text, 'utf8'));
}

module.exports = { state, check, throws, rng, randomBytes, bytesOf };
