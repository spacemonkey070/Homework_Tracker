// Run: node tests/sync.test.js   (or npm test for all)
const { merge } = require('../sync.js');
const assert = require('assert');

const remote = [{ class: 'MGT2203', name: 'Quiz 1', due: '2026-12-01' }, { canvasID: 7, class: 'INT', name: 'Lab', due: '2026-12-02' }];
const local = [{ class: 'mgt2203', name: 'quiz 1', due: '2026-12-01' }, { canvasID: 7, class: 'INT', name: 'Lab renamed', due: '2026-12-02' }, { class: 'X', name: 'New', due: '2026-12-03' }];
assert.deepStrictEqual(merge('homework', local, remote).map(h => h.name), ['Quiz 1', 'Lab', 'New']);
assert.deepStrictEqual(merge('classes', [{ name: 'Bio' }, { name: 'math' }], [{ name: 'Math' }]).map(c => c.name), ['Math', 'Bio']);
assert.deepStrictEqual(merge('hwSettings', { theme: 'light' }, { theme: 'dark' }), { theme: 'dark' });
assert.deepStrictEqual(merge('homework', null, remote), remote);
assert.deepStrictEqual(merge('homework', local, null), local);
console.log('ok');
