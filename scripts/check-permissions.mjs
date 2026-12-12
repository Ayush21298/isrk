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
  'voc_items?select=id', 'voc_support?select=item_id', 'portal_settings?select=id'])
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

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
