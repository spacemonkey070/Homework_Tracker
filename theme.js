/* Shared theme loader. Load this in the <head> of every page, before the CSS,
   so the right colors are set before the page paints.
   Reads the theme from the Settings page ("hwSettings" in localStorage). */

/* Repair damaged saved data before any page reads it. Unreadable lists and broken items are set aside
   (kept under "<key>Backup"), and the key is listed in "hwRepaired" so sync.js merges the account's copy
   back in instead of uploading the damaged version over it. */
(function () {
  var DATE = /^\d{4}-\d{2}-\d{2}$/;
  var CHECKS = {
    homework: function (h) { return h && typeof h === 'object' && typeof h.name === 'string' && typeof h.due === 'string' && DATE.test(h.due); },
    classes: function (c) { return c && typeof c === 'object' && typeof c.name === 'string'; }
  };
  try {
    var repaired = [];
    Object.keys(CHECKS).forEach(function (key) {
      var raw = localStorage.getItem(key);
      if (raw === null) return;
      var list;
      try { list = JSON.parse(raw); } catch (e) { list = null; }
      var good = Array.isArray(list) ? list.filter(CHECKS[key]) : null;
      if (good && good.length === list.length) return; // all fine
      localStorage.setItem(key + 'Backup', raw);
      if (good) localStorage.setItem(key, JSON.stringify(good));
      else localStorage.removeItem(key);
      repaired.push(key);
    });
    var s = localStorage.getItem('hwSettings');
    if (s !== null) {
      var obj;
      try { obj = JSON.parse(s); } catch (e) { obj = null; }
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) { localStorage.removeItem('hwSettings'); repaired.push('hwSettings'); }
    }
    if (repaired.length) {
      var before = [];
      try { before = JSON.parse(localStorage.getItem('hwRepaired')) || []; } catch (e) {}
      localStorage.setItem('hwRepaired', JSON.stringify(before.concat(repaired)));
      console.warn('Repaired damaged saved data:', repaired.join(', '));
    }
  } catch (e) { /* storage blocked: nothing to repair */ }
})();

(function () {
  var KEY = 'hwSettings';
  var DEFAULT = 'dark'; // used until the person picks one in Settings
  var query = window.matchMedia('(prefers-color-scheme: dark)');

  function choice() {
    try {
      var t = JSON.parse(localStorage.getItem(KEY) || '{}').theme;
      return t === 'light' || t === 'dark' || t === 'auto' ? t : DEFAULT;
    } catch (e) { return DEFAULT; }
  }

  function apply() {
    var t = choice();
    if (t === 'auto') t = query.matches ? 'dark' : 'light';
    document.documentElement.dataset.theme = t;
  }

  apply();
  if (query.addEventListener) query.addEventListener('change', apply);
  else if (query.addListener) query.addListener(apply);
  // Another tab changed the setting
  window.addEventListener('storage', function (e) {
    if (e.key === KEY || e.key === null) apply();
  });

  // Back/forward can restore a page from the browser's cache without re-running
  // scripts, so re-check the saved theme whenever the page is shown again.
  window.addEventListener('pageshow', apply);
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) apply();
  });

  window.HWTheme = { apply: apply };

  /* Shared slide-out menu (#hamburger + #sidebar) */
  document.addEventListener('DOMContentLoaded', function () {
    var btn = document.getElementById('hamburger');
    var nav = document.getElementById('sidebar');
    if (!btn || !nav) return;
    function setOpen(open) {
      nav.classList.toggle('open', open);
      btn.setAttribute('aria-expanded', String(open));
      btn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
      if (open) nav.removeAttribute('inert'); else nav.setAttribute('inert', ''); // keeps hidden links out of tab order
    }
    btn.addEventListener('click', function () { setOpen(!nav.classList.contains('open')); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && nav.classList.contains('open')) { setOpen(false); btn.focus(); }
    });
    document.addEventListener('click', function (e) {
      if (nav.classList.contains('open') && !nav.contains(e.target) && !btn.contains(e.target)) setOpen(false);
    });
  });
})();
