/* Pro plans and semester dates. Shared by the pricing page (to show the end date before paying)
   and server.js (to grant access after Stripe confirms the payment). Change prices or dates here only.

   Fall runs Aug 20 – Dec 21, spring Jan 10 – Jun 1. Access lasts until the NEXT semester starts,
   so nobody is locked out over winter break or summer. Buying in the last weeks of a semester
   (after Nov 21 or May 4) also covers the next semester. Dates are in the school's time zone. */
(function (root) {
  'use strict';

  var PLANS = {
    semester: { name: 'Semester', cents: 1000, semesters: 1 },
    year: { name: 'Year', cents: 1800, semesters: 2 }
  };
  var TIME_ZONE = 'America/Detroit';
  var FALL_START = [8, 20], FALL_END = [12, 21], FALL_LATE = [11, 21];
  var SPRING_START = [1, 10], SPRING_END = [6, 1], SPRING_LATE = [5, 4];

  function md(p) { return p[0] * 100 + p[1]; } // [month, day] -> sortable number
  function pad(n) { return String(n).padStart(2, '0'); }

  // The semester in progress on [y, m, d], or the next one if it's a break
  function semesterAt(y, m, d) {
    var x = m * 100 + d;
    if (x >= md(FALL_START) && x <= md(FALL_END)) return { term: 'fall', year: y };
    if (x > md(FALL_END)) return { term: 'spring', year: y + 1 };
    if (x <= md(SPRING_END)) return { term: 'spring', year: y }; // includes Jan 1–9, before spring starts
    return { term: 'fall', year: y };                              // summer
  }
  function nextSemester(s) { return s.term === 'fall' ? { term: 'spring', year: s.year + 1 } : { term: 'fall', year: s.year }; }
  function startOf(s) { var p = s.term === 'fall' ? FALL_START : SPRING_START; return s.year + '-' + pad(p[0]) + '-' + pad(p[1]); }
  function isLate(m, d) {
    var x = m * 100 + d;
    return (x > md(FALL_LATE) && x <= md(FALL_END)) || (x > md(SPRING_LATE) && x <= md(SPRING_END));
  }

  // "YYYY-MM-DD" of a moment, in the school's time zone
  function schoolDate(date) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
  }

  // Date (YYYY-MM-DD) access ends for a plan bought on schoolDay. lateBonus: apply the late-buyer rule.
  function accessEndDate(plan, schoolDay, lateBonus) {
    var p = schoolDay.split('-').map(Number);
    var s = semesterAt(p[0], p[1], p[2]);
    var count = PLANS[plan].semesters + (lateBonus && isLate(p[1], p[2]) ? 1 : 0);
    for (var i = 0; i < count; i++) s = nextSemester(s);
    return startOf(s);
  }

  // New paid_until (ISO time, midnight in the school's time zone) for a purchase made at `now`.
  // If they already have access running into the future, the new purchase starts where it ends.
  function newPaidUntil(plan, now, currentPaidUntil) {
    var current = currentPaidUntil ? new Date(currentPaidUntil) : null;
    var stacked = !!current && current > now;
    var end = accessEndDate(plan, schoolDate(stacked ? current : now), !stacked);
    // Ends are Jan 10 (Eastern Standard Time) or Aug 20 (Eastern Daylight Time)
    return end + (end.slice(5, 7) === '01' ? 'T00:00:00-05:00' : 'T00:00:00-04:00');
  }

  var api = { PLANS: PLANS, schoolDate: schoolDate, accessEndDate: accessEndDate, newPaidUntil: newPaidUntil };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.HWPlans = api;
})(this);
