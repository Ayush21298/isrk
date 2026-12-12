---
# Jekyll stamps the build time on the imports below, so a browser never runs a mix of old and new files.
layout: null
sitemap: false
---
// ISRK portal — approvals: requests, approval lines and the request-type registry.
// Copyright (c) Ayush Patel. All rights reserved.
import { sb, q, rpc, state, h, page, section, card, btn, badge, statusBadge, empty, meta, paragraphs, tabs, table, formModal, confirmAction, attempt, go, ago, fmtDate, fmtDateTime, fmtMoney, personName, myRank, isAdmin, isSuperadmin, levelOf, LEVELS, listBuilder, loadDirectory, lineSummary, icon, modal, adminCan, readOnly } from './core.js?v={{ site.time | date: "%s" }}';
import { commentThread } from './views-talk.js?v={{ site.time | date: "%s" }}';

const ENTITY = {
  post: ['Post', 'notices'], mou: ['MoU', 'mous'], event: ['Event', 'calendar'],
  finance: ['Finance entry', 'finance'], sns_post: ['Social media post', 'social'],
};
const APPROVER_LEVELS = LEVELS.filter((l) => l.rank >= 40 && l.key !== 'superadmin').map((l) => [l.key, l.label]);

// Is the current step of this request mine to act on?
export function waitingForMe(r) {
  if (r.status !== 'pending') return false;
  const step = r.steps[r.current_step];
  if (!step) return false;
  const mine = step.level === state.me.level || (step.level === 'admin' && isAdmin());
  return mine && (r.created_by !== state.me.id || isSuperadmin());
}
export const loadRequests = () => q(sb.from('requests').select('*').order('created_at', { ascending: false }));

// The approval line drawn as steps: done, current, to come.
export function approvalLine(steps, current, status) {
  return h('ol', { class: 'line' }, steps.map((s, i) => {
    const st = status === 'approved' || i < current ? 'done' : i === current && status === 'pending' ? 'current'
      : i === current && status === 'rejected' ? 'rejected' : 'todo';
    return h('li', { class: `line-step is-${st}` },
      h('span', { class: 'line-dot' }, st === 'done' ? icon('check', 14) : st === 'rejected' ? icon('x', 14) : String(i + 1)),
      h('span', { class: 'line-text' }, h('strong', null, s.label), h('small', null, levelOf(s.level).label)));
  }));
}

export async function approvals(el, id, sub) {
  if (id) return requestDetail(el, id);
  const tab = sub || 'mine';
  const rows = await loadRequests();
  const waiting = rows.filter(waitingForMe);
  const proposed = state.workflows.filter((w) => w.status === 'proposed');
  const lists = { mine: waiting, raised: rows.filter((r) => r.created_by === state.me.id), all: rows };
  const body = tab === 'types' ? requestTypes(el)
    : lists[tab].length ? requestTable(lists[tab])
      : empty({ mine: 'Nothing is waiting for your approval.', raised: 'You have not raised any requests yet.', all: 'No requests yet.' }[tab]);
  page(el, { title: 'Approvals', lead: 'Every request follows its approval line, step by step, and the full history is kept.',
    actions: [btn('New request', newRequest, 'primary', 'plus'), btn('Propose a request type', () => editType(el), 'default')] },
  tabs([['mine', 'Waiting for me', waiting.length], ['raised', 'Raised by me'], ['all', 'All requests'], ['types', 'Request types', isAdmin() ? proposed.length : 0]],
    tab, (k) => go(`approvals//${k}`)),
  body);
}

const requestTable = (rows) => table([
  { label: 'Request', cell: (r) => h('div', null, h('strong', null, r.title), h('small', { class: 'cell-sub' }, r.workflow_name)) },
  { label: 'Raised by', cell: (r) => personName(r.created_by) },
  { label: 'Stage', cell: (r) => (r.status === 'pending' ? `${r.current_step + 1} of ${r.steps.length}: ${levelOf(r.steps[r.current_step].level).label}` : `${r.steps.length} steps`) },
  { label: 'Raised', cell: (r) => ago(r.created_at) },
  { label: 'Status', cell: (r) => statusBadge(r.status) },
], rows, (r) => go(`approvals/${r.id}`));

function newRequest() {
  const types = state.workflows.filter((w) => w.status === 'registered');
  const list = h('div', { class: 'picker' }, types.map((w) => h('button', { type: 'button', class: 'picker-item', onclick: () => {
    dialog.close();
    if (w.entity) { go(`${ENTITY[w.entity][1]}//new`); return; }
    formModal({ title: w.name, submit: 'Submit for approval', intro: `Approval line: ${lineSummary(w.steps)}`,
      fields: [{ name: 'title', label: 'Subject', required: true }, { name: 'details', label: 'Details', type: 'textarea' },
        ...w.fields.map((f, i) => ({ name: `q${i}`, label: f.label, required: Boolean(f.required) }))],
      onSubmit: async (v) => {
        const answers = Object.fromEntries(w.fields.map((f, i) => [f.label, v[`q${i}`]]).filter(([, a]) => a));
        const rid = await rpc('submit_request', { p_workflow: w.id, p_title: v.title, p_details: v.details, p_data: answers, p_entity_id: null });
        go(`approvals/${rid}`);
      } });
  } }, h('strong', null, w.name), h('span', null, w.description), h('small', null, lineSummary(w.steps)))));
  const dialog = modal('What do you need approved?', list, { wide: true });
}

// ---------------------------------------------------------------------------
// Request types (approval lines)
// ---------------------------------------------------------------------------
function requestTypes(el) {
  const refresh = async () => { await loadDirectory(); approvals(el, null, 'types'); };
  const review = (w, status, done) => async () => { if (await attempt(() => rpc('review_workflow', { p_workflow: w.id, p_status: status, p_note: '' }), done)) refresh(); };
  const group = (title, rows, lead) => (rows.length ? section(title, lead ? h('p', { class: 'muted' }, lead) : null, h('div', { class: 'grid grid-2' }, rows.map((w) => card(null,
    h('div', { class: 'card-head' }, h('h3', null, w.name), statusBadge(w.status)),
    w.description ? h('p', null, w.description) : null,
    h('ol', { class: 'line line-compact' }, w.steps.map((s, i) => h('li', { class: 'line-step is-todo' }, h('span', { class: 'line-dot' }, String(i + 1)),
      h('span', { class: 'line-text' }, h('strong', null, s.label), h('small', null, levelOf(s.level).label))))),
    w.fields.length ? meta(`Asks for: ${w.fields.map((f) => f.label).join(', ')}`) : null,
    meta(w.key ? 'Built-in' : `Proposed by ${personName(w.proposed_by)}`, w.entity ? `Publishes a ${ENTITY[w.entity][0].toLowerCase()}` : null),
    h('div', { class: 'card-actions' },
      w.status === 'proposed' && isAdmin() ? btn('Register', review(w, 'registered', 'Request type registered.'), 'primary', 'check') : null,
      w.status === 'proposed' && isAdmin() ? btn('Reject', review(w, 'rejected', 'Proposal rejected.'), 'danger') : null,
      isAdmin() || (w.status === 'proposed' && w.proposed_by === state.me.id) ? btn('Edit approval line', () => editType(el, w), 'default', 'pencil') : null,
      w.status === 'registered' && !w.key && isAdmin() ? btn('Retire', review(w, 'retired', 'Request type retired.')) : null,
      w.status === 'retired' && isAdmin() ? btn('Register again', review(w, 'registered', 'Request type registered.')) : null))))) : null);
  const by = (s) => state.workflows.filter((w) => w.status === s);
  return h('div', null,
    group('Waiting for registration', by('proposed'), isAdmin() ? 'Any admin can register a proposed request type. Once registered, everyone can use it.' : 'An admin reviews each proposal before it can be used.'),
    group('Registered', by('registered')),
    group('Retired or rejected', [...by('retired'), ...by('rejected')]));
}

function editType(el, w) {
  const steps = listBuilder(w ? w.steps : [{ label: 'Review', level: 'executive_secretary' }, { label: 'Final approval', level: 'president' }], (s) => {
    const label = h('input', { type: 'text', value: (s && s.label) || '', placeholder: 'Step name', 'aria-label': 'Step name' });
    const level = h('select', { 'aria-label': 'Approver level' }, APPROVER_LEVELS.map(([k, l]) => h('option', { value: k }, l)));
    level.value = (s && s.level) || 'executive_secretary';
    return { el: h('div', { class: 'builder-pair' }, label, level), read: () => (label.value.trim() ? { label: label.value.trim(), level: level.value } : null) };
  }, 'Add step');
  const fields = listBuilder(w ? w.fields : [], (f) => {
    const label = h('input', { type: 'text', value: (f && f.label) || '', placeholder: 'Question', 'aria-label': 'Question' });
    const required = h('input', { type: 'checkbox', checked: Boolean(f && f.required), 'aria-label': 'Required' });
    return { el: h('div', { class: 'builder-pair' }, label, h('label', { class: 'inline-check' }, required, 'Required')),
      read: () => (label.value.trim() ? { label: label.value.trim(), required: required.checked } : null) };
  }, 'Add question');
  formModal({ title: w ? 'Edit request type' : 'Propose a request type', submit: w ? 'Save' : 'Send for registration', wide: true,
    intro: w ? 'Changes apply to new requests. Requests already under way keep the line they started with.'
      : 'Describe the kind of request and who should approve it, in order. It can be used once an admin registers it.',
    fields: [
      { name: 'name', label: 'Name', required: true, value: w && w.name, placeholder: 'e.g. Travel reimbursement' },
      { name: 'description', label: 'When should people use it?', type: 'textarea', rows: 2, value: w && w.description },
      { name: 'steps', label: 'Approval line, in order', type: 'custom', render: () => steps.el, read: steps.read },
      { name: 'fields', label: 'Questions to ask on the form', type: 'custom', render: () => fields.el, read: fields.read },
    ],
    onSubmit: async (v) => {
      if (!v.steps.length) throw new Error('Add at least one approval step.');
      if (w) await q(sb.from('workflows').update(v).eq('id', w.id));
      else await q(sb.from('workflows').insert(v));
      await loadDirectory();
      approvals(el, null, 'types');
    } });
}

// ---------------------------------------------------------------------------
// One request
// ---------------------------------------------------------------------------
function recordSummary(entity, rec) {
  const rows = {
    post: [['Audience', rec.audience === 'public' ? 'Public' : 'Members only'], ['Text', rec.body]],
    mou: [['Partner', rec.partner], ['Term', [fmtDate(rec.starts_on), fmtDate(rec.ends_on)].filter(Boolean).join(' to ')], ['Summary', rec.summary], ['Document', rec.document_url]],
    event: [['When', fmtDateTime(rec.starts_at)], ['Where', rec.location], ['Audience', rec.audience === 'public' ? 'Public' : 'Members only'], ['About', rec.description]],
    finance: [['Type', rec.kind === 'income' ? 'Income' : 'Expense'], ['Amount', fmtMoney(rec.amount, rec.currency)], ['Category', rec.category], ['Date', fmtDate(rec.occurred_on)], ['Receipt', rec.receipt_url]],
    sns_post: [['Caption', rec.caption], ['Planned for', fmtDateTime(rec.scheduled_for)], ['Asset', rec.asset_url]],
  }[entity] || [];
  return rows.filter(([, v]) => v);
}

async function requestDetail(el, id) {
  const r = (await q(sb.from('requests').select('*').eq('id', id)))[0];
  if (!r) return page(el, { title: 'Request not found', back: ['#/approvals', 'Approvals'] }, empty('It may not be shared with you.'));
  const history = await q(sb.from('request_actions').select('*').eq('request_id', id).order('at'));
  const act = (action, title, text, label, done) => () => confirmAction(title, text, label, async (note) => {
    await rpc('act_on_request', { p_request: id, p_action: action, p_note: note });
    requestDetail(el, id);
  }, { note: 'Note' });
  const mineToAct = waitingForMe(r);
  const canOverride = r.status === 'pending' && adminCan('override') && !mineToAct;
  const step = r.steps[r.current_step];
  const answers = Object.entries((r.data && r.data.answers) || {});
  const record = r.entity ? recordSummary(r.entity, (r.data && r.data.record) || {}) : [];
  const dl = (rows) => h('dl', { class: 'facts' }, rows.flatMap(([k, v]) => [h('dt', null, k), h('dd', null, String(v))]));
  page(el, { title: r.title, back: ['#/approvals', 'Approvals'], actions: [
    mineToAct || canOverride ? btn(canOverride ? 'Approve on their behalf' : 'Approve', act('approve', 'Approve this step?', `You are approving: ${step.label}.`, 'Approve'), 'primary', 'check') : null,
    mineToAct || canOverride ? btn('Reject', act('reject', 'Reject this request?', 'The person who raised it will see your note.', 'Reject'), 'danger') : null,
    r.status === 'pending' && (r.created_by === state.me.id || isAdmin()) ? btn('Withdraw', act('withdraw', 'Withdraw this request?', 'Any attached record goes back to draft.', 'Withdraw')) : null,
  ] },
  h('div', { class: 'tags' }, statusBadge(r.status), badge(r.workflow_name, 'muted')),
  meta(`Raised by ${personName(r.created_by)}`, fmtDateTime(r.created_at), r.decided_at ? `Decided ${fmtDateTime(r.decided_at)}` : null),
  r.status === 'pending' ? h('p', { class: 'notice' }, icon('clock', 16), ` Waiting for: ${step.label} (${levelOf(step.level).label})`,
    r.created_by === state.me.id && step.level === state.me.level && !isSuperadmin() ? '. You cannot approve your own request.' : '') : null,
  section('Approval line', approvalLine(r.steps, r.current_step, r.status)),
  r.details || answers.length || record.length ? section('Details',
    card(null, r.details ? paragraphs(r.details) : null, answers.length ? dl(answers) : null, record.length ? dl(record) : null,
      r.entity ? h('p', null, h('a', { href: `#/${ENTITY[r.entity][1]}` }, `Open ${ENTITY[r.entity][0].toLowerCase()}s`)) : null)) : null,
  section('History', h('ul', { class: 'history' }, history.map((a) => h('li', null,
    h('span', { class: `history-dot is-${a.action}` }),
    h('div', null, h('p', null, h('strong', null, personName(a.actor)), ` ${a.action}${a.step_label ? `: ${a.step_label}` : ''}`,
      a.override ? badge('Superadmin', 'warn') : null), a.note ? h('p', { class: 'history-note' }, a.note) : null,
    h('small', { class: 'muted' }, fmtDateTime(a.at))))))),
  await commentThread('request', id));
}
