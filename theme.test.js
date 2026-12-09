// Run: node theme.test.js — checks that damaged saved data is repaired before pages read it
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
const src = fs.readFileSync(__dirname + '/theme.js', 'utf8');

function run(store) {
  const data = Object.assign({}, store);
  const localStorage = {
    getItem: k => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    removeItem: k => { delete data[k]; }
  };
  const window = { matchMedia: () => ({ matches: true, addEventListener() {} }), addEventListener() {} };
  const document = { documentElement: { dataset: {} }, addEventListener() {}, getElementById: () => null };
  vm.runInNewContext(src, { localStorage, window, document, console: { warn() {} }, JSON });
  return data;
}

const good = JSON.stringify([{ name: 'Lab 1', due: '2026-12-10', class: 'Bio' }]);

// Unreadable homework: removed, backed up, flagged for the sync to restore
let d = run({ homework: '{not json', classes: '[]' });
assert.strictEqual(d.homework, undefined);
assert.strictEqual(d.homeworkBackup, '{not json');
assert.deepStrictEqual(JSON.parse(d.hwRepaired), ['homework']);
assert.strictEqual(d.classes, '[]');

// Broken items are dropped, good ones kept
d = run({ homework: JSON.stringify([{ name: 'Ok', due: '2026-12-10' }, { name: 5 }, null, { name: 'x', due: 'soon' }]) });
assert.deepStrictEqual(JSON.parse(d.homework), [{ name: 'Ok', due: '2026-12-10' }]);
assert.deepStrictEqual(JSON.parse(d.hwRepaired), ['homework']);

// Non-list classes and non-object settings are repaired
d = run({ classes: '{"a":1}', hwSettings: '[1,2]' });
assert.strictEqual(d.classes, undefined);
assert.strictEqual(d.hwSettings, undefined);
assert.deepStrictEqual(JSON.parse(d.hwRepaired), ['classes', 'hwSettings']);

// Healthy data is left alone
d = run({ homework: good, classes: '[{"name":"Bio"}]', hwSettings: '{"theme":"light"}' });
assert.strictEqual(d.homework, good);
assert.strictEqual(d.hwRepaired, undefined);
assert.strictEqual(d.homeworkBackup, undefined);
console.log('ok');
