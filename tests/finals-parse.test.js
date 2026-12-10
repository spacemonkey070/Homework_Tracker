// Run: node tests/finals-parse.test.js   (or npm test for all)
const { parseFinals, matchFinals } = require('../classes/finals-parse.js');
const assert = require('assert');
const today = new Date(2026, 10, 30); // Nov 30 2026

// Layout 1: one row per meeting pattern, with the exam date on the row
const rowStyle = `Fall 2026 Final Exam Schedule
Class meets | Exam date | Exam time
MWF 8:00 AM | Monday, Dec 14 | 8:00 - 10:00 AM
MWF 9:00 or 9:30 AM | Wednesday, December 16 | 10:30 AM - 12:30 PM
TR 9:30-10:45 AM | Tuesday, Dec 15 | 8:00-10:00 AM
TTh 2:00 PM | Thursday, Dec 17 | 1:00 - 3:00 PM
M 6:00 PM | Monday, Dec 14 | 7:00-9:00 PM
MATH 1213 common final: Saturday, Dec 12, 9:00 AM - 11:00 AM`;

const r1 = parseFinals(rowStyle, today);
console.log(r1.map(r => [r.days.join(''), r.classTimes, r.codes, r.date, r.day, r.start, r.end].join(' ')));
assert.strictEqual(r1.length, 6);
assert.deepStrictEqual(r1[0], { days: [1, 3, 5], classTimes: [480], codes: [], firstMeeting: false, fallback: '', date: '2026-12-14', day: 'Monday', start: '08:00', end: '10:00', line: r1[0].line });
assert.deepStrictEqual(r1[1].classTimes, [540, 570]);
assert.strictEqual(r1[1].start + '-' + r1[1].end, '10:30-12:30');
assert.deepStrictEqual(r1[2].days, [2, 4]);
assert.deepStrictEqual(r1[2].classTimes, [570]); // 10:45 is the class end, not the exam
assert.strictEqual(r1[2].start, '08:00');
assert.deepStrictEqual(r1[3].days, [2, 4]);
assert.strictEqual(r1[4].start + '-' + r1[4].end, '19:00-21:00'); // PM carried to 7:00
assert.deepStrictEqual(r1[5].codes, ['MATH1213']);
assert.strictEqual(r1[5].date, '2026-12-12');

// Layout 2: the date is a heading, rows under it list exam time then the class pattern
const headingStyle = `Monday, December 14
8:00 - 10:00 a.m.   Monday/Wednesday/Friday 8:00 a.m. classes
1:00 - 3:00 p.m.    Tuesday/Thursday 12:30 p.m. classes
Tuesday, December 15
11:00 - 1:00 PM     MW 11:30 classes`;
const r2 = parseFinals(headingStyle, today);
console.log(r2.map(r => [r.days.join(''), r.classTimes, r.date, r.start, r.end].join(' ')));
assert.strictEqual(r2.length, 3);
assert.deepStrictEqual([r2[0].days, r2[0].classTimes, r2[0].date, r2[0].start, r2[0].end], [[1, 3, 5], [480], '2026-12-14', '08:00', '10:00']);
assert.deepStrictEqual([r2[1].days, r2[1].classTimes, r2[1].start, r2[1].end], [[2, 4], [750], '13:00', '15:00']);
assert.deepStrictEqual([r2[2].date, r2[2].classTimes, r2[2].start, r2[2].end], ['2026-12-15', [690], '11:00', '13:00']);

// 24-hour / military times
const military = `MWF 0800-0850 | Monday, Dec 14 | 0800-1000
TR 13:00 | Tuesday, Dec 15 | 13:30 - 15:30
MW 1400 hrs | Wednesday, Dec 16 | 1400 hrs - 1600 hrs
MATH 1213 final: Thursday, Dec 17, 06:00 - 08:00`;
const r3 = parseFinals(military, today);
console.log(r3.map(r => [r.days.join(''), r.classTimes, r.codes, r.start, r.end].join(' ')));
assert.strictEqual(r3.length, 4);
assert.deepStrictEqual([r3[0].classTimes, r3[0].start, r3[0].end], [[480], '08:00', '10:00']); // 0850 is the class end
assert.deepStrictEqual([r3[1].classTimes, r3[1].start, r3[1].end], [[780], '13:30', '15:30']);
assert.deepStrictEqual([r3[2].classTimes, r3[2].start, r3[2].end], [[840], '14:00', '16:00']);
assert.deepStrictEqual([r3[3].codes, r3[3].start, r3[3].end], [['MATH1213'], '06:00', '08:00']); // 06:00 stays morning; 1213 isn't a time

// Matching
const classes = [
  { name: 'MATH 1213 Calculus', days: ['Monday', 'Wednesday', 'Friday'], time: '08:00' },
  { name: 'Biology', days: ['Monday', 'Wednesday', 'Friday'], time: '08:00' },
  { name: 'History', days: ['Tuesday', 'Thursday'], time: '09:30' },
  { name: 'Art', days: ['Monday', 'Wednesday', 'Friday'], time: '09:20' },
  { name: 'Night class', days: ['Monday'], time: '18:00' },
  { name: 'Canvas import', days: [], time: '' },
  { name: 'Odd time', days: ['Friday'], time: '15:00' },
];
const m = matchFinals(classes, r1);
const got = m.map(x => x.rule ? x.rule.date + ' ' + x.rule.start : 'none:' + x.how);
console.log(got);
assert.deepStrictEqual(got, [
  '2026-12-12 09:00',          // course code wins over meeting time
  '2026-12-14 08:00',
  '2026-12-15 08:00',
  '2026-12-16 10:30',          // 9:20 is closest to the 9:30 row
  '2026-12-14 19:00',
  'none:needs days and a time',
  'none:no matching row',
]);
console.log('ok');
