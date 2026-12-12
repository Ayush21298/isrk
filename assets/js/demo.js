// ISRK portal — Demo mode.
// A copy of the sample organisation that lives only in this browser tab. It
// answers the same questions the real database answers, with the same rules
// about who sees and approves what, so the portal can be explored safely.
// Nothing done in Demo mode is sent anywhere or saved.
// Copyright (c) Ayush Patel. All rights reserved.

let db = null;        // { table: [rows] }
let columns = {};     // { table: { column: ['v', value] | ['f', 'uuid' | 'now' | 'today' | 'me' | 'seq'] } }
let ctx = null;       // { me: () => profile, email: () => string, rank: (levelKey) => number, levelLabel: (key) => string }

const DAY = 86400000;
const clone = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
const uuid = () => (crypto.randomUUID ? crypto.randomUUID()
  : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16)));
const fail = (message) => { throw new Error(message); };
const now = () => new Date().toISOString();
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

const me = () => ctx.me();
const myRank = () => (me().status === 'active' ? ctx.rank(me().level) : 0);
const onTeam = (teamId) => db.team_members.some((m) => m.team_id === teamId && m.profile_id === me().id);
const find = (table, id) => db[table].find((r) => r.id === id);
// The Embassy's login is read-only and sees team work too, as in the database.
const observer = () => me().status === 'active' && me().level === 'embassy';
const READ_ONLY = 'This account can view what it is shown, but cannot make changes.';
const SECTION = { posts: 'notices', discussions: 'discussions', decisions: 'decisions', votes: 'decisions', requests: 'approvals', request_actions: 'approvals',
  meetings: 'meetings', meeting_actions: 'meetings', forms: 'forms', form_responses: 'forms', form_respondents: 'forms', documents: 'documents', document_versions: 'documents',
  events: 'calendar', event_rsvps: 'calendar', programs: 'programs', program_items: 'programs', program_resources: 'programs', milestones: 'milestones',
  finance_entries: 'finance', sns_channels: 'social', sns_posts: 'social', groups: 'groups', mous: 'mous', org_positions: 'orgchart', voc_items: 'voc', voc_support: 'voc' };

// Moves every date in the sample forward so that "next week" stays next week.
function shift(value, days) {
  if (typeof value === 'string') {
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) { const d = new Date(`${value}T00:00:00Z`); return new Date(d.getTime() + days * DAY).toISOString().slice(0, 10); }
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) { const d = new Date(value); return Number.isNaN(d.getTime()) ? value : new Date(d.getTime() + days * DAY).toISOString(); }
    return value;
  }
  if (Array.isArray(value)) return value.map((v) => shift(v, days));
  if (value && typeof value === 'object') { for (const k of Object.keys(value)) value[k] = shift(value[k], days); }
  return value;
}

export const demoLoaded = () => Boolean(db);
// Sample accounts have no uploaded photos; a few carry a picture that ships with the site.
export const samplePhoto = (id) => { const p = db && db.profiles.find((r) => r.id === id); return (p && p.photo_file) || null; };
export function unloadDemo() { db = null; }

// Fetches the sample and puts the signed-in member into it in place of the
// sample's own "you" account, so that "my requests" and "my teams" have content.
export async function loadDemo(url, context) {
  ctx = context;
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) fail('The sample data could not be loaded.');
  const text = (await res.text()).split('00000000-0000-4000-8000-00000000000e').join(me().id);
  const raw = JSON.parse(text);
  const days = Math.round((new Date(`${today()}T00:00:00Z`) - new Date(`${raw.exported_on}T00:00:00Z`)) / DAY);
  columns = raw.columns;
  const tables = shift(raw.tables, days);
  db = tables;
  refreshSelf();
}
// Keeps the signed-in member's own entry in the sample in step with their real profile.
export function refreshSelf() {
  if (!db) return;
  const s = me();
  const row = { id: s.id, full_name: s.full_name, affiliation: s.affiliation, city: s.city, bio: s.bio, level: s.level, is_owner: s.is_owner, status: s.status, created_at: s.created_at, photo_at: s.photo_at || null };
  db.profiles = db.profiles.some((p) => p.id === s.id) ? db.profiles.map((p) => (p.id === s.id ? row : p)) : [...db.profiles, row];
}

// ---------------------------------------------------------------------------
// Who can see what (the same rules as the database's row-level security)
// ---------------------------------------------------------------------------
const ENTITY_TABLE = { discussion: 'discussions', decision: 'decisions', request: 'requests', event: 'events', milestone: 'milestones', meeting: 'meetings', document: 'documents', program: 'programs' };
function scoped(r) {
  return myRank() >= 10 && (r.created_by === me().id || myRank() >= 90 || (myRank() >= (r.min_rank || 0) && (!r.team_id || onTeam(r.team_id))) || (observer() && (r.min_rank || 0) <= 80));
}
function seesRequest(r) {
  return myRank() >= 10 && (r.created_by === me().id || myRank() >= 60 || observer() || (r.steps || []).some((s) => s.level === me().level));
}
const managesForm = (f) => f.created_by === me().id || f.owner_id === me().id || myRank() >= 90;
function visible(table, r) {
  const mine = r.created_by === me().id;
  const rank = myRank();
  if (table === 'profiles') return r.id === me().id || (rank >= 10 && r.status === 'active') || rank >= 90;
  if (rank < 10) return false;
  if (SECTION[table] && ctx.sectionOpen && !ctx.sectionOpen(SECTION[table])) return false;
  switch (table) {
    case 'discussions': case 'decisions': case 'milestones': return scoped(r);
    case 'posts': return r.status === 'published' || mine || rank >= 60;
    case 'mous': return ['active', 'ended'].includes(r.status) || mine || rank >= 60;
    case 'events': return ['scheduled', 'completed', 'cancelled'].includes(r.status) || mine || rank >= 60;
    case 'finance_entries': return mine || rank >= 40;
    case 'sns_posts': return ['approved', 'posted'].includes(r.status) || mine || rank >= 50;
    case 'workflows': return r.status === 'registered' || r.proposed_by === me().id || rank >= 90;
    case 'requests': return seesRequest(r);
    case 'request_actions': { const q = find('requests', r.request_id); return Boolean(q && seesRequest(q)); }
    case 'comments': { const t = ENTITY_TABLE[r.entity]; const e = t && find(t, r.entity_id); return Boolean(e && visible(t, e)); }
    case 'audit_log': return rank >= 90;
    case 'voc_items': return !r.is_private || mine || rank >= 60;
    case 'voc_support': { const v = find('voc_items', r.item_id); return Boolean(v && visible('voc_items', v)); }
    case 'meetings': return scoped(r) && (r.status === 'published' || mine || r.recorder_id === me().id || r.chair_id === me().id || rank >= 60);
    case 'meeting_actions': { const m = find('meetings', r.meeting_id); return Boolean(m && visible('meetings', m)); }
    case 'forms': return scoped(r) && (r.status !== 'draft' || managesForm(r));
    case 'form_responses': { const f = find('forms', r.form_id); return r.respondent_id === me().id || Boolean(f && managesForm(f)); }
    case 'form_respondents': return r.profile_id === me().id;
    case 'documents': return scoped(r) && (r.status !== 'draft' || mine || r.owner_id === me().id || rank >= 60);
    case 'document_versions': { const d = find('documents', r.document_id); return Boolean(d && visible('documents', d)); }
    case 'programs': return scoped(r);
    case 'program_items': case 'program_resources': { const p = find('programs', r.program_id); return Boolean(p && scoped(p)); }
    case 'votes': return false;
    default: return true;
  }
}

// ---------------------------------------------------------------------------
// A small stand-in for the database client: the calls the portal's screens make
// ---------------------------------------------------------------------------
const same = (a, b) => a === b || (a !== null && a !== undefined && b !== null && b !== undefined && String(a) === String(b));
const cmp = (a, b) => (a === b ? 0 : a === null || a === undefined ? 1 : b === null || b === undefined ? -1 : a < b ? -1 : 1);
const TESTS = {
  eq: (a, b) => same(a, b), neq: (a, b) => !same(a, b), gt: (a, b) => a !== null && a > b, gte: (a, b) => a !== null && a >= b,
  lt: (a, b) => a !== null && a < b, lte: (a, b) => a !== null && a <= b, in: (a, b) => b.some((x) => same(a, x)),
  is: (a, b) => (b === null ? a === null || a === undefined : a === b),
};
const CASCADE = ['team_id', 'parent_id', 'decision_id', 'item_id', 'channel_id', 'request_id', 'entity_id', 'meeting_id', 'form_id', 'document_id', 'program_id'];
// Records that only point at an event keep existing when the event is removed.
const CASCADE_EVENT = ['event_rsvps'];

function fill(table, input) {
  const row = {};
  const spec = columns[table] || {};
  for (const [col, [kind, value]] of Object.entries(spec)) {
    if (input[col] !== undefined) { row[col] = input[col]; continue; }
    row[col] = kind === 'v' ? clone(value)
      : value === 'uuid' ? uuid() : value === 'now' ? now() : value === 'today' ? today() : value === 'me' ? me().id
        : value === 'seq' ? db[table].reduce((m, r) => Math.max(m, Number(r[col]) || 0), 0) + 1 : null;
  }
  for (const [k, v] of Object.entries(input)) if (!(k in row)) row[k] = v;
  if ('created_by' in spec && row.created_by === null && input.created_by === undefined) row.created_by = me().id;
  return row;
}

class Query {
  constructor(table) { this.table = table; this.op = 'select'; this.tests = []; this.sort = []; this.cols = '*'; this.returning = false; this.one = null; }
  select(cols = '*') { this.cols = cols; if (this.op !== 'select') this.returning = true; return this; }
  insert(rows) { this.op = 'insert'; this.payload = rows; return this; }
  update(patch) { this.op = 'update'; this.payload = patch; return this; }
  delete() { this.op = 'delete'; return this; }
  not(col, op, value) { const t = TESTS[op] || fail(`Demo mode does not support "${op}".`); this.tests.push((r) => !t(r[col], value)); return this; }
  order(col, { ascending = true } = {}) { this.sort.push([col, ascending ? 1 : -1]); return this; }
  limit(n) { this.max = n; return this; }
  range(from, to) { this.from = from; this.max = to - from + 1; return this; }
  single() { this.one = 'one'; return this; }
  maybeSingle() { this.one = 'maybe'; return this; }
  then(ok, bad) {
    let out;
    try { out = { data: this.run(), error: null }; } catch (e) { out = { data: null, error: { message: e.message } }; }
    return Promise.resolve(out).then(ok, bad);
  }
  matches() { return db[this.table].filter((r) => visible(this.table, r) && this.tests.every((t) => t(r))); }
  run() {
    if (!db) fail('The sample data is not loaded.');
    if (this.op && this.op !== 'select' && observer() && this.table !== 'profiles') fail(READ_ONLY);
    if (!db[this.table]) db[this.table] = [];
    let rows;
    if (this.op === 'insert') {
      rows = (Array.isArray(this.payload) ? this.payload : [this.payload]).map((r) => fill(this.table, r));
      db[this.table].push(...rows);
      if (this.table === 'teams') rows.forEach((t) => db.team_members.push(fill('team_members', { team_id: t.id, profile_id: me().id, role: 'lead' })));
      if (!this.returning) return null;
    } else if (this.op === 'update') {
      rows = this.matches();
      rows.forEach((r) => {
        // Documents keep their previous text as a version, exactly as the database does.
        if (this.table === 'documents' && ((this.payload.title !== undefined && this.payload.title !== r.title) || (this.payload.body !== undefined && this.payload.body !== r.body))) {
          db.document_versions.push({ id: uuid(), document_id: r.id, version: r.version, title: r.title, body: r.body, saved_by: r.updated_by || r.created_by, saved_at: r.updated_at });
          Object.assign(r, { version: r.version + 1, updated_by: me().id, updated_at: now() });
        }
        Object.assign(r, clone(this.payload));
        if ('updated_at' in r && this.table !== 'documents') r.updated_at = now();
      });
      if (!this.returning) return null;
    } else if (this.op === 'delete') {
      rows = this.matches();
      const gone = new Set(rows);
      db[this.table] = db[this.table].filter((r) => !gone.has(r));
      for (const r of rows) {
        if (!r.id) continue;
        if (this.table === 'program_items') db.program_resources.forEach((x) => { if (x.item_id === r.id) x.item_id = null; });
        for (const t of Object.keys(db)) {
          if (this.table === 'events' && !CASCADE_EVENT.includes(t)) { db[t].forEach((x) => { if (x.event_id === r.id) x.event_id = null; }); continue; }
          db[t] = db[t].filter((x) => !CASCADE.some((c) => x[c] === r.id) && !(this.table === 'events' && x.event_id === r.id));
        }
      }
      if (!this.returning) return null;
    } else {
      rows = this.matches();
      for (const [col, dir] of [...this.sort].reverse()) rows = [...rows].sort((a, b) => cmp(a[col], b[col]) * dir);
      if (this.from !== undefined || this.max !== undefined) rows = rows.slice(this.from || 0, (this.from || 0) + (this.max === undefined ? rows.length : this.max));
    }
    const pick = this.cols === '*' ? (r) => r : (r) => Object.fromEntries(this.cols.split(',').map((c) => c.trim()).map((c) => [c, r[c]]));
    const data = clone(rows.map(pick));
    if (this.one === 'one') return data.length === 1 ? data[0] : fail('Record not found.');
    if (this.one === 'maybe') return data[0] || null;
    return data;
  }
}
for (const op of Object.keys(TESTS)) Query.prototype[op] = function test(col, value) { this.tests.push((r) => TESTS[op](r[col], value)); return this; };

// ---------------------------------------------------------------------------
// The database's functions, with the same checks
// ---------------------------------------------------------------------------
const ENTITY = { post: 'posts', mou: 'mous', event: 'events', finance: 'finance_entries', sns_post: 'sns_posts' };
const APPROVED = { post: 'published', mou: 'active', event: 'scheduled', finance: 'approved', sns_post: 'approved' };
function setEntity(entity, id, status, requestId) {
  const row = entity && ENTITY[entity] && find(ENTITY[entity], id);
  if (!row) return;
  row.status = status; row.request_id = requestId;
  if (entity === 'post' && status === 'published') row.published_at = now();
}
const act = (requestId, more) => db.request_actions.push(fill('request_actions', { request_id: requestId, actor: me().id, ...more }));

const RPC = {
  submit_request({ p_workflow, p_title, p_details = '', p_data = {}, p_entity_id = null }) {
    if (myRank() < 10) fail('Only approved members can raise requests.');
    const w = find('workflows', p_workflow);
    if (!w || w.status !== 'registered') fail('This request type is not registered.');
    if (!String(p_title || '').trim()) fail('A title is required.');
    let record = {};
    if (w.entity) {
      const row = p_entity_id && find(ENTITY[w.entity], p_entity_id);
      if (!row) fail('The attached record was not found.');
      if (!(row.created_by === me().id || myRank() >= 60)) fail('You can only submit your own records for approval.');
      if (!['draft', 'rejected'].includes(row.status)) fail('This record has already been submitted.');
      record = clone(row);
    }
    const r = fill('requests', { workflow_id: w.id, workflow_name: w.name, steps: clone(w.steps), title: p_title.trim(), details: p_details || '',
      data: { answers: p_data || {}, record }, entity: w.entity, entity_id: p_entity_id, created_by: me().id });
    db.requests.push(r);
    act(r.id, { action: 'submitted' });
    if (w.entity) setEntity(w.entity, p_entity_id, 'in_review', r.id);
    return r.id;
  },
  act_on_request({ p_request, p_action, p_note = '' }) {
    const r = find('requests', p_request);
    if (!r || !seesRequest(r)) fail('Request not found.');
    if (r.status !== 'pending') fail('This request has already been decided.');
    if (p_action === 'withdraw') {
      if (!(r.created_by === me().id || myRank() >= 90)) fail('Only the person who raised this request can withdraw it.');
      r.status = 'withdrawn'; r.decided_at = now();
      act(r.id, { action: 'withdrawn', note: p_note || '' });
      if (r.entity) setEntity(r.entity, r.entity_id, 'draft', null);
      return null;
    }
    if (!['approve', 'reject'].includes(p_action)) fail('Unknown action.');
    const step = r.steps[r.current_step];
    let override = false;
    if (!(step.level === me().level || (step.level === 'admin' && myRank() >= 90))) {
      if (ctx.adminCan('override')) override = true; else fail(`This step is waiting for: ${ctx.levelLabel(step.level)}`);
    }
    if (r.created_by === me().id && myRank() < 100) fail('You cannot approve your own request.');
    if (p_action === 'reject') {
      r.status = 'rejected'; r.decided_at = now();
      act(r.id, { step_label: step.label || '', action: 'rejected', override, note: p_note || '' });
      if (r.entity) setEntity(r.entity, r.entity_id, 'rejected', r.id);
      return null;
    }
    act(r.id, { step_label: step.label || '', action: 'approved', override, note: p_note || '' });
    r.current_step += 1;
    if (r.current_step >= r.steps.length) {
      r.status = 'approved'; r.decided_at = now();
      if (r.entity) setEntity(r.entity, r.entity_id, APPROVED[r.entity], r.id);
    }
    return null;
  },
  review_workflow({ p_workflow, p_status, p_note = '' }) {
    if (myRank() < 90) fail('Only admins can register request types.');
    const w = find('workflows', p_workflow) || fail('Request type not found.');
    if (w.key && p_status !== 'registered') fail('Built-in request types cannot be removed.');
    Object.assign(w, { status: p_status, reviewed_by: me().id, reviewed_at: now(), review_note: p_note || '' });
    return null;
  },
  cast_vote({ p_decision, p_option }) {
    const d = find('decisions', p_decision);
    if (!d || !scoped(d)) fail('Decision not found.');
    if (d.kind !== 'vote') fail('This decision is a record, not a vote.');
    if (d.status !== 'open' || (d.closes_at && d.closes_at <= now())) fail('Voting has closed.');
    if (myRank() < d.voter_min_rank) fail('Your level is not eligible to vote on this.');
    if (d.team_id && !onTeam(d.team_id)) fail('Only team members can vote on this.');
    if (p_option < 0 || p_option >= d.options.length) fail('Unknown option.');
    const mine = db.votes.find((v) => v.decision_id === d.id && v.voter_id === me().id);
    if (mine) Object.assign(mine, { option_index: p_option, created_at: now() });
    else db.votes.push({ decision_id: d.id, voter_id: me().id, option_index: p_option, created_at: now() });
    return null;
  },
  decision_tally({ p_decision }) {
    const d = find('decisions', p_decision);
    if (!d || !scoped(d)) fail('Decision not found.');
    const votes = db.votes.filter((v) => v.decision_id === d.id).sort((a, b) => cmp(a.created_at, b.created_at));
    const mine = votes.find((v) => v.voter_id === me().id);
    return {
      counts: d.options.map((_, i) => votes.filter((v) => v.option_index === i).length), mine: mine ? mine.option_index : null, total: votes.length,
      ballots: d.anonymous ? [] : votes.map((v) => ({ name: (find('profiles', v.voter_id) || {}).full_name || 'Former member', option: v.option_index })),
    };
  },
  close_decision({ p_decision, p_outcome, p_cancel = false }) {
    const d = find('decisions', p_decision) || fail('Decision not found.');
    if (!(d.created_by === me().id || ctx.adminCan('decisions'))) fail('Only the person who opened this decision, or an admin, can close it.');
    if (d.status !== 'open') fail('This decision is already closed.');
    d.status = p_cancel ? 'cancelled' : 'closed';
    if (String(p_outcome || '').trim()) d.outcome = p_outcome.trim();
    return null;
  },
  set_event_status({ p_event, p_status }) {
    if (myRank() < 60) fail('Only the Executive Secretary and above can do this.');
    const e = find('events', p_event) || fail('Event not found.');
    if (!['scheduled', 'cancelled', 'completed'].includes(e.status)) fail('Only an approved event can be cancelled or completed.');
    e.status = p_status;
    return null;
  },
  mark_sns_posted({ p_post, p_url }) {
    const s = find('sns_posts', p_post) || fail('Post not found.');
    const channel = find('sns_channels', s.channel_id) || {};
    if (!(myRank() >= 60 || channel.manager_id === me().id)) fail('Only the channel manager or the Executive Secretary and above can do this.');
    if (s.status !== 'approved') fail('Only an approved post can be marked as posted.');
    s.status = 'posted'; s.posted_url = p_url || '';
    return null;
  },
  set_member_level({ p_member, p_level }) {
    if (!ctx.adminCan('members')) fail('Changing levels is reserved for superadmins.');
    const t = find('profiles', p_member) || fail('Member not found.');
    if (t.is_owner) fail("The owner's level cannot be changed.");
    if (t.id === me().id) fail('You cannot change your own level.');
    const involves = Math.max(ctx.rank(t.level), ctx.rank(p_level));
    if (involves >= 100 && !me().is_owner) fail('Only the owner can grant or remove Superadmin.');
    if (involves >= 90 && myRank() < 100) fail('Only a superadmin can grant or remove Admin.');
    t.level = p_level;
    return null;
  },
  set_member_status({ p_member, p_status }) {
    if (!ctx.adminCan('members')) fail('Approving and suspending members is reserved for superadmins.');
    const t = find('profiles', p_member) || fail('Member not found.');
    if (t.is_owner) fail('The owner cannot be suspended.');
    if (t.id === me().id) fail('You cannot change your own status.');
    if (ctx.rank(t.level) >= 90 && myRank() < 100) fail("Only a superadmin can change an admin's status.");
    if (ctx.rank(t.level) >= 100 && !me().is_owner) fail("Only the owner can change a superadmin's status.");
    t.status = p_status;
    return null;
  },
  admin_members() {
    if (myRank() < 90) fail('Only admins can list member emails.');
    return clone(db.profiles).sort((a, b) => cmp(a.created_at, b.created_at)).map((p) => ({ ...p,
      email: p.id === me().id ? ctx.email() : `${p.full_name.toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.|\.$/g, '')}@sample.invalid` }));
  },
  submit_form({ p_form, p_answers }) {
    const f = find('forms', p_form);
    if (!f || !visible('forms', f)) fail('Form not found.');
    if (f.status !== 'open') fail('This form is not open for answers.');
    if (f.closes_at && f.closes_at <= now()) fail('This form has closed.');
    const already = db.form_respondents.some((r) => r.form_id === f.id && r.profile_id === me().id);
    if (already && (f.anonymous || !f.allow_edit)) fail('You have already answered this form.');
    if (!already && f.max_responses && db.form_respondents.filter((r) => r.form_id === f.id).length >= f.max_responses) fail('This form has reached its limit of answers.');
    const answers = p_answers || {};
    const clean = {};
    for (const x of f.fields) {
      if (x.type === 'section') continue;
      if (x.show_if && x.show_if.field) { const v = answers[x.show_if.field]; if (!(Array.isArray(v) ? v.includes(x.show_if.equals) : String(v ?? '') === String(x.show_if.equals ?? ''))) continue; }
      const v = answers[x.id];
      if (v === undefined || v === null || String(v).trim() === '' || (Array.isArray(v) && !v.length)) { if (x.required) fail(`Please answer: ${x.label}`); continue; }
      if (['choice', 'dropdown'].includes(x.type) && !x.options.includes(String(v))) fail(`Unknown choice for: ${x.label}`);
      if (x.type === 'multi' && (!Array.isArray(v) || v.some((o) => !x.options.includes(o)))) fail(`Unknown choice for: ${x.label}`);
      if (['scale', 'rating', 'number'].includes(x.type) && !/^-?[0-9]+(\.[0-9]+)?$/.test(String(v))) fail(`A number is needed for: ${x.label}`);
      clean[x.id] = v;
    }
    if (already) {
      Object.assign(db.form_responses.find((r) => r.form_id === f.id && r.respondent_id === me().id), { answers: clean, updated_at: now() });
      return null;
    }
    const row = fill('form_responses', { form_id: f.id, respondent_id: f.anonymous ? null : me().id, answers: clean });
    db.form_responses.push(row);
    db.form_respondents.push({ form_id: f.id, profile_id: me().id, responded_at: now() });
    return f.anonymous ? null : row.id;
  },
  form_results({ p_form }) {
    const f = find('forms', p_form);
    if (!f || !visible('forms', f)) fail('Form not found.');
    if (!managesForm(f)) {
      if (f.results_to === 'owners') fail('Only the owners of this form can see its results.');
      if (f.results_to === 'respondents' && !db.form_respondents.some((r) => r.form_id === f.id && r.profile_id === me().id)) fail('The results are shown once you have answered.');
    }
    const rows = db.form_responses.filter((r) => r.form_id === f.id);
    const fields = {};
    for (const x of f.fields) {
      if (x.type === 'section') continue;
      const given = rows.filter((r) => r.answers[x.id] !== undefined).map((r) => r.answers[x.id]);
      const tally = (list) => list.reduce((m, v) => { m[v] = (m[v] || 0) + 1; return m; }, {});
      if (x.type === 'multi') fields[x.id] = { answered: given.length, counts: tally(given.flat()) };
      else if (['choice', 'dropdown', 'yesno', 'scale', 'rating'].includes(x.type)) fields[x.id] = { answered: given.length, counts: tally(given.map(String)) };
      else if (x.type === 'number') { const n = given.map(Number); fields[x.id] = { answered: n.length, avg: n.length ? Math.round((n.reduce((s, v) => s + v, 0) / n.length) * 100) / 100 : null, min: n.length ? Math.min(...n) : null, max: n.length ? Math.max(...n) : null }; }
      else fields[x.id] = { answered: given.length };
    }
    return { total: rows.length, fields };
  },
  log_export() {
    if (!ctx.adminCan('exports')) fail('Exporting data is reserved for superadmins.');
    return null;
  },
  respond_voc({ p_item, p_status, p_response = '' }) {
    if (myRank() < 60) fail('Only the Executive Secretary and above can reply here.');
    const v = find('voc_items', p_item) || fail('Entry not found.');
    Object.assign(v, { status: p_status, response: p_response || '', responded_by: me().id, responded_at: now() });
    return null;
  },
};

export const demo = {
  from: (table) => new Query(table),
  rpc(fn, params = {}) {
    let out;
    try {
      if (!db) fail('The sample data is not loaded.');
      if (!RPC[fn]) fail('This action is not available in Demo mode.');
      if (observer() && !['decision_tally', 'form_results'].includes(fn)) fail(READ_ONLY);
      out = { data: clone(RPC[fn](params)), error: null };
    } catch (e) { out = { data: null, error: { message: e.message } }; }
    return Promise.resolve(out);
  },
};
