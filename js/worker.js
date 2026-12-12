importScripts(
  'core/heap.js',
  'core/huffman-tree.js',
  'core/bitio.js',
  'core/huf-format.js',
  'core/word-mode.js',
  'core/analysis.js',
  'tasks.js'
);

function transferList(result) {
  const list = [];
  for (const key of ['charFile', 'wordFile', 'bytes']) {
    if (result[key] && result[key].buffer) {
      list.push(result[key].buffer);
    }
  }
  return list;
}

self.onmessage = (e) => {
  const id = e.data.id;
  try {
    const result = self.HuffTasks.run(e.data);
    self.postMessage({ id, ok: true, result }, transferList(result));
  } catch (err) {
    self.postMessage({ id, ok: false, error: String((err && err.message) || err) });
  }
};
