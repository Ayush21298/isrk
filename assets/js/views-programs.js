---
# Jekyll stamps the build time on the imports below, so a browser never runs a mix of old and new files.
layout: null
sitemap: false
---
// ISRK portal — programs (running order, people, material) and the deadlines overview.
// Copyright (c) Ayush Patel. All rights reserved.
import {
  sb, q, state, h, page, section, card, btn, badge, statusBadge, empty, meta, tabs, table, richText, formModal, confirmAction, attempt,
  go, fmtDate, fmtDay, fmtTime, fmtDateTime, toLocalInput, isoDay, personName, person, myRank, isAdmin, options, peopleOptions, audienceOptions,
  scopeFields, scopeTags, peopleField, names, printSheet, copyLink, dueBadge, dueState, extLink, safeUrl, icon, avatar,
} from './core.js?v={{ site.time | date: "%s" }}';
import { commentThread } from './views-talk.js?v={{ site.time | date: "%s" }}';

const ITEM_KINDS = [['opening', 'Opening'], ['speech', 'Speech'], ['performance', 'Performance'], ['song', 'Song'], ['dance', 'Dance'], ['video', 'Video'], ['ceremony', 'Ceremony'],
  ['award', 'Award'], ['game', 'Game'], ['announcement', 'Announcement'], ['break', 'Break'], ['closing', 'Closing'], ['other', 'Other']];
const RES_KINDS = [['video', 'Video'], ['song', 'Song or music'], ['script', 'Script'], ['caption', 'Captions or subtitles'], ['slides', 'Slides'], ['image', 'Image or poster'],
  ['costume', 'Costume'], ['prop', 'Prop'], ['equipment', 'Equipment'], ['document', 'Document'], ['other', 'Other']];
const ITEM_STATUS = [['planned', 'Planned'], ['in_progress', 'In progress'], ['ready', 'Ready'], ['done', 'Done'], ['dropped', 'Dropped']];
const RES_STATUS = [['needed', 'Needed'], ['in_progress', 'In progress'], ['review', 'In review'], ['ready', 'Ready']];
const PROGRAM_STATUS = [['planning', 'Planning'], ['rehearsal', 'Rehearsal'], ['ready', 'Ready'], ['done', 'Done'], ['cancelled', 'Cancelled']];
const label = (list, key) => (list.find(([k]) => k === key) || [key, key])[1];
const canEdit = (p) => p.created_by === state.me.id || p.owner_id === state.me.id || myRank() >= 60;
const mins = (n) => (n >= 60 ? `${Math.floor(n / 60)} h${n % 60 ? ` ${n % 60} min` : ''}` : `${n} min`);
const itemPeople = (i) => [...new Set([i.owner_id, ...(i.assignees || [])].filter(Boolean))];

async function programForm(p, done) {
  const events = await q(sb.from('events').select('id,title,starts_at').order('starts_at', { ascending: false }).limit(40));
  formModal({ title: p ? 'Edit program' : 'New program',
    intro: p ? null : (myRank() < 50 ? 'You can plan programs for your teams. Organisation-wide programs are created by Representatives and above.' : 'A program is the running order of an event: what happens when, who is responsible, and what material is needed.'),
    fields: [{ name: 'title', label: 'Program', required: true, value: p && p.title, placeholder: 'For example: Diwali Night, stage program' },
      { name: 'description', label: 'About', type: 'textarea', rows: 3, value: p && p.description },
      { name: 'starts_at', label: 'Starts', type: 'datetime-local', value: p ? toLocalInput(p.starts_at) : '', hint: 'The times of the running order are worked out from this.' },
      { name: 'venue', label: 'Venue', value: p && p.venue },
      { name: 'event_id', label: 'Calendar event', type: 'select', nullable: true, options: options(events, (e) => `${e.title} (${fmtDate(e.starts_at)})`, 'Not linked'), value: p ? p.event_id : null },
      { name: 'owner_id', label: 'Program owner', type: 'select', nullable: true, options: peopleOptions('Not set'), value: p ? p.owner_id : state.me.id },
      { name: 'status', label: 'Status', type: 'select', required: true, options: PROGRAM_STATUS, value: (p && p.status) || 'planning' },
      ...(p ? [{ name: 'min_rank', label: 'Who can see it', type: 'select', numeric: true, required: true, options: audienceOptions(), value: p.min_rank }] : await scopeFields())],
    onSubmit: async (v) => { const rec = p ? await q(sb.from('programs').update(v).eq('id', p.id).select().single()) : await q(sb.from('programs').insert(v).select().single()); done(rec); } });
}

function itemForm(program, item, nextSort, done, limited) {
  formModal({ title: item ? 'Edit this part' : 'Add a part to the program', wide: !limited,
    fields: limited ? [
      { name: 'status', label: 'Status', type: 'select', required: true, options: ITEM_STATUS, value: item.status },
      { name: 'notes', label: 'Notes', type: 'textarea', rows: 3, value: item.notes }] : [
      { name: 'title', label: 'What happens', required: true, value: item && item.title, placeholder: 'For example: Welcome speech' },
      { name: 'kind', label: 'Type', type: 'select', required: true, options: ITEM_KINDS, value: (item && item.kind) || 'other' },
      { name: 'duration_min', label: 'Length (minutes)', type: 'number', min: 0, max: 600, required: true, value: item ? item.duration_min : 5 },
      { name: 'owner_id', label: 'Owner', type: 'select', nullable: true, options: peopleOptions('Nobody yet'), value: item ? item.owner_id : null, hint: 'The person answerable for this part.' },
      peopleField('assignees', 'Also assigned', item ? item.assignees : []),
      { name: 'performers', label: 'Performers or speakers', value: item && item.performers, hint: 'Names of people on stage, including guests who are not members.' },
      { name: 'cue', label: 'Stage and sound cue', value: item && item.cue, placeholder: 'For example: lights down, play track 3' },
      { name: 'due_on', label: 'Must be ready by', type: 'date', value: item && item.due_on },
      { name: 'status', label: 'Status', type: 'select', required: true, options: ITEM_STATUS, value: (item && item.status) || 'planned' },
      { name: 'notes', label: 'Notes', type: 'textarea', rows: 3, value: item && item.notes }],
    onSubmit: async (v) => { await q(item ? sb.from('program_items').update(v).eq('id', item.id) : sb.from('program_items').insert({ ...v, program_id: program.id, sort: nextSort })); done(); } });
}

function resourceForm(program, items, r, done, preset) {
  formModal({ title: r ? 'Edit material' : 'Add material or equipment',
    fields: [{ name: 'title', label: 'What is it', required: true, value: r && r.title, placeholder: 'For example: Opening video, final cut' },
      { name: 'kind', label: 'Type', type: 'select', required: true, options: RES_KINDS, value: (r && r.kind) || (preset && preset.kind) || 'other' },
      { name: 'item_id', label: 'Used in', type: 'select', nullable: true, options: options(items, (i) => i.title, 'The whole program'), value: r ? r.item_id : (preset && preset.item_id) || null },
      { name: 'url', label: 'Link to the file', type: 'url', value: r && r.url, placeholder: 'https://', hint: 'A shared drive, video or audio link. Leave empty until it exists.' },
      { name: 'owner_id', label: 'Who is preparing it', type: 'select', nullable: true, options: peopleOptions('Nobody yet'), value: r ? r.owner_id : state.me.id },
      { name: 'due_on', label: 'Deadline', type: 'date', value: r && r.due_on },
      { name: 'status', label: 'Status', type: 'select', required: true, options: RES_STATUS, value: (r && r.status) || 'needed' },
      { name: 'notes', label: 'Notes', type: 'textarea', rows: 3, value: r && r.notes, hint: 'Format, length, language of captions, where it plays from.' }],
    onSubmit: async (v) => { await q(r ? sb.from('program_resources').update(v).eq('id', r.id) : sb.from('program_resources').insert({ ...v, program_id: program.id })); done(); } });
}

// Works out the clock time of every part from the program's start and the lengths before it.
function schedule(program, items) {
  let at = 0;
  const base = program.starts_at ? new Date(program.starts_at).getTime() : null;
  const clock = (m) => (base === null ? `+${m} min` : fmtTime(new Date(base + m * 60000)));
  const rows = items.map((i) => { const dropped = i.status === 'dropped'; const row = { ...i, offset: at, from: dropped ? '' : clock(at), to: dropped ? '' : clock(at + i.duration_min) }; if (!dropped) at += i.duration_min; return row; });
  return { rows, total: at, end: clock(at), clock };
}

// The program chart: one bar per part, placed and sized by its time on stage.
function chart(plan) {
  const live = plan.rows.filter((r) => r.status !== 'dropped');
  if (!live.length || !plan.total) return null;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round((plan.total * t) / 5) * 5).filter((v, i, a) => a.indexOf(v) === i && v <= plan.total);
  const clockAt = plan.clock;
  return h('figure', { class: 'pchart', 'aria-label': 'Program chart: each bar shows when a part is on and how long it lasts' },
    h('div', { class: 'pchart-rows' }, live.map((r) => h('div', { class: 'pchart-row', title: `${r.title}: ${r.from} to ${r.to} (${mins(r.duration_min)})` },
      h('span', { class: 'pchart-label' }, h('span', { class: 'pchart-time' }, r.from), r.title),
      h('span', { class: 'pchart-track' }, h('span', { class: `pchart-bar${r.kind === 'break' ? ' is-break' : ''}${['ready', 'done'].includes(r.status) ? ' is-ready' : ''}`, style: `left:${(r.offset / plan.total) * 100}%;width:${Math.max(0.8, (r.duration_min / plan.total) * 100)}%` })),
      h('span', { class: 'pchart-value' }, mins(r.duration_min))))),
    h('div', { class: 'pchart-axis', 'aria-hidden': 'true' }, h('span', null, ''), h('span', { class: 'pchart-ticks' }, ticks.map((t) => h('span', { style: `left:${(t / plan.total) * 100}%` }, clockAt(t)))), h('span', null, '')),
    h('figcaption', null, h('span', null, `${live.length} parts · ${mins(plan.total)} in all · ends ${plan.end}`),
      h('span', { class: 'pchart-key' }, h('i', { class: 'pchart-bar is-ready' }), 'Ready', h('i', { class: 'pchart-bar' }), 'Still in preparation', h('i', { class: 'pchart-bar is-break' }), 'Break')));
}

async function programDetail(el, id, sub) {
  const p = (await q(sb.from('programs').select('*').eq('id', id)))[0];
  if (!p) return page(el, { title: 'Program not found', back: ['#/programs', 'Programs'] }, empty('This program does not exist, or you do not have access to it.'));
  const [items, resources] = await Promise.all([
    q(sb.from('program_items').select('*').eq('program_id', id).order('sort').order('created_at')),
    q(sb.from('program_resources').select('*').eq('program_id', id).order('due_on').order('created_at')),
  ]);
  const tab = sub || 'order';
  const redraw = () => programDetail(el, id, tab);
  const boss = canEdit(p);
  const plan = schedule(p, items);
  const mineItem = (i) => itemPeople(i).includes(state.me.id);
  const swap = async (a, b) => { if (await attempt(async () => { await q(sb.from('program_items').update({ sort: b.sort }).eq('id', a.id)); await q(sb.from('program_items').update({ sort: a.sort }).eq('id', b.id)); })) redraw(); };
  const renumber = async () => { for (const [n, i] of items.entries()) if (i.sort !== (n + 1) * 10) await q(sb.from('program_items').update({ sort: (n + 1) * 10 }).eq('id', i.id)); };
  const resFor = (itemId) => resources.filter((r) => r.item_id === itemId);
  const who = (i) => [i.owner_id ? h('strong', null, personName(i.owner_id)) : h('span', { class: 'muted' }, 'No owner'), (i.assignees || []).filter((a) => a !== i.owner_id).length ? `, ${names(i.assignees.filter((a) => a !== i.owner_id))}` : null];
  const orderTable = (tools) => table([
    { label: 'Time', cell: (i) => (i.status === 'dropped' ? '' : h('span', { class: 'nowrap' }, `${i.from} – ${i.to}`)) },
    { label: 'Part', cell: (i) => h('div', { class: i.status === 'dropped' ? 'is-struck' : null }, h('strong', null, i.title), h('small', { class: 'cell-sub' }, [label(ITEM_KINDS, i.kind), i.performers, i.cue ? `Cue: ${i.cue}` : null].filter(Boolean).join(' · ')),
      tools && resFor(i.id).length ? h('small', { class: 'cell-sub' }, `Material: ${resFor(i.id).map((r) => `${r.title} (${label(RES_STATUS, r.status).toLowerCase()})`).join(', ')}`) : null,
      i.notes ? h('small', { class: 'cell-sub' }, i.notes) : null) },
    { label: 'Length', num: true, cell: (i) => mins(i.duration_min) },
    { label: 'Owner and team', cell: who },
    { label: 'Ready by', cell: (i) => h('span', { class: 'tags' }, i.due_on ? fmtDate(i.due_on) : '', dueBadge(i.due_on, ['ready', 'done', 'dropped'].includes(i.status))) },
    { label: 'Status', cell: (i) => statusBadge(i.status) },
    tools ? { label: '', cell: (i) => { const n = items.findIndex((x) => x.id === i.id);
      return boss ? h('div', { class: 'row-actions' },
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': `Move ${i.title} up`, disabled: n === 0, onclick: async () => { await renumber(); swap({ ...i, sort: (n + 1) * 10 }, { ...items[n - 1], sort: n * 10 }); } }, icon('up', 16)),
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': `Move ${i.title} down`, disabled: n === items.length - 1, onclick: async () => { await renumber(); swap({ ...i, sort: (n + 1) * 10 }, { ...items[n + 1], sort: (n + 2) * 10 }); } }, icon('down', 16)),
        btn('Edit', () => itemForm(p, i, 0, redraw), 'ghost'),
        btn('Remove', () => confirmAction('Remove this part?', 'It is taken out of the running order. Material linked to it stays with the program.', 'Remove', async () => { await q(sb.from('program_items').delete().eq('id', i.id)); redraw(); }), 'ghost'))
        : mineItem(i) ? btn('Update', () => itemForm(p, i, 0, redraw, true), 'ghost') : ''; } } : null].filter(Boolean), plan.rows);
  const resTable = (list) => table([
    { label: 'Material', cell: (r) => h('div', null, safeUrl(r.url) ? extLink(r.url, r.title) : h('strong', null, r.title), h('small', { class: 'cell-sub' }, [label(RES_KINDS, r.kind), r.notes].filter(Boolean).join(' · ')), !safeUrl(r.url) && r.status !== 'needed' ? h('small', { class: 'cell-sub' }, 'No link added yet') : null) },
    { label: 'Used in', cell: (r) => (r.item_id && items.find((i) => i.id === r.item_id) ? items.find((i) => i.id === r.item_id).title : h('span', { class: 'muted' }, 'Whole program')) },
    { label: 'Prepared by', cell: (r) => (r.owner_id ? personName(r.owner_id) : h('span', { class: 'muted' }, 'Nobody yet')) },
    { label: 'Deadline', cell: (r) => h('span', { class: 'tags' }, r.due_on ? fmtDate(r.due_on) : h('span', { class: 'muted' }, 'None'), dueBadge(r.due_on, r.status === 'ready')) },
    { label: 'Status', cell: (r) => statusBadge(r.status) },
    { label: '', cell: (r) => (boss || r.owner_id === state.me.id || r.created_by === state.me.id ? h('div', { class: 'row-actions' },
      r.status !== 'ready' ? btn('Mark ready', async () => { if (await attempt(() => q(sb.from('program_resources').update({ status: 'ready' }).eq('id', r.id)))) redraw(); }, 'primary') : null,
      btn('Edit', () => resourceForm(p, items, r, redraw), 'ghost'),
      boss || r.created_by === state.me.id ? btn('Remove', async () => { if (await attempt(() => q(sb.from('program_resources').delete().eq('id', r.id)))) redraw(); }, 'ghost') : null) : '') }], list);
  const people = () => { const ids = [...new Set([...items.flatMap(itemPeople), ...resources.map((r) => r.owner_id).filter(Boolean)])].sort((a, b) => personName(a).localeCompare(personName(b)));
    return ids.length ? h('div', { class: 'grid grid-2' }, ids.map((pid) => card(null, h('div', { class: 'card-head' }, h('h3', null, avatar(personName(pid), person(pid)), ' ', personName(pid))),
      h('ul', { class: 'plain' }, plan.rows.filter((i) => itemPeople(i).includes(pid)).map((i) => h('li', null, h('span', { class: 'tags' }, `${i.from} ${i.title}`, i.owner_id === pid ? badge('Owner', 'info') : null, statusBadge(i.status), dueBadge(i.due_on, ['ready', 'done', 'dropped'].includes(i.status))))),
        resources.filter((r) => r.owner_id === pid).map((r) => h('li', null, h('span', { class: 'tags' }, `${label(RES_KINDS, r.kind)}: ${r.title}`, statusBadge(r.status), dueBadge(r.due_on, r.status === 'ready'))))))))
      : empty('Nobody has been assigned yet.'); };
  const ready = items.filter((i) => ['ready', 'done'].includes(i.status)).length; const live = items.filter((i) => i.status !== 'dropped').length;
  const resReady = resources.filter((r) => r.status === 'ready').length;
  page(el, { title: p.title, back: ['#/programs', 'Programs'],
    lead: h('span', { class: 'tags' }, statusBadge(p.status), scopeTags(p)),
    actions: [boss ? btn('Edit', () => programForm(p, redraw), 'default', 'pencil') : null,
      btn('Copy link', () => copyLink(`programs/${id}`), 'default', 'copy'),
      btn('Print running order', () => printSheet(p.title, h('p', null, [p.starts_at ? fmtDateTime(p.starts_at) : null, p.venue, `${mins(plan.total)} in all`].filter(Boolean).join(' · ')), orderTable(false),
        resources.length ? [h('h2', null, 'Material and equipment'), table([{ label: 'Material', cell: (r) => r.title }, { label: 'Type', cell: (r) => label(RES_KINDS, r.kind) }, { label: 'Prepared by', cell: (r) => (r.owner_id ? personName(r.owner_id) : '') }, { label: 'Status', cell: (r) => label(RES_STATUS, r.status) }], resources)] : null), 'default', 'print'),
      p.created_by === state.me.id || isAdmin() ? btn('Delete', () => confirmAction('Delete this program?', 'The running order and its material list are removed. This cannot be undone.', 'Delete', async () => { await q(sb.from('programs').delete().eq('id', id)); go('programs'); }), 'danger') : null] },
  p.description ? richText(p.description) : null,
  meta(p.starts_at ? fmtDateTime(p.starts_at) : 'Start time not set', p.venue, p.owner_id ? `Owner: ${personName(p.owner_id)}` : null, p.event_id ? h('a', { href: `#/calendar/${p.event_id}` }, 'Open the calendar event') : null),
  h('div', { class: 'tiles' },
    h('div', { class: 'tile' }, h('span', { class: 'tile-label' }, 'Running time'), h('strong', { class: 'tile-value' }, mins(plan.total)), h('span', { class: 'tile-note' }, p.starts_at ? `${fmtTime(p.starts_at)} to ${plan.end}` : 'Set a start time to see clock times')),
    h('div', { class: 'tile' }, h('span', { class: 'tile-label' }, 'Parts ready'), h('strong', { class: 'tile-value' }, `${ready} of ${live}`), h('span', { class: 'tile-note' }, live - ready ? `${live - ready} still in preparation` : 'Everything is ready')),
    h('div', { class: 'tile' }, h('span', { class: 'tile-label' }, 'Material ready'), h('strong', { class: 'tile-value' }, `${resReady} of ${resources.length}`), h('span', { class: 'tile-note' }, resources.some((r) => dueState(r.due_on, r.status === 'ready') === 'late') ? 'Some material is overdue' : 'Videos, songs, scripts, captions')),
    h('div', { class: 'tile' }, h('span', { class: 'tile-label' }, 'People involved'), h('strong', { class: 'tile-value' }, new Set([...items.flatMap(itemPeople), ...resources.map((r) => r.owner_id).filter(Boolean)]).size), h('span', { class: 'tile-note' }, 'Owners and assignees'))),
  tabs([['order', 'Running order', items.length], ['resources', 'Material', resources.length], ['people', 'Who does what']], tab, (k) => go(`programs/${id}/${k}`)),
  tab === 'resources' ? [resources.length ? resTable(resources) : empty('No material has been listed yet.'), h('p', null, btn('Add material or equipment', () => resourceForm(p, items, null, redraw), 'primary', 'plus'))]
    : tab === 'people' ? people()
      : [items.length ? [section('Program chart', card(null, chart(plan) || h('p', { class: 'muted' }, 'Give the parts a length to see the chart.'))), section('Running order', orderTable(true))] : empty('The running order is empty.'),
        boss ? h('p', null, btn('Add a part', () => itemForm(p, null, (items.length + 1) * 10, redraw), 'primary', 'plus')) : null],
  await commentThread('program', id));
}

export async function programs(el, id, sub) {
  if (id) return programDetail(el, id, sub);
  const [rows, items, resources] = await Promise.all([
    q(sb.from('programs').select('*').order('starts_at', { ascending: false, nullsFirst: true })),
    q(sb.from('program_items').select('program_id,status,duration_min')),
    q(sb.from('program_resources').select('program_id,status')),
  ]);
  const start = () => programForm(null, (rec) => go(`programs/${rec.id}`));
  const group = (title, list) => (list.length ? section(title, h('div', { class: 'grid grid-2' }, list.map((p) => {
    const its = items.filter((i) => i.program_id === p.id && i.status !== 'dropped'); const res = resources.filter((r) => r.program_id === p.id);
    const done = its.filter((i) => ['ready', 'done'].includes(i.status)).length + res.filter((r) => r.status === 'ready').length; const all = its.length + res.length;
    const pct = all ? Math.round((done / all) * 100) : 0;
    return card(null, h('div', { class: 'card-head' }, h('h3', null, h('a', { href: `#/programs/${p.id}` }, p.title)), h('div', { class: 'tags' }, statusBadge(p.status), scopeTags(p))),
      meta(p.starts_at ? fmtDateTime(p.starts_at) : 'Date not set', p.venue, p.owner_id ? `Owner: ${personName(p.owner_id)}` : null),
      h('div', { class: 'progress', role: 'img', 'aria-label': `${pct}% ready` }, h('span', { style: `width:${pct}%` })),
      h('div', { class: 'card-foot' }, h('span', { class: 'muted' }, `${its.length} parts · ${mins(its.reduce((s, i) => s + i.duration_min, 0))} · ${res.length} material · ${pct}% ready`), h('a', { class: 'btn', href: `#/programs/${p.id}` }, 'Open')));
  }))) : null);
  const active = rows.filter((p) => !['done', 'cancelled'].includes(p.status));
  page(el, { title: 'Programs', lead: 'The running order of each event: what happens when, who is responsible, and the videos, songs, scripts and captions it needs.', actions: [btn('New program', start, 'primary', 'plus')] },
    rows.length ? [group('In preparation', active), group('Finished', rows.filter((p) => !active.includes(p)))] : empty('No program has been planned yet.', btn('Plan the first one', start, 'primary')));
}

// ---------------------------------------------------------------------------
// Deadlines: everything with a date, from every part of the portal
// ---------------------------------------------------------------------------
export async function loadDeadlines() {
  const me = state.me.id;
  const now = new Date().toISOString();
  const safe = (request) => request.then(({ data }) => data || [], () => []);
  const [goals, actions, meetingRows, formRows, answered, progs, items, resources, votes, events] = await Promise.all([
    safe(sb.from('milestones').select('id,title,due_on,status,owner_id').neq('status', 'done').not('due_on', 'is', null)),
    safe(sb.from('meeting_actions').select('id,title,due_on,status,owner_id,meeting_id').eq('status', 'open')),
    safe(sb.from('meetings').select('id,title')),
    safe(sb.from('forms').select('id,title,closes_at,status,created_by').eq('status', 'open').not('closes_at', 'is', null)),
    safe(sb.from('form_respondents').select('form_id').eq('profile_id', me)),
    safe(sb.from('programs').select('id,title,starts_at,status,owner_id')),
    safe(sb.from('program_items').select('id,title,due_on,status,owner_id,assignees,program_id').not('due_on', 'is', null)),
    safe(sb.from('program_resources').select('id,title,kind,due_on,status,owner_id,program_id').not('due_on', 'is', null)),
    safe(sb.from('decisions').select('id,title,closes_at').eq('status', 'open').eq('kind', 'vote').not('closes_at', 'is', null)),
    safe(sb.from('events').select('id,title,starts_at').eq('status', 'scheduled').gte('starts_at', now)),
  ]);
  const meetingTitle = new Map(meetingRows.map((m) => [m.id, m.title]));
  const prog = new Map(progs.map((p) => [p.id, p]));
  const done = new Set(answered.map((a) => a.form_id));
  const liveProgram = (id) => prog.has(id) && !['done', 'cancelled'].includes(prog.get(id).status);
  return [
    ...goals.map((g) => ({ kind: 'Milestone', title: g.title, due: g.due_on, href: '#/milestones', owners: [g.owner_id], where: '' })),
    ...actions.filter((a) => meetingTitle.has(a.meeting_id)).map((a) => ({ kind: 'Action item', title: a.title, due: a.due_on, href: `#/meetings/${a.meeting_id}`, owners: [a.owner_id], where: meetingTitle.get(a.meeting_id) })),
    ...formRows.filter((f) => f.closes_at > now).map((f) => ({ kind: 'Form closes', title: f.title, due: f.closes_at, href: `#/forms/${f.id}`, owners: done.has(f.id) ? [] : [me], where: done.has(f.id) ? 'You have answered' : 'Waiting for your answer' })),
    ...items.filter((i) => !['ready', 'done', 'dropped'].includes(i.status) && liveProgram(i.program_id)).map((i) => ({ kind: 'Program part', title: i.title, due: i.due_on, href: `#/programs/${i.program_id}`, owners: [i.owner_id, ...(i.assignees || [])], where: prog.get(i.program_id).title })),
    ...resources.filter((r) => r.status !== 'ready' && liveProgram(r.program_id)).map((r) => ({ kind: 'Material', title: r.title, due: r.due_on, href: `#/programs/${r.program_id}/resources`, owners: [r.owner_id], where: prog.get(r.program_id).title })),
    ...progs.filter((p) => p.starts_at && p.starts_at > now && liveProgram(p.id)).map((p) => ({ kind: 'Program', title: p.title, due: p.starts_at, href: `#/programs/${p.id}`, owners: [p.owner_id], where: '' })),
    ...votes.filter((v) => v.closes_at > now).map((v) => ({ kind: 'Vote closes', title: v.title, due: v.closes_at, href: `#/decisions/${v.id}`, owners: [], where: '' })),
    ...events.map((e) => ({ kind: 'Event', title: e.title, due: e.starts_at, href: `#/calendar/${e.id}`, owners: [], where: '' })),
  ].map((d) => ({ ...d, owners: d.owners.filter(Boolean), day: d.due.length === 10 ? d.due : isoDay(new Date(d.due)), mine: d.owners.includes(me) }))
    .sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.title.localeCompare(b.title)));
}
export function deadlineRow(d) {
  const date = new Date(`${d.day}T00:00:00`);
  return h('a', { class: 'list-item', href: d.href },
    h('div', { class: 'date-chip', 'aria-hidden': 'true' }, h('strong', null, date.getDate()), h('span', null, date.toLocaleString('en-GB', { month: 'short' }))),
    h('div', null, h('h3', null, d.title), meta(d.kind, d.where, d.due.length > 10 ? fmtDateTime(d.due) : fmtDay(d.due),
      d.owners.length && !(d.kind === 'Form closes') ? names(d.owners.slice(0, 3)) + (d.owners.length > 3 ? ` +${d.owners.length - 3}` : '') : null)),
    h('div', { class: 'tags' }, d.mine ? badge('Yours', 'info') : null, dueBadge(d.day)));
}
export async function deadlines(el, id, sub) {
  const tab = sub || 'mine';
  const all = await loadDeadlines();
  const mine = all.filter((d) => d.mine);
  const rows = tab === 'all' ? all : mine;
  const today = isoDay(new Date()); const week = isoDay(new Date(Date.now() + 7 * 86400000)); const month = isoDay(new Date(Date.now() + 30 * 86400000));
  const group = (title, list) => (list.length ? section(`${title} (${list.length})`, h('div', { class: 'list' }, list.map(deadlineRow))) : null);
  page(el, { title: 'Deadlines', lead: 'Everything with a date: milestones, action items from meetings, forms to answer, program parts and material, votes and events.' },
    tabs([['mine', 'Mine', mine.length], ['all', 'Everyone', all.length]], tab, (k) => go(`deadlines//${k}`)),
    rows.length ? [group('Overdue', rows.filter((d) => d.day < today)), group('Today', rows.filter((d) => d.day === today)), group('Next 7 days', rows.filter((d) => d.day > today && d.day <= week)),
      group('Next 30 days', rows.filter((d) => d.day > week && d.day <= month)), group('Later', rows.filter((d) => d.day > month))]
      : empty(tab === 'mine' ? 'Nothing is waiting on you. Look under Everyone for the whole organisation.' : 'Nothing has a deadline at the moment.'));
}
