/* Account sync. When someone is signed in, keeps homework, classes and settings in Supabase.
   The pages still read and write localStorage as before; this copies changes up and down.
   Load after supabase-js and before the page's own script. */
(function (root) {
  'use strict';

  var SUPABASE_URL = 'https://qfztdxmletqicttilhtb.supabase.co';
  var SUPABASE_KEY = 'sb_publishable_yBHrOuaTdOd3iqMG87vXgA_XWe_cpP8'; // public by design; Row Level Security protects the data
  var KEYS = ['homework', 'classes', 'hwSettings'];
  var META = 'hwSync'; // what was last synced, per key: { synced: <json string>, at: <server time> }
  var SIGN_OUT_CLEAR = KEYS.concat([META, 'canvasApiToken', 'canvasIcsUrl', 'homeworkBackup', 'classesBackup', 'hwRepaired', 'gcalId', 'gcalLastSync']);

  /* ---------- merging (first sync on a browser that already has data) ---------- */
  function hwKey(h) {
    h = h || {};
    return h.canvasID ? 'canvas:' + h.canvasID : [h.class, h.name, h.due].join('|').toLowerCase();
  }
  function union(first, second, keyFn) {
    var seen = {}, out = [];
    first.concat(second).forEach(function (x) {
      var k = keyFn(x);
      if (!seen[k]) { seen[k] = true; out.push(x); }
    });
    return out;
  }
  function merge(key, local, remote) {
    if (key === 'hwSettings') return remote; // the account's settings win
    if (!Array.isArray(remote)) return local;
    if (!Array.isArray(local)) return remote;
    return union(remote, local, key === 'homework' ? hwKey : function (c) { return String(c && c.name).toLowerCase(); });
  }

  if (typeof module !== 'undefined' && module.exports) { module.exports = { merge: merge }; return; }

  var events = new EventTarget();
  var state = { user: null, status: 'signed-out', lastSync: 0 };
  function emit() { events.dispatchEvent(new Event('change')); }
  function setStatus(s) { state.status = s; if (s === 'synced') state.lastSync = Date.now(); emit(); }

  if (!root.supabase || !root.supabase.createClient) {
    console.warn('Supabase did not load, so account sync is off');
    // Can't check the plan: let the page try, and the server makes the real check
    root.HWAccount = { available: false, state: state, on: function () {}, accessToken: async function () { return ''; }, getPro: async function () { return { active: false }; }, requirePro: async function () { return true; } };
    return;
  }
  var client = root.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

  // Every page except sign-in and the legal pages needs an account.
  // The page stays hidden until Supabase says whether someone is signed in, so nothing flashes before the redirect.
  // shortcut: if Supabase's script fails to load (above), pages open without the check. Paid Canvas features are
  // still checked by the server; the browser-only Pro features (syllabus, finals, Google Calendar) are not.
  var LOGIN_PAGE = '/login/';
  var GATED = !/^\/(login|legal)\//i.test(location.pathname);
  if (GATED) document.documentElement.style.visibility = 'hidden';

  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function put(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} }
  function parse(s) { try { return JSON.parse(s); } catch (e) { return null; } }
  function readMeta() { var m = parse(get(META)); return m && m.keys ? m : { keys: {} }; }

  async function push(key, str, meta) {
    var value = parse(str);
    if (value === null) return; // unreadable local data never overwrites the account
    var res = await client.from('user_data')
      .upsert({ user_id: state.user.id, key: key, value: value }, { onConflict: 'user_id,key' })
      .select('updated_at').single();
    if (res.error) throw res.error;
    meta.keys[key] = { synced: str, at: res.data.updated_at };
  }

  var busy = false;
  async function syncNow() {
    if (!state.user || busy) return;
    busy = true;
    var reload = false;
    setStatus('syncing');
    try {
      var meta = readMeta();
      if (meta.userId !== state.user.id) meta = { userId: state.user.id, keys: {} };
      var res = await client.from('user_data').select('key, value, updated_at');
      if (res.error) throw res.error;
      var remote = {};
      res.data.forEach(function (r) { remote[r.key] = r; });

      var repaired = parse(get('hwRepaired')) || []; // keys theme.js found damaged on this browser
      for (var i = 0; i < KEYS.length; i++) {
        var key = KEYS[i], local = get(key), m = meta.keys[key], r = remote[key];
        var wasRepaired = repaired.indexOf(key) >= 0;
        var localDirty = local !== null && (!m || local !== m.synced);
        var remoteChanged = !!r && (!m || r.updated_at !== m.at);

        if (r && local === null && wasRepaired) {
          // Damaged copy was removed: restore the account's copy
          var restored = JSON.stringify(r.value);
          put(key, restored);
          meta.keys[key] = { synced: restored, at: r.updated_at };
          reload = true;
        } else if (r && (!m || wasRepaired) && local !== null) {
          // First sync on this browser with data on both sides: keep everything
          var merged = JSON.stringify(merge(key, parse(local), r.value));
          if (merged !== local) { put(key, merged); reload = true; }
          await push(key, merged, meta);
        } else if (remoteChanged && !localDirty) {
          var str = JSON.stringify(r.value);
          if (str !== local) { put(key, str); reload = true; }
          meta.keys[key] = { synced: str, at: r.updated_at };
        } else if (localDirty) {
          // shortcut: if both sides changed since the last sync, this browser's copy wins.
          // Upgrade to per-item merging if people edit offline on two devices at once.
          await push(key, local, meta);
        }
      }
      put(META, JSON.stringify(meta));
      put('hwRepaired', null);
      setStatus('synced');
    } catch (e) {
      console.error('Sync failed:', e);
      setStatus('error');
    } finally {
      busy = false;
    }
    if (reload) location.reload(); // pages read storage once on load
  }

  // Push local edits soon after they happen; pull again when the tab comes back
  function hasLocalChanges() {
    var meta = readMeta();
    if (!state.user || meta.userId !== state.user.id) return false;
    return KEYS.some(function (k) {
      var l = get(k), m = meta.keys[k];
      return l !== null && (!m || l !== m.synced);
    });
  }
  setInterval(function () { if (hasLocalChanges()) syncNow(); }, 3000);
  document.addEventListener('visibilitychange', function () {
    if (state.user && (document.hidden ? hasLocalChanges() : true)) syncNow();
  });

  client.auth.onAuthStateChange(function (event, session) {
    if (event === 'PASSWORD_RECOVERY') state.recovering = true; // arrived from a reset-password email
    if (GATED && !session && event === 'INITIAL_SESSION') { location.replace(LOGIN_PAGE); return; }
    if (event === 'INITIAL_SESSION') document.documentElement.style.visibility = '';
    var was = state.user && state.user.id;
    state.user = session ? session.user : null;
    if (!state.user) { setStatus('signed-out'); return; }
    emit();
    // Calling Supabase inside this callback can deadlock, so sync just after it
    if (state.user.id !== was) setTimeout(syncNow, 0);
  });

  // Signing out removes this account's data from the browser, so the next person on a shared computer can't see it
  async function signOut(keepLocal) {
    if (!keepLocal && hasLocalChanges()) await syncNow();
    await client.auth.signOut();
    if (!keepLocal) SIGN_OUT_CLEAR.forEach(function (k) { put(k, null); });
    else put(META, null);
  }

  // Deletes the synced copy and signs out; this browser keeps its own copy
  async function deleteCloudData() {
    busy = true; // stop the timer from uploading again mid-delete
    try {
      var res = await client.from('user_data').delete().eq('user_id', state.user.id);
      if (res.error) throw res.error;
      await signOut(true);
    } finally {
      busy = false;
    }
  }

  /* ---------- Pro (paid) plan ---------- */
  // Login token for our own server, sent as "X-User-Token"
  async function accessToken() {
    var res = await client.auth.getSession();
    return (res.data.session && res.data.session.access_token) || '';
  }

  // { active, plan, paidUntil } from the entitlements table (users can only read their own row)
  var proCheck = null;
  function getPro(fresh) {
    if (!proCheck || fresh) {
      proCheck = client.from('entitlements').select('plan, paid_until').maybeSingle().then(function (res) {
        if (res.error) throw res.error;
        var until = res.data && res.data.paid_until;
        return { active: !!until && new Date(until) > new Date(), plan: (res.data && res.data.plan) || 'free', paidUntil: until || null };
      });
      proCheck.catch(function () { proCheck = null; }); // try again next time
    }
    return proCheck;
  }

  // For buttons that start a Pro feature: true if they can go ahead, otherwise offers the pricing page
  async function requirePro(feature) {
    try {
      if ((await getPro()).active) return true;
    } catch (e) {
      console.error('Plan check failed:', e);
      return true; // don't block on a network hiccup; the server checks Canvas features itself
    }
    if (window.confirm(feature + ' is part of HW Tracker Pro ($10 a semester or $18 a year). See plans?')) location.href = '/pricing/';
    return false;
  }

  root.HWAccount = {
    available: true,
    accessToken: accessToken,
    getPro: getPro,
    requirePro: requirePro,
    state: state,
    on: function (fn) { events.addEventListener('change', fn); },
    syncNow: syncNow,
    signIn: function (email, redirectTo) {
      return client.auth.signInWithOtp({ email: email, options: { emailRedirectTo: redirectTo } });
    },
    // Passwords go to Supabase over HTTPS, which stores only a bcrypt hash. Never hash or store them here.
    signInPassword: function (email, password) {
      return client.auth.signInWithPassword({ email: email, password: password });
    },
    signUp: function (email, password, redirectTo) {
      return client.auth.signUp({ email: email, password: password, options: { emailRedirectTo: redirectTo } });
    },
    resetPassword: function (email, redirectTo) {
      return client.auth.resetPasswordForEmail(email, { redirectTo: redirectTo });
    },
    setPassword: async function (password) {
      var res = await client.auth.updateUser({ password: password });
      if (!res.error) state.recovering = false;
      return res;
    },
    signOut: signOut,
    deleteCloudData: deleteCloudData
  };
})(this);
