(function () {
  'use strict';

  var CANVAS_URL = 'https://all-in-1-b8acdzcyhyhxdpen.centralus-01.azurewebsites.net/unfinishedHomework';

  var KEY = {
    settings: 'hwSettings',
    homework: 'homework',
    canvas: 'CanvasAssignments',
    canvasToken: 'canvasApiToken',
    gcalId: 'gcalId',
    gcalLast: 'gcalLastSync'
  };

  var DEFAULTS = {
    theme: 'dark',
    highlightOverdue: true,
    highlightToday: true,
    showTime: true,
    ringScope: 'week',
    weekStart: '1',
    gcalAuto: false,
    gcalColor: ''
  };

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  /* ---------- storage helpers ---------- */
  function readJSON(store, key, fallback) {
    try {
      var raw = store.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) { return fallback; }
  }
  function writeJSON(store, key, value) {
    try { store.setItem(key, JSON.stringify(value)); } catch (e) {}
  }

  function loadSettings() {
    var saved = readJSON(localStorage, KEY.settings, {});
    var s = {};
    Object.keys(DEFAULTS).forEach(function (k) { s[k] = saved[k] === undefined ? DEFAULTS[k] : saved[k]; });
    return s;
  }
  function saveSettings(s) { writeJSON(localStorage, KEY.settings, s); }

  function getHomework() {
    var list = readJSON(localStorage, KEY.homework, []);
    return Array.isArray(list) ? list : [];
  }

  var settings = loadSettings();

  /* ---------- toast + confirm ---------- */
  var toastTimer;
  function toast(text) {
    var el = $('#toast');
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 1800);
  }

  function confirmDialog(message, okLabel) {
    var dlg = $('#confirmDialog');
    if (!dlg || typeof dlg.showModal !== 'function') {
      return Promise.resolve(window.confirm(message));
    }
    $('#confirmText').textContent = message;
    $('#confirmOk').textContent = okLabel || 'Confirm';
    return new Promise(function (resolve) {
      dlg.addEventListener('close', function onClose() {
        dlg.removeEventListener('close', onClose);
        resolve(dlg.returnValue === 'ok');
      });
      dlg.showModal();
    });
  }

  /* ---------- theme ---------- */
  var darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
  function applyTheme() {
    var t = settings.theme;
    if (t === 'auto') t = darkQuery.matches ? 'dark' : 'light';
    document.documentElement.dataset.theme = t;
    $$('[data-theme-choice]').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.dataset.themeChoice === settings.theme));
    });
  }
  if (darkQuery.addEventListener) darkQuery.addEventListener('change', applyTheme);

  /* ---------- settings controls ---------- */
  function updatePreview() {
    var p = $('#preview');
    p.dataset.hlOverdue = String(settings.highlightOverdue);
    p.dataset.hlToday = String(settings.highlightToday);
    p.dataset.time = String(settings.showTime);
  }

  function syncControls() {
    $$('[data-setting]').forEach(function (el) {
      var k = el.dataset.setting;
      if (el.type === 'checkbox') el.checked = !!settings[k];
      else el.value = settings[k];
    });
    applyTheme();
    updatePreview();
    updateSwatches();
  }

  $$('[data-setting]').forEach(function (el) {
    el.addEventListener('change', function () {
      var k = el.dataset.setting;
      settings[k] = el.type === 'checkbox' ? el.checked : el.value;
      saveSettings(settings);
      updatePreview();
      toast('Saved');
      if (k === 'gcalAuto' && settings.gcalAuto) {
        if (hasGcalToken()) runGcalAuto();
        else toast('Press Sync to Google Calendar once, then auto-sync takes over');
      }
    });
  });

  function updateSwatches() {
    $$('[data-gcal-color]').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.dataset.gcalColor === String(settings.gcalColor || '')));
    });
  }
  $$('[data-gcal-color]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      settings.gcalColor = btn.dataset.gcalColor;
      saveSettings(settings);
      updateSwatches();
      toast('Saved');
      if (settings.gcalAuto && hasGcalToken()) runGcalAuto();
    });
  });

  $$('[data-theme-choice]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      settings.theme = btn.dataset.themeChoice;
      saveSettings(settings);
      applyTheme();
      toast('Saved');
    });
  });

  /* ---------- tabs ---------- */
  function showTab() {
    var name = (location.hash || '#appearance').slice(1);
    if (!$('#' + name + '[data-panel]')) name = 'appearance';
    $$('[data-panel]').forEach(function (p) { p.hidden = p.id !== name; });
    $$('[data-tab]').forEach(function (a) {
      if (a.dataset.tab === name) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    if (name === 'data') updateCount();
    if (name === 'syllabi') renderSyllabi();
  }
  window.addEventListener('hashchange', showTab);

  /* ---------- data ---------- */
  function updateCount() {
    var n = getHomework().length;
    var c = readJSON(localStorage, KEY.canvas, []);
    c = Array.isArray(c) ? c.length : 0;
    $('#countLine').textContent = n + (n === 1 ? ' assignment' : ' assignments') + ' in your homework list, ' + c + ' synced from Canvas.';
  }

  $('#exportBtn').addEventListener('click', function () {
    var payload = {
      app: 'hw-tracker',
      version: 1,
      exportedAt: new Date().toISOString(),
      homework: getHomework(),
      canvasAssignments: readJSON(localStorage, KEY.canvas, []),
      settings: settings
    };
    var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'hw-tracker-backup-' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    toast('Backup downloaded');
  });

  $('#importBtn').addEventListener('click', function () { $('#importFile').click(); });
  $('#importFile').addEventListener('change', function (e) {
    var file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var data;
      try { data = JSON.parse(reader.result); } catch (err) { toast("That file isn't valid JSON"); return; }
      var list = Array.isArray(data) ? data : data && data.homework;
      if (!Array.isArray(list) || list.some(function (h) { return !h || typeof h !== 'object' || !h.name; })) {
        toast("That file doesn't look like a homework backup");
        return;
      }
      var msg = 'Replace your ' + getHomework().length + ' saved assignments with the ' + list.length + ' in this file?';
      confirmDialog(msg, 'Replace').then(function (ok) {
        if (!ok) return;
        writeJSON(localStorage, KEY.homework, list);
        if (data && Array.isArray(data.canvasAssignments)) writeJSON(localStorage, KEY.canvas, data.canvasAssignments);
        if (data.settings && typeof data.settings === 'object' && !Array.isArray(data.settings)) {
          Object.keys(DEFAULTS).forEach(function (k) {
            if (data.settings[k] !== undefined && typeof data.settings[k] === typeof DEFAULTS[k]) settings[k] = data.settings[k];
          });
          saveSettings(settings);
          syncControls();
        }
        updateCount();
        toast('Imported ' + list.length + ' assignments');
      });
    };
    reader.readAsText(file);
  });

  $('#resetBtn').addEventListener('click', function () {
    confirmDialog('Reset all settings to their defaults? Your homework is not affected.', 'Reset').then(function (ok) {
      if (!ok) return;
      settings = JSON.parse(JSON.stringify(DEFAULTS));
      saveSettings(settings);
      syncControls();
      toast('Settings reset');
    });
  });

  $('#clearBtn').addEventListener('click', function () {
    var n = getHomework().length;
    if (!n) { toast('There is no homework to clear'); return; }
    confirmDialog('Delete all ' + n + ' assignments from this browser? This can\u2019t be undone. Export a backup first if you might want them back.', 'Delete everything').then(function (ok) {
      if (!ok) return;
      writeJSON(localStorage, KEY.homework, []);
      updateCount();
      toast('Homework cleared');
    });
  });

  /* ---------- Pro features (uses ../sync.js) ---------- */
  function requirePro(feature) {
    return window.HWAccount && window.HWAccount.requirePro ? window.HWAccount.requirePro(feature) : Promise.resolve(true);
  }
  // Our server checks the plan using the student's login token
  async function userHeaders(extra) {
    var t = window.HWAccount && window.HWAccount.accessToken ? await window.HWAccount.accessToken() : '';
    return Object.assign({ 'X-User-Token': t }, extra || {});
  }
  var PRO_ENDED = 'Your Pro access has ended. Renew it on the Pricing page to keep using Canvas features.';

  /* ---------- Canvas ---------- */
  function setCanvasMsg(text, isError) {
    var el = $('#canvasMsg');
    el.textContent = text || '';
    el.classList.toggle('error', !!isError);
  }

  var tokenInput = $('#canvas-api-token');
  try { tokenInput.value = localStorage.getItem(KEY.canvasToken) || ''; } catch (e) {}

  // Pasted tokens often pick up spaces, line breaks, quotes or a "Bearer " prefix
  function cleanToken(value) {
    return String(value || '')
      .trim()
      .replace(/^["']+|["']+$/g, '')
      .replace(/^bearer\s+/i, '')
      .replace(/\s+/g, '');
  }

  function saveToken() {
    var t = cleanToken(tokenInput.value);
    tokenInput.value = t;
    try {
      if (t) localStorage.setItem(KEY.canvasToken, t);
      else localStorage.removeItem(KEY.canvasToken);
    } catch (e) {}
    return t;
  }

  tokenInput.addEventListener('change', function () {
    toast(saveToken() ? 'Token saved' : 'Token removed');
  });

  /* "?" walkthrough dialog */
  var helpDlg = $('#tokenHelp');
  function openHelp() {
    if (typeof helpDlg.showModal === 'function') helpDlg.showModal();
    else helpDlg.setAttribute('open', '');
  }
  function closeHelp() {
    if (typeof helpDlg.close === 'function') helpDlg.close();
    else helpDlg.removeAttribute('open');
  }
  $('#tokenHelpBtn').addEventListener('click', openHelp);
  $('#tokenHelpClose').addEventListener('click', closeHelp);
  $('#tokenHelpDone').addEventListener('click', closeHelp);
  helpDlg.addEventListener('click', function (e) { if (e.target === helpDlg) closeHelp(); });

  async function syncAssignments() {
    var btn = $('#sync-assignments-btn');
    var token = saveToken();
    if (!token) {
      setCanvasMsg('Paste your Canvas token first. Tap the ? if you need help getting one.', true);
      tokenInput.focus();
      return;
    }
    if (!(await requirePro('Canvas sync'))) return;

    btn.disabled = true;
    setCanvasMsg('Syncing\u2026');
    try {
      var response = await fetch(CANVAS_URL, {
        headers: await userHeaders({ Authorization: 'Bearer ' + token })
      });
      if (response.status === 402) { setCanvasMsg(PRO_ENDED, true); return; }
      if (response.status === 403) { setCanvasMsg('Please sign out and sign in again, then try once more.', true); return; }
      if (response.status === 401) {
        var badToken = new Error('Token rejected');
        badToken.badToken = true;
        throw badToken;
      }
      if (!response.ok) throw new Error('Server returned ' + response.status);

      var assignments = await response.json();
      if (!Array.isArray(assignments)) throw new Error('Unexpected response from the server');
      localStorage.setItem(KEY.canvas, JSON.stringify(assignments));

      renderAssignments(assignments);
      setCanvasMsg('Synced ' + assignments.length + ' assignments.');
      toast('Assignments synced');
      updateCount();
    } catch (error) {
      console.error('Assignment sync failed:', error);
      if (error && error.badToken) {
        setCanvasMsg('Canvas didn\u2019t accept that token. It may have a typo, expired, or been deleted. Tap the ? to make a new one.', true);
      } else {
        setCanvasMsg('Unable to sync assignments. Check your connection and try again.', true);
      }
    } finally {
      btn.disabled = false;
    }
  }

  function renderAssignments(assignments) {
    if (!Array.isArray(assignments)) {
      console.error('Expected an array of assignments');
      return;
    }
    assignments.forEach(function (assignment) {
      console.log(assignment.name, assignment.courseName, assignment.dueDate);
    });
  }

  /* Import Canvas courses into the Classes tab. Canvas has no meeting days or times, so those stay blank. */
  var COURSES_URL = CANVAS_URL.replace(/\/unfinishedHomework$/, '/courses');
  var CLASS_COLORS = ['#4caf50', '#2196f3', '#ff9800', '#9c27b0', '#e91e63', '#009688', '#795548', '#607d8b'];

  async function importClasses() {
    var btn = $('#import-classes-btn');
    var token = saveToken();
    if (!token) {
      setCanvasMsg('Paste your Canvas token first. Tap the ? if you need help getting one.', true);
      tokenInput.focus();
      return;
    }
    if (!(await requirePro('Importing classes from Canvas'))) return;
    btn.disabled = true;
    setCanvasMsg('Getting your classes…');
    try {
      var response = await fetch(COURSES_URL, {
        method: 'POST',
        headers: await userHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ token: token })
      });
      if (response.status === 402) { setCanvasMsg(PRO_ENDED, true); return; }
      if (response.status === 403) { setCanvasMsg('Please sign out and sign in again, then try once more.', true); return; }
      if (response.status === 401) {
        setCanvasMsg('Canvas didn’t accept that token. It may have a typo, expired, or been deleted. Tap the ? to make a new one.', true);
        return;
      }
      if (!response.ok) throw new Error('Server returned ' + response.status);
      var courses = await response.json();
      if (!Array.isArray(courses)) throw new Error('Unexpected response from the server');

      var classes = readJSON(localStorage, 'classes', []);
      if (!Array.isArray(classes)) classes = [];
      var have = {};
      classes.forEach(function (c) { if (c && c.name) have[c.name.toLowerCase()] = true; });
      var added = 0;
      courses.forEach(function (c) {
        var name = String((c && c.name) || '').trim();
        if (!name || have[name.toLowerCase()]) return;
        have[name.toLowerCase()] = true;
        // name matches courseName on synced homework, so class colors line up
        classes.push({ name: name, days: [], time: '', room: '', color: CLASS_COLORS[classes.length % CLASS_COLORS.length] });
        added++;
      });
      writeJSON(localStorage, 'classes', classes);
      var already = courses.length - added;
      setCanvasMsg(added
        ? 'Added ' + added + (added === 1 ? ' class' : ' classes') + (already ? ' (' + already + ' already there)' : '') + '. Add days and times on the Classes page.'
        : 'All ' + courses.length + ' of your Canvas classes are already in your Classes tab.');
      if (added) toast('Classes imported');
    } catch (error) {
      console.error('Class import failed:', error);
      setCanvasMsg('Unable to get your classes. Check your connection and try again.', true);
    } finally {
      btn.disabled = false;
    }
  }

  /* Canvas calendar feed (.ics): adds upcoming assignments that aren't in the tracker yet */
  var ICS_URL = CANVAS_URL.replace(/\/unfinishedHomework$/, '/ics');
  var ICS_KEY = 'canvasIcsUrl';
  var icsInput = $('#canvas-ics-url');
  try { icsInput.value = localStorage.getItem(ICS_KEY) || ''; } catch (e) {}

  function setIcsMsg(text, isError) {
    var el = $('#icsMsg');
    el.textContent = text || '';
    el.classList.toggle('error', !!isError);
  }

  function addFromIcs(text, source) {
    var items = window.IcsParse.parseIcs(text);
    if (!items.length) { setIcsMsg('No assignments found in ' + source + '. Make sure it’s your Canvas calendar feed.', true); return; }
    var now = new Date();
    var today = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
    var list = getHomework();
    var key = function (name, due) { return String(name).trim().toLowerCase() + '|' + due; };
    var haveId = {}, haveName = {};
    list.forEach(function (h) { if (h.canvasID != null) haveId[h.canvasID] = true; haveName[key(h.name, h.due)] = true; });
    var added = 0, already = 0, past = 0;
    items.forEach(function (a) {
      // The feed can't say what was turned in, so past-due work is left out
      if (a.due < today) { past++; return; }
      if (haveId[a.canvasID] || haveName[key(a.name, a.due)]) { already++; return; }
      haveId[a.canvasID] = haveName[key(a.name, a.due)] = true;
      list.push({ canvasID: a.canvasID, class: a.class, name: a.name, due: a.due, time: a.time, info: '', finished: false });
      added++;
    });
    if (added) {
      writeJSON(localStorage, KEY.homework, list);
      updateCount();
      runGcalAuto();
      toast('Added ' + added + ' to homework');
    }
    setIcsMsg((added ? 'Added ' + added + (added === 1 ? ' assignment' : ' assignments') : 'Nothing new to add') +
      (already ? '. ' + already + ' already in your homework' : '') +
      (past ? '. Skipped ' + past + ' past due' : '') + '.');
  }

  $('#ics-import-btn').addEventListener('click', async function () {
    var btn = this, url = icsInput.value.trim();
    if (!url) { setIcsMsg('Paste your Canvas calendar feed link first, or use an .ics file.', true); icsInput.focus(); return; }
    if (!/^https:\/\/[^/]+\/feeds\/calendars\/[^/]+\.ics$/i.test(url)) {
      setIcsMsg('That doesn’t look like a Canvas feed link. It should end in .ics and contain /feeds/calendars/.', true);
      return;
    }
    try { localStorage.setItem(ICS_KEY, url); } catch (e) {}
    if (!(await requirePro('Canvas calendar feed import'))) return;
    btn.disabled = true;
    setIcsMsg('Reading your Canvas calendar…');
    try {
      var response = await fetch(ICS_URL, { method: 'POST', headers: await userHeaders({ 'Content-Type': 'application/json' }), body: JSON.stringify({ url: url }) });
      if (response.status === 402) { setIcsMsg(PRO_ENDED, true); return; }
      if (response.status === 403) { setIcsMsg('Please sign out and sign in again, then try once more.', true); return; }
      if (response.status === 400 || response.status === 404) {
        setIcsMsg('Canvas didn’t accept that link. Copy it again from Calendar → Calendar Feed.', true);
        return;
      }
      if (!response.ok) throw new Error('Server returned ' + response.status);
      addFromIcs(await response.text(), 'your feed');
    } catch (error) {
      console.error('Calendar feed import failed:', error.message);
      setIcsMsg('Unable to read your Canvas calendar. Check your connection and try again.', true);
    } finally {
      btn.disabled = false;
    }
  });

  $('#ics-pick').addEventListener('click', async function () {
    if (await requirePro('Canvas calendar import')) $('#ics-file').click();
  });
  $('#ics-file').addEventListener('change', async function (e) {
    var file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try { addFromIcs(await file.text(), file.name); }
    catch (err) { setIcsMsg('Couldn’t read ' + file.name + '.', true); }
  });

  $('#import-classes-btn').addEventListener('click', importClasses);
  $('#sync-assignments-btn').addEventListener('click', syncAssignments);
  window.syncAssignments = syncAssignments;
  window.renderAssignments = renderAssignments;

  /* ---------- Google Calendar (uses gcal-sync.js) ---------- */
  var GCAL_VERSION_NEEDED = 2;

  // gcal-sync.js sets window.GCAL_SYNC_VERSION. A missing or lower number means
  // an older copy of the file is loading (often a cached or leftover one).
  function gcalIsCurrent() {
    return Number(window.GCAL_SYNC_VERSION) >= GCAL_VERSION_NEEDED;
  }

  var gcalBtn = $('#syncBtn');
  if (gcalBtn) {
    gcalBtn.addEventListener('click', async function (e) {
      if (typeof window.syncToGoogleCalendar !== 'function') { toast('gcal-sync.js did not load'); return; }
      if (!gcalIsCurrent()) { refreshGcal(); toast('An old gcal-sync.js is loaded'); return; }
      if (!(await requirePro('Google Calendar sync'))) return;
      window.syncToGoogleCalendar(e);
    });
  }

  // One source of truth for the sign-in token: the cache gcal-sync.js keeps
  function hasGcalToken() {
    if (typeof window.gcalCachedToken === 'function') return !!window.gcalCachedToken();
    var t = readJSON(sessionStorage, 'gcalToken', null);
    return !!(t && t.exp > Date.now() + 30000);
  }
  function runGcalAuto() {
    if (gcalIsCurrent() && typeof window.gcalAutoSync === 'function') window.gcalAutoSync();
  }
  function refreshGcal() {
    var linked = !!localStorage.getItem(KEY.gcalId);
    var live = linked && hasGcalToken();
    var pill = $('#gcalPill');
    pill.textContent = !linked ? 'Not connected' : live ? 'Connected' : 'Sign in to sync';
    pill.classList.toggle('on', live);
    var last = Number(localStorage.getItem(KEY.gcalLast));
    var lastText = last
      ? 'Last synced ' + new Date(last).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true })
      : '';
    $('#gcalLast').textContent = gcalIsCurrent()
      ? lastText
      : 'An old gcal-sync.js is loaded. Replace the file and hard refresh.';
  }
  window.addEventListener('gcal-synced', refreshGcal);

  /* ---------- Syllabi (IndexedDB: files are too big for localStorage) ---------- */
  var SYL_OK = /\.(pdf|docx?|txt|rtf|odt|png|jpe?g)$/i;
  var SYL_MAX = 20 * 1024 * 1024;
  var sylUrls = [];

  function sylStore(mode, fn) {
    return new Promise(function (resolve, reject) {
      var open = indexedDB.open('hwTracker', 1);
      open.onupgradeneeded = function () { open.result.createObjectStore('syllabi', { keyPath: 'id', autoIncrement: true }); };
      open.onerror = function () { reject(open.error); };
      open.onsuccess = function () {
        var tx = open.result.transaction('syllabi', mode);
        var req = fn(tx.objectStore('syllabi'));
        tx.oncomplete = function () { resolve(req && req.result); };
        tx.onerror = tx.onabort = function () { reject(tx.error); };
      };
    });
  }

  function sylSize(n) { return n < 1048576 ? Math.max(1, Math.round(n / 1024)) + ' KB' : (n / 1048576).toFixed(1) + ' MB'; }

  function renderSyllabi() {
    return sylStore('readonly', function (s) { return s.getAll(); }).then(function (files) {
      sylUrls.forEach(URL.revokeObjectURL);
      sylUrls = [];
      var list = $('#sylList');
      list.textContent = '';
      if (!files.length) {
        var empty = document.createElement('li');
        empty.className = 'muted';
        empty.textContent = 'No syllabi yet.';
        list.appendChild(empty);
        return;
      }
      files.forEach(function (f) {
        var li = document.createElement('li');
        var url = URL.createObjectURL(f.blob);
        sylUrls.push(url);
        var a = document.createElement('a');
        a.href = url;
        a.target = '_blank';
        a.rel = 'noopener';
        if (!/\.(pdf|txt|png|jpe?g)$/i.test(f.name)) a.download = f.name; // browsers can't preview Word files, so download those
        a.textContent = f.name;
        var meta = document.createElement('span');
        meta.className = 'd';
        meta.textContent = sylSize(f.size) + ' · added ' + new Date(f.added).toLocaleDateString();
        var info = document.createElement('span');
        info.append(a, meta);
        var del = document.createElement('button');
        del.type = 'button';
        del.className = 'btn ghost';
        del.textContent = 'Remove';
        del.setAttribute('aria-label', 'Remove ' + f.name);
        del.addEventListener('click', function () {
          confirmDialog('Remove ' + f.name + '?', 'Remove').then(function (ok) {
            if (!ok) return;
            sylStore('readwrite', function (s) { return s.delete(f.id); }).then(renderSyllabi).then(function () {
              clearReview(f.name);
              toast('Removed');
            });
          });
        });
        var scan = document.createElement('button');
        scan.type = 'button';
        scan.className = 'btn ghost';
        scan.textContent = 'Scan';
        scan.setAttribute('aria-label', 'Scan ' + f.name + ' for assignments');
        scan.addEventListener('click', async function () { if (await requirePro('Syllabus scanning')) scanSyllabus(f); });
        var btns = document.createElement('span');
        btns.className = 'syl-btns';
        btns.append(scan, del);
        li.append(info, btns);
        list.appendChild(li);
      });
    }).catch(function (e) { console.error('Syllabi load failed:', e); toast('Couldn’t open saved syllabi'); });
  }

  async function addSyllabi(fileList) {
    var files = Array.prototype.slice.call(fileList || []);
    if (!files.length || !(await requirePro('Syllabus scanning'))) return;
    var good = files.filter(function (f) { return SYL_OK.test(f.name) && f.size <= SYL_MAX; });
    if (good.length < files.length) toast((files.length - good.length) + ' file(s) skipped: wrong type or over 20 MB');
    if (!good.length) return;
    sylStore('readwrite', function (s) {
      good.forEach(function (f) { s.add({ name: f.name, type: f.type, size: f.size, added: Date.now(), blob: f }); });
    }).then(renderSyllabi).then(function () {
      if (good.length === files.length) toast('Added ' + good.length + (good.length === 1 ? ' syllabus' : ' syllabi'));
      good.forEach(function (f) { scanSyllabus({ name: f.name, blob: f }); });
    }).catch(function (e) { console.error('Syllabus save failed:', e); toast('Couldn’t save. Your browser may be out of space.'); });
  }

  /* Scan a syllabus for dated quizzes, tests, projects and assignments */
  // File reading (PDF, Word, text) lives in ../file-text.js, shared with the Classes page

  function el(tag, props) {
    var e = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) {
      if (k === 'label') e.setAttribute('aria-label', props[k]);
      else e[k] = props[k];
    });
    return e;
  }

  // Review boxes are matched to their file by name
  function clearReview(name) {
    $$('#sylReview .review').forEach(function (b) { if (b.dataset.file === name) b.remove(); });
  }

  async function scanSyllabus(f) {
    clearReview(f.name); // scanning again replaces the old list
    var box = el('section', { className: 'review' });
    box.dataset.file = f.name;
    box.append(el('h2', { textContent: 'Scanning ' + f.name + '…' }));
    $('#sylReview').prepend(box);
    var text;
    try { text = await window.readFileText(f); } catch (e) {
      console.error('Syllabus scan failed:', e);
      text = undefined;
    }
    box.textContent = '';
    var close = el('button', { type: 'button', className: 'btn ghost', textContent: 'Dismiss' });
    close.addEventListener('click', function () { box.remove(); });

    var found = text ? window.SyllabusParse.parseSyllabus(text) : [];
    if (!found.length) {
      box.append(
        el('h2', { textContent: f.name }),
        el('p', { className: 'muted', textContent:
          text === null ? 'This file type can’t be scanned. Save it as a PDF or .docx and drop it in again.'
          : text === undefined ? 'Couldn’t read this file. Check your connection and try Scan again.'
          : 'No dated quizzes, tests, projects or assignments were found. Add them by hand on the Homework page.' })
      );
      var a0 = el('div', { className: 'actions' });
      a0.append(close);
      box.append(a0);
      return;
    }

    box.append(
      el('h2', { textContent: 'Found ' + found.length + ' in ' + f.name }),
      el('p', { className: 'muted', textContent: 'Fix anything that’s wrong and uncheck what you don’t want, then add them.' })
    );

    var classField = el('div', { className: 'field' });
    var classId = 'sylClass' + Date.now() + Math.random().toString(36).slice(2, 6);
    var classInput = el('input', { id: classId, type: 'text', value: window.SyllabusParse.guessCourse(text) });
    classInput.setAttribute('list', 'sylClasses');
    classField.append(el('label', { htmlFor: classId, className: 't', textContent: 'Class' }), classInput);
    box.append(classField);

    var rows = el('div', { className: 'rv-list' });
    found.forEach(function (item) {
      var r = el('div', { className: 'rv' });
      r.append(
        el('input', { type: 'checkbox', checked: true, label: 'Include ' + item.name }),
        el('input', { type: 'text', value: item.name, label: 'Assignment name', className: 'rv-name' }),
        el('input', { type: 'date', value: item.due, label: 'Due date' }),
        el('input', { type: 'time', value: item.time, label: 'Due time' })
      );
      rows.append(r);
    });
    box.append(rows);

    var add = el('button', { type: 'button', className: 'btn', textContent: 'Add to homework' });
    add.addEventListener('click', function () {
      var cls = classInput.value.trim();
      var list = getHomework();
      var added = 0, skipped = 0;
      $$('.rv', rows).forEach(function (r) {
        var inp = $$('input', r);
        if (!inp[0].checked) return;
        var name = inp[1].value.trim(), due = inp[2].value;
        if (!name || !due) { skipped++; return; }
        var dupe = list.some(function (h) { return h.name === name && h.due === due && (h.class || '') === cls; });
        if (dupe) { skipped++; return; }
        list.push({ class: cls, name: name, due: due, time: inp[3].value, info: '', finished: false });
        added++;
      });
      if (!added) { toast(skipped ? 'Nothing new to add' : 'Check at least one item'); return; }
      writeJSON(localStorage, KEY.homework, list);
      runGcalAuto();
      box.remove();
      toast('Added ' + added + ' to homework' + (skipped ? ', skipped ' + skipped + ' (already added or missing a date)' : ''));
    });
    var acts = el('div', { className: 'actions' });
    acts.append(add, close);
    box.append(acts);
  }

  // Suggest existing class names in the Class box
  (function () {
    var dl = el('datalist', { id: 'sylClasses' });
    var classes = readJSON(localStorage, 'classes', []);
    (Array.isArray(classes) ? classes : []).forEach(function (c) { if (c && c.name) dl.append(el('option', { value: c.name })); });
    document.body.append(dl);
  })();

  var drop = $('#sylDrop');
  $('#sylPick').addEventListener('click', function () { $('#sylFile').click(); });
  $('#sylFile').addEventListener('change', function (e) { addSyllabi(e.target.files); e.target.value = ''; });
  drop.addEventListener('dragover', function (e) { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', function () { drop.classList.remove('over'); });
  drop.addEventListener('drop', function (e) { e.preventDefault(); drop.classList.remove('over'); addSyllabi(e.dataTransfer.files); });

  /* ---------- Account (uses ../sync.js) ---------- */
  var acct = window.HWAccount;
  function setAcctMsg(text, isError) {
    var el = $('#acctMsg');
    el.textContent = text || '';
    el.classList.toggle('error', !!isError);
  }

  function renderAccount() {
    if (!acct || !acct.available) {
      $('#acctSend').disabled = true;
      setAcctMsg('Accounts couldn’t load. Check your connection and refresh the page.', true);
      return;
    }
    var st = acct.state, user = st.user;
    $('#acctOut').hidden = !!user;
    $('#acctIn').hidden = !user;
    if (!user) return;
    $('#acctWho').textContent = user.email || '';
    $('#acctSync').textContent =
      st.status === 'syncing' ? 'Syncing…'
      : st.status === 'error' ? 'Couldn’t reach your account. Your changes are safe in this browser and will sync when you’re back online.'
      : st.lastSync ? 'All changes saved to your account. Last synced ' + new Date(st.lastSync).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true }) + '.'
      : '';
    // Just came back from the email link: show this tab
    try {
      if (localStorage.getItem('acctPending')) {
        localStorage.removeItem('acctPending');
        location.hash = '#account';
        toast('Signed in');
      }
    } catch (e) {}
  }

  if (acct && acct.available) {
    acct.on(renderAccount);

    $('#acctForm').addEventListener('submit', async function (e) {
      e.preventDefault();
      var email = $('#acctEmail').value.trim();
      var btn = $('#acctSend');
      btn.disabled = true;
      setAcctMsg('Sending…');
      try {
        // No #hash here: Supabase adds the sign-in details after it
        var res = await acct.signIn(email, location.origin + location.pathname);
        if (res.error) throw res.error;
        try { localStorage.setItem('acctPending', '1'); } catch (err) {}
        setAcctMsg('Check ' + email + ' for a sign-in link. It can take a minute, so check spam too.');
      } catch (err) {
        console.error('Sign-in email failed:', err);
        setAcctMsg(err && err.status === 429
          ? 'Too many sign-in emails were sent. Wait a few minutes and try again.'
          : 'Couldn’t send the email. Check the address and try again.', true);
      } finally {
        btn.disabled = false;
      }
    });

    $('#acctSignOut').addEventListener('click', function () {
      confirmDialog('Sign out? Your homework, classes, settings and Canvas token will be removed from this browser. They stay saved in your account.', 'Sign out').then(async function (ok) {
        if (!ok) return;
        try { await acct.signOut(); } catch (err) { console.error(err); }
        location.reload();
      });
    });

    $('#acctDelete').addEventListener('click', function () {
      confirmDialog('Delete everything saved in your account? This can’t be undone. This browser keeps its own copy.', 'Delete synced data').then(async function (ok) {
        if (!ok) return;
        try {
          await acct.deleteCloudData();
          toast('Synced data deleted');
          setAcctMsg('Your synced data was deleted and you’re signed out.');
        } catch (err) {
          console.error('Delete failed:', err);
          setAcctMsg('Couldn’t delete your data. Check your connection and try again.', true);
        }
      });
    });
  }
  renderAccount();

  /* Other pages can read the current settings with HWSettings.get() */
  window.HWSettings = { get: loadSettings };

  window.addEventListener('storage', function (e) {
    if (e.key === KEY.homework || e.key === KEY.canvas) updateCount();
    if (e.key === KEY.homework) runGcalAuto();
    if (e.key === KEY.gcalLast || e.key === KEY.gcalId) refreshGcal();
    if (e.key === KEY.settings) { settings = loadSettings(); syncControls(); }
  });

  /* ---------- start ---------- */
  syncControls();
  showTab();
  refreshGcal();
  runGcalAuto();
  // The sign-in lasts about an hour, so keep the status pill honest
  setInterval(refreshGcal, 30000);
})();
