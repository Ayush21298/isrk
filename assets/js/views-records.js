---
# Jekyll stamps the build time on the imports below, so a browser never runs a mix of old and new files.
layout: null
sitemap: false
---
// ISRK portal — meetings (agenda, minutes, action items) and shared documents.
// Copyright (c) Ayush Patel. All rights reserved.
import {
  sb, q, state, h, page, section, card, btn, badge, statusBadge, empty, meta, tabs, table, richText, formModal, confirmAction, attempt, modal, toast,
  go, ago, fmtDate, fmtDateTime, toLocalInput, personName, team, myRank, isAdmin, options, peopleOptions, audienceOptions, audienceLabel,
  scopeFields, scopeTags, peopleField, names, download, fileSlug, printSheet, copyLink, dueBadge, extLink, safeUrl, icon, FORMAT_HINT,
} from './core.js?v={{ site.time | date: "%s" }}';
import { commentThread } from './views-talk.js?v={{ site.time | date: "%s" }}';

// ---------------------------------------------------------------------------
// Meetings and minutes
// ---------------------------------------------------------------------------
const MEETING_KINDS = [['general', 'General meeting'], ['board', 'Board meeting'], ['team', 'Team meeting'], ['committee', 'Committee meeting'], ['agm', 'Annual general meeting'], ['other', 'Other']];
const kindLabel = (list, key) => (list.find(([k]) => k === key) || [key, key])[1];
const AGENDA = '1. Welcome and apologies\n2. Minutes of the last meeting\n3. Matters arising\n4. Reports\n5. New business\n6. Any other business\n7. Date of the next meeting';
const canEditMeeting = (m) => m.created_by === state.me.id || m.recorder_id === state.me.id || m.chair_id === state.me.id || myRank() >= 60;

async function meetingForm(m, done) {
  formModal({ title: m ? 'Edit meeting record' : 'Record a meeting', wide: true, submit: m ? 'Save' : 'Create record',
    intro: m ? null : (myRank() < 50 ? 'You can record meetings of your teams. Organisation-wide meetings are recorded by Representatives and above.' : 'Start with the agenda; add the minutes during or after the meeting. A draft is visible only to you, the chair, the recorder and the leadership.'),
    fields: [{ name: 'title', label: 'Meeting', required: true, value: m && m.title, placeholder: 'For example: Executive committee, March' },
      { name: 'kind', label: 'Type', type: 'select', required: true, options: MEETING_KINDS, value: (m && m.kind) || 'general' },
      { name: 'held_at', label: 'Date and time', type: 'datetime-local', required: true, value: toLocalInput(m ? m.held_at : Date.now()) },
      { name: 'location', label: 'Place or call link', value: m && m.location },
      { name: 'chair_id', label: 'Chair', type: 'select', nullable: true, options: peopleOptions('Not set'), value: m ? m.chair_id : null },
      { name: 'recorder_id', label: 'Minutes taken by', type: 'select', nullable: true, options: peopleOptions('Not set'), value: m ? m.recorder_id : state.me.id },
      peopleField('attendees', 'Present', m ? m.attendees : [state.me.id]),
      { name: 'guests', label: 'Guests', value: m && m.guests, hint: 'People present who are not members of the portal.' },
      { name: 'apologies', label: 'Apologies', value: m && m.apologies },
      { name: 'agenda', label: 'Agenda', type: 'textarea', rows: 7, value: m ? m.agenda : AGENDA, hint: FORMAT_HINT },
      { name: 'minutes', label: 'Minutes', type: 'textarea', rows: 12, value: m && m.minutes, hint: 'What was discussed, point by point.' },
      { name: 'decisions', label: 'Decisions taken', type: 'textarea', rows: 5, value: m && m.decisions, hint: 'One decision per line works best.' },
      ...(m ? [{ name: 'min_rank', label: 'Who can see it', type: 'select', numeric: true, required: true, options: audienceOptions(), value: m.min_rank }] : await scopeFields()),
      { name: 'status', label: 'Status', type: 'select', required: true, options: [['draft', 'Draft (still being written)'], ['published', 'Published (visible to its audience)']], value: (m && m.status) || 'draft' }],
    onSubmit: async (v) => {
      const rec = m ? await q(sb.from('meetings').update(v).eq('id', m.id).select().single()) : await q(sb.from('meetings').insert(v).select().single());
      done(rec);
    } });
}

function actionForm(meeting, a, done) {
  formModal({ title: a ? 'Edit action item' : 'Add an action item',
    fields: [{ name: 'title', label: 'What needs to be done', required: true, value: a && a.title },
      { name: 'owner_id', label: 'Owner', type: 'select', nullable: true, options: peopleOptions('Nobody yet'), value: a ? a.owner_id : null },
      { name: 'due_on', label: 'Deadline', type: 'date', value: a && a.due_on },
      a ? { name: 'status', label: 'Status', type: 'select', required: true, options: [['open', 'Open'], ['done', 'Done']], value: a.status } : null],
    onSubmit: async (v) => { await q(a ? sb.from('meeting_actions').update(v).eq('id', a.id) : sb.from('meeting_actions').insert({ ...v, meeting_id: meeting.id })); done(); } });
}

async function meetingDetail(el, id) {
  const m = (await q(sb.from('meetings').select('*').eq('id', id)))[0];
  if (!m) return page(el, { title: 'Meeting not found', back: ['#/meetings', 'Meetings'] }, empty('This record does not exist, or you do not have access to it.'));
  const actions = await q(sb.from('meeting_actions').select('*').eq('meeting_id', id).order('created_at'));
  const redraw = () => meetingDetail(el, id);
  const mayEdit = canEditMeeting(m);
  const facts = [['When', fmtDateTime(m.held_at)], ['Where', safeUrl(m.location) ? extLink(m.location) : m.location], ['Type', kindLabel(MEETING_KINDS, m.kind)],
    ['Chair', m.chair_id && personName(m.chair_id)], ['Minutes by', m.recorder_id && personName(m.recorder_id)],
    ['Present', m.attendees.length ? `${names(m.attendees)} (${m.attendees.length})` : ''], ['Guests', m.guests], ['Apologies', m.apologies]].filter(([, v]) => v);
  const factList = () => h('dl', { class: 'facts' }, facts.flatMap(([k, v]) => [h('dt', null, k), h('dd', null, v)]));
  const actionTable = (withTools) => table([
    { label: 'Action', cell: (a) => h('span', { class: a.status === 'done' ? 'is-struck' : null }, a.title) },
    { label: 'Owner', cell: (a) => (a.owner_id ? personName(a.owner_id) : h('span', { class: 'muted' }, 'Nobody yet')) },
    { label: 'Deadline', cell: (a) => h('span', { class: 'tags' }, a.due_on ? fmtDate(a.due_on) : h('span', { class: 'muted' }, 'None'), dueBadge(a.due_on, a.status === 'done')) },
    { label: 'Status', cell: (a) => statusBadge(a.status) },
    withTools ? { label: '', cell: (a) => (mayEdit || a.owner_id === state.me.id ? h('div', { class: 'row-actions' },
      btn(a.status === 'done' ? 'Reopen' : 'Mark done', async () => { if (await attempt(() => q(sb.from('meeting_actions').update({ status: a.status === 'done' ? 'open' : 'done' }).eq('id', a.id)))) redraw(); }, a.status === 'done' ? 'ghost' : 'primary'),
      mayEdit ? btn('Edit', () => actionForm(m, a, redraw), 'ghost') : null,
      mayEdit ? btn('Remove', async () => { if (await attempt(() => q(sb.from('meeting_actions').delete().eq('id', a.id)))) redraw(); }, 'ghost') : null) : '') } : null].filter(Boolean), actions);
  const print = () => printSheet(m.title, factList(),
    m.agenda ? [h('h2', null, 'Agenda'), richText(m.agenda)] : null, m.minutes ? [h('h2', null, 'Minutes'), richText(m.minutes)] : null,
    m.decisions ? [h('h2', null, 'Decisions'), richText(m.decisions)] : null, actions.length ? [h('h2', null, 'Action items'), actionTable(false)] : null);
  page(el, { title: m.title, back: ['#/meetings', 'Meetings'],
    lead: h('span', { class: 'tags' }, statusBadge(m.status), scopeTags(m)),
    actions: [mayEdit && m.status === 'draft' ? btn('Publish minutes', async () => { if (await attempt(() => q(sb.from('meetings').update({ status: 'published' }).eq('id', id)), 'Minutes published.')) redraw(); }, 'primary', 'check') : null,
      mayEdit ? btn('Edit', () => meetingForm(m, redraw), 'default', 'pencil') : null,
      btn('Copy link', () => copyLink(`meetings/${id}`), 'default', 'copy'), btn('Print', print, 'default', 'print'),
      m.created_by === state.me.id || isAdmin() ? btn('Delete', () => confirmAction('Delete this meeting record?', 'The minutes and their action items are removed. This cannot be undone.', 'Delete', async () => { await q(sb.from('meetings').delete().eq('id', id)); go('meetings'); }), 'danger') : null] },
  m.status === 'draft' ? h('p', { class: 'notice' }, icon('lock', 16), ' This is a draft. Only you, the chair, the recorder and the leadership can see it until it is published.') : null,
  card(null, factList()),
  m.agenda ? section('Agenda', card(null, richText(m.agenda))) : null,
  section('Minutes', m.minutes ? card(null, richText(m.minutes)) : empty('The minutes have not been written yet.', mayEdit ? btn('Write the minutes', () => meetingForm(m, redraw), 'primary') : null)),
  m.decisions ? section('Decisions', card(null, richText(m.decisions))) : null,
  section(`Action items${actions.length ? ` (${actions.filter((a) => a.status === 'open').length} open)` : ''}`,
    actions.length ? actionTable(true) : empty('No action items were recorded.'),
    mayEdit ? h('p', null, btn('Add an action item', () => actionForm(m, null, redraw), 'default', 'plus')) : null),
  await commentThread('meeting', id));
}

export async function meetings(el, id, sub) {
  if (id) return meetingDetail(el, id);
  const tab = sub || 'all';
  const [rows, actions] = await Promise.all([
    q(sb.from('meetings').select('id,title,kind,held_at,location,status,chair_id,recorder_id,team_id,min_rank,created_by').order('held_at', { ascending: false })),
    q(sb.from('meeting_actions').select('*').order('due_on')),
  ]);
  const byId = new Map(rows.map((m) => [m.id, m]));
  const open = actions.filter((a) => a.status === 'open' && byId.has(a.meeting_id));
  const mine = open.filter((a) => a.owner_id === state.me.id);
  const start = () => meetingForm(null, (rec) => go(`meetings/${rec.id}`));
  const list = (items) => h('div', { class: 'list' }, items.map((m) => { const d = new Date(m.held_at); const n = open.filter((a) => a.meeting_id === m.id).length;
    return h('a', { class: 'list-item', href: `#/meetings/${m.id}` },
      h('div', { class: 'date-chip', 'aria-hidden': 'true' }, h('strong', null, d.getDate()), h('span', null, d.toLocaleString('en-GB', { month: 'short' }))),
      h('div', null, h('h3', null, m.title), meta(kindLabel(MEETING_KINDS, m.kind), fmtDateTime(m.held_at), m.chair_id ? `Chair: ${personName(m.chair_id)}` : null, n ? `${n} open action ${n === 1 ? 'item' : 'items'}` : null)),
      h('div', { class: 'tags' }, m.status === 'draft' ? statusBadge('draft') : null, scopeTags(m))); }));
  const actionList = (items) => table([
    { label: 'Action', cell: (a) => h('a', { href: `#/meetings/${a.meeting_id}` }, a.title) },
    { label: 'From', cell: (a) => byId.get(a.meeting_id).title },
    { label: 'Owner', cell: (a) => (a.owner_id ? personName(a.owner_id) : h('span', { class: 'muted' }, 'Nobody yet')) },
    { label: 'Deadline', cell: (a) => h('span', { class: 'tags' }, a.due_on ? fmtDate(a.due_on) : h('span', { class: 'muted' }, 'None'), dueBadge(a.due_on)) }], items);
  page(el, { title: 'Meetings & minutes', lead: 'Agendas, minutes and the action items that came out of each meeting.', actions: [btn('Record a meeting', start, 'primary', 'plus')] },
    tabs([['all', 'Meetings', rows.length], ['actions', 'Open action items', open.length], ['mine', 'Assigned to me', mine.length]], tab, (k) => go(`meetings//${k}`)),
    tab === 'actions' ? (open.length ? actionList(open) : empty('No action items are open.'))
      : tab === 'mine' ? (mine.length ? actionList(mine) : empty('Nothing is assigned to you.'))
        : rows.length ? list(rows) : empty('No meetings have been recorded yet.', btn('Record the first one', start, 'primary')));
}

// ---------------------------------------------------------------------------
// Shared documents
// ---------------------------------------------------------------------------
const DOC_KINDS = [['document', 'Document'], ['guide', 'Guide'], ['policy', 'Policy'], ['template', 'Template'], ['script', 'Script'], ['report', 'Report'], ['other', 'Other']];
const EDITORS = [['owners', 'Only the owners'], ['team', 'Everyone on its team'], ['audience', 'Everyone who can see it']];
const ownsDoc = (d) => d.created_by === state.me.id || d.owner_id === state.me.id || myRank() >= 60;
const canEditDoc = (d, teams) => ownsDoc(d) || (d.status !== 'draft' && ((d.editors === 'team' && d.team_id && teams.has(d.team_id) && myRank() >= d.min_rank) || d.editors === 'audience'));

async function documentForm(d, folders, done) {
  const owner = !d || ownsDoc(d);
  formModal({ title: d ? 'Edit document' : 'New document', wide: true, submit: d ? 'Save a new version' : 'Create document',
    intro: d ? 'Saving keeps the previous version in the history, so earlier text can always be brought back.' : (myRank() < 50 ? 'You can keep documents for your teams. Organisation-wide documents are added by Representatives and above.' : null),
    fields: [{ name: 'title', label: 'Title', required: true, value: d && d.title },
      { name: 'body', label: 'Text', type: 'textarea', rows: 16, value: d && d.body, hint: FORMAT_HINT },
      { name: 'link_url', label: 'Linked file', type: 'url', value: d && d.link_url, placeholder: 'https://', hint: 'Optional: a shared drive, slide deck or spreadsheet this page points to.' },
      { name: 'kind', label: 'Type', type: 'select', required: true, options: DOC_KINDS, value: (d && d.kind) || 'document' },
      { name: 'folder', label: 'Folder', value: d && d.folder, hint: folders.length ? `In use: ${folders.join(', ')}` : 'For example Events, Finance, Onboarding.' },
      ...(owner ? [
        { name: 'owner_id', label: 'Second owner', type: 'select', nullable: true, options: peopleOptions('None'), value: d ? d.owner_id : null },
        ...(d ? [{ name: 'min_rank', label: 'Who can see it', type: 'select', numeric: true, required: true, options: audienceOptions(), value: d.min_rank }] : await scopeFields()),
        { name: 'editors', label: 'Who can edit it', type: 'select', required: true, options: EDITORS, value: (d && d.editors) || 'owners', hint: 'The leadership can always edit.' },
        { name: 'status', label: 'Status', type: 'select', required: true, options: [['draft', 'Draft (only the owners and the leadership)'], ['published', 'Published'], ['archived', 'Archived']], value: (d && d.status) || 'draft' }] : [])],
    onSubmit: async (v) => { const rec = d ? await q(sb.from('documents').update(v).eq('id', d.id).select().single()) : await q(sb.from('documents').insert(v).select().single()); done(rec); } });
}

async function documentDetail(el, id) {
  const d = (await q(sb.from('documents').select('*').eq('id', id)))[0];
  if (!d) return page(el, { title: 'Document not found', back: ['#/documents', 'Documents'] }, empty('This document does not exist, or you do not have access to it.'));
  const [versions, mine, all] = await Promise.all([
    q(sb.from('document_versions').select('id,version,title,saved_by,saved_at').eq('document_id', id).order('version', { ascending: false })),
    q(sb.from('team_members').select('team_id').eq('profile_id', state.me.id)),
    q(sb.from('documents').select('folder')),
  ]);
  const redraw = () => documentDetail(el, id);
  const mayEdit = canEditDoc(d, new Set(mine.map((m) => m.team_id)));
  const folders = [...new Set(all.map((x) => x.folder).filter(Boolean))].sort();
  const history = () => modal(`History: ${d.title}`, versions.length ? table([
    { label: 'Version', cell: (v) => `v${v.version}` }, { label: 'Title', cell: (v) => v.title },
    { label: 'Saved', cell: (v) => `${fmtDateTime(v.saved_at)}${v.saved_by ? ` · ${personName(v.saved_by)}` : ''}` },
    { label: '', cell: (v) => h('div', { class: 'row-actions' },
      btn('View', async () => { const full = (await q(sb.from('document_versions').select('*').eq('id', v.id)))[0]; modal(`v${full.version}: ${full.title}`, richText(full.body || 'This version had no text.'), { wide: true }); }, 'ghost'),
      mayEdit ? btn('Restore', async () => { const full = (await q(sb.from('document_versions').select('*').eq('id', v.id)))[0];
        if (await attempt(() => q(sb.from('documents').update({ title: full.title, body: full.body }).eq('id', id)), `Version ${full.version} restored as the newest version.`)) { document.querySelector('dialog[open]').close(); redraw(); } }, 'ghost') : null) }], versions)
    : h('p', { class: 'muted' }, 'This is the first version.'), { wide: true });
  page(el, { title: d.title, back: ['#/documents', 'Documents'],
    lead: h('span', { class: 'tags' }, d.status !== 'published' ? statusBadge(d.status) : null, badge(kindLabel(DOC_KINDS, d.kind)), d.folder ? badge(d.folder, 'info') : null, scopeTags(d)),
    actions: [mayEdit ? btn('Edit', () => documentForm(d, folders, redraw), 'primary', 'pencil') : null,
      btn('Copy link', () => copyLink(`documents/${id}`), 'default', 'copy'),
      btn('Download', () => download(`${fileSlug(d.title)}.md`, `# ${d.title}\n\n${d.body}\n`, 'text/markdown;charset=utf-8'), 'default', 'download'),
      btn('Print', () => printSheet(d.title, h('p', { class: 'muted' }, `Version ${d.version} · ${fmtDate(d.updated_at)}`), richText(d.body)), 'default', 'print'),
      btn(`History (${versions.length})`, history, 'default', 'clock'),
      d.created_by === state.me.id || isAdmin() ? btn('Delete', () => confirmAction('Delete this document?', 'The document and its history are removed. This cannot be undone.', 'Delete', async () => { await q(sb.from('documents').delete().eq('id', id)); go('documents'); }), 'danger') : null] },
  meta(`Version ${d.version}`, `Updated ${ago(d.updated_at)}${d.updated_by ? ` by ${personName(d.updated_by)}` : ''}`, `Owner: ${personName(d.created_by)}${d.owner_id ? ` and ${personName(d.owner_id)}` : ''}`,
    `Can be edited by: ${kindLabel(EDITORS, d.editors).toLowerCase()}`),
  safeUrl(d.link_url) ? h('p', null, h('a', { class: 'btn', href: d.link_url, target: '_blank', rel: 'noopener noreferrer' }, icon('link', 16), 'Open the linked file')) : null,
  card({ class: 'card doc' }, d.body.trim() ? richText(d.body) : h('p', { class: 'muted' }, 'This document has no text yet.')),
  await commentThread('document', id));
}

export async function documents(el, id, sub) {
  if (id) return documentDetail(el, id);
  const rows = await q(sb.from('documents').select('id,title,kind,folder,status,version,owner_id,team_id,min_rank,created_by,updated_at,updated_by,link_url').order('updated_at', { ascending: false }));
  const folders = [...new Set(rows.map((d) => d.folder).filter(Boolean))].sort();
  const tab = sub ? decodeURIComponent(sub) : 'all';
  const start = () => documentForm(null, folders, (rec) => go(`documents/${rec.id}`));
  const search = h('input', { type: 'search', placeholder: 'Search documents', 'aria-label': 'Search documents', class: 'search' });
  const box = h('div');
  const draw = () => {
    const term = search.value.trim().toLowerCase();
    const shown = rows.filter((d) => (tab === 'all' ? d.status !== 'archived' : tab === 'archived' ? d.status === 'archived' : d.folder === tab && d.status !== 'archived')
      && (!term || `${d.title} ${d.folder} ${d.kind}`.toLowerCase().includes(term)));
    box.replaceChildren(shown.length ? h('div', { class: 'list' }, shown.map((d) => h('a', { class: 'list-item', href: `#/documents/${d.id}` },
      h('div', null, h('h3', null, icon(d.link_url ? 'link' : 'file', 15), d.title),
        meta(kindLabel(DOC_KINDS, d.kind), d.folder || null, `v${d.version}`, `updated ${ago(d.updated_at)}${d.updated_by ? ` by ${personName(d.updated_by)}` : ''}`)),
      h('div', { class: 'tags' }, d.status === 'draft' ? statusBadge('draft') : null, scopeTags(d)))))
      : empty(term ? 'No document matches your search.' : 'No documents here yet.', term ? null : btn('Write the first one', start, 'primary')));
  };
  search.addEventListener('input', draw);
  page(el, { title: 'Documents', lead: 'Guides, policies, templates and working papers, shared with the right people and kept with their history.', actions: [btn('New document', start, 'primary', 'plus')] },
    tabs([['all', 'All', rows.filter((d) => d.status !== 'archived').length], ...folders.map((f) => [f, f, rows.filter((d) => d.folder === f && d.status !== 'archived').length]),
      ...(rows.some((d) => d.status === 'archived') ? [['archived', 'Archived']] : [])], tab, (k) => go(`documents//${encodeURIComponent(k)}`)),
    rows.length > 6 ? h('p', null, search) : null, box);
  draw();
}
