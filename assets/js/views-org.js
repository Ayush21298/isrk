---
# Jekyll stamps the build time on the imports below, so a browser never runs a mix of old and new files.
layout: null
sitemap: false
---
// ISRK portal — org chart, teams and sub-teams, members, organisations, admin console.
// Copyright (c) Ayush Patel. All rights reserved.
import { sb, q, rpc, state, h, page, section, card, btn, badge, statusBadge, levelBadge, empty, meta, tabs, table, avatar, formModal, confirmAction, attempt, go, ago, fmtDate, fmtDateTime, personName, person, team, org, myRank, isAdmin, isSuperadmin, LEVELS, levelOf, options, peopleOptions, loadDirectory, loadMe, extLink, safeUrl, icon, cfg, real, saveDemoSettings, squarePhoto, savePhoto, modal, toast, adminCan, SECTION_LEVELS, saveSectionAccess, saveAdminPower } from './core.js?v={{ site.time | date: "%s" }}';
import { exportPanel } from './views-export.js?v={{ site.time | date: "%s" }}';

// ---------------------------------------------------------------------------
// Org chart
// ---------------------------------------------------------------------------
const TIERS = [
  ['board', 'Board'], ['vice_president', 'Vice Presidents'], ['executive_secretary', 'Executive Secretaries'],
  ['university_representative', 'University representatives'], ['regional_representative', 'Regional representatives'],
];

export async function orgchart(el) {
  const rows = await q(sb.from('org_positions').select('*').order('sort').order('title'));
  const redraw = () => orgchart(el);
  const holder = (p) => (p.holder_profile_id && person(p.holder_profile_id) ? person(p.holder_profile_id).full_name
    : p.holder_org_id && org(p.holder_org_id) ? org(p.holder_org_id).name : p.holder_name);
  const isRep = (tier) => tier.endsWith('_representative');
  const edit = (p, tier) => {
    const t = p ? p.tier : tier || 'board';
    formModal({ title: p ? 'Edit position' : 'Add to the org chart',
      fields: [{ name: 'tier', label: 'Where it sits', type: 'select', required: true, options: TIERS, value: t },
        { name: 'title', label: 'Position, university or place', required: true, value: p && p.title, hint: 'For example President, Vice President (Academics), a university name, or a city or region.' },
        { name: 'holder_profile_id', label: 'Held by a member', type: 'select', nullable: true, options: peopleOptions('Nobody'), value: p && p.holder_profile_id },
        { name: 'holder_org_id', label: 'Or held by an organisation', type: 'select', nullable: true, options: options(state.orgs, (o) => o.name, 'None'), value: p && p.holder_org_id },
        { name: 'holder_name', label: 'Or a name, for someone without an account', value: p && p.holder_name },
        { name: 'note', label: 'Note', value: p && p.note, placeholder: 'Advisory member, Acting, Term 2026–27' },
        { name: 'sort', label: 'Order within its row', type: 'number', value: p ? p.sort : rows.filter((r) => r.tier === t).length + 1, required: true }],
      onSubmit: async (v) => { await q(p ? sb.from('org_positions').update(v).eq('id', p.id) : sb.from('org_positions').insert(v)); redraw(); } });
  };
  const mayEdit = adminCan('org_chart');
  const tools = (p) => (mayEdit ? h('span', { class: 'org-tools' },
    h('button', { type: 'button', class: 'icon-btn', 'aria-label': `Edit ${p.title}`, onclick: () => edit(p) }, icon('pencil', 15)),
    h('button', { type: 'button', class: 'icon-btn', 'aria-label': `Remove ${p.title}`, onclick: () => confirmAction(`Remove “${p.title}”?`, 'This cannot be undone.', 'Remove',
      async () => { await q(sb.from('org_positions').delete().eq('id', p.id)); redraw(); }) }, icon('trash', 15))) : null);
  const adder = (tier, label) => (mayEdit ? h('button', { type: 'button', class: 'btn btn-ghost org-add', onclick: () => edit(null, tier) }, icon('plus', 15), label) : null);
  const node = (p) => {
    const name = holder(p);
    const member = p.holder_profile_id ? person(p.holder_profile_id) : null;
    return h('div', { class: `org-node${name ? '' : ' is-vacant'}` }, member ? avatar(member.full_name, member, 'lg') : null,
      h('div', { class: 'org-text' }, h('span', { class: 'org-title' }, p.title), h('strong', { class: 'org-holder' }, name || 'Vacant'),
        p.note ? h('span', { class: 'org-note' }, p.note) : null), tools(p));
  };
  const of = (tier) => rows.filter((r) => r.tier === tier);
  const board = of('board');
  const tierRow = (tier, label, addLabel) => [h('div', { class: 'org-link', 'aria-hidden': 'true' }),
    h('section', { class: 'org-level', 'aria-label': label }, h('h2', { class: 'org-label' }, label),
      h('div', { class: 'org-row' }, of(tier).length ? of(tier).map(node) : h('p', { class: 'muted' }, 'Nobody listed yet.')), adder(tier, addLabel))];
  const repList = (tier, label, addLabel) => h('div', null, h('h3', null, label),
    of(tier).length ? h('ul', { class: 'org-reps-list' }, of(tier).map((p) => h('li', null, h('span', { class: 'org-area' }, p.title),
      h('span', { class: holder(p) ? 'org-rep' : 'org-rep muted' }, p.holder_profile_id && person(p.holder_profile_id) ? avatar(holder(p), person(p.holder_profile_id), 'sm') : null,
        holder(p) || 'Vacant', p.note ? ` · ${p.note}` : ''), tools(p))))
      : h('p', { class: 'muted' }, 'Nobody listed yet.'), adder(tier, addLabel));
  page(el, { title: 'Org chart', lead: mayEdit ? 'Who holds which office, level by level. Add, rename or reassign positions as the organisation changes.' : 'Who holds which office, level by level.' },
    h('div', { class: 'org' },
      h('section', { class: 'org-level org-board', 'aria-label': 'Board' }, h('h2', { class: 'org-label' }, 'Board'), h('div', { class: 'org-row' }, board.map(node)), adder('board', 'Add to the Board')),
      tierRow('vice_president', 'Vice Presidents', 'Add a Vice President'),
      tierRow('executive_secretary', 'Executive Secretaries', 'Add an Executive Secretary'),
      h('div', { class: 'org-link', 'aria-hidden': 'true' }),
      h('section', { class: 'org-level org-reps', 'aria-label': 'Representatives' }, h('h2', { class: 'org-label' }, 'Representatives'),
        h('p', { class: 'muted org-reps-lead' }, 'University and regional representatives serve the whole organisation.'),
        h('div', { class: 'org-reps-grid' }, repList('university_representative', 'By university', 'Add a university'), repList('regional_representative', 'By place', 'Add a place')))));
}

// ---------------------------------------------------------------------------
// Teams and sub-teams
// ---------------------------------------------------------------------------
const loadMembers = () => q(sb.from('team_members').select('*'));
const canManage = (t, members) => myRank() >= 60 || t.created_by === state.me.id || members.some((m) => m.team_id === t.id && m.profile_id === state.me.id && m.role === 'lead');

function teamForm(el, t, parentId) {
  formModal({ title: t ? 'Edit team' : parentId ? 'Create a sub-team' : 'Create a team',
    fields: [{ name: 'name', label: 'Team name', required: true, value: t && t.name },
      { name: 'purpose', label: 'What is it for?', type: 'textarea', rows: 3, value: t && t.purpose },
      { name: 'parent_id', label: 'Part of', type: 'select', nullable: true, options: options(state.teams.filter((x) => !t || x.id !== t.id), (x) => x.name, 'Not part of another team'), value: t ? t.parent_id : parentId },
      { name: 'is_open', label: 'Open team', type: 'checkbox', value: t ? t.is_open : true, hint: ' Any member can join. Leave off to add people yourself.' }],
    onSubmit: async (v) => {
      const saved = t ? (await q(sb.from('teams').update(v).eq('id', t.id).select()))[0] : await q(sb.from('teams').insert(v).select().single());
      await loadDirectory();
      if (location.hash === `#/teams/${saved.id}`) teams(el, saved.id); else go(`teams/${saved.id}`);
    } });
}

export async function teams(el, id) {
  const members = await loadMembers();
  if (id) return teamDetail(el, id, members);
  const live = state.teams.filter((t) => !t.archived);
  const row = (t, depth) => {
    const mine = members.filter((m) => m.team_id === t.id);
    return [h('a', { class: 'list-item', href: `#/teams/${t.id}`, style: `--depth:${depth}` },
      h('div', { class: depth ? 'indent' : null }, h('h3', null, depth ? icon('right', 14) : null, t.name), t.purpose ? h('p', { class: 'muted' }, t.purpose) : null),
      h('div', { class: 'tags' }, badge(`${mine.filter((m) => m.profile_id).length} people`, 'muted'),
        mine.some((m) => m.organisation_id) ? badge(`${mine.filter((m) => m.organisation_id).length} org`, 'muted') : null,
        mine.some((m) => m.profile_id === state.me.id) ? badge('You are in', 'good') : null, t.is_open ? null : badge('By invitation', 'muted'))),
    ...live.filter((c) => c.parent_id === t.id).flatMap((c) => row(c, depth + 1))];
  };
  const roots = live.filter((t) => !t.parent_id || !live.some((x) => x.id === t.parent_id));
  page(el, { title: 'Teams', lead: 'Anyone can start a team or a sub-team and choose the people and organisations on it.',
    actions: [btn('Create a team', () => teamForm(el), 'primary', 'plus')] },
  roots.length ? h('div', { class: 'list' }, roots.flatMap((t) => row(t, 0))) : empty('No teams yet.', btn('Create the first team', () => teamForm(el), 'primary')));
}

async function teamDetail(el, id, members) {
  const t = team(id);
  if (!t) return page(el, { title: 'Team not found', back: ['#/teams', 'Teams'] }, empty('It may have been removed.'));
  const mine = members.filter((m) => m.team_id === id);
  const me = mine.find((m) => m.profile_id === state.me.id);
  const manage = canManage(t, members);
  const redraw = async () => { await loadDirectory(); teams(el, id); };
  const run = (fn, done) => async () => { if (await attempt(fn, done)) redraw(); };
  const add = () => formModal({ title: 'Add to the team', submit: 'Add',
    intro: 'Choose a member, an organisation, or both.',
    fields: [{ name: 'profile_id', label: 'Member', type: 'select', nullable: true, options: options([...state.people.values()].filter((p) => p.status === 'active' && !mine.some((m) => m.profile_id === p.id)), (p) => p.full_name, 'No one') },
      { name: 'role', label: 'Role', type: 'select', value: 'member', options: [['member', 'Member'], ['lead', 'Team lead']] },
      { name: 'organisation_id', label: 'Organisation', type: 'select', nullable: true, options: options(state.orgs.filter((o) => !mine.some((m) => m.organisation_id === o.id)), (o) => o.name, 'None'), hint: 'Not listed? Add it under Organisations first.' }],
    onSubmit: async (v) => {
      if (!v.profile_id && !v.organisation_id) throw new Error('Choose a member or an organisation.');
      if (v.profile_id) await q(sb.from('team_members').insert({ team_id: id, profile_id: v.profile_id, role: v.role }));
      if (v.organisation_id) await q(sb.from('team_members').insert({ team_id: id, organisation_id: v.organisation_id }));
      redraw();
    } });
  const [talks, goals, events] = await Promise.all([
    q(sb.from('discussions').select('id,title,created_at').eq('team_id', id).order('created_at', { ascending: false }).limit(5)),
    q(sb.from('milestones').select('id,title,status,due_on').eq('team_id', id).order('due_on')),
    q(sb.from('events').select('id,title,starts_at,status').eq('team_id', id).order('starts_at')),
  ]);
  const subs = state.teams.filter((x) => x.parent_id === id && !x.archived);
  const people = mine.filter((m) => m.profile_id).sort((a, b) => (a.role === b.role ? 0 : a.role === 'lead' ? -1 : 1));
  const parent = t.parent_id && team(t.parent_id);
  page(el, { title: t.name, lead: t.purpose, back: parent ? [`#/teams/${parent.id}`, parent.name] : ['#/teams', 'Teams'], actions: [
    !me && t.is_open ? btn('Join team', run(() => q(sb.from('team_members').insert({ team_id: id, profile_id: state.me.id, role: 'member' })), 'You joined the team.'), 'primary') : null,
    manage ? btn('Add people or organisations', add, 'primary', 'plus') : null,
    btn('Create a sub-team', () => teamForm(el, null, id)),
    manage ? btn('Edit', () => teamForm(el, t), 'default', 'pencil') : null,
    me && t.created_by !== state.me.id ? btn('Leave', run(() => q(sb.from('team_members').delete().eq('id', me.id)), 'You left the team.')) : null,
    t.created_by === state.me.id || isAdmin() ? btn('Delete team', () => confirmAction(`Delete “${t.name}”?`, 'Its team discussions and milestones are removed with it.', 'Delete',
      async () => { await q(sb.from('teams').delete().eq('id', id)); await loadDirectory(); go('teams'); }), 'danger') : null,
  ] },
  h('div', { class: 'tags' }, t.is_open ? badge('Open to join', 'good') : badge('By invitation', 'muted'), meta(`Started by ${personName(t.created_by)}`, fmtDate(t.created_at))),
  section(`People (${people.length})`, people.length ? h('ul', { class: 'roster' }, people.map((m) => h('li', null, avatar(personName(m.profile_id), person(m.profile_id)),
    h('div', null, h('strong', null, personName(m.profile_id)), h('small', { class: 'cell-sub' }, (person(m.profile_id) || {}).affiliation || '')),
    m.role === 'lead' ? badge('Lead', 'info') : null,
    manage ? h('div', { class: 'row-actions' },
      btn(m.role === 'lead' ? 'Make member' : 'Make lead', run(() => q(sb.from('team_members').update({ role: m.role === 'lead' ? 'member' : 'lead' }).eq('id', m.id))), 'ghost'),
      btn('Remove', run(() => q(sb.from('team_members').delete().eq('id', m.id)), 'Removed from the team.'), 'ghost')) : null))) : empty('Nobody is on this team yet.')),
  section(`Organisations (${mine.filter((m) => m.organisation_id).length})`, mine.some((m) => m.organisation_id)
    ? h('ul', { class: 'roster' }, mine.filter((m) => m.organisation_id).map((m) => h('li', null, h('span', { class: 'avatar avatar-org', 'aria-hidden': 'true' }, icon('building', 16)),
      h('div', null, h('strong', null, (org(m.organisation_id) || {}).name || 'Organisation'), h('small', { class: 'cell-sub' }, (org(m.organisation_id) || {}).kind || '')),
      manage ? h('div', { class: 'row-actions' }, btn('Remove', run(() => q(sb.from('team_members').delete().eq('id', m.id)), 'Removed from the team.'), 'ghost')) : null)))
    : h('p', { class: 'muted' }, 'No organisations are part of this team.')),
  subs.length ? section('Sub-teams', h('div', { class: 'list' }, subs.map((s) => h('a', { class: 'list-item', href: `#/teams/${s.id}` }, h('div', null, h('h3', null, s.name), s.purpose ? h('p', { class: 'muted' }, s.purpose) : null))))) : null,
  talks.length || goals.length || events.length ? section('Team activity', h('div', { class: 'grid grid-3' },
    card(null, h('h3', null, 'Discussions'), talks.length ? h('ul', { class: 'plain' }, talks.map((d) => h('li', null, h('a', { href: `#/discussions/${d.id}` }, d.title)))) : h('p', { class: 'muted' }, 'None yet.')),
    card(null, h('h3', null, 'Milestones'), goals.length ? h('ul', { class: 'plain' }, goals.map((g) => h('li', null, h('a', { href: '#/milestones' }, g.title), ' ', statusBadge(g.status)))) : h('p', { class: 'muted' }, 'None yet.')),
    card(null, h('h3', null, 'Events'), events.length ? h('ul', { class: 'plain' }, events.map((e) => h('li', null, h('a', { href: `#/calendar/${e.id}` }, e.title), h('small', { class: 'cell-sub' }, fmtDate(e.starts_at))))) : h('p', { class: 'muted' }, 'None yet.')))) : null);
}

// ---------------------------------------------------------------------------
// Members and organisations
// ---------------------------------------------------------------------------
// Photo picker: shows the current photo, and uploads or removes it straight away.
// A member uses it for their own photo; admins use it for anybody's.
export function photoControl(member, onChange) {
  const box = h('div', { class: 'photo-control' });
  const draw = (p, busy) => {
    const input = h('input', { type: 'file', accept: 'image/*', class: 'sr-only', id: `photo-${p.id}`, 'aria-label': `Choose a photo for ${p.full_name || 'this member'}` });
    input.addEventListener('change', async () => {
      const file = input.files && input.files[0];
      if (!file) return;
      draw(p, true);
      try { const { blob } = await squarePhoto(file); await change(p, blob, 'Photo updated.'); } catch (e) { toast(e.message, 'bad'); draw(p); }
    });
    box.replaceChildren(avatar(p.full_name, p, 'xl'), h('div', { class: 'photo-actions' },
      h('label', { class: `btn${busy ? ' is-busy' : ''}`, for: input.id }, icon('plus', 15), busy ? 'Uploading…' : p.photo_at ? 'Change photo' : 'Add a photo'), input,
      p.photo_at && !busy ? btn('Remove photo', async () => { draw(p, true); try { await change(p, null, 'Photo removed.'); } catch (e) { toast(e.message, 'bad'); draw(p); } }, 'ghost') : null,
      h('small', { class: 'muted' }, 'A square picture of your face works best. It is resized automatically.')));
  };
  const change = async (p, blob, done) => {
    if (state.demo && p.id !== state.me.id) throw new Error('Photos of sample members cannot be changed in Demo mode.');
    await savePhoto(p.id, blob);
    await loadMe(); await loadDirectory();
    toast(done);
    const fresh = p.id === state.me.id ? state.me : (person(p.id) || { ...p, photo_at: blob ? new Date().toISOString() : null });
    draw(fresh);
    if (onChange) onChange(fresh);
  };
  draw(member);
  return box;
}

export function editProfile(done) {
  const me = state.me;
  let photoChanged = false;
  const dialog = formModal({ title: 'Your profile',
    fields: [{ name: 'photo', label: 'Photo', type: 'custom', render: () => photoControl(me, () => { photoChanged = true; }), read: () => undefined },
      { name: 'full_name', label: 'Name', required: true, value: me.full_name, autocomplete: 'name' },
      { name: 'affiliation', label: 'University or organisation', value: me.affiliation }, { name: 'city', label: 'City', value: me.city },
      { name: 'bio', label: 'About you', type: 'textarea', rows: 3, value: me.bio }],
    onSubmit: async ({ photo, ...v }) => { await q(real.from('profiles').update(v).eq('id', me.id)); await loadMe(); await loadDirectory(); photoChanged = false; done(); } });
  // A photo is saved as soon as it is chosen: show it even when the form is then closed without saving.
  if (dialog && dialog.addEventListener) dialog.addEventListener('close', () => { if (photoChanged) done(); });
}

export async function members(el, id, sub) {
  const all = [...state.people.values()].filter((p) => p.status === 'active');
  const filter = sub || 'all';
  const shown = all.filter((p) => filter === 'all' || p.level === filter).sort((a, b) => levelOf(b.level).rank - levelOf(a.level).rank || a.full_name.localeCompare(b.full_name));
  const used = LEVELS.filter((l) => all.some((p) => p.level === l.key));
  page(el, { title: 'Members', lead: `${all.length} active ${all.length === 1 ? 'member' : 'members'}.`,
    actions: [btn('Edit my profile', () => editProfile(() => members(el, null, sub)), 'default', 'pencil'), isAdmin() ? h('a', { class: 'btn', href: '#/admin' }, 'Manage levels') : null] },
  tabs([['all', 'All'], ...used.map((l) => [l.key, l.label])], filter, (k) => go(`members//${k}`)),
  h('div', { class: 'grid grid-3' }, shown.map((p) => card({ class: 'card person' }, avatar(p.full_name, p, 'lg'),
    h('div', null, h('h3', null, p.full_name || 'Unnamed member'), h('div', { class: 'tags' }, levelBadge(p)),
      meta(p.affiliation, p.city), p.bio ? h('p', { class: 'muted' }, p.bio) : null)))));
}

export async function organisations(el) {
  const redraw = async () => { await loadDirectory(); organisations(el); };
  const KINDS = [['university', 'University'], ['association', 'Association'], ['company', 'Company'], ['government', 'Government'], ['partner', 'Partner'], ['other', 'Other']];
  const edit = (o) => formModal({ title: o ? 'Edit organisation' : 'Add an organisation',
    fields: [{ name: 'name', label: 'Name', required: true, value: o && o.name }, { name: 'short_name', label: 'Short name', value: o && o.short_name },
      { name: 'kind', label: 'Type', type: 'select', required: true, options: KINDS, value: (o && o.kind) || 'university' }, { name: 'city', label: 'City', value: o && o.city },
      { name: 'website', label: 'Website', type: 'url', value: o && o.website, placeholder: 'https://' }, { name: 'notes', label: 'Notes', type: 'textarea', rows: 2, value: o && o.notes }],
    onSubmit: async (v) => { await q(o ? sb.from('organisations').update(v).eq('id', o.id) : sb.from('organisations').insert(v)); redraw(); } });
  page(el, { title: 'Organisations', lead: 'Universities, associations and partners. Anything listed here can be added to a team.',
    actions: [btn('Add an organisation', () => edit(), 'primary', 'plus')] },
  state.orgs.length ? table([
    { label: 'Organisation', cell: (o) => h('div', null, h('strong', null, o.name), o.notes ? h('small', { class: 'cell-sub' }, o.notes) : null) },
    { label: 'Type', cell: (o) => (KINDS.find(([k]) => k === o.kind) || [0, o.kind])[1] }, { label: 'City', cell: (o) => o.city },
    { label: 'Website', cell: (o) => (safeUrl(o.website) ? extLink(o.website, 'Visit') : '') },
    { label: '', cell: (o) => h('div', { class: 'row-actions' }, o.created_by === state.me.id || myRank() >= 60 ? btn('Edit', () => edit(o), 'ghost') : null,
      isAdmin() ? btn('Remove', () => confirmAction(`Remove “${o.name}”?`, 'It is also removed from any team it is on.', 'Remove', async () => { await q(sb.from('organisations').delete().eq('id', o.id)); redraw(); }), 'ghost') : null) },
  ], state.orgs) : empty('No organisations listed yet.'));
}

// ---------------------------------------------------------------------------
// Admin console
// ---------------------------------------------------------------------------
// A note shown in place of something the superadmin has reserved for superadmins.
const reserved = (what) => empty(`${what} is reserved for superadmins.`);

// Who sees what: for each section, the lowest level that can open it and whether the Embassy can.
function accessPanel(redraw) {
  const mayEdit = adminCan('visibility');
  const save = (s, minRank, embassy, done) => async () => {
    if (await attempt(() => saveSectionAccess(s.key, minRank(), embassy()), done)) redraw(); else redraw();
  };
  const rows = state.sections.map((s) => {
    const level = h('select', { 'aria-label': `Who can open ${s.label}`, disabled: !mayEdit }, SECTION_LEVELS.map(([r, l]) => h('option', { value: String(r) }, l)));
    level.value = String(s.min_rank);
    const embassy = h('input', { type: 'checkbox', checked: s.embassy, disabled: !mayEdit, 'aria-label': `Show ${s.label} to the Embassy` });
    level.addEventListener('change', save(s, () => Number(level.value), () => embassy.checked, `${s.label}: ${level.selectedOptions[0].textContent}.`));
    embassy.addEventListener('change', save(s, () => Number(level.value), () => embassy.checked, `${s.label} is ${embassy.checked ? 'shown to' : 'hidden from'} the Embassy.`));
    return { s, level, embassy };
  });
  return [h('p', { class: 'notice' }, icon('shield', 16), ' Choose who can open each section. A closed section disappears from the menu and returns nothing, however it is asked for. Admins always see every section. Tick a section to show it to the Embassy.'),
    mayEdit ? null : h('p', { class: 'notice' }, 'These settings are reserved for superadmins. You can see them, but not change them.'),
    table([{ label: 'Section', cell: (r) => h('strong', null, r.s.label) }, { label: 'Members who can open it', cell: (r) => r.level },
      { label: 'Embassy', cell: (r) => h('label', { class: 'check-inline' }, r.embassy, h('span', null, r.s.embassy ? 'Shown' : 'Hidden')) }], rows)];
}

// What admins may do, chosen by a superadmin.
function powersPanel(redraw) {
  const toggle = (p) => { const box = h('input', { id: `power-${p.key}`, type: 'checkbox', checked: p.allowed });
    box.addEventListener('change', async () => { await attempt(() => saveAdminPower(p.key, box.checked), `${p.label}: ${box.checked ? 'admins allowed' : 'superadmins only'}.`); redraw(); });
    return h('label', { class: 'check-row', for: `power-${p.key}` }, box, h('span', null, h('strong', null, p.label), h('small', null, p.hint))); };
  return [h('p', { class: 'notice' }, icon('shield', 16), ' Tick what admins may do. Anything left unticked is reserved for superadmins. Admins can never change, suspend or remove a superadmin, and only the owner can make or remove a superadmin.'),
    card(null, h('div', { class: 'stack' }, state.powers.map(toggle)))];
}

export async function admin(el, id, sub) {
  if (!isAdmin()) return page(el, { title: 'Admin' }, empty('This area is for admins.', h('a', { class: 'btn btn-primary', href: '#/dashboard' }, 'Back to the dashboard')));
  const tab = sub || 'members';
  const rows = await rpc('admin_members');
  const waiting = rows.filter((r) => r.status === 'pending');
  const redraw = async () => { await loadDirectory(); admin(el, null, tab); };
  let body;
  if (tab === 'export') body = adminCan('exports') ? exportPanel() : reserved('Exporting data');
  else if (tab === 'access') body = accessPanel(() => { window.dispatchEvent(new Event('isrk:reshell')); admin(el, null, 'access'); });
  else if (tab === 'powers') body = powersPanel(() => admin(el, null, 'powers'));
  else if (tab === 'demo' && !adminCan('demo')) body = reserved('Changing the Demo settings');
  else if (tab === 'demo') {
    const s = state.settings;
    const box = (id, label, hint, checked) => h('label', { class: 'check-row', for: id }, h('input', { id, type: 'checkbox', checked }), h('span', null, h('strong', null, label), h('small', null, hint)));
    const save = async () => {
      const visible = document.getElementById('demo-visible').checked, byDefault = document.getElementById('demo-default').checked;
      if (await attempt(() => saveDemoSettings(visible, byDefault), 'Demo settings saved.')) { await loadDirectory(); go('admin//demo'); window.dispatchEvent(new Event('isrk:reshell')); }
    };
    body = [h('p', { class: 'notice' }, icon('shield', 16), ' Demo mode shows a sample organisation instead of real ISRK records, so people can look around safely. Nothing done in Demo mode is saved, and real records are never mixed with the sample.'),
      card(null, h('div', { class: 'stack' },
        box('demo-visible', 'Show the Demo switch', 'When this is off, nobody sees the switch and everybody works with real data.', s.demo_visible),
        box('demo-default', 'Demo is on by default', 'For members who have not chosen yet. Each member can switch it for themselves, and their choice is remembered.', s.demo_default),
        h('div', null, btn('Save', save, 'primary'))))];
  } else if (tab === 'log') {
    const log = await q(sb.from('audit_log').select('*').order('at', { ascending: false }).limit(150));
    body = log.length ? table([{ label: 'When', cell: (a) => fmtDateTime(a.at) }, { label: 'Who', cell: (a) => (a.actor ? personName(a.actor) : 'System') },
      { label: 'Action', cell: (a) => `${a.action.replace(/_/g, ' ')} · ${a.entity.replace(/_/g, ' ')}` }, { label: 'What', cell: (a) => a.summary }], log) : empty('Nothing recorded yet.');
  } else {
    // Levels this admin is allowed to grant (the database enforces the same rule).
    const grantable = LEVELS.filter((l) => (state.me.is_owner ? true : isSuperadmin() ? l.rank < 100 : l.rank < 90));
    const locked = (r) => !adminCan('members') || r.is_owner || r.id === state.me.id || (levelOf(r.level).rank >= 100 && !state.me.is_owner) || (levelOf(r.level).rank >= 90 && !isSuperadmin());
    const setStatus = (r, status, done) => async () => { if (await attempt(() => rpc('set_member_status', { p_member: r.id, p_status: status }), done)) redraw(); };
    const levelCell = (r) => {
      if (locked(r)) return h('div', { class: 'tags' }, levelBadge(r));
      const select = h('select', { 'aria-label': `Level for ${r.full_name}`, onchange: async () => {
        if (!(await attempt(() => rpc('set_member_level', { p_member: r.id, p_level: select.value }), `${r.full_name} is now ${levelOf(select.value).label}.`))) select.value = r.level;
        else redraw();
      } }, grantable.map((l) => h('option', { value: l.key }, l.label)));
      select.value = r.level;
      return select;
    };
    const list = tab === 'waiting' ? waiting : rows;
    body = list.length ? table([
      { label: 'Member', cell: (r) => h('div', { class: 'cell-person' }, avatar(r.full_name, person(r.id)), h('div', null, h('strong', null, r.full_name || 'Unnamed'), h('small', { class: 'cell-sub' }, r.email))) },
      { label: 'Affiliation', cell: (r) => [r.affiliation, r.city].filter(Boolean).join(', ') },
      { label: 'Level', cell: levelCell }, { label: 'Status', cell: (r) => statusBadge(r.status === 'pending' ? 'pending' : r.status) }, { label: 'Joined', cell: (r) => fmtDate(r.created_at) },
      { label: '', cell: (r) => h('div', { class: 'row-actions' },
        locked(r) || r.status === 'active' ? null : btn(r.status === 'pending' ? 'Approve' : 'Reinstate', setStatus(r, 'active', `${r.full_name} can now use the portal.`), 'primary'),
        !adminCan('photos') || (levelOf(r.level).rank >= 100 && !isSuperadmin()) ? null : btn('Photo', async () => {
          // Read the member's current photo state: they may have changed it since this page was loaded.
          const fresh = state.demo ? person(r.id) : (await q(real.from('profiles').select('id,full_name,photo_at').eq('id', r.id)))[0];
          let changed = false;
          const d = modal(`Photo: ${r.full_name || 'member'}`, photoControl(fresh || { id: r.id, full_name: r.full_name, photo_at: null }, () => { changed = true; }));
          d.addEventListener('close', () => { if (changed) redraw(); });
        }, 'ghost'),
        locked(r) || r.status !== 'active' ? null : btn('Suspend', setStatus(r, 'suspended', `${r.full_name} is suspended.`), 'ghost')) },
    ], list) : empty('Nobody is waiting for approval.');
  }
  page(el, { title: 'Admin', lead: state.me.is_owner ? 'You are the owner: you can make anyone a superadmin or an admin.' : isSuperadmin() ? 'You can make members admins, and manage every level below.' : 'You can approve members and manage every level below Admin.',
    actions: [h('a', { class: 'btn', href: '#/approvals//types' }, 'Request types')] },
  tabs([['members', 'Members and levels'], ['waiting', 'Waiting to join', waiting.length], ['access', 'Who sees what'], ...(isSuperadmin() ? [['powers', 'Admin permissions']] : []), ['demo', 'Demo mode'], ['export', 'Export data'], ['log', 'Activity log']], tab, (k) => go(`admin//${k}`)),
  tab === 'members' ? h('p', { class: 'notice' }, icon('shield', 16), ` Owner: ${rows.filter((r) => r.is_owner).map((r) => r.full_name).join(', ') || 'not set'}. Support: `, h('a', { href: `mailto:${cfg.support.email}` }, cfg.support.email)) : null,
  body);
}
