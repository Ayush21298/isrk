---
# Jekyll stamps the build time on the imports below, so a browser never runs a mix of old and new files.
layout: null
sitemap: false
---
// ISRK portal — sign-in, page shell, navigation and the dashboard.
// Copyright (c) Ayush Patel. All rights reserved.
import { cfg, configured, sb, q, state, h, clear, icon, page, section, card, btn, badge, statusBadge, levelBadge, empty, meta, avatar, toast, go, loadMe, loadDirectory, myRank, isAdmin, levelOf, fmtDateTime, fmtDate, fmtTime, ago, personName, chooseDemo, dueState, sectionOpen, readOnly } from './core.js?v={{ site.time | date: "%s" }}';
import { discussions, decisions } from './views-talk.js?v={{ site.time | date: "%s" }}';
import { approvals, loadRequests, waitingForMe } from './views-work.js?v={{ site.time | date: "%s" }}';
import { notices, mous, calendar, milestones, finance, social, groups } from './views-ops.js?v={{ site.time | date: "%s" }}';
import { orgchart, teams, members, organisations, admin, editProfile } from './views-org.js?v={{ site.time | date: "%s" }}';
import { guide, faq, voc } from './views-help.js?v={{ site.time | date: "%s" }}';
import { meetings, documents } from './views-records.js?v={{ site.time | date: "%s" }}';
import { forms } from './views-forms.js?v={{ site.time | date: "%s" }}';
import { programs, deadlines, loadDeadlines, deadlineRow } from './views-programs.js?v={{ site.time | date: "%s" }}';

const root = document.getElementById('app');
const NAV = [
  ['Overview', [['dashboard', 'Dashboard', 'home'], ['deadlines', 'Deadlines', 'bell'], ['notices', 'Notices', 'megaphone']]],
  ['Work together', [['discussions', 'Discussions', 'chat'], ['decisions', 'Decisions & votes', 'vote'], ['approvals', 'Approvals', 'stamp'], ['meetings', 'Meetings & minutes', 'notes'], ['forms', 'Forms & surveys', 'form'], ['documents', 'Documents', 'book']]],
  ['Plan', [['calendar', 'Calendar', 'calendar'], ['programs', 'Programs', 'list'], ['milestones', 'Milestones', 'flag'], ['finance', 'Finance', 'wallet']]],
  ['Outreach', [['social', 'Social media', 'share'], ['groups', 'Groups', 'users'], ['mous', 'MoUs', 'file']]],
  ['Organisation', [['orgchart', 'Org chart', 'tree'], ['teams', 'Teams', 'team'], ['members', 'Members', 'idcard'], ['organisations', 'Organisations', 'building']]],
  ['Help', [['guide', 'Usage guide', 'file'], ['faq', 'FAQ', 'chat'], ['voc', 'VOC corner', 'megaphone']]],
  ['Administration', [['admin', 'Admin', 'shield', () => isAdmin()]]],
];
const VIEWS = { dashboard, notices, discussions, decisions, approvals, calendar, milestones, finance, social, groups, mous, orgchart, teams, members, organisations, admin, guide, faq, voc, meetings, documents, forms, programs, deadlines };

// ---------------------------------------------------------------------------
// Signed-out screens
// ---------------------------------------------------------------------------
const brand = (href = `${cfg.base}/`, label = 'ISRK Member Portal home') => h('a', { class: 'brand', href, 'aria-label': label },
  h('img', { class: 'brand-logo', src: `${cfg.base}/assets/img/isrk-mark.png`, alt: 'ISRK', width: 94, height: 40 }), h('span', { class: 'brand-tag' }, 'Member Portal'));
function themePicker() {
  const select = h('select', { 'data-theme-picker': '' });
  window.ISRKTheme.bind(select);
  return h('label', { class: 'theme-pick' }, 'Theme', select);
}
const supportLine = () => h('p', { class: 'auth-foot' }, `Owner: ${cfg.support.name} · Supported by ${cfg.supporter.name} · `,
  h('a', { href: `mailto:${cfg.support.email}` }, cfg.support.email));

function authScreen(title, lead, ...body) {
  document.body.className = 'is-auth';
  clear(root).append(h('main', { class: 'auth' }, brand(), h('div', { class: 'auth-card' }, h('h1', null, title), lead ? h('p', { class: 'lead' }, lead) : null, body), themePicker(), supportLine()));
  document.title = `${title} · ISRK Member Portal`;
}
function authForm(fields, label, onSubmit) {
  const error = h('p', { class: 'form-error', role: 'alert', hidden: true });
  const button = h('button', { type: 'submit', class: 'btn btn-primary btn-block' }, label);
  const inputs = {};
  return h('form', { class: 'form', onsubmit: async (e) => {
    e.preventDefault(); button.disabled = true; error.hidden = true;
    try { await onSubmit(Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, i.value.trim()]))); } catch (err) { error.textContent = err.message; error.hidden = false; } finally { button.disabled = false; }
  } }, fields.map(([name, text, type, autocomplete, required = true]) => {
    inputs[name] = h('input', { id: `a-${name}`, type, autocomplete, required, minlength: type === 'password' && autocomplete === 'new-password' ? 8 : null });
    return h('div', { class: 'field' }, h('label', { for: `a-${name}` }, text), inputs[name]);
  }), error, button);
}
const unwrap = ({ data, error }) => { if (error) throw new Error(error.message); return data; };

function signIn() {
  authScreen('Sign in', 'For members of Indian Students & Researchers in Korea.',
    authForm([['email', 'Email', 'email', 'username'], ['password', 'Password', 'password', 'current-password']], 'Sign in',
      async (v) => { unwrap(await sb.auth.signInWithPassword(v)); }),
    h('p', { class: 'auth-links' }, h('a', { href: '#/join' }, 'Create an account'), h('a', { href: '#/reset' }, 'Forgot password?')));
}
function join() {
  authScreen('Create an account', 'An admin approves each new account before it can be used.',
    authForm([['full_name', 'Full name', 'text', 'name'], ['affiliation', 'University or organisation', 'text', 'organization'], ['city', 'City in Korea', 'text', 'address-level2', false],
      ['email', 'Email', 'email', 'username'], ['password', 'Password (8 characters or more)', 'password', 'new-password']], 'Create account',
    async ({ email, password, ...data }) => {
      const res = unwrap(await sb.auth.signUp({ email, password, options: { data, emailRedirectTo: `${location.origin}${cfg.base}/app/` } }));
      if (!res.session) authScreen('Check your email', `We sent a confirmation link to ${email}. Open it to finish creating your account.`, h('p', { class: 'auth-links' }, h('a', { href: '#/' }, 'Back to sign in')));
    }),
    h('p', { class: 'auth-links' }, h('a', { href: '#/' }, 'I already have an account')));
}
function reset() {
  authScreen('Reset your password', 'We will email you a link to choose a new one.',
    authForm([['email', 'Email', 'email', 'username']], 'Send link', async ({ email }) => {
      unwrap(await sb.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}${cfg.base}/app/` }));
      authScreen('Check your email', `If ${email} has an account, a reset link is on its way.`, h('p', { class: 'auth-links' }, h('a', { href: '#/' }, 'Back to sign in')));
    }),
    h('p', { class: 'auth-links' }, h('a', { href: '#/' }, 'Back to sign in')));
}
function newPassword() {
  authScreen('Choose a new password', null, authForm([['password', 'New password (8 characters or more)', 'password', 'new-password']], 'Save password',
    async ({ password }) => { unwrap(await sb.auth.updateUser({ password })); recovering = false; toast('Password changed.'); go('dashboard'); start(); }));
}
function waitingRoom() {
  const suspended = state.me && state.me.status === 'suspended';
  authScreen(suspended ? 'Account suspended' : 'Waiting for approval',
    suspended ? 'Your access has been paused. Contact the support address below if you think this is a mistake.'
      : 'Thank you for joining. An admin will approve your account shortly, and you can then sign in as usual.',
    h('p', { class: 'auth-links' }, h('button', { type: 'button', class: 'btn', onclick: () => sb.auth.signOut() }, 'Sign out'),
      suspended ? null : h('button', { type: 'button', class: 'btn btn-primary', onclick: start }, 'Check again')));
}

// ---------------------------------------------------------------------------
// Signed-in shell
// ---------------------------------------------------------------------------
let main;
function shell() {
  document.body.className = 'is-app';
  const me = state.me;
  const nav = h('nav', { class: 'side-nav', 'aria-label': 'Member Portal sections' }, NAV.map(([group, items]) => {
    const visible = items.filter((i) => (!i[3] || i[3]()) && sectionOpen(i[0]));
    return visible.length ? h('div', { class: 'nav-group' }, h('p', { class: 'nav-title' }, group),
      visible.map(([key, label, ic]) => h('a', { class: 'nav-link', href: `#/${key}`, 'data-key': key, onclick: () => { if (location.hash === `#/${key}`) route(); } }, icon(ic), h('span', null, label), h('span', { class: 'count', 'data-count': key, hidden: true })))) : null;
  }));
  const side = h('aside', { class: 'side', id: 'side' }, brand(`${cfg.base}/`, 'ISRK Member Portal home page'), nav, h('div', { class: 'side-foot' }, themePicker(),
    h('button', { type: 'button', class: 'btn side-signout', onclick: () => sb.auth.signOut() }, icon('logout', 16), 'Sign out')));
  const toggle = h('button', { type: 'button', class: 'icon-btn menu-btn', 'aria-label': 'Menu', 'aria-controls': 'side', 'aria-expanded': 'false',
    onclick: () => { const open = document.body.classList.toggle('nav-open'); toggle.setAttribute('aria-expanded', String(open)); } }, icon('menu', 22));
  main = h('main', { class: 'main', id: 'main', tabindex: '-1' });
  clear(root).append(
    h('a', { class: 'skip', href: '#main', onclick: (e) => { e.preventDefault(); main.focus(); } }, 'Skip to content'),
    side,
    h('div', { class: 'scrim', onclick: () => { document.body.classList.remove('nav-open'); toggle.setAttribute('aria-expanded', 'false'); } }),
    h('div', { class: 'frame' },
      h('header', { class: 'top' }, toggle,
        h('a', { class: 'top-brand', href: `${cfg.base}/`, 'aria-label': 'ISRK Member Portal home page' },
          h('img', { class: 'brand-logo', src: `${cfg.base}/assets/img/isrk-mark.png`, alt: 'ISRK', width: 71, height: 30 })),
        h('a', { class: 'btn btn-ghost home-link', href: `${cfg.base}/`, title: 'Go to the Member Portal home page' }, icon('globe', 16), h('span', null, 'Home page')),
        cfg.env === 'local' ? h('span', { class: 'badge badge-warn local-badge' }, 'Local preview') : null,
        h('div', { class: 'top-user' },
          state.settings.demo_visible ? demoSwitch() : null,
          h('button', { type: 'button', class: 'user-btn', title: 'Edit my profile', 'aria-label': 'Edit my profile', onclick: () => editProfile(() => { shell(); route(); }) }, avatar(me.full_name, me),
            h('span', { class: 'user-text' }, h('strong', null, me.full_name || 'Member'))),
          h('button', { type: 'button', class: 'btn btn-ghost top-signout', 'aria-label': 'Sign out', onclick: () => sb.auth.signOut() }, icon('logout', 16), h('span', null, 'Sign out')))),
      state.demo ? h('div', { class: 'demo-bar', role: 'status' }, icon('globe', 16),
        h('span', null, h('strong', null, 'Demo mode. '), h('span', { class: 'demo-long' }, 'You are looking at a sample organisation. Nothing you do here is saved. Switch Demo off to work with real ISRK data.'),
          h('span', { class: 'demo-short' }, 'Sample data, nothing is saved.'))) : null,
      main,
      h('footer', { class: 'foot' },
        h('div', { class: 'tricolour', 'aria-hidden': 'true' }),
        h('div', { class: 'foot-in' },
          h('div', { class: 'foot-cols' },
            h('div', { class: 'foot-col' }, h('p', { class: 'foot-key' }, 'Owner'),
              h('p', null, h('a', { href: cfg.support.website, target: '_blank', rel: 'noopener' }, cfg.support.name)), h('p', { class: 'foot-sub' }, cfg.support.role)),
            h('div', { class: 'foot-col' }, h('p', { class: 'foot-key' }, 'Support'),
              h('p', null, h('a', { href: `mailto:${cfg.support.email}` }, cfg.support.email)),
              h('p', null, h('a', { href: cfg.support.website, target: '_blank', rel: 'noopener' }, cfg.support.website.replace(/^https?:\/\/|\/$/g, '')))),
            h('div', { class: 'foot-col foot-supporter' }, h('p', { class: 'foot-key' }, 'Supported by'),
              h('div', { class: 'supporter' }, h('img', { src: `${cfg.base}${cfg.supporter.logo}`, alt: '', width: 82, height: 42 }),
                h('p', null, h('a', { href: cfg.supporter.url, target: '_blank', rel: 'noopener' }, cfg.supporter.name), h('br'), h('span', { class: 'foot-sub' }, cfg.supporter.about || ''))))),
          h('p', { class: 'foot-legal' }, `© ${new Date().getFullYear()} ${cfg.support.name}. All rights reserved. Designed & developed by ${cfg.support.name}.`))),
      // On phones the sections most people need sit one tap away at the bottom of the screen.
      h('nav', { class: 'tabbar', 'aria-label': 'Quick links' },
        [['dashboard', 'Home', 'home'], ['approvals', 'Approvals', 'stamp'], ['calendar', 'Calendar', 'calendar'], ['deadlines', 'Deadlines', 'bell']].filter(([key]) => sectionOpen(key))
          .map(([key, label, ic]) => h('a', { class: 'tabbar-item', href: `#/${key}`, 'data-key': key, onclick: () => { if (location.hash === `#/${key}`) route(); } },
            h('span', { class: 'tabbar-icon' }, icon(ic, 22), h('span', { class: 'count', 'data-count': key, hidden: true })), h('span', null, label))),
        h('button', { type: 'button', class: 'tabbar-item', 'aria-controls': 'side', onclick: () => toggle.click() }, h('span', { class: 'tabbar-icon' }, icon('menu', 22)), h('span', null, 'More')))));
}

// The Demo switch: sample data on or off for this member. The choice is saved with their account.
function demoSwitch() {
  const button = h('button', { type: 'button', class: 'switch', role: 'switch', 'aria-checked': String(state.demo), title: 'Show sample data instead of real records',
    onclick: async () => {
      const on = !state.demo;
      button.disabled = true;
      try {
        await chooseDemo(on);
        await loadDirectory();
        shell(); route();
        toast(on ? 'Demo is on: you are looking at sample data.' : 'Demo is off: you are working with real data.');
      } catch (e) { button.disabled = false; toast(e.message, 'bad'); }
    } }, h('span', { class: 'switch-label' }, 'Demo'), h('span', { class: 'switch-track', 'aria-hidden': 'true' }, h('span', { class: 'switch-thumb' })));
  return button;
}

async function refreshCounts() {
  try {
    const requests = await loadRequests();
    const set = (key, n) => root.querySelectorAll(`[data-count="${key}"]`).forEach((el) => { el.textContent = n; el.hidden = !n; });
    set('approvals', requests.filter(waitingForMe).length + (isAdmin() ? state.workflows.filter((w) => w.status === 'proposed').length : 0));
    if (isAdmin()) set('admin', [...state.people.values()].filter((p) => p.status === 'pending').length);
    const [open, answered] = await Promise.all([q(sb.from('forms').select('id,closes_at').eq('status', 'open')), q(sb.from('form_respondents').select('form_id').eq('profile_id', state.me.id))]);
    const done = new Set(answered.map((a) => a.form_id));
    set('forms', readOnly() ? 0 : open.filter((f) => !done.has(f.id) && (!f.closes_at || new Date(f.closes_at) > new Date())).length);
  } catch (e) { /* counts are a convenience */ }
}

// Live screens: the dashboard and the deadlines overview redraw themselves every
// minute, and whenever the tab comes back into view, so they always show what
// the organisation looks like now. Nothing is redrawn while a dialog is open.
const LIVE = { dashboard: 1, deadlines: 1 };
let lastLive = 0;
async function liveRefresh(force, minAge = 20000) {
  if (!main || !state.session || document.hidden || document.querySelector('dialog[open]') || main.getAttribute('aria-busy')) return;
  if (!force && Date.now() - lastLive < minAge) return;
  const [key = 'dashboard', id, sub] = location.hash.replace(/^#\/?/, '').split('/');
  const name = VIEWS[key] ? key : 'dashboard';
  lastLive = Date.now();
  refreshCounts();
  if (!LIVE[name] || id) return;
  const stage = document.createElement('div');
  try { await VIEWS[name](stage, null, sub || null); } catch (e) { return; }
  if (location.hash.replace(/^#\/?/, '').split('/')[0] !== key || document.querySelector('dialog[open]')) return;
  main.replaceChildren(...stage.childNodes);
}

async function route() {
  if (!main) return;
  const [key = 'dashboard', id, sub] = location.hash.replace(/^#\/?/, '').split('/');
  const closed = VIEWS[key] && !sectionOpen(key);
  const view = closed ? (el) => page(el, { title: 'Not available' }, empty('This section is not open to your level. An admin decides who sees each section.', h('a', { class: 'btn btn-primary', href: '#/dashboard' }, 'Back to the dashboard')))
    : VIEWS[key] || VIEWS.dashboard;
  root.querySelectorAll('.nav-link, .tabbar-item[data-key]').forEach((a) => { const on = a.dataset.key === (VIEWS[key] ? key : 'dashboard'); a.classList.toggle('is-active', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  document.body.classList.remove('nav-open');
  main.setAttribute('aria-busy', 'true');
  try { await view(main, id || null, sub || null); } catch (e) { page(main, { title: 'Something went wrong' }, empty(e.message, btn('Try again', route, 'primary'))); }
  main.removeAttribute('aria-busy');
  window.scrollTo(0, 0);
  lastLive = Date.now();
  refreshCounts();
}

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------
async function dashboard(el) {
  const me = state.me;
  const now = new Date().toISOString();
  // The newer sections answer with an empty list if they are not available yet, so the dashboard always loads.
  const soft = (request) => request.then(({ data }) => data || [], () => []);
  const [requests, events, votes, posts, goals, due, openForms, answered, minutes, progs] = await Promise.all([
    loadRequests(),
    q(sb.from('events').select('id,title,starts_at,location,status').eq('status', 'scheduled').gte('starts_at', now).order('starts_at').limit(5)),
    q(sb.from('decisions').select('id,title,closes_at,kind,status').eq('status', 'open').eq('kind', 'vote').order('closes_at')),
    q(sb.from('posts').select('id,title,published_at,created_by,body').eq('status', 'published').order('published_at', { ascending: false }).limit(3)),
    q(sb.from('milestones').select('id,title,due_on,status,progress').neq('status', 'done').order('due_on').limit(4)),
    loadDeadlines().catch(() => []),
    soft(sb.from('forms').select('id,title,kind,closes_at,created_by').eq('status', 'open')),
    soft(sb.from('form_respondents').select('form_id').eq('profile_id', me.id)),
    soft(sb.from('meetings').select('id,title,held_at,kind').eq('status', 'published').order('held_at', { ascending: false }).limit(4)),
    soft(sb.from('programs').select('id,title,starts_at,status,venue').order('starts_at')),
  ]);
  const waiting = requests.filter(waitingForMe);
  const mine = requests.filter((r) => r.created_by === me.id && r.status === 'pending');
  const openVotes = votes.filter((v) => !v.closes_at || v.closes_at > now);
  const proposed = isAdmin() ? state.workflows.filter((w) => w.status === 'proposed') : [];
  const joining = isAdmin() ? [...state.people.values()].filter((p) => p.status === 'pending') : [];
  const done = new Set(answered.map((a) => a.form_id));
  const toAnswer = readOnly() ? [] : openForms.filter((f) => !done.has(f.id) && (!f.closes_at || f.closes_at > now));
  const myDue = due.filter((d) => d.mine && d.kind !== 'Form closes');
  const late = myDue.filter((d) => dueState(d.day) === 'late');
  const livePrograms = progs.filter((p) => !['done', 'cancelled'].includes(p.status));
  const tile = (label, value, href, note) => h('a', { class: 'tile', href }, h('span', { class: 'tile-label' }, label), h('strong', { class: 'tile-value' }, value), h('span', { class: 'tile-note' }, note));
  const todo = [
    ...waiting.map((r) => h('a', { class: 'list-item', href: `#/approvals/${r.id}` }, h('div', null, h('h3', null, r.title), meta(r.workflow_name, `from ${personName(r.created_by)}`, ago(r.created_at))), badge('Approve', 'warn'))),
    ...proposed.map((w) => h('a', { class: 'list-item', href: '#/approvals//types' }, h('div', null, h('h3', null, w.name), meta('New request type', `proposed by ${personName(w.proposed_by)}`)), badge('Register', 'warn'))),
    ...joining.map((p) => h('a', { class: 'list-item', href: '#/admin//waiting' }, h('div', null, h('h3', null, p.full_name || 'New member'), meta('Wants to join', p.affiliation)), badge('Approve', 'warn'))),
    ...toAnswer.map((f) => h('a', { class: 'list-item', href: `#/forms/${f.id}` }, h('div', null, h('h3', null, f.title), meta('Form to answer', f.closes_at ? `closes ${fmtDateTime(f.closes_at)}` : 'no deadline', `from ${personName(f.created_by)}`)), badge('Answer', 'warn'))),
    ...late.map((d) => h('a', { class: 'list-item', href: d.href }, h('div', null, h('h3', null, d.title), meta(d.kind, d.where, `was due ${fmtDate(d.day)}`)), badge('Overdue', 'bad'))),
  ];
  const more = (href, text) => h('p', { class: 'more' }, h('a', { href }, text, icon('arrow', 14)));
  page(el, { title: `Welcome, ${(me.full_name || 'member').split(' ')[0]}`, lead: h('span', { class: 'tags' }, 'You are signed in as', levelBadge(me)) },
    h('p', { class: 'live' }, h('span', { class: 'live-dot', 'aria-hidden': 'true' }), h('span', { class: 'live-text' }, `Live: updated at ${fmtTime(new Date())}`, h('span', { class: 'live-more' }, '. This page refreshes itself every minute.')),
      h('button', { type: 'button', class: 'btn btn-sm live-btn', onclick: () => window.dispatchEvent(new Event('isrk:refresh')) }, icon('refresh', 14), 'Refresh')),
    h('div', { class: 'tiles tiles-6' },
      tile('Waiting for you', waiting.length + proposed.length + joining.length + toAnswer.length, '#/approvals', 'Approvals, registrations and forms'),
      tile('Your deadlines', myDue.length, '#/deadlines', late.length ? `${late.length} overdue` : myDue[0] ? `Next: ${fmtDate(myDue[0].day)}` : 'Nothing assigned to you'),
      tile('Your open requests', mine.length, '#/approvals//raised', 'Moving along their approval lines'),
      tile('Open votes', openVotes.length, '#/decisions', 'Have your say'),
      tile('Upcoming events', events.length, '#/calendar', events[0] ? `Next: ${fmtDate(events[0].starts_at)}` : 'Nothing scheduled'),
      tile('Programs in preparation', livePrograms.length, '#/programs', livePrograms[0] && livePrograms[0].starts_at ? `Next: ${fmtDate(livePrograms[0].starts_at)}` : 'Running orders and material')),
    h('div', { class: 'dash' },
      section('Needs your attention', todo.length ? h('div', { class: 'list' }, todo) : empty('You are all caught up.')),
      section('Your deadlines', myDue.length ? [h('div', { class: 'list' }, myDue.slice(0, 5).map(deadlineRow)), more('#/deadlines', myDue.length > 5 ? `All ${myDue.length} deadlines` : 'All deadlines')] : [empty('Nothing with a date is assigned to you.'), more('#/deadlines//all', 'Deadlines across the organisation')]),
      section('Coming up', events.length ? h('div', { class: 'list' }, events.map((e) => h('a', { class: 'list-item', href: `#/calendar/${e.id}` }, h('div', null, h('h3', null, e.title), meta(fmtDateTime(e.starts_at), e.location)))))
        : empty('No events are scheduled.')),
      section('Open votes', openVotes.length ? h('div', { class: 'list' }, openVotes.map((v) => h('a', { class: 'list-item', href: `#/decisions/${v.id}` }, h('div', null, h('h3', null, v.title), meta(v.closes_at ? `Closes ${fmtDateTime(v.closes_at)}` : 'No closing date')))))
        : empty('Nothing is open for a vote.')),
      section('Milestones in progress', goals.length ? h('div', { class: 'list' }, goals.map((g) => h('a', { class: 'list-item', href: '#/milestones' }, h('div', { class: 'grow' }, h('h3', null, g.title),
        h('div', { class: 'progress', role: 'img', 'aria-label': `${g.progress}% complete` }, h('span', { style: `width:${g.progress}%` })), meta(g.due_on ? `Due ${fmtDate(g.due_on)}` : null, `${g.progress}%`)), statusBadge(g.status))))
        : empty('No milestones are under way.')),
      section('Latest minutes', minutes.length ? [h('div', { class: 'list' }, minutes.map((m) => h('a', { class: 'list-item', href: `#/meetings/${m.id}` }, h('div', null, h('h3', null, m.title), meta(fmtDateTime(m.held_at)))))), more('#/meetings', 'All meetings')]
        : empty('No minutes have been published yet.'))),
    section('Latest notices', posts.length ? h('div', { class: 'grid grid-3' }, posts.map((p) => card(null, h('h3', null, h('a', { href: '#/notices' }, p.title)), meta(personName(p.created_by), fmtDate(p.published_at)),
      h('p', { class: 'clamp' }, p.body)))) : empty('Nothing has been published yet.')));
}

// ---------------------------------------------------------------------------
// Start-up
// ---------------------------------------------------------------------------
let recovering = false;
let started = null;
async function start() {
  if (recovering) return newPassword();
  if (!state.session) {
    main = null; started = null;
    const key = location.hash.replace(/^#\/?/, '').split('/')[0];
    return key === 'join' ? join() : key === 'reset' ? reset() : signIn();
  }
  try {
    await loadMe();
    if (!state.me || state.me.status !== 'active') { main = null; started = null; return waitingRoom(); }
    await loadDirectory();
  } catch (e) {
    return authScreen('The portal could not be reached', e.message, h('p', { class: 'auth-links' }, h('button', { type: 'button', class: 'btn btn-primary', onclick: start }, 'Try again')));
  }
  const fresh = started !== state.session.user.id;
  if (fresh) { started = state.session.user.id; shell(); }
  // A new sign-in starts on the dashboard unless the address points at a page this member can open.
  const key = location.hash.replace(/^#\/?/, '').split('/')[0];
  const mine = VIEWS[key] && sectionOpen(key) && (key !== 'admin' || isAdmin());
  if (['', '#/', '#/join', '#/reset'].includes(location.hash) || location.hash.startsWith('#access_token') || (fresh && !mine)) history.replaceState(null, '', '#/dashboard');
  route();
}

if (!configured) {
  authScreen('The portal is being set up', 'Sign-in opens as soon as the member database is connected. Please check back soon.',
    h('p', { class: 'auth-links' }, h('a', { class: 'btn', href: `${cfg.base}/` }, 'Back to the ISRK portal home')));
} else {
  window.addEventListener('hashchange', () => (state.session && main ? route() : start()));
  // Rebuild the frame when something it shows has changed (for example the Demo settings).
  window.addEventListener('isrk:reshell', () => { if (state.session && main) { shell(); route(); } });
  setInterval(() => liveRefresh(false, 60000), 15000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) liveRefresh(false); });
  window.addEventListener('focus', () => liveRefresh(false));
  window.addEventListener('isrk:refresh', () => liveRefresh(true));
  sb.auth.onAuthStateChange((event, session) => {
    const changed = (session && session.user.id) !== (state.session && state.session.user.id);
    // Signing out forgets the page that was open, so the next person on this browser starts on their own dashboard.
    if (state.session && !session && !recovering) history.replaceState(null, '', location.pathname + location.search);
    state.session = session;
    if (event === 'PASSWORD_RECOVERY') recovering = true;
    // Never call the data client from inside this callback: defer to the next tick.
    if (changed || event === 'INITIAL_SESSION' || event === 'PASSWORD_RECOVERY') setTimeout(start, 0);
  });
}
