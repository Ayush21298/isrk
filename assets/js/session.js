// ISRK portal — session awareness for the public pages. Loaded in <head> so a
// signed-in member never sees "Sign in" flash. The portal keeps its session in
// this browser under one key; these pages only read it.
// Copyright (c) Ayush Patel. All rights reserved.
(function () {
  var KEY = 'isrk-auth';
  function read() {
    try {
      var s = JSON.parse(localStorage.getItem(KEY) || 'null');
      return s && s.refresh_token && s.user ? s : null;
    } catch (e) { return null; }
  }
  function firstName(s) {
    var meta = s.user.user_metadata || {};
    return String(meta.full_name || '').trim().split(/\s+/)[0] || '';
  }
  function apply() {
    var s = read();
    document.documentElement.classList.toggle('is-signed-in', !!s);
    var name = s ? firstName(s) : '';
    document.querySelectorAll('[data-session-name]').forEach(function (n) { n.textContent = name ? ', ' + name : ''; });
  }
  apply();
  document.addEventListener('DOMContentLoaded', apply);
  // Coming back with the Back button restores the old page: check again.
  window.addEventListener('pageshow', apply);
  // Signing in or out in another tab.
  window.addEventListener('storage', function (e) { if (e.key === KEY || e.key === null) apply(); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) apply(); });
  window.ISRKSession = { key: KEY, read: read, apply: apply };
})();
