// Run: node tests/finals-parse.ltu.test.js   (or npm test for all)
// Lawrence Tech Fall 2026 layout: rows grouped by "1st class meeting: <day>", 24-hour times,
// plus catch-all rows for classes that don't fit the table.
const { parseFinals, matchFinals } = require('../classes/finals-parse.js');
const assert = require('assert');
const today = new Date(2026, 10, 30);

const text = `FINAL EXAM SCHEDULE – Fall 2026
FINAL EXAMS
Refer to the course syllabus or consult your instructor for the delivery method of the final exam for each course. * Any deviation from the final exam schedule must be initiated
by the instructor, approved by the instructor’s department and scheduled/approved through the Office of Enrollment Services.
If a student has more than three exams on one day, the student may petition an instructor to reschedule one of the exams. Please note that the “first class meeting” is your
first-class meeting during a full week of classes. (Example if you have a MW 17:45 (5:45pm) course your final will be held on Tuesday from 17:55-19:45 (5:55pm-7:45pm))
1ST class meeting: MONDAY
Class Time Exam Day Exam Date Exam Time
8:00 or 8:30 Thursday Dec 10 07:30-09:20
9:00 or 9:30 Wednesday Dec 9 07:30-09:20
10:00 Wednesday Dec 9 09:35-11:25
11:00 Friday Dec 11 09:35-11:25
12:00 Thursday Dec 10 11:40-13:30
12:30 or 13:00 Friday Dec 11 11:40-13:30
14:00 Tuesday Dec 8 13:45-15:35
15:00 Tuesday Dec 8 15:50-17:40
16:20 or 16:45 Wednesday Dec 9 13:45-15:35
17:10 or 17:45 Tuesday Dec 8 17:55-19:45
19:10 Thursday Dec 10 20:00-21:50
20:35 Tuesday Dec 8 22:00-23:50
22:00 Thursday Dec 10 22:00-23:50

1st class meeting: TUESDAY
Class Time Exam Day Exam Date Exam Time
8:00 or 8:30 Friday Dec 11 07:30-09:20
9:00 Thursday Dec 10 09:35-11:25
9:30 or 10:00 Thursday Dec 10 09:35-11:25
11:00 Wednesday Dec 9 11:40-13:30
12:30 or 13:00 Tuesday Dec 8 11:40-13:30
14:00 Thursday Dec 10 13:45-15:35
15:00 Friday Dec 11 13:45-15:35
16:20 or 16:45 Wednesday Dec 9 15:50-17:40
17:10 or 17:45 Wednesday Dec 9 17:55-19:45
19:10 Friday Dec 11 20:00-21:50
20:35 Wednesday Dec 9 20:00-21:50
22:00 Friday Dec 11 22:00-23:50

1st class meeting: WEDNESDAY
Class Time Exam Day Exam Date Exam Time
8:00 or 8:30 Thursday Dec 10 07:30-09:20
9:00 or 9:30 Wednesday Dec 9 07:30-09:20
10:00 Wednesday Dec 9 09:35-11:25
11:00 Tuesday Dec 8 09:35-11:25
12:00 Thursday Dec 10 11:40-13:30
12:30 or 13:00 Friday Dec 11 11:40-13:30
14:00 Thursday Dec 10 15:50-17:40
17:10 or 17:45 Thursday Dec 10 17:55-19:45
19:10 Tuesday Dec 8 15:50-17:40

1st class meeting: THURSDAY
Class Time Exam Day Exam Date Exam Time
17:10 or 17:45 Friday Dec 11 17:55-19:45
19:10 Friday Dec 11 15:50-17:40
1st class meeting: FRIDAY
Class Time Exam Day Exam Date Exam Time
17:10 or 17:45 Friday Dec 11 15:50-17:40
FOR COURSES THAT MEET DAYS AND TIMES NOT INDICATED ABOVE:
Class Time Exam Day Exam Date Exam Time
*Courses held before 15:55 Tuesday Dec 8 07:30-09:20
*Courses held on or after 15:55 Tuesday Dec 8 20:00-21:50
*Saturday classes will have their final exam during their last class meeting.
*The University reserves the right to make changes to the Final Exam Schedule`;

const rules = parseFinals(text, today);
assert.strictEqual(rules.filter(r => r.firstMeeting).length, 37); // 13 + 12 + 9 + 2 + 1 table rows
assert.strictEqual(rules.filter(r => r.fallback).length, 2);
assert.strictEqual(rules.length, 39); // the "Example ..." sentence is not a row

const monFirst = rules[0];
assert.deepStrictEqual([monFirst.days, monFirst.classTimes, monFirst.date, monFirst.start, monFirst.end], [[1], [480, 510], '2026-12-10', '07:30', '09:20']);

const C = (name, days, time) => ({ name, days, time });
const classes = [
  C('Their own example: MW 17:45', ['Monday', 'Wednesday'], '17:45'),
  C('MWF 8:30', ['Monday', 'Wednesday', 'Friday'], '08:30'),
  C('TR 9:00', ['Tuesday', 'Thursday'], '09:00'),
  C('TR 9:30', ['Tuesday', 'Thursday'], '09:30'),
  C('TR 12:30', ['Tuesday', 'Thursday'], '12:30'),
  C('W 14:00', ['Wednesday'], '14:00'),
  C('R 19:10', ['Thursday'], '19:10'),
  C('F 17:45', ['Friday'], '17:45'),
  C('MW 7:00 (not in table)', ['Monday', 'Wednesday'], '07:00'),
  C('TR 18:30 (not in table)', ['Tuesday', 'Thursday'], '18:30'),
  C('Saturday class', ['Saturday'], '09:00'),
];
const got = matchFinals(classes, rules).map(m => m.cls.name + ' -> ' + (m.rule ? `${m.rule.day} ${m.rule.date} ${m.rule.start}-${m.rule.end}` : m.how));
console.log(got.join('\n'));
assert.deepStrictEqual(got, [
  'Their own example: MW 17:45 -> Tuesday 2026-12-08 17:55-19:45',
  'MWF 8:30 -> Thursday 2026-12-10 07:30-09:20',
  'TR 9:00 -> Thursday 2026-12-10 09:35-11:25',
  'TR 9:30 -> Thursday 2026-12-10 09:35-11:25',
  'TR 12:30 -> Tuesday 2026-12-08 11:40-13:30',
  'W 14:00 -> Thursday 2026-12-10 15:50-17:40',
  'R 19:10 -> Friday 2026-12-11 15:50-17:40',
  'F 17:45 -> Friday 2026-12-11 15:50-17:40',
  'MW 7:00 (not in table) -> Tuesday 2026-12-08 07:30-09:20',
  'TR 18:30 (not in table) -> Tuesday 2026-12-08 20:00-21:50',
  'Saturday class -> saturday',
]);

// The PDF reader can split the superscript "ST" off "1ST"
assert.strictEqual(parseFinals(text.replace('1ST class meeting', '1 class meeting'), today).length, 39);
console.log('ok');
