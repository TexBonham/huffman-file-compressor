// Core modules attach to one shared namespace so the same files load in the
// page, in the Web Worker (importScripts) and in Node (the tests).
(function (H) {
  'use strict';

  function swap(a, i, j) {
    const t = a[i];
    a[i] = a[j];
    a[j] = t;
  }

  class MinHeap {
    constructor(less) {
      this.a = [];
      this.less = less;
    }

    get size() {
      return this.a.length;
    }

    peek() {
      return this.a[0];
    }

    push(x) {
      const a = this.a;
      a.push(x);
      let i = a.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (!this.less(a[i], a[p])) {
          break;
        }
        swap(a, i, p);
        i = p;
      }
    }

    pop() {
      const a = this.a;
      const top = a[0];
      const last = a.pop();
      if (a.length > 0) {
        a[0] = last;
        this.siftDown(0);
      }
      return top;
    }

    siftDown(start) {
      const a = this.a;
      let i = start;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && this.less(a[l], a[m])) {
          m = l;
        }
        if (r < a.length && this.less(a[r], a[m])) {
          m = r;
        }
        if (m === i) {
          return;
        }
        swap(a, i, m);
        i = m;
      }
    }
  }

  H.MinHeap = MinHeap;
})(globalThis.HuffCore = globalThis.HuffCore || {});
