---
# Jekyll stamps the build time on the imports below, so a browser never runs a mix of old and new files.
layout: null
sitemap: false
---
// ISRK portal — core: data client, session state and UI building blocks.
// Copyright (c) Ayush Patel. All rights reserved.

import { demo, loadDemo, unloadDemo, demoLoaded, refreshSelf, samplePhoto } from './demo.js?v={{ site.time | date: "%s" }}';

export const cfg = window.ISRK_CONFIG;
export const configured = Boolean(cfg.apiUrl && cfg.apiKey);
// `real` always talks to the database. Screens use `sb`, which answers from the
// sample data instead while Demo mode is on (sign-in is always real).
export const real = configured
  ? window.supabase.createClient(cfg.apiUrl, cfg.apiKey, { auth: { storageKey: 'isrk-auth' } })
  : null;
export const sb = configured ? {
  auth: real.auth,
  from: (table) => (state.demo ? demo.from(table) : real.from(table)),
  rpc: (fn, params) => (state.demo ? demo.rpc(fn, params) : real.rpc(fn, params)),
} : null;

export const LEVELS = [
  ['superadmin', 'Superadmin', 100], ['admin', 'Admin', 90], ['president', 'President', 80],
  ['vice_president', 'Vice President', 70], ['executive_secretary', 'Executive Secretary', 60],
  ['representative', 'Representative', 50], ['embassy', 'Embassy', 40], ['member', 'Everyone', 10],
].map(([key, label, rank]) => ({ key, label, rank }));
export const levelOf = (key) => LEVELS.find((l) => l.key === key) || { key, label: key, rank: 0 };
export const AUDIENCES = [
  [10, 'Everyone'], [40, 'Embassy and above'], [50, 'Representatives and above'],
  [60, 'Leadership (Executive Secretary and above)'], [90, 'Admins only'],
];
export const audienceLabel = (rank) => (AUDIENCES.find(([r]) => r === rank) || [0, 'Everyone'])[1];

export const state = { session: null, me: null, people: new Map(), teams: [], orgs: [], workflows: [], demo: false, settings: { demo_visible: false, demo_default: false }, sections: [], powers: [] };
export const myRank = () => (state.me && state.me.status === 'active' ? levelOf(state.me.level).rank : 0);
export const isAdmin = () => myRank() >= 90;
export const isSuperadmin = () => myRank() >= 100;
// The Embassy's login is a read-only observer: it sees what is going on and changes nothing.
export const readOnly = () => Boolean(state.me && state.me.status === 'active' && state.me.level === 'embassy');
// Admins choose, section by section, the lowest level that can open it and whether the Embassy can.
export const SECTION_LEVELS = [[10, 'Everyone'], [50, 'Representatives and above'], [60, 'Executive Secretaries and above'],
  [70, 'Vice Presidents and above'], [80, 'President and above'], [90, 'Admins only']];
export const sectionOpen = (key) => { const s = state.sections.find((x) => x.key === key); return !s || myRank() >= 90 || (readOnly() ? s.embassy : myRank() >= s.min_rank); };
// The superadmin chooses what admins may do; superadmins can always do everything.
export const adminCan = (key) => isSuperadmin() || (isAdmin() && Boolean((state.powers.find((p) => p.key === key) || {}).allowed));

// Unwraps a Supabase result, turning an API error into an exception.
export async function q(request) {
  const { data, error } = await request;
  if (error) throw new Error(error.message || 'Something went wrong.');
  return data;
}
export const rpc = (fn, params) => q(sb.rpc(fn, params));

const PROFILE_COLUMNS = 'id,full_name,affiliation,city,bio,level,is_owner,status,created_at,photo_at';
export async function loadMe() {
  const rows = await q(real.from('profiles').select(PROFILE_COLUMNS).eq('id', state.session.user.id));
  state.me = rows[0] || null;
  await Promise.all([loadDemoChoice(), loadAccess()]);
  return state.me;
}
// Section visibility and admin permissions are always the real ones, in Demo mode too.
export async function loadAccess() {
  state.sections = []; state.powers = [];
  if (!state.me || state.me.status !== 'active') return;
  const [sections, powers] = await Promise.all([
    real.from('section_access').select('key,label,sort,min_rank,embassy').order('sort'),
    real.from('admin_powers').select('key,label,hint,sort,allowed').order('sort'),
  ]);
  if (!sections.error) state.sections = sections.data || [];
  if (!powers.error) state.powers = powers.data || [];
}
export async function saveSectionAccess(key, minRank, embassy) {
  await q(real.rpc('set_section_access', { p_key: key, p_min_rank: minRank, p_embassy: embassy }));
  await loadAccess();
}
export async function saveAdminPower(key, allowed) {
  await q(real.rpc('set_admin_power', { p_key: key, p_allowed: allowed }));
  await loadAccess();
}

// Demo mode. Admins decide whether the switch is shown and how it starts; each
// member's own choice is kept with their profile and wins over the default.
async function loadDemoChoice() {
  state.settings = { demo_visible: false, demo_default: false };
  if (!state.me || state.me.status !== 'active') return setDemo(false);
  const [settings, mine] = await Promise.all([
    real.from('portal_settings').select('demo_visible,demo_default').maybeSingle(),
    real.from('profiles').select('demo_pref').eq('id', state.me.id).maybeSingle(),
  ]);
  if (!settings.error && settings.data) state.settings = settings.data;
  state.me.demo_pref = !mine.error && mine.data ? mine.data.demo_pref : null;
  return setDemo(state.settings.demo_visible && (state.me.demo_pref === null ? state.settings.demo_default : state.me.demo_pref));
}
async function setDemo(on) {
  if (!on) { state.demo = false; unloadDemo(); return; }
  if (state.demo && demoLoaded()) { refreshSelf(); return; }
  try {
    await loadDemo(`${cfg.base}/assets/data/demo.json?v=${cfg.build}`, { me: () => state.me, email: () => (state.session && state.session.user.email) || '',
      rank: (level) => levelOf(level).rank, levelLabel: (level) => levelOf(level).label, sectionOpen, adminCan });
    state.demo = true;
  } catch (e) { state.demo = false; unloadDemo(); }
}
export async function chooseDemo(on) {
  await q(real.from('profiles').update({ demo_pref: on }).eq('id', state.me.id));
  state.me.demo_pref = on;
  await setDemo(state.settings.demo_visible && on);
  if (on && !state.demo) throw new Error('The sample data could not be loaded. Please try again.');
}
export async function saveDemoSettings(visible, byDefault) {
  await q(real.rpc('set_demo_settings', { p_visible: visible, p_default: byDefault }));
  await loadDemoChoice();
}
export async function loadDirectory() {
  const people = new Map();
  for (let from = 0; ; from += 1000) {
    const rows = await q(sb.from('profiles').select(PROFILE_COLUMNS).order('full_name').range(from, from + 999));
    rows.forEach((p) => people.set(p.id, p));
    if (rows.length < 1000) break;
  }
  state.people = people;
  [state.teams, state.orgs, state.workflows] = await Promise.all([
    q(sb.from('teams').select('*').order('name')),
    q(sb.from('organisations').select('*').order('name')),
    q(sb.from('workflows').select('*').order('created_at')),
  ]);
}
export const person = (id) => state.people.get(id);
export const personName = (id) => (person(id) && person(id).full_name) || 'Former member';
export const team = (id) => state.teams.find((t) => t.id === id);
export const org = (id) => state.orgs.find((o) => o.id === id);
export const workflowByKey = (key) => state.workflows.find((w) => w.key === key);
export const inTeam = (teamId, memberships) => memberships.some((m) => m.team_id === teamId && m.profile_id === state.me.id);

// ---------------------------------------------------------------------------
// DOM
// ---------------------------------------------------------------------------
export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  append(el, kids);
  return el;
}
function append(el, kids) {
  for (const kid of kids) {
    if (kid === null || kid === undefined || kid === false) continue;
    if (Array.isArray(kid)) append(el, kid);
    else el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
}
export const clear = (el) => { el.replaceChildren(); return el; };

const ICONS = {
  home: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10',
  megaphone: 'M3 10v4h3l8 5V5L6 10H3zM18 9a4 4 0 010 6',
  chat: 'M4 5h16v11H9l-5 4V5z',
  vote: 'M4 4h16v16H4zM8 12l3 3 5-6',
  stamp: 'M9 3h6v3l-1 5h4v5H6v-5h4L9 6V3zM5 20h14',
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5',
  flag: 'M5 21V4M5 4h11l-2 4 2 4H5',
  wallet: 'M3 7h16a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V7zM3 7l2-3h12v3M16 13h2',
  share: 'M7 12a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0zM22 5a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0zM22 19a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0zM7 11l10-5M7 13l10 5',
  users: 'M16 20v-2a4 4 0 00-4-4H7a4 4 0 00-4 4v2M9.5 10a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM21 20v-2a4 4 0 00-3-3.8M16 3.2a3.5 3.5 0 010 6.6',
  tree: 'M9 3h6v5H9zM3 16h6v5H3zM15 16h6v5h-6zM12 8v4M6 16v-4h12v4',
  team: 'M12 11a3 3 0 100-6 3 3 0 000 6zM5 20a7 7 0 0114 0M4 9a2 2 0 100-4M20 9a2 2 0 100-4',
  idcard: 'M3 5h18v14H3zM8 12a2 2 0 100-4 2 2 0 000 4zM5 16a3 3 0 016 0M14 9h4M14 13h4',
  building: 'M4 21V4h10v17M14 9h6v12M8 8h2M8 12h2M8 16h2M17 13h0M17 17h0M2 21h20',
  file: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3zM9 12l2 2 4-4',
  plus: 'M12 5v14M5 12h14',
  x: 'M6 6l12 12M18 6L6 18',
  menu: 'M4 6h16M4 12h16M4 18h16',
  logout: 'M9 4H5v16h4M15 8l4 4-4 4M19 12H9',
  check: 'M5 12l5 5 9-10',
  clock: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 2',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  left: 'M15 6l-6 6 6 6',
  right: 'M9 6l6 6-6 6',
  link: 'M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1',
  pin: 'M9 3h6l-1 6 3 3H7l3-3-1-6zM12 12v9',
  lock: 'M6 11h12v10H6zM8 11V8a4 4 0 018 0v3',
  pencil: 'M4 20l1-4L16 5l3 3L8 19l-4 1zM14 7l3 3',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  globe: 'M12 21a9 9 0 100-18 9 9 0 000 18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
  mail: 'M3 6h18v12H3zM3 7l9 6 9-6',
  notes: 'M5 3h11l3 3v15H5zM9 8h6M9 12h6M9 16h4',
  form: 'M5 3h14v18H5zM9 8h1M13 8h3M9 12h1M13 12h3M9 16h1M13 16h3',
  book: 'M5 4h9a4 4 0 014 4v12H9a4 4 0 01-4-4V4zM5 16a4 4 0 014-4h9',
  list: 'M8 6h12M8 12h12M8 18h12M4 6h0M4 12h0M4 18h0',
  bell: 'M6 16V11a6 6 0 0112 0v5l2 2H4l2-2zM10 20a2 2 0 004 0',
  download: 'M12 4v11M7 11l5 5 5-5M5 20h14',
  copy: 'M9 9h11v11H9zM5 15V4h11',
  up: 'M6 15l6-6 6 6',
  down: 'M6 9l6 6 6-6',
  print: 'M7 8V3h10v5M7 17H4V9h16v8h-3M7 14h10v7H7z',
  refresh: 'M20 11a8 8 0 10-2.3 5.7M20 4v7h-7',
  music: 'M9 18V5l10-2v13M9 18a3 3 0 11-6 0 3 3 0 016 0zM19 16a3 3 0 11-6 0 3 3 0 016 0z',
};
export function icon(name, size = 18) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor',
    'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', class: 'icon' })) svg.setAttribute(k, v);
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', ICONS[name] || ICONS.file);
  svg.append(path);
  return svg;
}

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------
const dateFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const dayFmt = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const timeFmt = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
const asDate = (v) => (typeof v === 'string' && v.length === 10 ? new Date(v + 'T00:00:00') : new Date(v));
export const fmtDate = (v) => (v ? dateFmt.format(asDate(v)) : '');
export const fmtDay = (v) => (v ? dayFmt.format(asDate(v)) : '');
export const fmtTime = (v) => (v ? timeFmt.format(new Date(v)) : '');
export const fmtDateTime = (v) => (v ? `${dayFmt.format(new Date(v))}, ${timeFmt.format(new Date(v))}` : '');
export const fmtMoney = (n, currency = 'KRW') => new Intl.NumberFormat('en', { style: 'currency', currency, maximumFractionDigits: currency === 'KRW' ? 0 : 2 }).format(n || 0);
export const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const toLocalInput = (v) => { if (!v) return ''; const d = new Date(v); return `${isoDay(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
export function ago(v) {
  const mins = Math.round((Date.now() - new Date(v).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  if (mins < 1440) return `${Math.round(mins / 60)} h ago`;
  if (mins < 43200) return `${Math.round(mins / 1440)} d ago`;
  return fmtDate(v);
}
export const safeUrl = (v) => (/^https?:\/\//i.test(v || '') ? v : null);
export const extLink = (url, text) => (safeUrl(url)
  ? h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, text || url)
  : (text || url || ''));

// ---------------------------------------------------------------------------
// Components
// ---------------------------------------------------------------------------
const TONES = {
  draft: 'muted', proposed: 'warn', pending: 'warn', in_review: 'warn', planned: 'muted', maybe: 'muted', needed: 'warn', planning: 'muted', review: 'warn', rehearsal: 'info', ready: 'good', dropped: 'muted',
  published: 'good', approved: 'good', active: 'good', scheduled: 'good', registered: 'good', done: 'good', going: 'good', open: 'info',
  in_progress: 'info', posted: 'info', completed: 'muted', closed: 'muted', ended: 'muted', archived: 'muted', retired: 'muted', withdrawn: 'muted',
  rejected: 'bad', cancelled: 'bad', blocked: 'bad', suspended: 'bad', declined: 'bad',
};
const LABELS = { in_review: 'In review', in_progress: 'In progress', pending: 'Waiting', review: 'In review' };
export const statusLabel = (s) => LABELS[s] || (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');
export const badge = (text, tone = 'muted') => h('span', { class: `badge badge-${tone}` }, text);
export const statusBadge = (s) => badge(statusLabel(s), TONES[s] || 'muted');
export const levelBadge = (p) => [
  h('span', { class: `badge badge-level${levelOf(p.level).rank >= 90 ? ' badge-level-admin' : ''}` }, levelOf(p.level).label),
  p.is_owner ? h('span', { class: 'badge badge-owner' }, 'Owner') : null,
];
// A read-only account is offered only the buttons that change nothing.
const READ_SAFE = /^(Copy link|Print|View|Try again|See the results|Download|History|Edit my profile|Remove photo|Save)\b/;
export const btn = (label, onclick, kind = 'default', iconName) => (readOnly() && !READ_SAFE.test(label) ? null
  : h('button', { type: 'button', class: `btn btn-${kind}`, onclick }, iconName ? icon(iconName, 16) : null, label));
export const empty = (text, action) => h('div', { class: 'empty' }, h('p', null, text), action || null);
// A member's photo, or their initials when they have none (or it fails to load).
export const photoUrl = (p) => {
  if (!p) return null;
  const sample = state.demo && samplePhoto(p.id);   // a picture that ships with the sample organisation
  if (sample) return `${cfg.base}/assets/img/${sample}`;
  return p.photo_at && cfg.apiUrl ? `${cfg.apiUrl}/storage/v1/object/public/avatars/${p.id}.jpg?v=${Date.parse(p.photo_at) || 0}` : null;
};
export function avatar(name, who, size = '') {
  const el = h('span', { class: `avatar${size ? ` avatar-${size}` : ''}`, 'aria-hidden': 'true' },
    (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join(''));
  const url = photoUrl(who);
  if (url) {
    const img = h('img', { src: url, alt: '', loading: 'lazy', decoding: 'async' });
    img.addEventListener('error', () => img.remove());
    el.append(img);
  }
  return el;
}

// Photos are cut to a square and shrunk in the browser before upload, so a
// phone picture of several megabytes becomes a few tens of kilobytes.
export async function squarePhoto(file, size = 320) {
  if (!file || !/^image\//.test(file.type)) throw new Error('Please choose an image file.');
  let bitmap;
  try { bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) {
    try { bitmap = await createImageBitmap(file); } catch (e2) { throw new Error('This image could not be read. Try a JPEG or PNG.'); }
  }
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = h('canvas', { width: size, height: size });
  const g = canvas.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, size, size);
  g.imageSmoothingQuality = 'high';
  g.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
  const blob = await new Promise((ok) => canvas.toBlob(ok, 'image/jpeg', 0.86));
  if (!blob) throw new Error('This image could not be prepared.');
  return { blob, canvas };
}
// Saves or removes a member's photo. Always real: photos are never part of Demo mode.
export async function savePhoto(memberId, blob) {
  const bucket = real.storage.from('avatars');
  if (blob) {
    const { error } = await bucket.upload(`${memberId}.jpg`, blob, { upsert: true, contentType: 'image/jpeg', cacheControl: '3600' });
    if (error) throw new Error(error.message || 'The photo could not be uploaded.');
  } else {
    const { error } = await bucket.remove([`${memberId}.jpg`]);
    if (error) throw new Error(error.message || 'The photo could not be removed.');
  }
  await q(real.rpc('set_member_photo', { p_member: memberId, p_has_photo: Boolean(blob) }));
}
// Light formatting for longer text (minutes, documents, descriptions): headings
// with #, bullet and numbered lists, **bold**, and web addresses become links.
// Built from DOM nodes, never from HTML, so pasted markup stays plain text.
function inline(text) {
  const out = []; const re = /(\*\*[^*\n]+\*\*|https?:\/\/[^\s<>()]*[^\s<>().,;:!?'"])/g;
  let last = 0; let m;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push(m[0].startsWith('**') ? h('strong', null, m[0].slice(2, -2)) : h('a', { href: m[0], target: '_blank', rel: 'noopener noreferrer' }, m[0]));
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}
export function richText(text) {
  const out = []; let list = null; let para = [];
  const flush = () => { if (para.length) { out.push(h('p', null, para.flatMap((l, i) => (i ? [h('br'), ...inline(l)] : inline(l))))); para = []; } };
  for (const raw of String(text || '').split('\n')) {
    const line = raw.trimEnd();
    const head = /^(#{1,3})\s+(.*)$/.exec(line); const bullet = /^\s*[-*•]\s+(.*)$/.exec(line); const num = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (head) { flush(); list = null; out.push(h(`h${head[1].length + 2}`, null, inline(head[2]))); }
    else if (bullet || num) {
      flush();
      const tag = bullet ? 'UL' : 'OL';
      if (!list || list.tagName !== tag) { list = h(tag.toLowerCase()); out.push(list); }
      list.append(h('li', null, inline((bullet || num)[1])));
    } else if (!line.trim()) { flush(); list = null; } else { list = null; para.push(line); }
  }
  flush();
  return h('div', { class: 'prose' }, out);
}

// A searchable tick-list of members, for attendees and assignees. read() gives the chosen ids.
export function peoplePicker(selected = []) {
  const chosen = new Set(selected || []);
  const people = [...state.people.values()].filter((p) => p.status === 'active' || chosen.has(p.id));
  const search = h('input', { type: 'search', placeholder: 'Search members', 'aria-label': 'Search members' });
  const count = h('small', { class: 'muted' });
  const list = h('div', { class: 'people-list' });
  const tell = () => { count.textContent = chosen.size ? `${chosen.size} chosen` : 'Nobody chosen yet'; };
  const draw = () => {
    const term = search.value.trim().toLowerCase();
    const shown = people.filter((p) => !term || `${p.full_name} ${p.affiliation || ''}`.toLowerCase().includes(term));
    clear(list).append(...(shown.length ? shown.map((p) => h('label', { class: 'people-option' },
      h('input', { type: 'checkbox', checked: chosen.has(p.id), onchange: (e) => { if (e.target.checked) chosen.add(p.id); else chosen.delete(p.id); tell(); } }),
      avatar(p.full_name, p, 'sm'), h('span', null, p.full_name || 'Unnamed member'))) : [h('p', { class: 'muted' }, 'No member matches.')]));
  };
  search.addEventListener('input', draw);
  draw(); tell();
  return { el: h('div', { class: 'people-pick' }, people.length > 8 ? search : null, list, count), read: () => [...chosen] };
}
export const peopleField = (name, label, selected, hint) => { const pick = peoplePicker(selected); return { name, label, type: 'custom', render: () => pick.el, read: pick.read, hint }; };
export const names = (ids) => (ids || []).map(personName).join(', ');

// Saves a file to the member's device.
export function download(name, content, type = 'text/plain;charset=utf-8') {
  const url = URL.createObjectURL(content instanceof Blob ? content : new Blob([content], { type }));
  const a = h('a', { href: url, download: name, hidden: true });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
export const fileSlug = (text) => (String(text || 'isrk').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'isrk');
// Prints one prepared sheet (a document, minutes, a running order, a report) without the portal around it.
export function printSheet(title, ...body) {
  const sheet = h('div', { class: 'print-sheet' }, h('h1', null, title), body);
  const done = () => { sheet.remove(); document.body.classList.remove('is-printing'); window.removeEventListener('afterprint', done); };
  document.body.append(sheet); document.body.classList.add('is-printing');
  window.addEventListener('afterprint', done);
  window.print();
  setTimeout(done, 60000);
}
export async function copyLink(path) {
  const url = `${location.origin}${cfg.base}/app/#/${path}`;
  try { await navigator.clipboard.writeText(url); toast('Link copied. Members who can see this can open it.'); } catch (e) { modal('Copy this link', h('p', null, h('code', null, url))); }
}
// Deadline helpers shared by every screen that shows a due date.
export const dueState = (day, done) => { if (!day || done) return null; const d = String(day).slice(0, 10); const t = isoDay(new Date()); return d < t ? 'late' : d === t ? 'today' : d <= isoDay(new Date(Date.now() + 7 * 86400000)) ? 'soon' : null; };
export const dueBadge = (day, done) => { const s = dueState(day, done); return s === 'late' ? badge('Overdue', 'bad') : s === 'today' ? badge('Due today', 'warn') : s === 'soon' ? badge('Due soon', 'warn') : null; };

export const meta = (...parts) => h('p', { class: 'meta' }, parts.filter(Boolean).flatMap((p, i) => (i ? [' · ', p] : [p])));
export const paragraphs = (text) => (text || '').split(/\n{2,}/).filter((t) => t.trim()).map((t) => h('p', null, t));

export function page(el, { title, lead, actions, back }, ...body) {
  clear(el).append(...[
    back ? h('a', { class: 'back', href: back[0] }, icon('left', 16), back[1]) : null,
    h('header', { class: 'page-head' },
      h('div', null, h('h1', null, title), lead ? h('p', { class: 'lead' }, lead) : null),
      actions && actions.filter(Boolean).length ? h('div', { class: 'page-actions' }, actions) : null),
    ...body.flat(Infinity)].filter(Boolean));
  document.title = `${typeof title === 'string' ? title : 'ISRK'} · ISRK Member Portal`;
}
export const section = (title, ...body) => h('section', { class: 'block' }, title ? h('h2', null, title) : null, body);
export const card = (attrs, ...body) => h('article', { class: 'card', ...(attrs || {}) }, body);

export function tabs(items, active, onPick) {
  return h('div', { class: 'tabs', role: 'tablist' }, items.map(([key, label, count]) =>
    h('button', { type: 'button', role: 'tab', class: key === active ? 'tab is-active' : 'tab', 'aria-selected': String(key === active), onclick: () => onPick(key) },
      label, count ? h('span', { class: 'count' }, count) : null)));
}

export function table(columns, rows, onRow) {
  return h('div', { class: 'table-wrap' }, h('table', null,
    h('thead', null, h('tr', null, columns.map((c) => h('th', { class: c.num ? 'num' : null }, c.label)))),
    h('tbody', null, rows.map((r) => h('tr', onRow ? { class: 'is-link', tabindex: '0', onclick: () => onRow(r), onkeydown: (e) => { if (e.key === 'Enter') onRow(r); } } : null,
      columns.map((c) => h('td', { class: c.num ? 'num' : null, 'data-label': c.label }, h('div', { class: 'cell' }, c.cell(r)))))))));
}

let toastTimer;
export function toast(text, tone = 'good') {
  let el = document.getElementById('toast');
  if (!el) { el = h('div', { id: 'toast', role: 'status', 'aria-live': 'polite' }); document.body.append(el); }
  el.className = `toast toast-${tone} is-shown`;
  el.textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('is-shown'), tone === 'bad' ? 7000 : 3500);
}
// Runs an action, reporting failure as a toast. Returns true on success.
export async function attempt(fn, done) {
  try { await fn(); if (done) toast(done); return true; } catch (e) { toast(e.message, 'bad'); return false; }
}

export function modal(title, body, { wide } = {}) {
  const dialog = h('dialog', { class: wide ? 'modal modal-wide' : 'modal', 'aria-label': title },
    h('header', { class: 'modal-head' }, h('h2', null, title),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Close', onclick: () => dialog.close() }, icon('x'))),
    h('div', { class: 'modal-body' }, body));
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}

// Form in a dialog. `fields`: { name, label, type, value, required, options, hint, rows, render, read }.
// Resolves when onSubmit succeeds; the dialog stays open (with the error) when it throws.
export function formModal({ title, fields, submit = 'Save', onSubmit, intro, wide }) {
  const controls = {};
  const rows = fields.filter(Boolean).map((f) => {
    const id = `f-${f.name}`;
    let control;
    if (f.type === 'custom') {
      control = f.render();
      controls[f.name] = () => f.read();
      return h('div', { class: 'field' }, h('span', { class: 'label' }, f.label), control, f.hint ? h('small', null, f.hint) : null);
    }
    if (f.type === 'textarea') control = h('textarea', { id, rows: f.rows || 4, required: f.required }, f.value || '');
    else if (f.type === 'select') {
      control = h('select', { id, required: f.required }, f.options.map(([v, label]) => h('option', { value: v }, label)));
      control.value = f.value === undefined || f.value === null ? '' : String(f.value);
    } else if (f.type === 'checkbox') {
      control = h('input', { id, type: 'checkbox', checked: Boolean(f.value) });
      controls[f.name] = () => control.checked;
      return h('label', { class: 'field field-check', for: id }, control, h('span', null, f.label, f.hint ? h('small', null, f.hint) : null));
    } else {
      control = h('input', { id, type: f.type || 'text', required: f.required, min: f.min, max: f.max, step: f.step, placeholder: f.placeholder, autocomplete: f.autocomplete || 'off' });
      control.value = f.value === undefined || f.value === null ? '' : f.value;
    }
    controls[f.name] = () => {
      const v = control.value.trim();
      if (v === '') return f.type === 'number' || f.type === 'date' || f.type === 'datetime-local' || f.nullable ? null : '';
      if (f.type === 'number') return Number(v);
      if (f.type === 'datetime-local') return new Date(v).toISOString();
      return f.numeric ? Number(v) : v;
    };
    return h('div', { class: 'field' }, h('label', { for: id }, f.label, f.required ? null : h('span', { class: 'optional' }, ' (optional)')), control, f.hint ? h('small', null, f.hint) : null);
  });
  const error = h('p', { class: 'form-error', role: 'alert', hidden: true });
  const button = h('button', { type: 'submit', class: 'btn btn-primary' }, submit);
  let dialog;
  const form = h('form', { class: 'form', onsubmit: async (e) => {
    e.preventDefault();
    const values = Object.fromEntries(Object.entries(controls).map(([k, read]) => [k, read()]));
    button.disabled = true; error.hidden = true;
    try { await onSubmit(values); dialog.close(); } catch (err) { error.textContent = err.message; error.hidden = false; } finally { button.disabled = false; }
  } }, intro ? h('p', { class: 'form-intro' }, intro) : null, rows, error,
  h('div', { class: 'form-actions' }, h('button', { type: 'button', class: 'btn', onclick: () => dialog.close() }, 'Cancel'), button));
  dialog = modal(title, form, { wide });
  return dialog;
}

export function confirmAction(title, text, label, onConfirm, { note } = {}) {
  return formModal({ title, intro: text, submit: label,
    fields: note ? [{ name: 'note', label: note, type: 'textarea', rows: 3 }] : [],
    onSubmit: (v) => onConfirm(v.note || '') });
}

// A repeating list of small rows (used for approval lines, form questions and vote options).
export function listBuilder(initial, makeRow, addLabel) {
  const list = h('div', { class: 'builder' });
  const rows = [];
  const add = (value) => {
    const row = makeRow(value);
    const el = h('div', { class: 'builder-row' }, row.el,
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Remove', onclick: () => { rows.splice(rows.indexOf(row), 1); el.remove(); } }, icon('x', 16)));
    rows.push(row); list.append(el);
  };
  initial.forEach(add);
  return { el: h('div', null, list, btn(addLabel, () => add(), 'ghost', 'plus')), read: () => rows.map((r) => r.read()).filter(Boolean) };
}

export const go = (path) => { location.hash = `#/${path}`; };
export const options = (rows, label = (r) => r.name, none) => [...(none ? [['', none]] : []), ...rows.map((r) => [r.id, label(r)])];
export const peopleOptions = (none) => options([...state.people.values()].filter((p) => p.status === 'active'), (p) => p.full_name || 'Unnamed member', none);
export const audienceOptions = () => AUDIENCES.filter(([r]) => r <= myRank()).map(([r, l]) => [String(r), l]);
export const myTeams = (memberships) => state.teams.filter((t) => !t.archived && (myRank() >= 60 || inTeam(t.id, memberships)));

// Team and audience: the two choices that decide who can see a record.
export const memberships = () => q(sb.from('team_members').select('team_id,profile_id').eq('profile_id', state.me.id));
export async function scopeFields() {
  const mine = myTeams(await memberships());
  return [
    { name: 'team_id', label: 'Team', type: 'select', nullable: true, options: options(mine, (t) => t.name, 'Whole organisation'), hint: 'Choose a team to keep this within that team.' },
    { name: 'min_rank', label: 'Who can see it', type: 'select', numeric: true, value: 10, options: audienceOptions(), required: true },
  ];
}
export const scopeTags = (r) => [r.team_id && team(r.team_id) ? badge(team(r.team_id).name, 'info') : null, r.min_rank > 10 ? badge(audienceLabel(r.min_rank)) : null];
export const FORMAT_HINT = 'Start a line with # for a heading, - for a bullet or 1. for a numbered point. Use **bold** for emphasis.';

// Sends a saved record (post, MoU, event, finance entry, social post) along its approval line.
export async function submitForApproval(kind, id, title) {
  const w = workflowByKey(kind);
  if (!w) throw new Error('No approval line is registered for this.');
  return rpc('submit_request', { p_workflow: w.id, p_title: title, p_details: '', p_data: {}, p_entity_id: id });
}
export const lineSummary = (steps) => (steps || []).map((s) => levelOf(s.level).label).join(' → ');
