// Loaded in both the page and the Web Worker, so either one can run a request.
(function (root) {
  'use strict';

  const H = root.HuffCore;

  function lastLength(orderLens) {
    if (orderLens.length === 0) {
      return 0;
    }
    return orderLens[orderLens.length - 1];
  }

  const tasks = {
    analyze(msg) {
      const r = H.analyze(msg.bytes);
      // The encoder's buffers are larger than the files; copy so each can be transferred alone.
      r.charFile = r.charFile.slice();
      r.wordFile = r.wordFile.slice();
      return r;
    },

    decompress(msg) {
      const d = H.decompress(msg.bytes);
      const h = d.header;
      return {
        bytes: d.bytes,
        payloadBytes: d.payloadBytes,
        header: {
          mode: h.mode,
          origLen: h.origLen,
          symCount: h.symCount,
          n: h.n,
          headerBytes: h.headerBytes,
          maxLen: lastLength(h.orderLens),
        },
      };
    },

    compress(msg) {
      return { fileBytes: H.compress(msg.bytes, msg.mode).file.length };
    },
  };

  function run(msg) {
    if (!Object.prototype.hasOwnProperty.call(tasks, msg.type)) {
      throw new Error('Unknown request ' + msg.type);
    }
    return tasks[msg.type](msg);
  }

  root.HuffTasks = { run };
})(globalThis);
