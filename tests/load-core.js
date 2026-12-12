'use strict';

// Same load order as index.html and worker.js; each module adds to globalThis.HuffCore.
require('../js/core/heap.js');
require('../js/core/huffman-tree.js');
require('../js/core/bitio.js');
require('../js/core/huf-format.js');
require('../js/core/word-mode.js');
require('../js/core/analysis.js');

module.exports = globalThis.HuffCore;
