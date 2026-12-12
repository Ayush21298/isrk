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
  'teams?select=id', 'organisations?select=id', 'org_positions?select=id', 'comments?select=id', 'mous?select=id', 'groups?select=id', 'sns_posts?select=id', 'workflows?select=id', 'votes?select=voter_id'])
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

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
