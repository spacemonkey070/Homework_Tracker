// Run: node tests/ics-parse.test.js   (or npm test for all)
process.env.TZ = 'America/Detroit'; // due times are checked in Michigan time
const { parseIcs } = require('../settings/ics-parse.js');
const assert = require('assert');

const feed = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'BEGIN:VEVENT',
  'UID:event-assignment-48213',
  'DTSTART:20261211T045900Z',
  'DTEND:20261211T045900Z',
  'SUMMARY:Lab 7\\, arrays and loops [INT2134 Intro to Programming (Fall 2',
  ' 026)]',
  'URL;VALUE=URI:https://lawrencetech.instructure.com/courses/1/assignments/48213',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:event-assignment-50001',
  'DTSTART;VALUE=DATE:20261215',
  'SUMMARY:Final paper',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:event-calendar-event-777',
  'DTSTART:20261212T150000Z',
  'SUMMARY:Office hours [INT2134]',
  'END:VEVENT',
  'END:VCALENDAR'
].join('\r\n');

const got = parseIcs(feed);
console.log(got);
assert.strictEqual(got.length, 2); // the calendar event is not an assignment
assert.deepStrictEqual(got[0], { canvasID: 48213, class: 'INT2134 Intro to Programming (Fall 2026)', name: 'Lab 7, arrays and loops', due: '2026-12-10', time: '23:59' });
assert.deepStrictEqual(got[1], { canvasID: 50001, class: '', name: 'Final paper', due: '2026-12-15', time: '' });
assert.deepStrictEqual(parseIcs('not a calendar'), []);
console.log('ok');
