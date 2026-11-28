/* Shared theme loader. Load this in the <head> of every page, before the CSS,
   so the right colors are set before the page paints.
   Reads the theme from the Settings page ("hwSettings" in localStorage). */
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
