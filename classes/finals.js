/* Finals week: read a finals schedule, match it to your classes, let you check it, then show the week.
   Each class keeps its exam as cls.final = { date, start, end }, so finals sync with the class list.
   Needs classes.js (window.HWClasses), ../file-text.js, syllabus-parse.js and finals-parse.js. */
document.addEventListener('DOMContentLoaded', function () {
  'use strict';

  var C = window.HWClasses;
  if (!C) return;
  var esc = C.esc, fmt = C.formatTime;
  var $ = function (id) { return document.getElementById(id); };

  function msg(text, isError) {
    $('finals-msg').textContent = text || '';
    $('finals-msg').classList.toggle('error', !!isError);
  }

  function dateObj(iso) { return new Date(iso + 'T12:00'); } // noon avoids time-zone date shifts
  function timeRange(f) { return fmt(f.start) + (f.end ? ' – ' + fmt(f.end) : ''); }

  /* ---------- week overview ---------- */
  function renderOverview() {
    var box = $('finals-overview');
    var withFinal = C.list.filter(function (c) { return c.final && c.final.date; });
    var without = C.list.filter(function (c) { return !(c.final && c.final.date); });
    $('finals-import-title').textContent = withFinal.length ? 'Load a different schedule' : 'Load your finals schedule';
    if (!withFinal.length) { box.innerHTML = ''; return; }

    var byDate = {};
    withFinal.forEach(function (c) { (byDate[c.final.date] = byDate[c.final.date] || []).push(c); });
    var dates = Object.keys(byDate).sort();

    // Every day from the first exam to the last, so free days show too (skips empty weekends; caps long spans)
    var days = [];
    var first = dateObj(dates[0]), last = dateObj(dates[dates.length - 1]);
    if ((last - first) / 864e5 <= 13) {
      for (var d = new Date(first); d <= last; d.setDate(d.getDate() + 1)) {
        var iso = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
        var weekend = d.getDay() === 0 || d.getDay() === 6;
        if (byDate[iso] || !weekend) days.push(iso);
      }
    } else {
      days = dates;
    }

    var cols = days.map(function (iso) {
      var exams = (byDate[iso] || []).slice().sort(function (a, b) { return a.final.start.localeCompare(b.final.start); });
      var dt = dateObj(iso);
      return '<div class="finals-day' + (exams.length ? '' : ' free') + '">' +
        '<div class="finals-day-head"><strong>' + dt.toLocaleDateString([], { weekday: 'short' }) + '</strong>' +
        '<span>' + dt.toLocaleDateString([], { month: 'short', day: 'numeric' }) + '</span></div>' +
        (exams.length ? exams.map(function (c) {
          return '<div class="finals-exam" style="--c:' + esc(c.color || '#888888') + '">' +
            '<div class="finals-time">' + esc(timeRange(c.final)) + '</div>' +
            '<div class="finals-class">' + esc(c.name) + '</div>' +
            (c.room ? '<div class="finals-room">' + esc(c.room) + '</div>' : '') + '</div>';
        }).join('') : '<div class="finals-none">No exams</div>') +
        '</div>';
    }).join('');

    var range = dateObj(days[0]).toLocaleDateString([], { month: 'long', day: 'numeric' }) + ' – ' +
      dateObj(days[days.length - 1]).toLocaleDateString([], { month: 'long', day: 'numeric' });

    box.innerHTML =
      '<div class="finals-head"><div><h2>Finals week</h2><p class="hint">' + esc(range) + ' &middot; ' +
      withFinal.length + (withFinal.length === 1 ? ' exam' : ' exams') + '</p></div>' +
      '<button type="button" class="ghost-btn" id="finals-clear">Clear finals</button></div>' +
      '<div class="finals-week">' + cols + '</div>' +
      (without.length ? '<p class="hint finals-missing">No final saved for: ' + without.map(function (c) { return esc(c.name); }).join(', ') + '.</p>' : '');

    $('finals-clear').addEventListener('click', function () {
      if (!window.confirm('Remove all saved finals from your classes?')) return;
      C.list.forEach(function (c) { delete c.final; });
      C.save();
      renderOverview();
    });
  }

  /* ---------- review ---------- */
  function showReview(rules, source) {
    var review = $('finals-review');
    if (!C.list.length) { msg('Add your classes first, then load the schedule.', true); return; }

    var matches = window.FinalsParse.matchFinals(C.list, rules);
    var found = matches.filter(function (m) { return m.rule; }).length;
    msg(rules.length
      ? 'Found ' + rules.length + ' schedule rows in ' + source + ' and matched ' + found + ' of your ' + C.list.length + ' classes. Check them below.'
      : 'Couldn’t find exam times in ' + source + '. You can still enter your finals below.', !rules.length);

    review.innerHTML =
      '<h2>Check your finals</h2>' +
      '<p class="hint">Fix anything that’s wrong. Leave the date empty for a class with no final.</p>' +
      matches.map(function (m, i) {
        var r = m.rule, cur = m.cls.final || {};
        var date = r ? r.date : cur.date || '';
        var note = r
          ? 'Matched by ' + m.how + ': “' + r.line + '”' + (r.date ? '' : ' (the schedule says ' + r.day + ', so pick the date)')
          : m.how === 'needs days and a time'
            ? 'Add this class’s days and time to match it automatically, or enter the final yourself.'
            : m.how === 'saturday'
              ? 'Saturday classes usually have their final at the last class meeting. Enter that date if it applies.'
              : 'No matching row in the schedule. Enter it yourself if this class has a final.';
        return '<div class="finals-row" style="--c:' + esc(m.cls.color || '#888888') + '">' +
          '<div class="finals-row-name"><strong>' + esc(m.cls.name) + '</strong><span class="hint">' + esc(note) + '</span></div>' +
          '<div class="finals-row-inputs">' +
          '<input type="date" data-i="' + i + '" data-f="date" value="' + esc(date) + '" aria-label="Final date for ' + esc(m.cls.name) + '">' +
          '<input type="time" data-i="' + i + '" data-f="start" value="' + esc(r ? r.start : cur.start || '') + '" aria-label="Start time">' +
          '<span aria-hidden="true">to</span>' +
          '<input type="time" data-i="' + i + '" data-f="end" value="' + esc(r ? r.end : cur.end || '') + '" aria-label="End time">' +
          '</div></div>';
      }).join('') +
      '<div class="finals-actions"><button type="button" id="finals-save">Save finals</button>' +
      '<button type="button" class="ghost-btn" id="finals-cancel">Cancel</button></div>';

    $('finals-save').addEventListener('click', function () {
      var missingTime = 0;
      matches.forEach(function (m, i) {
        var get = function (f) { return review.querySelector('[data-i="' + i + '"][data-f="' + f + '"]').value; };
        var date = get('date'), start = get('start');
        if (date && !start) missingTime++;
        if (date && start) m.cls.final = { date: date, start: start, end: get('end') };
        else delete m.cls.final;
      });
      C.save();
      review.innerHTML = '';
      msg(missingTime ? missingTime + ' final(s) had a date but no start time and weren’t saved.' : 'Finals saved.', !!missingTime);
      renderOverview();
      $('finals-overview').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    $('finals-cancel').addEventListener('click', function () { review.innerHTML = ''; msg(''); });
    review.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function scanText(text, source) {
    showReview(window.FinalsParse.parseFinals(text), source);
  }

  // Finals week is a Pro feature (sync.js offers the pricing page)
  function pro() {
    return window.HWAccount && window.HWAccount.requirePro ? window.HWAccount.requirePro('Finals week planning') : Promise.resolve(false);
  }

  async function scanFile(file) {
    if (!file || !(await pro())) return;
    if (!/\.(pdf|docx|txt)$/i.test(file.name)) { msg('Use a PDF, Word (.docx) or text file, or paste the schedule instead.', true); return; }
    msg('Reading ' + file.name + '…');
    try {
      var text = await window.readFileText({ name: file.name, blob: file });
      scanText(text || '', file.name);
    } catch (e) {
      console.error('Finals schedule read failed:', e);
      msg('Couldn’t read that file. Check your connection, or paste the schedule instead.', true);
    }
  }

  /* ---------- inputs ---------- */
  var drop = $('finals-drop');
  $('finals-pick').addEventListener('click', function () { $('finals-file').click(); });
  $('finals-file').addEventListener('change', function (e) { scanFile(e.target.files[0]); e.target.value = ''; });
  drop.addEventListener('dragover', function (e) { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', function () { drop.classList.remove('over'); });
  drop.addEventListener('drop', function (e) { e.preventDefault(); drop.classList.remove('over'); scanFile(e.dataTransfer.files[0]); });
  $('finals-paste-btn').addEventListener('click', async function () {
    var text = $('finals-paste').value.trim();
    if (!text) { msg('Paste the schedule into the box first.', true); return; }
    if (!(await pro())) return;
    scanText(text, 'the pasted schedule');
  });

  renderOverview();
});
