/* Reads a school's finals schedule and matches it to your classes.
   A schedule row maps a class meeting pattern ("MWF 8:00 AM") or a course code ("MATH 1213")
   to an exam date and time. Needs ../settings/syllabus-parse.js for date parsing.
   shortcut: line-by-line pattern matching, not AI; unusual layouts need fixing in the review step. */
(function (root) {
  'use strict';

  var SP = root.SyllabusParse || (typeof require === 'function' ? require('../settings/syllabus-parse.js') : null);
  var DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var LETTER = { Su: 0, U: 0, M: 1, T: 2, Tu: 2, W: 3, Th: 4, R: 4, F: 5, S: 6, Sa: 6 };

  // "MWF", "TR", "TTh", "M/W/F", or a single letter right before a time ("M 6:00 PM")
  var COMPACT = /\b(?:(?:Th|Tu|Sa|Su|M|T|W|R|F|S|U)[\/\-]?){2,}\b|\b(?:M|T|W|R|F)(?=\s+\d)/g;
  var LETTER_TOKEN = /Th|Tu|Sa|Su|M|T|W|R|F|S|U/g;
  var FULL_DAY = /\b(sun|mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?)(?:day)?s?\b\.?/gi;
  var DAY_JOIN = /^[\s\/,&+\-]*(?:and)?[\s\/,&+\-]*$/i;
  // 12-hour with AM/PM | HH:MM | noon | military "0800-1000" or "1400 hrs".
  // Military needs a range or "hrs" so years and course numbers ("MATH 1213") don't count as times.
  var TIME = /\b(\d{1,2})(?::(\d{2}))?\s*([ap])\.?\s?m\.?(?![a-z])|\b(\d{1,2}):(\d{2})(?!\d)|\bnoon\b|\b([01]\d|2[0-3])([0-5]\d)(?=\s*(?:-|–|—|to)\s*(?:[01]\d|2[0-3])[0-5]\d\b|\s*h(?:ou)?rs?\b)|(?<=\b(?:[01]\d|2[0-3])[0-5]\d(?:\s*h(?:ou)?rs?)?\s*(?:-|–|—|to)\s*)([01]\d|2[0-3])([0-5]\d)\b(?:\s*h(?:ou)?rs?\b)?/gi;
  var RANGE_JOIN = /^\s*(?:h(?:ou)?rs?)?\s*(?:-|–|—|to)\s*$/i; // also "0800 hrs - 1000 hrs"
  var CODE = /\b([A-Z]{2,4})\s?-?(\d{4}|\d{3})\b/g;

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function hhmm(min) { return pad(Math.floor(min / 60)) + ':' + pad(min % 60); }
  function toMin(t) { var m = /^(\d{1,2}):(\d{2})/.exec(t || ''); return m ? m[1] * 60 + Number(m[2]) : null; }

  function fullDayIndex(word) {
    var w = word.slice(0, 2).toLowerCase();
    return { su: 0, mo: 1, tu: 2, we: 3, th: 4, fr: 5, sa: 6 }[w];
  }

  function findTimes(line) {
    var out = [], m;
    TIME.lastIndex = 0;
    while ((m = TIME.exec(line))) {
      var h, min, mer = null, h24 = false;
      if (/noon/i.test(m[0])) { h = 12; min = 0; mer = 'p'; }
      else if (m[3]) { h = Number(m[1]); min = Number(m[2] || 0); mer = m[3].toLowerCase(); }
      else if (m[4] !== undefined) {
        h = Number(m[4]); min = Number(m[5]);
        h24 = h > 12 || (m[4].length === 2 && m[4][0] === '0'); // "13:00" and "06:00" are 24-hour
      }
      else if (m[6] !== undefined) { h = Number(m[6]); min = Number(m[7]); h24 = true; }
      else { h = Number(m[8]); min = Number(m[9]); h24 = true; }
      if (h > 23 || min > 59) continue;
      out.push({ h: h, min: min, mer: mer, h24: h24, start: m.index, end: m.index + m[0].length });
    }
    // "7:00-9:00 PM": the first time takes PM too, unless that would put it after the second ("11:00-1:00 PM")
    for (var i = 0; i < out.length - 1; i++) {
      var a = out[i], b = out[i + 1];
      if (!a.mer && !a.h24 && b.mer && RANGE_JOIN.test(line.slice(a.end, b.start)) && a.h % 12 <= b.h % 12) a.mer = b.mer;
    }
    out.forEach(function (t) {
      var h = t.h;
      if (t.mer) h = h % 12 + (t.mer === 'p' ? 12 : 0);
      else if (!t.h24 && h >= 1 && h <= 6) h += 12; // no AM/PM: assume normal class hours, 7 AM to 6 PM
      t.value = h * 60 + t.min;
    });
    return out;
  }

  // Meeting patterns in a line: [{ days: [1,3,5], start, end }]
  function findPatterns(line) {
    var out = [], m;
    COMPACT.lastIndex = 0;
    while ((m = COMPACT.exec(line))) {
      var days = (m[0].match(LETTER_TOKEN) || []).map(function (t) { return LETTER[t]; });
      out.push({ days: days, start: m.index, end: m.index + m[0].length });
    }
    // Runs of full day names: "Monday/Wednesday" is a pattern, a lone "Monday" is probably the exam day
    var names = [];
    FULL_DAY.lastIndex = 0;
    while ((m = FULL_DAY.exec(line))) names.push({ day: fullDayIndex(m[1]), start: m.index, end: m.index + m[0].length });
    var singles = [];
    for (var i = 0; i < names.length;) {
      var j = i;
      while (j + 1 < names.length && DAY_JOIN.test(line.slice(names[j].end, names[j + 1].start))) j++;
      var group = names.slice(i, j + 1);
      if (group.length > 1) out.push({ days: group.map(function (g) { return g.day; }), start: group[0].start, end: group[group.length - 1].end });
      else singles.push(group[0]);
      i = j + 1;
    }
    out.sort(function (a, b) { return a.start - b.start; });
    out.forEach(function (p) { p.days = p.days.filter(function (d, k, arr) { return arr.indexOf(d) === k; }).sort(); });
    return { patterns: out, singles: singles };
  }

  // First exam time in a line, and its end if written as a range
  function examRange(times, line) {
    if (!times.length) return null;
    var a = times[0], b = times[1];
    return { start: hhmm(a.value), end: b && RANGE_JOIN.test(line.slice(a.end, b.start)) ? hhmm(b.value) : '' };
  }

  function parseFinals(text, today) {
    today = today || new Date();
    var rules = [], ctx = { date: '', day: null, range: null, firstDay: null };

    String(text || '').split(/\r?\n/).forEach(function (raw) {
      var line = raw.replace(/\s+/g, ' ').trim();
      if (!line) return;
      if (/\bexample\b|\be\.g\./i.test(line)) return; // sample sentences in the instructions aren't real rows

      var codes = [], m;
      CODE.lastIndex = 0;
      while ((m = CODE.exec(line))) codes.push(m[1] + m[2]);
      var found = findPatterns(line);
      var pattern = found.patterns[0] || null;
      var date = SP.findDate(line, today);
      var times = findTimes(line);
      var examDay = null;
      if (date) {
        var p = date.due.split('-');
        examDay = new Date(p[0], p[1] - 1, p[2]).getDay();
      } else if (found.singles.length) {
        examDay = found.singles[0].day;
      }

      // Catch-all rows: "Courses held before 15:55  Tuesday  Dec 8  07:30-09:20"
      var cutoff = times.length && /\b(on or after|after|before)\s*$/i.exec(line.slice(0, times[0].start));
      if (cutoff && !pattern && (date || examDay !== null)) {
        var fbRange = examRange(times.slice(1), line);
        if (fbRange) {
          rules.push({
            days: [], classTimes: [], codes: [], firstMeeting: false,
            fallback: /after/i.test(cutoff[1]) ? 'after' : 'before', cutoff: times[0].value,
            date: date ? date.due : '', day: examDay === null ? '' : DAYS[examDay],
            start: fbRange.start, end: fbRange.end, line: line
          });
        }
        return;
      }

      // "1st class meeting: MONDAY" heads rows keyed by the first day a class meets each week
      if (!pattern && !codes.length && !times.length && found.singles.length === 1 && /\bclass\s+meeting\b/i.test(line)) {
        ctx = { date: '', day: null, range: null, firstDay: found.singles[0].day };
        return;
      }
      // ...and the rows under it start with the class time: "8:00 or 8:30  Thursday  Dec 10  07:30-09:20"
      if (!pattern && !codes.length && ctx.firstDay !== null && times.length && /^[\s*•\-]*$/.test(line.slice(0, times[0].start))) {
        pattern = { days: [ctx.firstDay], start: 0, end: times[0].start, firstMeeting: true };
      }

      // A heading like "Monday, December 14" (maybe with an exam time) applies to the rows under it
      if (!pattern && !codes.length) {
        if (date || examDay !== null) {
          ctx = { date: date ? date.due : '', day: examDay, range: examRange(times, line), firstDay: null };
        }
        return;
      }

      // Class start times: the first time after the pattern, plus alternatives joined by "," or "or".
      // A time joined by a dash is the class end time, not the exam.
      var classTimes = [], used = {};
      if (pattern) {
        var k = times.findIndex(function (t) { return t.start >= pattern.end && t.start - pattern.end <= 20; });
        if (k >= 0) {
          classTimes.push(times[k].value);
          used[k] = true;
          for (var n = k + 1; n < times.length; n++) {
            var gap = line.slice(times[n - 1].end, times[n].start);
            if (RANGE_JOIN.test(gap)) used[n] = true;
            else if (/^[\s,;]*(?:or|and|&)?[\s,;]*$/i.test(gap)) { used[n] = true; classTimes.push(times[n].value); }
            else break;
          }
        }
      }
      var range = examRange(times.filter(function (t, i) { return !used[i]; }), line) || ctx.range;
      if (!range) return;
      if (!date && examDay === null) { date = ctx.date ? { due: ctx.date } : null; examDay = ctx.day; }
      if (!date && examDay === null) return;
      if (pattern && !classTimes.length && !codes.length) return;

      rules.push({
        days: pattern ? pattern.days : [],
        classTimes: classTimes,
        codes: codes,
        firstMeeting: !!(pattern && pattern.firstMeeting),
        fallback: '',
        date: date ? date.due : '',
        day: examDay === null ? '' : DAYS[examDay],
        start: range.start,
        end: range.end,
        line: line
      });
    });
    return rules;
  }

  // Pairs each class with its best schedule row: course code first, then meeting days + start time
  function matchFinals(classes, rules) {
    return classes.map(function (cls) {
      var name = String(cls.name || '').toUpperCase().replace(/[\s\-]/g, '');
      var byCode = rules.filter(function (r) { return r.codes.some(function (c) { return name.indexOf(c) >= 0; }); })[0];
      if (byCode) return { cls: cls, rule: byCode, how: 'course code' };

      var days = (cls.days || []).map(function (d) { return DAYS.indexOf(d); }).filter(function (d) { return d >= 0; }).sort();
      var t = toMin(cls.time);
      if (!days.length || t === null) return { cls: cls, rule: null, how: 'needs days and a time' };

      var best = null;
      rules.forEach(function (r) {
        if (!r.days.length || !r.classTimes.length) return;
        // "1st class meeting" rows only care about the first day the class meets each week
        var exact = r.firstMeeting ? r.days[0] === days[0] : r.days.join() === days.join();
        var overlap = r.days[0] === days[0] && days.some(function (d) { return r.days.indexOf(d) >= 0; });
        if (!exact && !overlap) return;
        var diff = Math.min.apply(null, r.classTimes.map(function (ct) { return Math.abs(ct - t); }));
        if (diff > 30) return;
        var score = (exact ? 1000 : 0) - diff;
        if (!best || score > best.score) best = { rule: r, score: score };
      });
      if (best) return { cls: cls, rule: best.rule, how: 'meeting days and time' };

      if (days.length === 1 && days[0] === 6) return { cls: cls, rule: null, how: 'saturday' };
      var fb = rules.filter(function (r) {
        return r.fallback === 'before' ? t < r.cutoff : r.fallback === 'after' && t >= r.cutoff;
      })[0];
      return fb ? { cls: cls, rule: fb, how: 'the rule for other days and times' } : { cls: cls, rule: null, how: 'no matching row' };
    });
  }

  var api = { parseFinals: parseFinals, matchFinals: matchFinals, DAYS: DAYS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FinalsParse = api;
})(this);
