---
# Jekyll stamps the build time on the imports below, so a browser never runs a mix of old and new files.
layout: null
sitemap: false
---
// ISRK portal — notices, MoUs, calendar and events, milestones, finance, social media, groups.
// Copyright (c) Ayush Patel. All rights reserved.
import { sb, q, rpc, state, h, page, section, card, btn, badge, statusBadge, empty, meta, paragraphs, tabs, table, formModal, confirmAction, attempt, go, ago, fmtDate, fmtDay, fmtTime, fmtDateTime, fmtMoney, isoDay, toLocalInput, personName, team, org, myRank, isAdmin, options, peopleOptions, audienceOptions, audienceLabel, myTeams, submitForApproval, workflowByKey, lineSummary, extLink, safeUrl, icon, readOnly } from './core.js?v={{ site.time | date: "%s" }}';
import { commentThread } from './views-talk.js?v={{ site.time | date: "%s" }}';
import { loadDeadlines } from './views-programs.js?v={{ site.time | date: "%s" }}';

const memberships = () => q(sb.from('team_members').select('team_id,profile_id').eq('profile_id', state.me.id));
const editable = (r) => ['draft', 'rejected'].includes(r.status) && (r.created_by === state.me.id || isAdmin());
const AUDIENCE = [['members', 'Members only'], ['public', 'Public (also shown to visitors)']];
const submitNow = (kind) => ({ name: '_submit', label: 'Send for approval now', type: 'checkbox', value: true,
  hint: ` Approval line: ${lineSummary((workflowByKey(kind) || {}).steps)}` });

// Saves a record and, if asked, sends it along its approval line.
async function saveRecord(table_, kind, values, existing, titleOf) {
  const { _submit, ...row } = values;
  const rec = existing
    ? (await q(sb.from(table_).update(row).eq('id', existing.id).select()))[0]
    : await q(sb.from(table_).insert(row).select().single());
  if (_submit) await submitForApproval(kind, rec.id, titleOf(rec));
  return rec;
}
// Buttons shared by every record that needs approval.
function recordActions(table_, kind, rec, title, redraw, edit) {
  return [
    editable(rec) ? btn('Send for approval', async () => { if (await attempt(() => submitForApproval(kind, rec.id, title), 'Sent for approval.')) redraw(); }, 'primary', 'stamp') : null,
    editable(rec) ? btn('Edit', () => edit(rec), 'default', 'pencil') : null,
    rec.request_id ? h('a', { class: 'btn', href: `#/approvals/${rec.request_id}` }, 'View approval') : null,
    editable(rec) || isAdmin() ? btn('Delete', () => confirmAction('Delete this?', 'This cannot be undone.', 'Delete',
      async () => { await q(sb.from(table_).delete().eq('id', rec.id)); redraw(); }), 'danger') : null,
  ];
}

// ---------------------------------------------------------------------------
// Notices and posts
// ---------------------------------------------------------------------------
export async function notices(el, id, sub) {
  const rows = await q(sb.from('posts').select('*').order('created_at', { ascending: false }));
  const redraw = () => notices(el, null, sub === 'new' ? null : sub);
  const edit = (p) => formModal({ title: p ? 'Edit post' : 'Write a post', wide: true,
    fields: [{ name: 'title', label: 'Headline', required: true, value: p && p.title },
      { name: 'body', label: 'Text', type: 'textarea', rows: 9, value: p && p.body, required: true },
      { name: 'audience', label: 'Who is it for', type: 'select', required: true, options: AUDIENCE, value: (p && p.audience) || 'members' },
      submitNow('post')],
    onSubmit: async (v) => { await saveRecord('posts', 'post', v, p, (r) => r.title); go('notices//drafts'); if (sub === 'drafts') redraw(); } });
  if (sub === 'new') { history.replaceState(null, '', '#/notices'); edit(); sub = null; }
  const tab = sub || 'published';
  const published = rows.filter((p) => p.status === 'published');
  const mine = rows.filter((p) => p.status !== 'published' && (p.created_by === state.me.id || myRank() >= 60));
  const shown = tab === 'published' ? published : mine;
  page(el, { title: 'Notices', lead: 'Announcements and articles. Each post is published once it clears its approval line.',
    actions: [btn('Write a post', () => edit(), 'primary', 'plus')] },
  tabs([['published', 'Published'], ['drafts', myRank() >= 60 ? 'Drafts and in review' : 'My drafts', mine.length]], tab, (k) => go(`notices//${k}`)),
  shown.length ? h('div', { class: 'stack' }, shown.map((p) => card({ class: 'card prose' },
    h('div', { class: 'card-head' }, h('h2', null, p.title), h('div', { class: 'tags' }, badge(p.audience === 'public' ? 'Public' : 'Members', p.audience === 'public' ? 'info' : 'muted'), p.status === 'published' ? null : statusBadge(p.status))),
    meta(personName(p.created_by), p.published_at ? `Published ${fmtDate(p.published_at)}` : `Saved ${ago(p.created_at)}`),
    paragraphs(p.body),
    h('div', { class: 'card-actions' }, recordActions('posts', 'post', p, p.title, redraw, edit)))))
    : empty(tab === 'published' ? 'Nothing has been published yet.' : 'No drafts.', btn('Write a post', () => edit(), 'primary')));
}

// ---------------------------------------------------------------------------
// MoUs
// ---------------------------------------------------------------------------
export async function mous(el, id, sub) {
  const rows = await q(sb.from('mous').select('*').order('created_at', { ascending: false }));
  const redraw = () => mous(el);
  const edit = (m) => formModal({ title: m ? 'Edit MoU' : 'Record an MoU', wide: true,
    fields: [{ name: 'title', label: 'Title', required: true, value: m && m.title },
      { name: 'partner', label: 'Partner', required: true, value: m && m.partner },
      { name: 'organisation_id', label: 'Partner in the directory', type: 'select', nullable: true, options: options(state.orgs, (o) => o.name, 'Not listed'), value: m && m.organisation_id },
      { name: 'summary', label: 'What both sides agree to', type: 'textarea', value: m && m.summary },
      { name: 'document_url', label: 'Link to the document', type: 'url', value: m && m.document_url, placeholder: 'https://' },
      { name: 'starts_on', label: 'Starts', type: 'date', value: m && m.starts_on }, { name: 'ends_on', label: 'Ends', type: 'date', value: m && m.ends_on },
      submitNow('mou')],
    onSubmit: async (v) => { await saveRecord('mous', 'mou', v, m, (r) => r.title); redraw(); } });
  if (sub === 'new') { history.replaceState(null, '', '#/mous'); if (myRank() >= 50) edit(); }
  const soon = (m) => m.status === 'active' && m.ends_on && (new Date(m.ends_on) - Date.now()) / 86400000 < 60;
  page(el, { title: 'MoUs', lead: 'Memoranda of Understanding with partners. An MoU becomes active once it clears its approval line.',
    actions: [myRank() >= 50 ? btn('Record an MoU', () => edit(), 'primary', 'plus') : null] },
  rows.length ? h('div', { class: 'grid grid-2' }, rows.map((m) => card(null,
    h('div', { class: 'card-head' }, h('h3', null, m.title), h('div', { class: 'tags' }, statusBadge(m.status), soon(m) ? badge('Renewal due', 'warn') : null)),
    meta(m.partner, m.starts_on || m.ends_on ? `${fmtDate(m.starts_on) || '…'} to ${fmtDate(m.ends_on) || 'open-ended'}` : null),
    m.summary ? h('p', null, m.summary) : null,
    safeUrl(m.document_url) ? h('p', null, extLink(m.document_url, 'Open document')) : null,
    h('div', { class: 'card-actions' }, recordActions('mous', 'mou', m, m.title, redraw, edit)))))
    : empty(myRank() >= 50 ? 'No MoUs recorded yet.' : 'No active MoUs yet. Representatives and above can record one.'));
}

// ---------------------------------------------------------------------------
// Calendar and events
// ---------------------------------------------------------------------------
async function eventForm(ev, done) {
  const mine = myTeams(await memberships());
  formModal({ title: ev ? 'Edit event' : 'Plan an event', wide: true,
    fields: [{ name: 'title', label: 'Event', required: true, value: ev && ev.title },
      { name: 'description', label: 'About', type: 'textarea', value: ev && ev.description },
      { name: 'starts_at', label: 'Starts', type: 'datetime-local', required: true, value: toLocalInput(ev && ev.starts_at) },
      { name: 'ends_at', label: 'Ends', type: 'datetime-local', value: toLocalInput(ev && ev.ends_at) },
      { name: 'location', label: 'Place', value: ev && ev.location },
      { name: 'online_url', label: 'Online link', type: 'url', value: ev && ev.online_url, placeholder: 'https://' },
      { name: 'team_id', label: 'Organising team', type: 'select', nullable: true, options: options(mine, (t) => t.name, 'None'), value: ev && ev.team_id },
      { name: 'audience', label: 'Who is it for', type: 'select', required: true, options: AUDIENCE, value: (ev && ev.audience) || 'members' },
      { name: 'capacity', label: 'Places', type: 'number', min: 1, value: ev && ev.capacity },
      !ev || editable(ev) ? submitNow('event') : null],
    onSubmit: async (v) => { const rec = await saveRecord('events', 'event', v, ev, (r) => r.title); done(rec); } });
}

export async function calendar(el, id, sub) {
  if (id) return eventDetail(el, id);
  if (sub === 'new') { history.replaceState(null, '', '#/calendar'); eventForm(null, (rec) => go(`calendar/${rec.id}`)); sub = null; }
  const [dated, held, events, milestones, votes] = await Promise.all([
    loadDeadlines().catch(() => []),
    sb.from('meetings').select('id,title,held_at').then(({ data }) => data || [], () => []),
    q(sb.from('events').select('*').order('starts_at')),
    q(sb.from('milestones').select('id,title,due_on,status').not('due_on', 'is', null)),
    q(sb.from('decisions').select('id,title,closes_at,status').eq('status', 'open').not('closes_at', 'is', null)),
  ]);
  const today = new Date();
  const [y, m] = /^\d{4}-\d{2}$/.test(sub || '') ? sub.split('-').map(Number) : [today.getFullYear(), today.getMonth() + 1];
  const first = new Date(y, m - 1, 1);
  const shift = (n) => { const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
  const byDay = new Map();
  const put = (day, item) => byDay.set(day, [...(byDay.get(day) || []), item]);
  events.filter((e) => e.status !== 'rejected').forEach((e) => put(isoDay(new Date(e.starts_at)), { kind: 'event', href: `#/calendar/${e.id}`, label: e.title, time: fmtTime(e.starts_at), status: e.status }));
  milestones.forEach((s) => put(s.due_on, { kind: 'milestone', href: '#/milestones', label: s.title, status: s.status }));
  votes.forEach((v) => put(isoDay(new Date(v.closes_at)), { kind: 'vote', href: `#/decisions/${v.id}`, label: `Vote closes: ${v.title}` }));
  held.forEach((g) => put(isoDay(new Date(g.held_at)), { kind: 'meeting', href: `#/meetings/${g.id}`, label: g.title, time: fmtTime(g.held_at) }));
  dated.filter((d) => ['Action item', 'Form closes', 'Program part', 'Material', 'Program'].includes(d.kind))
    .forEach((d) => put(d.day, { kind: d.kind === 'Program' ? 'program' : 'deadline', href: d.href, label: d.kind === 'Program' ? d.title : `${d.kind}: ${d.title}`, time: d.kind === 'Program' ? fmtTime(d.due) : null }));
  const start = new Date(first); start.setDate(1 - ((first.getDay() + 6) % 7));
  const cells = Array.from({ length: 42 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d; });
  const weeks = cells.slice(35).some((d) => d.getMonth() === m - 1) ? 6 : 5;
  const grid = h('div', { class: 'cal' },
    ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => h('div', { class: 'cal-dow', 'aria-hidden': 'true' }, d)),
    cells.slice(0, weeks * 7).map((d) => {
      const items = byDay.get(isoDay(d)) || [];
      return h('div', { class: `cal-day${d.getMonth() !== m - 1 ? ' is-out' : ''}${isoDay(d) === isoDay(today) ? ' is-today' : ''}` },
        h('span', { class: 'cal-num', title: fmtDay(d) }, d.getDate()),
        items.map((it) => h('a', { class: `cal-item cal-${it.kind}${it.status === 'cancelled' ? ' is-cancelled' : ''}${['draft', 'in_review'].includes(it.status) ? ' is-tentative' : ''}`, href: it.href, title: it.label },
          it.time ? h('span', { class: 'cal-time' }, it.time) : null, it.label)));
    }));
  const upcoming = events.filter((e) => e.status === 'scheduled' && new Date(e.ends_at || e.starts_at) >= today);
  const pending = events.filter((e) => ['draft', 'in_review', 'rejected'].includes(e.status));
  const past = events.filter((e) => ['completed', 'cancelled'].includes(e.status) || (e.status === 'scheduled' && new Date(e.ends_at || e.starts_at) < today)).reverse();
  const list = (rows) => h('div', { class: 'list' }, rows.map((e) => h('a', { class: 'list-item', href: `#/calendar/${e.id}` },
    h('div', { class: 'date-chip' }, h('strong', null, new Date(e.starts_at).getDate()), h('span', null, new Intl.DateTimeFormat('en-GB', { month: 'short' }).format(new Date(e.starts_at)))),
    h('div', null, h('h3', null, e.title), meta(fmtDateTime(e.starts_at), e.location, e.team_id && team(e.team_id) ? team(e.team_id).name : null)),
    h('div', { class: 'tags' }, e.audience === 'public' ? badge('Public', 'info') : null, e.status === 'scheduled' ? null : statusBadge(e.status)))));
  page(el, { title: 'Calendar', lead: 'Events, meetings, programs, milestone dates, closing votes and every other deadline in one place.', actions: [btn('Plan an event', () => eventForm(null, (rec) => go(`calendar/${rec.id}`)), 'primary', 'plus')] },
    h('div', { class: 'cal-bar' },
      h('a', { class: 'icon-btn', href: `#/calendar//${shift(-1)}`, 'aria-label': 'Previous month' }, icon('left')),
      h('h2', null, new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' }).format(first)),
      h('a', { class: 'icon-btn', href: `#/calendar//${shift(1)}`, 'aria-label': 'Next month' }, icon('right')),
      h('a', { class: 'btn btn-ghost', href: '#/calendar' }, 'Today'),
      h('ul', { class: 'legend' }, h('li', { class: 'cal-event' }, 'Event'), h('li', { class: 'cal-milestone' }, 'Milestone'), h('li', { class: 'cal-vote' }, 'Vote closes'), h('li', { class: 'cal-meeting' }, 'Meeting'), h('li', { class: 'cal-program' }, 'Program'), h('li', { class: 'cal-deadline' }, 'Deadline'))),
    grid,
    section('Coming up', upcoming.length ? list(upcoming) : empty('No events are scheduled.')),
    pending.length ? section('Drafts and waiting for approval', list(pending)) : null,
    past.length ? section('Past events', list(past.slice(0, 8))) : null);
}

async function eventDetail(el, id) {
  const e = (await q(sb.from('events').select('*').eq('id', id)))[0];
  if (!e) return page(el, { title: 'Event not found', back: ['#/calendar', 'Calendar'] }, empty('It may have been removed, or it is not shared with you.'));
  const rsvps = e.status === 'draft' ? [] : await q(sb.from('event_rsvps').select('*').eq('event_id', id));
  const redraw = () => eventDetail(el, id);
  const mine = rsvps.find((r) => r.profile_id === state.me.id);
  const count = (resp) => rsvps.filter((r) => r.response === resp).length;
  const respond = (response) => async () => {
    const ok = await attempt(() => q(mine ? sb.from('event_rsvps').update({ response }).eq('event_id', id).eq('profile_id', state.me.id)
      : sb.from('event_rsvps').insert({ event_id: id, response })), 'Your reply is saved.');
    if (ok) redraw();
  };
  const setStatus = (status, done) => async () => { if (await attempt(() => rpc('set_event_status', { p_event: id, p_status: status }), done)) redraw(); };
  const live = ['scheduled', 'cancelled', 'completed'].includes(e.status);
  page(el, { title: e.title, back: ['#/calendar', 'Calendar'], actions: [
    ...recordActions('events', 'event', e, e.title, async () => { const still = await q(sb.from('events').select('id').eq('id', id)); still.length ? redraw() : go('calendar'); }, (ev) => eventForm(ev, redraw)),
    live && myRank() >= 60 && e.status === 'scheduled' ? btn('Edit details', () => eventForm(e, redraw), 'default', 'pencil') : null,
    myRank() >= 60 && e.status === 'scheduled' ? btn('Mark completed', setStatus('completed', 'Event marked completed.')) : null,
    myRank() >= 60 && e.status === 'scheduled' ? btn('Cancel event', setStatus('cancelled', 'Event cancelled.'), 'danger') : null,
    myRank() >= 60 && e.status === 'cancelled' ? btn('Reinstate', setStatus('scheduled', 'Event reinstated.')) : null,
  ] },
  h('div', { class: 'tags' }, statusBadge(e.status), badge(e.audience === 'public' ? 'Public' : 'Members', e.audience === 'public' ? 'info' : 'muted'),
    e.team_id && team(e.team_id) ? badge(team(e.team_id).name, 'info') : null),
  card(null, h('dl', { class: 'facts' },
    h('dt', null, 'When'), h('dd', null, fmtDateTime(e.starts_at), e.ends_at ? ` to ${isoDay(new Date(e.ends_at)) === isoDay(new Date(e.starts_at)) ? fmtTime(e.ends_at) : fmtDateTime(e.ends_at)}` : ''),
    e.location ? [h('dt', null, 'Where'), h('dd', null, e.location)] : null,
    safeUrl(e.online_url) ? [h('dt', null, 'Online'), h('dd', null, extLink(e.online_url, 'Join link'))] : null,
    e.capacity ? [h('dt', null, 'Places'), h('dd', null, `${count('going')} of ${e.capacity} taken`)] : null,
    h('dt', null, 'Organiser'), h('dd', null, personName(e.created_by))),
  e.description ? paragraphs(e.description) : null),
  e.status === 'scheduled' ? section(readOnly() ? 'Who is coming' : 'Will you come?',
    readOnly() ? h('p', { class: 'muted' }, `Going ${count('going')} · Maybe ${count('maybe')} · Can’t come ${count('declined')}`) : h('div', { class: 'rsvp' }, [['going', 'Going'], ['maybe', 'Maybe'], ['declined', 'Can\'t come']].map(([key, label]) =>
      h('button', { type: 'button', class: `btn${mine && mine.response === key ? ' btn-primary' : ''}`, 'aria-pressed': String(Boolean(mine && mine.response === key)), onclick: respond(key) }, label, h('span', { class: 'count' }, count(key))))),
    count('going') ? h('p', { class: 'muted' }, 'Going: ', rsvps.filter((r) => r.response === 'going').map((r) => personName(r.profile_id)).join(', ')) : null) : null,
  live ? await commentThread('event', id) : null);
}

// ---------------------------------------------------------------------------
// Milestones
// ---------------------------------------------------------------------------
export async function milestones(el) {
  const rows = await q(sb.from('milestones').select('*').order('due_on', { nullsFirst: false }));
  const redraw = () => milestones(el);
  const edit = async (s) => {
    const mine = myTeams(await memberships());
    formModal({ title: s ? 'Update milestone' : 'Add a milestone',
      intro: !s && myRank() < 50 ? 'You can add milestones for your teams. Organisation-wide milestones are set by Representatives and above.' : null,
      fields: [{ name: 'title', label: 'Milestone', required: true, value: s && s.title },
        { name: 'description', label: 'What does done look like?', type: 'textarea', rows: 3, value: s && s.description },
        { name: 'due_on', label: 'Due', type: 'date', value: s && s.due_on },
        { name: 'status', label: 'Status', type: 'select', required: true, value: (s && s.status) || 'planned', options: [['planned', 'Planned'], ['in_progress', 'In progress'], ['blocked', 'Blocked'], ['done', 'Done']] },
        { name: 'progress', label: 'Progress (%)', type: 'number', min: 0, max: 100, step: 5, value: s ? s.progress : 0, required: true },
        { name: 'owner_id', label: 'Owner', type: 'select', nullable: true, options: peopleOptions('No owner'), value: s ? s.owner_id : state.me.id },
        s ? null : { name: 'team_id', label: 'Team', type: 'select', nullable: true, options: options(mine, (t) => t.name, 'Whole organisation') },
        { name: 'min_rank', label: 'Who can see it', type: 'select', numeric: true, required: true, options: audienceOptions(), value: s ? s.min_rank : 10 }],
      onSubmit: async (v) => { if (v.status === 'done') v.progress = 100; await q(s ? sb.from('milestones').update(v).eq('id', s.id) : sb.from('milestones').insert(v)); redraw(); } });
  };
  const late = (s) => s.due_on && s.status !== 'done' && new Date(s.due_on + 'T23:59:59') < new Date();
  const canEdit = (s) => s.created_by === state.me.id || s.owner_id === state.me.id || myRank() >= 60;
  const group = (title, list) => (list.length ? section(title, h('div', { class: 'grid grid-2' }, list.map((s) => card(null,
    h('div', { class: 'card-head' }, h('h3', null, s.title), h('div', { class: 'tags' }, statusBadge(s.status), late(s) ? badge('Overdue', 'bad') : null)),
    meta(s.due_on ? `Due ${fmtDate(s.due_on)}` : 'No date', s.owner_id ? `Owner: ${personName(s.owner_id)}` : null, s.team_id && team(s.team_id) ? team(s.team_id).name : null, s.min_rank > 10 ? audienceLabel(s.min_rank) : null),
    s.description ? h('p', null, s.description) : null,
    h('div', { class: 'progress', role: 'img', 'aria-label': `${s.progress}% complete` }, h('span', { style: `width:${s.progress}%` })),
    h('div', { class: 'card-foot' }, h('span', { class: 'muted' }, `${s.progress}%`),
      canEdit(s) ? h('div', { class: 'card-actions' }, btn('Update', () => edit(s), 'default', 'pencil'),
        s.created_by === state.me.id || isAdmin() ? btn('Delete', () => confirmAction('Delete this milestone?', 'This cannot be undone.', 'Delete', async () => { await q(sb.from('milestones').delete().eq('id', s.id)); redraw(); }), 'danger') : null) : null))))) : null);
  page(el, { title: 'Milestones', lead: 'What the organisation and its teams are working towards, and how far along each one is.', actions: [btn('Add a milestone', () => edit(), 'primary', 'plus')] },
    rows.length ? [group('In progress', rows.filter((s) => ['in_progress', 'blocked'].includes(s.status))), group('Planned', rows.filter((s) => s.status === 'planned')), group('Done', rows.filter((s) => s.status === 'done'))]
      : empty('No milestones yet.'));
}

// ---------------------------------------------------------------------------
// Finance
// ---------------------------------------------------------------------------
export async function finance(el, id, sub) {
  const rows = await q(sb.from('finance_entries').select('*').order('occurred_on', { ascending: false }));
  const redraw = () => finance(el);
  const edit = (f) => formModal({ title: f ? 'Edit entry' : 'Add income or an expense',
    fields: [{ name: 'kind', label: 'Type', type: 'select', required: true, value: (f && f.kind) || 'expense', options: [['expense', 'Expense'], ['income', 'Income']] },
      { name: 'description', label: 'What for', required: true, value: f && f.description },
      { name: 'amount', label: 'Amount (KRW)', type: 'number', min: 1, required: true, value: f && f.amount },
      { name: 'category', label: 'Category', required: true, value: (f && f.category) || 'General', hint: 'For example Events, Printing, Travel, Sponsorship.' },
      { name: 'occurred_on', label: 'Date', type: 'date', required: true, value: (f && f.occurred_on) || isoDay(new Date()) },
      { name: 'receipt_url', label: 'Link to receipt', type: 'url', value: f && f.receipt_url, placeholder: 'https://' },
      submitNow('finance')],
    onSubmit: async (v) => { await saveRecord('finance_entries', 'finance', v, f, (r) => r.description); redraw(); } });
  if (sub === 'new') { history.replaceState(null, '', '#/finance'); edit(); }
  const sum = (list) => list.reduce((t, r) => t + Number(r.amount), 0);
  const approved = rows.filter((r) => r.status === 'approved');
  const income = sum(approved.filter((r) => r.kind === 'income'));
  const spent = sum(approved.filter((r) => r.kind === 'expense'));
  const waiting = rows.filter((r) => r.status === 'in_review');
  const cats = [...new Set(approved.map((r) => r.category))].sort();
  const tile = (label, value, note) => h('div', { class: 'tile' }, h('span', { class: 'tile-label' }, label), h('strong', { class: 'tile-value' }, value), note ? h('span', { class: 'tile-note' }, note) : null);
  const ledger = myRank() >= 40;
  page(el, { title: 'Finance', lead: ledger ? 'The ledger. An entry counts towards the books once it clears its approval line.' : 'Your claims and contributions. The full ledger is open to Representatives, Embassy and leadership.',
    actions: [btn('Add an entry', () => edit(), 'primary', 'plus')] },
  ledger ? h('div', { class: 'tiles' }, tile('Income', fmtMoney(income), 'Approved'), tile('Expenses', fmtMoney(spent), 'Approved'),
    tile('Balance', fmtMoney(income - spent), 'Income less expenses'), tile('Waiting for approval', fmtMoney(sum(waiting)), `${waiting.length} ${waiting.length === 1 ? 'entry' : 'entries'}`)) : null,
  ledger && cats.length ? section('By category', table([
    { label: 'Category', cell: (c) => c },
    { label: 'Income', num: true, cell: (c) => fmtMoney(sum(approved.filter((r) => r.category === c && r.kind === 'income'))) },
    { label: 'Expenses', num: true, cell: (c) => fmtMoney(sum(approved.filter((r) => r.category === c && r.kind === 'expense'))) },
  ], cats)) : null,
  section(ledger ? 'All entries' : 'My entries', rows.length ? table([
    { label: 'Date', cell: (r) => fmtDate(r.occurred_on) },
    { label: 'Entry', cell: (r) => h('div', null, h('strong', null, r.description), h('small', { class: 'cell-sub' }, `${r.category} · ${personName(r.created_by)}`)) },
    { label: 'Amount', num: true, cell: (r) => `${r.kind === 'expense' ? '−' : '+'}${fmtMoney(r.amount, r.currency)}` },
    { label: 'Status', cell: (r) => statusBadge(r.status) },
    { label: '', cell: (r) => h('div', { class: 'row-actions' }, safeUrl(r.receipt_url) ? extLink(r.receipt_url, 'Receipt') : null, recordActions('finance_entries', 'finance', r, r.description, redraw, edit)) },
  ], rows) : empty('No entries yet.')));
}

// ---------------------------------------------------------------------------
// Social media
// ---------------------------------------------------------------------------
export async function social(el, id, sub) {
  const [channels, posts] = await Promise.all([q(sb.from('sns_channels').select('*').order('platform')), q(sb.from('sns_posts').select('*').order('scheduled_for', { ascending: false, nullsFirst: true }))]);
  const redraw = () => social(el);
  const channel = (cid) => channels.find((c) => c.id === cid) || {};
  const editChannel = (c) => formModal({ title: c ? 'Edit channel' : 'Add a channel',
    fields: [{ name: 'platform', label: 'Platform', required: true, value: c && c.platform, placeholder: 'Instagram' }, { name: 'handle', label: 'Handle or name', value: c && c.handle },
      { name: 'url', label: 'Link', type: 'url', value: c && c.url, placeholder: 'https://' }, { name: 'purpose', label: 'Used for', value: c && c.purpose },
      { name: 'manager_id', label: 'Managed by', type: 'select', nullable: true, options: peopleOptions('Nobody yet'), value: c && c.manager_id }],
    onSubmit: async (v) => { await q(c ? sb.from('sns_channels').update(v).eq('id', c.id) : sb.from('sns_channels').insert(v)); redraw(); } });
  const editPost = (p) => formModal({ title: p ? 'Edit planned post' : 'Plan a post', wide: true,
    fields: [{ name: 'channel_id', label: 'Channel', type: 'select', required: true, options: options(channels, (c) => `${c.platform}${c.handle ? ` · ${c.handle}` : ''}`), value: p && p.channel_id },
      { name: 'title', label: 'Working title', required: true, value: p && p.title }, { name: 'caption', label: 'Caption', type: 'textarea', rows: 5, value: p && p.caption },
      { name: 'asset_url', label: 'Link to image or video', type: 'url', value: p && p.asset_url, placeholder: 'https://' },
      { name: 'scheduled_for', label: 'Planned for', type: 'datetime-local', value: toLocalInput(p && p.scheduled_for) }, submitNow('sns_post')],
    onSubmit: async (v) => { await saveRecord('sns_posts', 'sns_post', v, p, (r) => r.title); redraw(); } });
  if (sub === 'new') { history.replaceState(null, '', '#/social'); if (channels.length) editPost(); }
  const canMark = (p) => p.status === 'approved' && (myRank() >= 60 || channel(p.channel_id).manager_id === state.me.id);
  page(el, { title: 'Social media', lead: 'Official channels, who looks after each one, and what is planned to go out.',
    actions: [channels.length ? btn('Plan a post', () => editPost(), 'primary', 'plus') : null, myRank() >= 60 ? btn('Add a channel', () => editChannel()) : null] },
  section('Channels', channels.length ? h('div', { class: 'grid grid-3' }, channels.map((c) => card(null,
    h('div', { class: 'card-head' }, h('h3', null, c.platform), myRank() >= 60 ? h('button', { type: 'button', class: 'icon-btn', 'aria-label': `Edit ${c.platform}`, onclick: () => editChannel(c) }, icon('pencil', 16)) : null),
    c.handle ? h('p', null, extLink(c.url, c.handle)) : (safeUrl(c.url) ? h('p', null, extLink(c.url, 'Open')) : null),
    meta(c.purpose, c.manager_id ? `Managed by ${personName(c.manager_id)}` : 'No manager yet'))))
    : empty('No channels listed yet.')),
  section('Planned posts', posts.length ? table([
    { label: 'Post', cell: (p) => h('div', null, h('strong', null, p.title), h('small', { class: 'cell-sub' }, p.caption)) },
    { label: 'Channel', cell: (p) => channel(p.channel_id).platform || '' },
    { label: 'Planned for', cell: (p) => fmtDateTime(p.scheduled_for) || 'Not set' },
    { label: 'Status', cell: (p) => statusBadge(p.status) },
    { label: '', cell: (p) => h('div', { class: 'row-actions' },
      canMark(p) ? btn('Mark as posted', () => formModal({ title: 'Mark as posted', submit: 'Mark as posted', fields: [{ name: 'url', label: 'Link to the published post', type: 'url', placeholder: 'https://' }],
        onSubmit: async (v) => { await rpc('mark_sns_posted', { p_post: p.id, p_url: v.url }); redraw(); } }), 'primary') : null,
      safeUrl(p.posted_url) ? extLink(p.posted_url, 'View post') : null,
      recordActions('sns_posts', 'sns_post', p, p.title, redraw, editPost)) },
  ], posts) : empty('Nothing is planned yet.')));
}

// ---------------------------------------------------------------------------
// Community groups
// ---------------------------------------------------------------------------
export async function groups(el) {
  const rows = await q(sb.from('groups').select('*').order('name'));
  const redraw = () => groups(el);
  const edit = (g) => formModal({ title: g ? 'Edit group' : 'Add a group',
    fields: [{ name: 'name', label: 'Group name', required: true, value: g && g.name }, { name: 'platform', label: 'Platform', value: g && g.platform, placeholder: 'KakaoTalk, WhatsApp, Telegram' },
      { name: 'region', label: 'City, university or topic', value: g && g.region }, { name: 'purpose', label: 'What it is for', value: g && g.purpose },
      { name: 'link', label: 'Invite link', type: 'url', value: g && g.link, placeholder: 'https://' },
      { name: 'manager_id', label: 'Looked after by', type: 'select', nullable: true, options: peopleOptions('Nobody yet'), value: g ? g.manager_id : state.me.id }],
    onSubmit: async (v) => { await q(g ? sb.from('groups').update(v).eq('id', g.id) : sb.from('groups').insert(v)); redraw(); } });
  const canEdit = (g) => g.created_by === state.me.id || g.manager_id === state.me.id || myRank() >= 60;
  page(el, { title: 'Groups', lead: 'Community chat groups by city, university and interest, and who looks after each one.',
    actions: [myRank() >= 50 ? btn('Add a group', () => edit(), 'primary', 'plus') : null] },
  rows.length ? h('div', { class: 'grid grid-3' }, rows.map((g) => card(null,
    h('div', { class: 'card-head' }, h('h3', null, g.name), g.platform ? badge(g.platform, 'info') : null),
    meta(g.region, g.purpose), meta(g.manager_id ? `Looked after by ${personName(g.manager_id)}` : 'No one assigned'),
    h('div', { class: 'card-actions' }, safeUrl(g.link) ? h('a', { class: 'btn btn-primary', href: g.link, target: '_blank', rel: 'noopener noreferrer' }, 'Join') : null,
      canEdit(g) ? btn('Edit', () => edit(g), 'default', 'pencil') : null,
      g.created_by === state.me.id || isAdmin() ? btn('Remove', () => confirmAction('Remove this group?', 'It is removed from the list for everyone.', 'Remove', async () => { await q(sb.from('groups').delete().eq('id', g.id)); redraw(); }), 'danger') : null))))
    : empty('No groups listed yet.'));
}
