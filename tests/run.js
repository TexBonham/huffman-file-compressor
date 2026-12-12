'use strict';

const fs = require('fs');
const path = require('path');
const harness = require('./harness.js');

const files = fs.readdirSync(__dirname).filter((f) => f.endsWith('.test.js')).sort();

if (files.length === 0) {
  console.log('No test files yet.');
}

for (const file of files) {
  const passedBefore = harness.state.passed;
  const failedBefore = harness.state.failed;
  harness.state.file = file;
  try {
    require(path.join(__dirname, file));
  } catch (e) {
    harness.state.failed += 1;
    console.log(`  FAIL ${file}: threw ${e.stack}`);
  }
  const passed = harness.state.passed - passedBefore;
  const failed = harness.state.failed - failedBefore;
  let line = `${file.padEnd(22)} ${String(passed).padStart(5)} passed`;
  if (failed > 0) {
    line += `, ${failed} failed`;
  }
  console.log(line);
}

console.log(`\n${harness.state.passed} passed, ${harness.state.failed} failed`);
if (harness.state.failed > 0) {
  process.exitCode = 1;
}
