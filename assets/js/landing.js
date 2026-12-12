// ISRK portal — landing page: shows public notices and events, if any.
// Copyright (c) Ayush Patel. All rights reserved.
(function () {
  var cfg = window.ISRK_CONFIG;
  if (!cfg || !cfg.apiUrl || !cfg.apiKey || !window.supabase) return;
  // Same stored session as the portal, so a signed-in member stays signed in here.
  var session = window.ISRKSession;
  var sb = window.supabase.createClient(cfg.apiUrl, cfg.apiKey, { auth: { storageKey: session ? session.key : 'isrk-auth', detectSessionInUrl: false } });
  if (session) {
    // Fires once the stored session has been checked (and renewed or dropped), and on sign-out.
    sb.auth.onAuthStateChange(function () { setTimeout(session.apply, 0); });
    document.querySelectorAll('[data-sign-out]').forEach(function (b) {
      b.addEventListener('click', function () {
        b.disabled = true;
        sb.auth.signOut().catch(function () { /* drop the local session regardless */ }).then(function () {
          try { localStorage.removeItem(session.key); } catch (e) { /* nothing stored */ }
          b.disabled = false; session.apply();
        });
      });
    });
  }
  var feed = document.getElementById('public-feed');
  var fmt = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; }
  function column(title, rows, render) {
    if (!rows || !rows.length) return;
    var col = el('div');
    col.append(el('h3', 'feed-title', title));
    rows.forEach(function (r) { col.append(render(r)); });
    feed.append(col);
    document.getElementById('public').hidden = false;
  }
  Promise.all([
    sb.from('posts').select('title,body,published_at').eq('status', 'published').eq('audience', 'public').order('published_at', { ascending: false }).limit(3),
    sb.from('events').select('title,starts_at,location').eq('status', 'scheduled').eq('audience', 'public').gte('starts_at', new Date().toISOString()).order('starts_at').limit(3),
  ]).then(function (res) {
    column('Notices', res[0].data, function (p) {
      var card = el('article', 'card');
      card.append(el('h4', null, p.title), el('p', 'feed-meta', fmt.format(new Date(p.published_at))), el('p', 'feed-text', p.body));
      return card;
    });
    column('Upcoming events', res[1].data, function (e) {
      var card = el('article', 'card');
      card.append(el('h4', null, e.title), el('p', 'feed-meta', fmt.format(new Date(e.starts_at)) + (e.location ? ' · ' + e.location : '')));
      return card;
    });
  }).catch(function () { /* the feed is optional */ });
})();
