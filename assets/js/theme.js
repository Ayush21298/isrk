// ISRK portal — theme chooser. Loaded in <head> so the chosen theme is applied
// before the page is drawn. Copyright (c) Ayush Patel. All rights reserved.
(function () {
  var KEY = 'isrk-theme';
  var THEMES = [['light', 'Light'], ['sand', 'Sand'], ['forest', 'Forest'], ['dim', 'Dim'], ['dark', 'Dark'], ['contrast', 'High contrast'], ['auto', 'Match my device']];
  var dark = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  function known(t) { return THEMES.some(function (x) { return x[0] === t; }); }
  function get() { try { var t = localStorage.getItem(KEY); return known(t) ? t : 'light'; } catch (e) { return 'light'; } }
  function apply(t) { document.documentElement.setAttribute('data-theme', t === 'auto' ? (dark && dark.matches ? 'dark' : 'light') : t); }
  function set(t) {
    if (!known(t)) return;
    try { localStorage.setItem(KEY, t); } catch (e) { /* private browsing: applies to this page only */ }
    apply(t);
    document.querySelectorAll('select[data-theme-picker]').forEach(function (s) { s.value = t; });
  }
  // Turns a <select data-theme-picker> into the theme chooser.
  function bind(select) {
    if (!select || select.dataset.bound) return;
    select.dataset.bound = '1';
    THEMES.forEach(function (x) { var o = document.createElement('option'); o.value = x[0]; o.textContent = x[1]; select.appendChild(o); });
    select.value = get();
    select.addEventListener('change', function () { set(select.value); });
  }
  apply(get());
  if (dark && dark.addEventListener) dark.addEventListener('change', function () { if (get() === 'auto') apply('auto'); });
  window.addEventListener('storage', function (e) { if (e.key === KEY) set(get()); });
  document.addEventListener('DOMContentLoaded', function () { document.querySelectorAll('select[data-theme-picker]').forEach(bind); });
  window.ISRKTheme = { get: get, set: set, bind: bind };
})();
