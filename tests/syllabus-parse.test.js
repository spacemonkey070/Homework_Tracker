// Run: node tests/syllabus-parse.test.js   (or npm test for all)
const P = require('../settings/syllabus-parse.js');
const assert = require('assert');
const today = new Date(2026, 7, 20); // Aug 20 2026
const txt = `MGT 2203 Principles of Management
Grading: Quizzes 20%, Exams 40%, Projects 40%
You may submit late work.
Week 1 - Aug 25
Read chapter 1
Quiz 1
Week 2
Sept. 4, 2026  Project proposal due 11:59 pm
Thursday, October 15: Midterm Exam
12/10 Final exam at 2:00 PM
Jan 14 Homework 3 due by noon`;
const r = P.parseSyllabus(txt, today);
assert.deepStrictEqual(r, [
  { name: 'Project proposal due', due: '2026-09-04', time: '23:59' },
  { name: 'Midterm Exam', due: '2026-10-15', time: '' },
  { name: 'Final exam', due: '2026-12-10', time: '14:00' },
  { name: 'Homework 3 due', due: '2027-01-14', time: '12:00' },
]);
assert.strictEqual(P.guessCourse(txt), 'MGT2203');

// 24-hour due times
const mil = P.parseSyllabus(`Oct 2 Lab report due 23:59
Oct 9 Essay due 1700 hrs
Oct 16 Quiz 3 at 08:30
Oct 23 Project due 11:59`, today);
assert.deepStrictEqual(mil.map(i => i.time), ['23:59', '17:00', '08:30', '']); // plain 11:59 is ambiguous
assert.deepStrictEqual(mil.map(i => i.name), ['Lab report due', 'Essay due', 'Quiz 3', 'Project due 11:59']);
console.log('ok');
