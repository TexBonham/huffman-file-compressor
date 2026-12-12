(function (H) {
  'use strict';

  // Codes live in JS Numbers, which are exact integers only up to 2^53.
  const MAX_CODE_LEN = 48;

  function codeLengths(freqs) {
    const n = freqs.length;
    const lengths = new Uint8Array(n);
    // Ties break on node id so the same input always produces the same code.
    const heap = new H.MinHeap((x, y) => x.f < y.f || (x.f === y.f && x.id < y.id));
    for (let s = 0; s < n; s++) {
      if (freqs[s] > 0) {
        heap.push({ f: freqs[s], id: s, sym: s, l: null, r: null });
      }
    }
    if (heap.size === 0) {
      return { lengths, merges: 0 };
    }
    if (heap.size === 1) {
      // A lone symbol still needs one bit per occurrence so the payload can count them.
      lengths[heap.pop().sym] = 1;
      return { lengths, merges: 0 };
    }

    let nextId = n;
    let merges = 0;
    while (heap.size > 1) {
      const a = heap.pop();
      const b = heap.pop();
      heap.push({ f: a.f + b.f, id: nextId, sym: -1, l: a, r: b });
      nextId += 1;
      merges += 1;
    }

    // Iterative walk: a deep, skewed tree would overflow a recursive one.
    const stack = [[heap.pop(), 0]];
    while (stack.length > 0) {
      const [node, depth] = stack.pop();
      if (node.sym >= 0) {
        if (depth > MAX_CODE_LEN) {
          throw new Error('Code length ' + depth + ' exceeds ' + MAX_CODE_LEN + ' bits');
        }
        lengths[node.sym] = depth;
      } else {
        stack.push([node.l, depth + 1], [node.r, depth + 1]);
      }
    }
    return { lengths, merges };
  }

  function canonicalOrder(lengths) {
    const order = [];
    for (let s = 0; s < lengths.length; s++) {
      if (lengths[s] > 0) {
        order.push(s);
      }
    }
    order.sort((a, b) => lengths[a] - lengths[b] || a - b);
    return order;
  }

  // Codes follow from the sorted lengths alone, which is why a .huf file
  // stores lengths and no tree.
  function canonicalCodes(orderLens) {
    const codes = new Array(orderLens.length);
    let code = 0;
    let prev = 0;
    for (let i = 0; i < orderLens.length; i++) {
      const len = orderLens[i];
      if (i > 0) {
        code += 1;
      }
      code *= Math.pow(2, len - prev);
      prev = len;
      codes[i] = code;
    }
    return codes;
  }

  function codeString(code, len) {
    return code.toString(2).padStart(len, '0');
  }

  function buildCode(freq) {
    const { lengths, merges } = codeLengths(freq);
    const order = canonicalOrder(lengths);
    const orderLens = order.map((s) => lengths[s]);
    const codes = canonicalCodes(orderLens);
    const codeOf = new Array(freq.length).fill(0);
    order.forEach((s, i) => {
      codeOf[s] = codes[i];
    });
    let totalBits = 0;
    for (let s = 0; s < freq.length; s++) {
      totalBits += freq[s] * lengths[s];
    }
    return { lengths, order, orderLens, codes, codeOf, totalBits, merges };
  }

  Object.assign(H, { MAX_CODE_LEN, codeLengths, canonicalOrder, canonicalCodes, codeString, buildCode });
})(globalThis.HuffCore = globalThis.HuffCore || {});
