const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const catalog = JSON.parse(fs.readFileSync(path.join(root, 'data/blocks.json'), 'utf8'));
const blocks = catalog.groups.flatMap(g => g.blocks);
const expected = ['b00','b01','b02','b04','b05','b10','b11','b12','b13','b14','b15','b16','b17','b18','b19','b20','b21','b22'];
assert.deepEqual(blocks.map(b => b.slug).sort(), expected.sort(), 'Only supplied reference blocks belong in the catalog');
for (const block of blocks) {
  assert.equal(block.variants.length, 1, 'Compositions belong in the builder, not the reference catalog');
  const code = fs.readFileSync(path.join(root, 'data', block.variants[0].code), 'utf8');
  assert.ok(code.includes(block.slug === 'b00' ? '<style>' : '<section'), block.slug);
  assert.ok(!/class="[^"]*(?:grid-auto|reason-card|airline-table|js-toggle-body)/.test(code), block.slug + ': obsolete markup');
}
const CA = require('../assets/coral_assembler.js');
assert.equal(typeof CA.configure, 'function', 'The assembler uses the supplied templates');
console.log('reference templates: ok');
