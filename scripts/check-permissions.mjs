#!/usr/bin/env node
// ISRK portal — permission checks against the local preview database.
// Copyright (c) Ayush Patel. All rights reserved.
//
//   node scripts/setup.mjs --local --demo && node scripts/check-permissions.mjs
//
// Signs in as the sample accounts and tries things each level must NOT be
// able to do (and a few it must). Exits non-zero if any rule is broken.

import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = execSync('npx --yes supabase@latest status -o json', { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString();
const status = JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1));
const API = status.API_URL;
const KEY = status.PUBLISHABLE_KEY || status.ANON_KEY;
const accounts = JSON.parse(readFileSync(join(root, '.local', 'accounts.json'), 'utf8'));

async function http(method, path, token, body) {
  const res = await fetch(API + path, { method, headers: { apikey: KEY, Authorization: `Bearer ${token || KEY}`, 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw new Error(`${res.status} ${data?.message || text}`);
  return data;
}
async function as(key) {
  const s = await http('POST', '/auth/v1/token?grant_type=password', null, { email: accounts[key].email, password: accounts[key].password });
  const t = s.access_token;
  return { id: s.user.id, get: (p) => http('GET', `/rest/v1/${p}`, t), post: (p, b) => http('POST', `/rest/v1/${p}`, t, b),
    patch: (p, b) => http('PATCH', `/rest/v1/${p}`, t, b), del: (p) => http('DELETE', `/rest/v1/${p}`, t), rpc: (f, b) => http('POST', `/rest/v1/rpc/${f}`, t, b) };
}
const anon = { get: (p) => http('GET', `/rest/v1/${p}`), rpc: (f, b) => http('POST', `/rest/v1/rpc/${f}`, null, b) };

let failed = 0; let passed = 0;
const report = (ok, name, detail) => { ok ? passed++ : failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  -> ${detail}`}`); };
// Passes when the call is refused, or returns no rows.
async function denied(name, fn) {
  try { const r = await fn(); report(Array.isArray(r) && r.length === 0, name, `returned ${String(JSON.stringify(r)).slice(0, 160)}`); }
  catch (e) { report(/^4\d\d /.test(e.message), name, `the check itself failed: ${e.message}`); }   // only a refusal from the API counts
}
async function allowed(name, fn, check = () => true) {
  try { const r = await fn(); report(check(r), name, `unexpected result ${String(JSON.stringify(r)).slice(0, 160)}`); } catch (e) { report(false, name, e.message); }
}

const [owner, test, es, rep, embassy, member, pending] = await Promise.all(['owner', 'testadmin', 'es', 'rep', 'embassy', 'member', 'pending'].map(as));
const requests = await owner.get('requests?select=*');
const pendingAt = (level, notBy) => requests.find((r) => r.status === 'pending' && r.steps[r.current_step].level === level && r.created_by !== notBy);
const teams = await owner.get('teams?select=id,name,is_open');
const closedTeam = teams.find((t) => !t.is_open);
const leadership = (await owner.get('discussions?select=id&min_rank=eq.60'))[0];
const foreign = (await owner.get(`discussions?select=id&created_by=neq.${member.id}&min_rank=eq.10&team_id=is.null`))[0];

console.log('\nVisitors (not signed in)');
for (const t of ['profiles?select=id', 'discussions?select=id', 'decisions?select=id', 'requests?select=id', 'finance_entries?select=id', 'audit_log?select=id',
  'teams?select=id', 'organisations?select=id', 'org_positions?select=id', 'comments?select=id', 'mous?select=id', 'groups?select=id', 'sns_posts?select=id', 'workflows?select=id', 'votes?select=voter_id',
  'voc_items?select=id', 'voc_support?select=item_id', 'portal_settings?select=id', 'meetings?select=id', 'meeting_actions?select=id', 'forms?select=id', 'form_responses?select=id',
  'form_respondents?select=form_id', 'documents?select=id', 'document_versions?select=id', 'programs?select=id', 'program_items?select=id', 'program_resources?select=id'])
  await denied(`cannot read ${t.split('?')[0]}`, () => anon.get(t));
await allowed('see only published public posts', () => anon.get('posts?select=status,audience'), (r) => r.length > 0 && r.every((p) => p.status === 'published' && p.audience === 'public'));
await allowed('see only scheduled public events', () => anon.get('events?select=status,audience'), (r) => r.every((e) => ['scheduled', 'completed'].includes(e.status) && e.audience === 'public'));
await denied('cannot list member emails', () => anon.rpc('admin_members', {}));
await denied('cannot cast a vote', async () => anon.rpc('cast_vote', { p_decision: (await owner.get('decisions?select=id&limit=1'))[0].id, p_option: 0 }));

console.log('\nApplicant (account not yet approved)');
await allowed('sees only their own profile', () => pending.get('profiles?select=id'), (r) => r.length === 1 && r[0].id === pending.id);
for (const t of ['discussions', 'decisions', 'teams', 'requests', 'finance_entries', 'groups', 'workflows', 'org_positions'])
  await denied(`cannot read ${t}`, () => pending.get(`${t}?select=id`));
await denied('cannot start a discussion', () => pending.post('discussions', { title: 'x', body: '' }));
await denied('cannot approve themselves', () => pending.patch(`profiles?id=eq.${pending.id}`, { status: 'active' }));

console.log('\nEveryone (ordinary member)');
await denied('cannot raise their own level', () => member.patch(`profiles?id=eq.${member.id}`, { level: 'superadmin' }));
await denied('cannot make themselves owner', () => member.patch(`profiles?id=eq.${member.id}`, { is_owner: true }));
await denied('cannot edit another profile', () => member.patch(`profiles?id=eq.${owner.id}`, { full_name: 'x' }));
await denied('cannot read email addresses', () => member.get('profiles?select=email'));
await denied('cannot use set_member_level', () => member.rpc('set_member_level', { p_member: member.id, p_level: 'admin' }));
await denied('cannot list member emails', () => member.rpc('admin_members', {}));
await denied('cannot read the activity log', () => member.get('audit_log?select=id'));
await denied('cannot see leadership-only discussions', () => member.get('discussions?select=id&min_rank=gte.60'));
await denied('cannot comment on a discussion they cannot see', () => member.post('comments', { entity: 'discussion', entity_id: leadership.id, body: 'x' }));
await denied('cannot open a discussion above their level', () => member.post('discussions', { title: 'x', body: '', min_rank: 60 }));
await denied('cannot delete someone else\'s discussion', () => member.del(`discussions?id=eq.${foreign.id}`));
await allowed('sees only their own finance entries', () => member.get('finance_entries?select=created_by'), (r) => r.length > 0 && r.every((f) => f.created_by === member.id));
await denied('cannot publish a post directly', () => member.post('posts', { title: 'x', body: 'y', status: 'published' }));
await denied('cannot change a post\'s status', () => member.patch(`posts?created_by=eq.${member.id}`, { status: 'published' }));
await denied('cannot approve their own expense by editing it', () => member.patch(`finance_entries?created_by=eq.${member.id}`, { status: 'approved' }));
await denied('cannot create a request row directly', () => member.post('requests', { title: 'x' }));
await denied('cannot act on a step that is not theirs', () => member.rpc('act_on_request', { p_request: pendingAt('executive_secretary', null).id, p_action: 'approve', p_note: '' }));
await denied('cannot read ballots', () => member.get('votes?select=voter_id'));
await denied('cannot edit the org chart', () => member.patch('org_positions?title=eq.President', { holder_name: 'x' }));
await denied('cannot add an org chart position', () => member.post('org_positions', { title: 'x' }));
await denied('cannot register a request type', async () => member.rpc('review_workflow', { p_workflow: (await owner.get('workflows?select=id&status=eq.proposed'))[0].id, p_status: 'registered', p_note: '' }));
await denied('cannot create a pre-registered request type', () => member.post('workflows', { name: 'x', steps: [{ label: 'a', level: 'admin' }], status: 'registered' }));
await denied('cannot propose an approval line with a member-level approver', () => member.post('workflows', { name: 'x', steps: [{ label: 'a', level: 'member' }] }));
await denied('cannot record an MoU', () => member.post('mous', { title: 'x', partner: 'y' }));
await denied('cannot add a social media channel', () => member.post('sns_channels', { platform: 'x' }));
await denied('cannot open an organisation-wide vote', () => member.post('decisions', { title: 'x' }));
await denied('cannot cancel an event', async () => member.rpc('set_event_status', { p_event: (await owner.get('events?select=id&status=eq.scheduled'))[0].id, p_status: 'cancelled' }));
await denied('cannot add themselves to a by-invitation team', () => embassy.post('team_members', { team_id: closedTeam.id, profile_id: embassy.id, role: 'member' }));
await denied('cannot make themselves a team lead', () => embassy.post('team_members', { team_id: teams.find((t) => t.is_open).id, profile_id: embassy.id, role: 'lead' }));
await denied('cannot vote where their level is not eligible', async () => member.rpc('cast_vote', { p_decision: (await owner.get('decisions?select=id&voter_min_rank=eq.60'))[0].id, p_option: 0 }));

console.log('\nExecutive Secretary');
const esOwn = requests.find((r) => r.status === 'pending' && r.created_by === es.id);
await denied('cannot change levels', () => es.rpc('set_member_level', { p_member: member.id, p_level: 'representative' }));
await denied('cannot act on a President step', () => es.rpc('act_on_request', { p_request: pendingAt('president', null).id, p_action: 'approve', p_note: '' }));
if (esOwn) await denied('cannot approve their own request', () => es.rpc('act_on_request', { p_request: esOwn.id, p_action: 'approve', p_note: '' }));
await denied('cannot read member emails', () => es.rpc('admin_members', {}));

console.log('\nAdmin (the shared test account)');
await denied('cannot make anyone an admin', () => test.rpc('set_member_level', { p_member: member.id, p_level: 'admin' }));
await denied('cannot make anyone a superadmin', () => test.rpc('set_member_level', { p_member: member.id, p_level: 'superadmin' }));
await denied('cannot change the owner\'s level', () => test.rpc('set_member_level', { p_member: owner.id, p_level: 'member' }));
await denied('cannot suspend the owner', () => test.rpc('set_member_status', { p_member: owner.id, p_status: 'suspended' }));
await denied('cannot change their own level', () => test.rpc('set_member_level', { p_member: test.id, p_level: 'president' }));
await denied('cannot act on an Executive Secretary step', () => test.rpc('act_on_request', { p_request: pendingAt('executive_secretary', null).id, p_action: 'approve', p_note: '' }));
await denied('cannot edit a profile directly', () => test.patch(`profiles?id=eq.${member.id}`, { level: 'president' }));
await allowed('can move a member below Admin, and back', async () => {
  await test.rpc('set_member_level', { p_member: member.id, p_level: 'representative' });
  await test.rpc('set_member_level', { p_member: member.id, p_level: 'member' });
});
await allowed('can list member emails', () => test.rpc('admin_members', {}), (r) => r.length >= 10);

console.log('\nOwner');
await allowed('can grant and remove Superadmin', async () => {
  await owner.rpc('set_member_level', { p_member: rep.id, p_level: 'superadmin' });
  await owner.rpc('set_member_level', { p_member: rep.id, p_level: 'representative' });
});
await denied('cannot be demoted, even by themselves', () => owner.rpc('set_member_level', { p_member: owner.id, p_level: 'member' }));
await allowed('there is exactly one owner', () => owner.get('profiles?select=id&is_owner=eq.true'), (r) => r.length === 1 && r[0].id === owner.id);

console.log('\nDemo settings and preferences');
await allowed('a member can read the Demo settings', () => member.get('portal_settings?select=demo_visible,demo_default'), (r) => r.length === 1);
await denied('a member cannot change the Demo settings', () => member.rpc('set_demo_settings', { p_visible: false, p_default: false }));
await denied('a member cannot edit the settings row directly', () => member.patch('portal_settings?id=eq.true', { demo_default: false }));
await allowed('an admin can change the Demo settings', async () => {
  await test.rpc('set_demo_settings', { p_visible: true, p_default: false });
  const off = (await member.get('portal_settings?select=demo_default'))[0].demo_default;
  await test.rpc('set_demo_settings', { p_visible: true, p_default: true });
  return off;
}, (off) => off === false);
await allowed('a member can save their own Demo choice', () => member.patch(`profiles?id=eq.${member.id}&select=id`, { demo_pref: false }), (r) => r.length === 1);
await denied("a member cannot set another member's Demo choice", () => member.patch(`profiles?id=eq.${rep.id}&select=id`, { demo_pref: false }));
await member.patch(`profiles?id=eq.${member.id}&select=id`, { demo_pref: null });

console.log('\nVOC corner');
const priv = (await owner.get('voc_items?select=id,created_by&is_private=eq.true'))[0];
const openVoc = (await owner.get(`voc_items?select=id,created_by&is_private=eq.false&status=eq.new&created_by=neq.${member.id}`))[0];
await denied('a member cannot read another member\'s private entry', () => member.get(`voc_items?select=id&id=eq.${priv.id}`));
await allowed('the Executive Secretary can read private entries', () => es.get(`voc_items?select=id&id=eq.${priv.id}`), (r) => r.length === 1);
await denied('a waiting applicant cannot read the VOC corner', () => pending.get('voc_items?select=id'));
await denied('a waiting applicant cannot add an entry', () => pending.post('voc_items', { title: 'x' }));
await denied('a member cannot reply to an entry', () => member.rpc('respond_voc', { p_item: openVoc.id, p_status: 'done', p_response: 'x' }));
await denied('a member cannot set the status or reply directly', () => member.patch(`voc_items?id=eq.${openVoc.id}`, { status: 'done' }));
await denied("a member cannot edit another member's entry", () => member.patch(`voc_items?id=eq.${openVoc.id}`, { title: 'changed' }));
await denied("a member cannot remove another member's entry", () => member.del(`voc_items?id=eq.${openVoc.id}`));
await denied('a member cannot add an entry in another name', () => member.post('voc_items', { title: 'x', created_by: rep.id }));
await denied("a member cannot agree in another member's name", () => member.post('voc_support', { item_id: openVoc.id, profile_id: rep.id }));
await denied("a member cannot agree with an entry they cannot see", () => member.post('voc_support', { item_id: priv.id }));

console.log('\nPhotos');
await denied("a member cannot mark a photo on another member's profile", () => member.rpc('set_member_photo', { p_member: rep.id, p_has_photo: true }));
await denied('a member cannot set the photo field directly', () => member.patch(`profiles?id=eq.${member.id}&select=id`, { photo_at: new Date().toISOString() }));
await denied('a waiting applicant cannot set a photo', () => pending.rpc('set_member_photo', { p_member: pending.id, p_has_photo: true }));
const jpeg = Uint8Array.from(atob('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/yQALCAABAAEBAREA/8wABgAQEAX/2gAIAQEAAD8A0s8g/9k='), (c) => c.charCodeAt(0));
const upload = async (who, name, method = 'POST') => {
  const s = await http('POST', '/auth/v1/token?grant_type=password', null, { email: accounts[who].email, password: accounts[who].password });
  const res = await fetch(`${API}/storage/v1/object/avatars/${name}`, { method, headers: { apikey: KEY, Authorization: `Bearer ${s.access_token}`, 'Content-Type': 'image/jpeg', 'x-upsert': 'true' }, body: method === 'DELETE' ? undefined : jpeg });
  if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 120)}`);
  return res.json();
};
await allowed('a member can upload their own photo', () => upload('member', `${member.id}.jpg`));
await denied("a member cannot upload a photo over another member's", () => upload('member', `${rep.id}.jpg`));
await denied('a member cannot upload under any other name', () => upload('member', 'anything.jpg'));
await denied('a waiting applicant cannot upload a photo', () => upload('pending', `${pending.id}.jpg`));
await allowed("an admin can replace a member's photo", () => upload('testadmin', `${member.id}.jpg`));
await denied("a member cannot remove another member's photo", async () => { await upload('rep', `${member.id}.jpg`, 'DELETE'); return [{ removed: true }]; });
await allowed("an admin can remove a member's photo", async () => { await upload('testadmin', `${member.id}.jpg`, 'DELETE'); await test.rpc('set_member_photo', { p_member: member.id, p_has_photo: false }); });
await denied('a visitor cannot upload a photo', async () => {
  const res = await fetch(`${API}/storage/v1/object/avatars/${member.id}.jpg`, { method: 'POST', headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'image/jpeg' }, body: jpeg });
  if (!res.ok) throw new Error(`${res.status} refused`);
  return [{ uploaded: true }];
});

const tester = await as('testuser');
const vp = await as('vp');
const one = async (who, path) => (await who.get(path))[0];

console.log('\nMeetings and minutes');
const mPub = await one(owner, 'meetings?select=id,title&status=eq.published&kind=eq.committee');
const mDraft = await one(owner, 'meetings?select=id&status=eq.draft');
const aTester = await one(owner, `meeting_actions?select=id,meeting_id&owner_id=eq.${tester.id}&meeting_id=eq.${mPub.id}`);
const aOther = await one(owner, `meeting_actions?select=id&owner_id=eq.${rep.id}&meeting_id=eq.${mPub.id}`);
await allowed('a member reads published minutes', () => member.get(`meetings?select=id&id=eq.${mPub.id}`), (r) => r.length === 1);
await denied('a member cannot read draft minutes', () => member.get(`meetings?select=id&id=eq.${mDraft.id}`));
await denied('a waiting applicant cannot read minutes', () => pending.get('meetings?select=id'));
await denied('a member cannot record an organisation-wide meeting', () => member.post('meetings', { title: 'x' }));
await denied("a member cannot edit someone else's minutes", () => member.patch(`meetings?id=eq.${mPub.id}&select=id`, { minutes: 'changed' }));
await denied('a member cannot unpublish minutes', () => member.patch(`meetings?id=eq.${mPub.id}&select=id`, { status: 'draft' }));
await denied('a member cannot delete minutes', () => member.del(`meetings?id=eq.${mPub.id}`));
await denied('a member cannot add an action item to a meeting they do not keep', () => member.post('meeting_actions', { meeting_id: mPub.id, title: 'x' }));
await denied("a member cannot change another member's action item", () => member.patch(`meeting_actions?id=eq.${aOther.id}&select=id`, { status: 'done' }));
await allowed('the owner of an action item can mark it done', () => tester.patch(`meeting_actions?id=eq.${aTester.id}&select=id`, { status: 'done' }), (r) => r.length === 1);
await tester.patch(`meeting_actions?id=eq.${aTester.id}&select=id`, { status: 'open' });
await denied('a member cannot remove an action item', () => member.del(`meeting_actions?id=eq.${aOther.id}`));
await allowed('a member can comment on minutes they can see', async () => { const c = await member.post('comments', { entity: 'meeting', entity_id: mPub.id, body: 'Noted.' }); await member.del(`comments?id=eq.${c[0].id}`); });
await denied('a member cannot comment on draft minutes', () => member.post('comments', { entity: 'meeting', entity_id: mDraft.id, body: 'x' }));

console.log('\nForms and surveys');
const fReg = await one(owner, 'forms?select=id,fields&kind=eq.registration');
const fAnon = await one(owner, 'forms?select=id&anonymous=eq.true');
const fVol = await one(owner, 'forms?select=id&title=like.Volunteers*');
const fClosed = await one(owner, 'forms?select=id&status=eq.closed');
const fDraft = await one(owner, 'forms?select=id&status=eq.draft');
await denied('a member cannot read a draft form', () => member.get(`forms?select=id&id=eq.${fDraft.id}`));
await denied('a member cannot create an organisation-wide form', () => member.post('forms', { title: 'x', fields: [] }));
await denied("a member cannot change someone else's form", () => member.patch(`forms?id=eq.${fReg.id}&select=id`, { status: 'closed' }));
await denied('a member cannot delete a form', () => member.del(`forms?id=eq.${fReg.id}`));
await denied('answers cannot be written straight into the table', () => member.post('form_responses', { form_id: fReg.id, answers: { attend: 'Yes' } }));
await allowed('a member reads only their own answer', () => member.get(`form_responses?select=respondent_id&form_id=eq.${fReg.id}`), (r) => r.length === 1 && r[0].respondent_id === member.id);
await allowed("a form's owner reads every answer", () => rep.get(`form_responses?select=id&form_id=eq.${fReg.id}`), (r) => r.length === 5);
await allowed('answers to an anonymous form carry no names, even for its owner and admins', async () => [...await es.get(`form_responses?select=respondent_id&form_id=eq.${fAnon.id}`), ...await owner.get(`form_responses?select=respondent_id&form_id=eq.${fAnon.id}`)],
  (r) => r.length === 8 && r.every((x) => x.respondent_id === null));
await allowed('nobody can list who answered an anonymous form', () => owner.get(`form_respondents?select=profile_id&form_id=eq.${fAnon.id}`), (r) => r.every((x) => x.profile_id === owner.id));
await denied('a member cannot delete an answer', () => member.del(`form_responses?form_id=eq.${fReg.id}`));
await denied('a required question cannot be skipped', () => tester.rpc('submit_form', { p_form: fReg.id, p_answers: { guests: '2' } }));
await denied('a choice that is not on the list is refused', () => tester.rpc('submit_form', { p_form: fReg.id, p_answers: { attend: 'Yes', meal: 'Steak' } }));
await allowed('a question hidden by its condition is not required', () => tester.rpc('submit_form', { p_form: fReg.id, p_answers: { attend: 'No', meal: 'Steak' } }), (r) => typeof r === 'string');
await allowed('...and its answer is not stored', () => tester.get(`form_responses?select=answers&form_id=eq.${fReg.id}`), (r) => r.length === 1 && !('meal' in r[0].answers) && r[0].answers.attend === 'No');
await allowed('an answer can be changed while the form allows it', async () => { await tester.rpc('submit_form', { p_form: fReg.id, p_answers: { attend: 'Yes', meal: 'Vegan', guests: '1' } }); return tester.get(`form_responses?select=answers&form_id=eq.${fReg.id}`); },
  (r) => r.length === 1 && r[0].answers.meal === 'Vegan');
await denied('an anonymous form cannot be answered twice', () => member.rpc('submit_form', { p_form: fAnon.id, p_answers: { overall: '1' } }));
await denied('a closed form takes no answers', () => embassy.rpc('submit_form', { p_form: fClosed.id, p_answers: { day: 'Monday' } }));
await denied('a waiting applicant cannot answer a form', () => pending.rpc('submit_form', { p_form: fReg.id, p_answers: { attend: 'No' } }));
await denied('a visitor cannot answer a form', () => anon.rpc('submit_form', { p_form: fReg.id, p_answers: { attend: 'No' } }));
await denied("results kept for the owners are refused to others", () => member.rpc('form_results', { p_form: fVol.id }));
const fNew = (await rep.post('forms', { title: 'Check: results for respondents', status: 'open', results_to: 'respondents', fields: [{ id: 'ok', type: 'yesno', label: 'OK?', required: true }] }))[0];
await denied('results for respondents are refused until you answer', () => member.rpc('form_results', { p_form: fNew.id }));
await allowed('...and shown once you have', async () => { await member.rpc('submit_form', { p_form: fNew.id, p_answers: { ok: 'Yes' } }); return member.rpc('form_results', { p_form: fNew.id }); }, (r) => r.total === 1 && r.fields.ok.counts.Yes === 1);
await rep.del(`forms?id=eq.${fNew.id}`);
await allowed('results open to respondents are shown after answering', () => member.rpc('form_results', { p_form: fReg.id }), (r) => r.total === 6 && r.fields.attend.counts.Yes === 5);
await denied('a form cannot be made anonymous or named after it is created', () => rep.patch(`forms?id=eq.${fReg.id}&select=id`, { anonymous: true }));
await denied('questions without choices are refused', () => rep.patch(`forms?id=eq.${fReg.id}&select=id`, { fields: [{ id: 'a', type: 'choice', label: 'Pick', options: [] }] }));

console.log('\nDocuments');
const dGuide = await one(owner, 'documents?select=id,version&kind=eq.guide');
const dScript = await one(owner, 'documents?select=id&kind=eq.script');
const dDraft = await one(owner, 'documents?select=id&status=eq.draft');
await denied('a member cannot read a leadership draft', () => member.get(`documents?select=id&id=eq.${dDraft.id}`));
await denied('a member cannot add an organisation-wide document', () => member.post('documents', { title: 'x' }));
await allowed('a document open to its audience can be edited by a member, and keeps the old version', async () => {
  await member.patch(`documents?id=eq.${dGuide.id}&select=id`, { body: 'Edited by a member.' });
  return [await one(owner, `documents?select=version,updated_by&id=eq.${dGuide.id}`), await owner.get(`document_versions?select=version&document_id=eq.${dGuide.id}`)];
}, ([d, v]) => d.version === dGuide.version + 1 && d.updated_by === member.id && v.length === dGuide.version);
await denied('...but that member cannot change its sharing settings', () => member.patch(`documents?id=eq.${dGuide.id}&select=id`, { editors: 'owners' }));
await denied('...or archive it', () => member.patch(`documents?id=eq.${dGuide.id}&select=id`, { status: 'archived' }));
await denied('a document kept for its owners cannot be edited by others', () => member.patch(`documents?id=eq.${dScript.id}&select=id`, { body: 'x' }));
await allowed('its second owner can edit it', () => tester.patch(`documents?id=eq.${dScript.id}&select=id`, { folder: 'Events' }), (r) => r.length === 1);
await denied('a member cannot delete a document', () => member.del(`documents?id=eq.${dGuide.id}`));
await denied('the history cannot be rewritten', () => member.post('document_versions', { document_id: dGuide.id, version: 9, title: 'x', body: 'x', saved_at: new Date().toISOString() }));
await denied('the history cannot be deleted', () => owner.del(`document_versions?document_id=eq.${dGuide.id}`));

console.log('\nPrograms');
const prog = await one(owner, 'programs?select=id&status=eq.rehearsal');
const itMember = await one(owner, `program_items?select=id&program_id=eq.${prog.id}&owner_id=eq.${member.id}`);
const itOther = await one(owner, `program_items?select=id&program_id=eq.${prog.id}&owner_id=eq.${es.id}`);
const resOther = await one(owner, `program_resources?select=id&program_id=eq.${prog.id}&owner_id=eq.${vp.id}`);
await denied('a member cannot create an organisation-wide program', () => member.post('programs', { title: 'x' }));
await denied("a member cannot change someone else's program", () => member.patch(`programs?id=eq.${prog.id}&select=id`, { status: 'done' }));
await denied('a member cannot add a part to the running order', () => member.post('program_items', { program_id: prog.id, title: 'x' }));
await allowed('the owner of a part can update it', () => member.patch(`program_items?id=eq.${itMember.id}&select=id`, { status: 'ready' }), (r) => r.length === 1);
await allowed('someone assigned to a part can update it', () => tester.patch(`program_items?id=eq.${itMember.id}&select=id`, { status: 'in_progress' }), (r) => r.length === 1);
await denied("a member cannot update someone else's part", () => member.patch(`program_items?id=eq.${itOther.id}&select=id`, { status: 'ready' }));
await denied('a member cannot remove a part', () => member.del(`program_items?id=eq.${itMember.id}`));
let offered;
await allowed('a member can offer material for a program', async () => { offered = await member.post('program_resources', { program_id: prog.id, title: 'Spare speaker', kind: 'equipment' }); return offered; }, (r) => r.length === 1);
await denied("a member cannot change someone else's material", () => member.patch(`program_resources?id=eq.${resOther.id}&select=id`, { status: 'ready' }));
await denied("a member cannot remove someone else's material", () => member.del(`program_resources?id=eq.${resOther.id}`));
await allowed('...but can remove what they added', () => member.del(`program_resources?id=eq.${offered[0].id}`), (r) => r.length === 1);
await denied('a waiting applicant cannot read programs', () => pending.get('programs?select=id'));

console.log('\nExports');
await denied('a member cannot record an export', () => member.rpc('log_export', { p_format: 'xlsx', p_sections: ['Members'] }));
await denied('the Executive Secretary cannot record an export', () => es.rpc('log_export', { p_format: 'csv', p_sections: ['Members'] }));
await denied('an unknown format is refused', () => test.rpc('log_export', { p_format: 'exe', p_sections: [] }));
await allowed('an admin export is written to the activity log', async () => { await test.rpc('log_export', { p_format: 'json', p_sections: ['Members', 'Finance'] }); return owner.get('audit_log?select=summary&action=eq.export'); }, (r) => r.length === 1 && r[0].summary === 'JSON: Members, Finance');
await denied('a member cannot list member emails for an export', () => member.rpc('admin_members', {}));

console.log('\nEmbassy (read-only observer)');
const teamTalk = (await owner.get('discussions?select=id,team_id&team_id=not.is.null&min_rank=eq.10'))[0];
await allowed('sees a team discussion without being on the team', () => embassy.get(`discussions?select=id&id=eq.${teamTalk.id}`), (r) => r.length === 1);
await allowed('sees leadership discussions', () => embassy.get(`discussions?select=id&id=eq.${leadership.id}`), (r) => r.length === 1);
await allowed('sees requests in progress', () => embassy.get('requests?select=id&status=eq.pending'), (r) => r.length > 0);
await allowed('sees the ledger', () => embassy.get('finance_entries?select=id'), (r) => r.length > 0);
await denied('does not see draft minutes', async () => embassy.get(`meetings?select=id&id=eq.${(await owner.get('meetings?select=id&status=eq.draft'))[0].id}`));
await denied('does not see the activity log', () => embassy.get('audit_log?select=id'));
await denied('does not see member email addresses', () => embassy.rpc('admin_members', {}));
await denied('cannot start a discussion', () => embassy.post('discussions', { title: 'x', body: 'y' }));
await denied('cannot comment', () => embassy.post('comments', { entity: 'discussion', entity_id: teamTalk.id, body: 'x' }));
await denied('cannot vote', async () => embassy.rpc('cast_vote', { p_decision: (await owner.get('decisions?select=id&status=eq.open&kind=eq.vote&voter_min_rank=eq.10'))[0].id, p_option: 0 }));
await denied('cannot answer a form', async () => embassy.rpc('submit_form', { p_form: (await owner.get('forms?select=id&status=eq.open'))[0].id, p_answers: {} }));
await denied('cannot reply to an event', async () => embassy.post('event_rsvps', { event_id: (await owner.get('events?select=id&status=eq.scheduled'))[0].id, profile_id: embassy.id, response: 'going' }));
await denied('cannot raise a request', async () => embassy.rpc('submit_request', { p_workflow: (await owner.get('workflows?select=id&status=eq.registered'))[0].id, p_title: 'x', p_details: '', p_data: {}, p_entity_id: null }));
await denied('cannot join a team', () => embassy.post('team_members', { team_id: teams.find((t) => t.is_open).id, profile_id: embassy.id, role: 'member' }));
await denied('cannot share feedback in the VOC corner', () => embassy.post('voc_items', { title: 'x', body: 'y' }));
await allowed('can edit its own profile', () => embassy.patch(`profiles?id=eq.${embassy.id}&select=id`, { bio: 'Advisory member of the Board.' }), (r) => r.length === 1);
await denied('cannot change its own level', () => embassy.patch(`profiles?id=eq.${embassy.id}&select=id`, { level: 'admin' }));

console.log('\nWho sees each section');
const sectionOf = async (key) => (await owner.get(`section_access?select=min_rank,embassy&key=eq.${key}`))[0];
await denied('visitors cannot read the settings', () => anon.get('section_access?select=key'));
await denied('a member cannot change them', () => member.rpc('set_section_access', { p_key: 'finance', p_min_rank: 10, p_embassy: true }));
await denied('the Embassy cannot change them', () => embassy.rpc('set_section_access', { p_key: 'finance', p_min_rank: 10, p_embassy: true }));
await denied('nobody can write to the table directly', () => test.patch('section_access?key=eq.finance&select=key', { embassy: false }));
await allowed('an admin hides Finance from the Embassy', async () => { await test.rpc('set_section_access', { p_key: 'finance', p_min_rank: 10, p_embassy: false }); return sectionOf('finance'); }, (r) => r.embassy === false);
await denied('...and the Embassy then reads nothing from it', () => embassy.get('finance_entries?select=id'));
await allowed('...while leadership still does', () => es.get('finance_entries?select=id'), (r) => r.length > 0);
await allowed('an admin limits Discussions to Representatives and above', async () => { await test.rpc('set_section_access', { p_key: 'discussions', p_min_rank: 50, p_embassy: true }); return sectionOf('discussions'); }, (r) => r.min_rank === 50);
await denied('...and a member reads none, not even their own', () => member.get('discussions?select=id'));
await denied('...nor the comments on them', () => member.get('comments?select=id&entity=eq.discussion'));
await denied('...and cannot post into the closed section', () => member.post('discussions', { title: 'x', body: 'y' }));
await allowed('...a representative still reads them', () => rep.get('discussions?select=id'), (r) => r.length > 0);
await allowed('...and so does the Embassy', () => embassy.get('discussions?select=id'), (r) => r.length > 0);
await allowed('admins always see a closed section', async () => { await test.rpc('set_section_access', { p_key: 'mous', p_min_rank: 90, p_embassy: false }); return test.get('mous?select=id'); }, (r) => r.length > 0);
await denied('an unknown level is refused', () => test.rpc('set_section_access', { p_key: 'mous', p_min_rank: 40, p_embassy: true }));
for (const key of ['finance', 'discussions', 'mous']) await owner.rpc('set_section_access', { p_key: key, p_min_rank: 10, p_embassy: true });
await allowed('every change is written to the activity log', () => owner.get('audit_log?select=id&action=eq.set_section'), (r) => r.length >= 6);

console.log('\nWhat admins may do (set by the superadmin)');
const power = (key, on) => owner.rpc('set_admin_power', { p_key: key, p_allowed: on });
await denied('an admin cannot change the permissions', () => test.rpc('set_admin_power', { p_key: 'override', p_allowed: true }));
await denied('nobody can write to the table directly', () => test.patch('admin_powers?key=eq.override&select=key', { allowed: true }));
await denied('an admin cannot suspend the owner', () => test.rpc('set_member_status', { p_member: owner.id, p_status: 'suspended' }));
await denied('an admin cannot change the owner\'s level', () => test.rpc('set_member_level', { p_member: owner.id, p_level: 'member' }));
await denied('an admin cannot change a superadmin\'s photo', () => test.rpc('set_member_photo', { p_member: owner.id, p_has_photo: false }));
await denied('an admin cannot override an approval step by default', () => test.rpc('act_on_request', { p_request: pendingAt('president', test.id).id, p_action: 'approve', p_note: '' }));
await power('members', false);
await denied('with "members" reserved, an admin cannot change a level', () => test.rpc('set_member_level', { p_member: member.id, p_level: 'representative' }));
await denied('...or suspend a member', () => test.rpc('set_member_status', { p_member: member.id, p_status: 'suspended' }));
await allowed('...while the superadmin still can', async () => { await owner.rpc('set_member_level', { p_member: member.id, p_level: 'member' }); return true; });
await power('members', true);
await power('org_chart', false);
await denied('with "org chart" reserved, an admin cannot add a position', () => test.post('org_positions', { title: 'x', tier: 'board' }));
await denied('...or remove one', async () => test.del(`org_positions?id=eq.${(await owner.get('org_positions?select=id&tier=eq.regional_representative'))[0].id}&select=id`));
await power('org_chart', true);
await allowed('with it allowed again, an admin edits the org chart', async () => { const [p] = await test.post('org_positions', { title: 'Temporary', tier: 'board', sort: 9 }); await test.del(`org_positions?id=eq.${p.id}`); return true; });
await power('visibility', false);
await denied('with "visibility" reserved, an admin cannot change who sees a section', () => test.rpc('set_section_access', { p_key: 'finance', p_min_rank: 10, p_embassy: false }));
await power('visibility', true);
await power('demo', false);
await denied('with "demo" reserved, an admin cannot change the Demo settings', () => test.rpc('set_demo_settings', { p_visible: true, p_default: true }));
await power('demo', true);
await power('exports', false);
await denied('with "exports" reserved, an admin cannot export', () => test.rpc('log_export', { p_format: 'json', p_sections: ['Members'] }));
await power('exports', true);
await power('photos', false);
await denied('with "photos" reserved, an admin cannot change a member\'s photo', () => test.rpc('set_member_photo', { p_member: member.id, p_has_photo: false }));
await allowed('...but can still change their own', async () => { await test.rpc('set_member_photo', { p_member: test.id, p_has_photo: false }); return true; });
await power('photos', true);
await power('decisions', false);
const someVote = (await owner.get(`decisions?select=id&status=eq.open&kind=eq.vote&created_by=neq.${test.id}`))[0];
await denied('with "decisions" reserved, an admin cannot close somebody else\'s vote', () => test.rpc('close_decision', { p_decision: someVote.id, p_outcome: 'x', p_cancel: false }));
await power('decisions', true);
await power('override', true);
await allowed('with "override" allowed, an admin approves a step on another level\'s behalf, and it is recorded', async () => {
  const r = pendingAt('president', test.id); await test.rpc('act_on_request', { p_request: r.id, p_action: 'approve', p_note: 'On behalf of the President.' });
  return owner.get(`request_actions?select=override&request_id=eq.${r.id}&actor=eq.${test.id}`); }, (r) => r.length === 1 && r[0].override === true);
await power('override', false);
await allowed('permission changes are written to the activity log', () => owner.get('audit_log?select=id&action=eq.set_admin_power'), (r) => r.length >= 14);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
