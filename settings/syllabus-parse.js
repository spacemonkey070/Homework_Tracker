/* Finds quizzes, tests, projects and assignments with dates in syllabus text.
   shortcut: keyword + date matching per line, not AI; upgrade to the planned AI assistant for messy layouts. */
(function (root) {
  'use strict';

  var MON = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
  var MONTH = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?';
  var KIND = /\b(quiz(?:zes)?|tests?|exams?|midterms?|finals?|projects?|assignments?|homework|hw\s?#?\d*|labs?|papers?|essays?|presentations?|reports?|due)\b/i;
  var WEEKDAY = /\b(mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)(day|nesday|sday|urday|rsday)?\b\.?,?/gi;
  var TIME = /\b(\d{1,2})(?::(\d{2}))?\s*([ap])\.?m\.?(?![a-z])|\b(noon|midnight)\b/i;
  // 24-hour: "23:59", "08:00" (leading zero), or "1700 hrs". A plain "11:59" could be AM or PM, so it's skipped.
  var TIME_24 = /\b(?:(1[3-9]|2[0-3]|0\d):([0-5]\d)(?!\d)|([01]\d|2[0-3])([0-5]\d)\s*h(?:ou)?rs?\b)/i;

  var DATES = [
    { re: /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/, get: function (m) { return [m[1], m[2] - 1, m[3]]; } },
    { re: new RegExp('\\b' + MONTH + '\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s+(\\d{4}))?', 'i'), get: function (m) { return [m[3], MON[m[1].slice(0, 3).toLowerCase()], m[2]]; } },
    { re: new RegExp('\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+' + MONTH + '(?:,?\\s+(\\d{4}))?', 'i'), get: function (m) { return [m[3], MON[m[2].slice(0, 3).toLowerCase()], m[1]]; } },
    { re: /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/, get: function (m) { return [m[3], m[1] - 1, m[2]]; } }
  ];

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  // Returns { due: 'YYYY-MM-DD', text } or null. A date with no year lands in the school year around today.
  function findDate(line, today) {
    for (var i = 0; i < DATES.length; i++) {
      var m = line.match(DATES[i].re);
      if (!m) continue;
      var p = DATES[i].get(m);
      var mo = Number(p[1]), d = Number(p[2]);
      if (!(mo >= 0 && mo <= 11 && d >= 1 && d <= 31)) continue;
      var y = p[0] ? Number(p[0]) : today.getFullYear();
      if (y < 100) y += 2000;
      if (!p[0] && new Date(y, mo, d) < new Date(today.getFullYear(), today.getMonth(), today.getDate() - 120)) y++;
      return { due: y + '-' + pad(mo + 1) + '-' + pad(d), text: m[0] };
    }
    return null;
  }

  function findTime(line) {
    var m = line.match(TIME);
    if (!m) {
      var t = line.match(TIME_24);
      return t ? { time: pad(Number(t[1] || t[3])) + ':' + (t[2] || t[4]), text: t[0] } : null;
    }
    if (m[4]) return { time: m[4].toLowerCase() === 'noon' ? '12:00' : '23:59', text: m[0] };
    var h = Number(m[1]) % 12 + (m[3].toLowerCase() === 'p' ? 12 : 0);
    if (Number(m[1]) > 12) return null;
    return { time: pad(h) + ':' + (m[2] || '00'), text: m[0] };
  }

  function cleanName(line, parts) {
    parts.forEach(function (p) { if (p) line = line.replace(p, ' '); });
    line = line.replace(WEEKDAY, ' ').replace(/\b(by|at|on)\s*$/i, '').replace(/\s+/g, ' ');
    line = line.replace(/^[\s\-–—:|•·*,.()]+|[\s\-–—:|•·*,.(]+$/g, '');
    return line.length > 80 ? line.slice(0, 79) + '…' : line;
  }

  function parseSyllabus(text, today) {
    today = today || new Date();
    var items = [], seen = {};
    String(text || '').split(/\r?\n/).forEach(function (raw) {
      var line = raw.replace(/\s+/g, ' ').trim();
      if (!line) return;
      // Only lines with both a keyword and a date on the same line count
      if (!KIND.test(line)) return;
      var date = findDate(line, today);
      if (!date) return;
      var time = findTime(line);
      var name = cleanName(line, [date.text, time && time.text]) || line;
      if (/^due$/i.test(name)) return;
      var key = name.toLowerCase() + '|' + date.due;
      if (seen[key]) return;
      seen[key] = true;
      items.push({ name: name, due: date.due, time: time ? time.time : '' });
    });
    return items;
  }

  // Course codes look like MGT2203 or "INT 2134"
  function guessCourse(text) {
    var m = String(text || '').match(/\b([A-Z]{2,4})\s?-?(\d{4}|\d{3})\b/);
    return m ? m[1] + m[2] : '';
  }

  var api = { parseSyllabus: parseSyllabus, guessCourse: guessCourse, findDate: findDate };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SyllabusParse = api;
})(this);
