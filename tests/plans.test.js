// Run: node tests/plans.test.js   (or npm test for all)
const { accessEndDate, newPaidUntil, schoolDate } = require('../plans.js');
const assert = require('assert');
const cases = [
  // [plan, bought on, access ends]
  ['semester', '2026-09-05', '2027-01-10'], // fall -> through winter break
  ['semester', '2026-11-21', '2027-01-10'], // last day before the late rule
  ['semester', '2026-11-22', '2027-08-20'], // late fall buyer also gets spring
  ['semester', '2026-12-21', '2027-08-20'], // last day of fall, late
  ['semester', '2026-12-22', '2027-08-20'], // winter break -> spring
  ['semester', '2027-01-05', '2027-08-20'], // early January, before spring starts
  ['semester', '2027-02-14', '2027-08-20'], // spring -> through summer
  ['semester', '2027-05-05', '2028-01-10'], // late spring buyer also gets fall
  ['semester', '2027-07-01', '2028-01-10'], // summer -> fall
  ['year', '2026-09-05', '2027-08-20'],     // fall + spring
  ['year', '2026-12-09', '2028-01-10'],     // late fall: fall + spring + fall
  ['year', '2027-02-14', '2028-01-10'],     // spring + fall
  ['year', '2027-07-01', '2028-08-20']      // summer: fall + spring
];
for (const [plan, day, want] of cases) {
  assert.strictEqual(accessEndDate(plan, day, true), want, plan + ' bought ' + day);
}

// Time zone: 11 pm Dec 21 in Michigan is already Dec 22 in UTC, but still fall in Michigan
assert.strictEqual(schoolDate(new Date('2026-12-22T04:00:00Z')), '2026-12-21');

// New purchase, nothing active
assert.strictEqual(newPaidUntil('semester', new Date('2026-09-05T15:00:00Z'), null), '2027-01-10T00:00:00-05:00');
// Expired access counts as nothing
assert.strictEqual(newPaidUntil('semester', new Date('2027-02-14T15:00:00Z'), '2027-01-10T05:00:00Z'), '2027-08-20T00:00:00-04:00');
// Buying again while active stacks: a fall pass (to Jan 10) plus a semester pass gives spring too, no late bonus
assert.strictEqual(newPaidUntil('semester', new Date('2026-12-09T15:00:00Z'), '2027-01-10T05:00:00Z'), '2027-08-20T00:00:00-04:00');
console.log('ok');
