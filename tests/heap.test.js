'use strict';

const H = require('./load-core.js');
const { check, rng } = require('./harness.js');

const less = (a, b) => a < b;

function drain(heap) {
  const out = [];
  while (heap.size > 0) {
    out.push(heap.pop());
  }
  return out;
}

{
  const h = new H.MinHeap(less);
  check('new heap is empty', h.size === 0);
  check('pop on empty heap returns undefined', h.pop() === undefined);
  check('peek on empty heap returns undefined', h.peek() === undefined);
  check('size stays 0 after popping an empty heap', h.size === 0);
}

{
  const h = new H.MinHeap(less);
  h.push(7);
  check('one item: size 1', h.size === 1);
  check('one item: peek', h.peek() === 7);
  check('one item: pop', h.pop() === 7);
  check('one item: empty after pop', h.size === 0);
}

{
  const r = rng(1);
  const xs = Array.from({ length: 2000 }, () => r());
  const h = new H.MinHeap(less);
  xs.forEach((x) => h.push(x));
  const out = drain(h);
  const sorted = xs.slice().sort((a, b) => a - b);
  check('2000 random values pop in ascending order', out.every((x, i) => x === sorted[i]));
}

{
  const h = new H.MinHeap(less);
  [5, 3, 5, 1, 3, 1, 5].forEach((x) => h.push(x));
  check('duplicates pop in order', drain(h).join(',') === '1,1,3,3,5,5,5');
}

{
  const h = new H.MinHeap(less);
  [1, 2, 3, 4, 5, 6].forEach((x) => h.push(x));
  check('already sorted input', drain(h).join(',') === '1,2,3,4,5,6');
  [6, 5, 4, 3, 2, 1].forEach((x) => h.push(x));
  check('reverse sorted input', drain(h).join(',') === '1,2,3,4,5,6');
}

{
  const h = new H.MinHeap((a, b) => a > b);
  [4, 9, 1, 7].forEach((x) => h.push(x));
  check('reversed comparator gives a max-heap', drain(h).join(',') === '9,7,4,1');
}

{
  const h = new H.MinHeap((x, y) => x.f < y.f || (x.f === y.f && x.id < y.id));
  [{ f: 2, id: 3 }, { f: 1, id: 9 }, { f: 2, id: 1 }, { f: 1, id: 2 }].forEach((x) => h.push(x));
  check('ties broken by id', drain(h).map((x) => x.id).join(',') === '2,9,1,3');
}

{
  const r = rng(2);
  const h = new H.MinHeap(less);
  const model = [];
  let ok = true;
  for (let i = 0; i < 5000; i++) {
    if (model.length === 0 || r() < 0.6) {
      const x = Math.floor(r() * 100);
      h.push(x);
      model.push(x);
    } else {
      model.sort((a, b) => a - b);
      if (h.pop() !== model.shift()) {
        ok = false;
      }
    }
    if (h.size !== model.length) {
      ok = false;
    }
  }
  check('5000 interleaved pushes and pops match a sorted-array model', ok);
}
