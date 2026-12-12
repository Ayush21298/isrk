#!/usr/bin/env node
// ISRK portal — account setup and (optionally) sample data.
// Copyright (c) Ayush Patel. All rights reserved.
//
//   node scripts/setup.mjs --local --demo     local preview: accounts + sample data
//   node scripts/setup.mjs                    hosted project: owner, the two test accounts and the Embassy
//   node scripts/setup.mjs --only=embassy     create or repair just that account, leaving the others alone
//
// For a hosted project set ISRK_API_URL, ISRK_PUBLIC_KEY and ISRK_SERVICE_KEY
// in the environment. The service key is a secret: never commit it.
// Passwords are generated once and kept in .local/accounts.json (git-ignored).

import { execSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = new Set(process.argv.slice(2));
const LOCAL = args.has('--local');
const DEMO = args.has('--demo');
const ONLY = ([...args].find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);

let API = process.env.ISRK_API_URL;
let PUBLIC_KEY = process.env.ISRK_PUBLIC_KEY;
let SERVICE_KEY = process.env.ISRK_SERVICE_KEY;
if (LOCAL) {
  const out = execSync('npx --yes supabase@latest status -o json', { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString();
  const status = JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1));
  API = status.API_URL;
  PUBLIC_KEY = status.PUBLISHABLE_KEY || status.ANON_KEY;
  SERVICE_KEY = status.SERVICE_ROLE_KEY;
}
if (!API || !PUBLIC_KEY || !SERVICE_KEY) {
  console.error('Set ISRK_API_URL, ISRK_PUBLIC_KEY and ISRK_SERVICE_KEY, or pass --local.');
  process.exit(1);
}
if (LOCAL) {
  // Settings for the local preview (git-ignored): jekyll serve --config _config.yml,_config.local.yml
  writeFileSync(join(root, '_config.local.yml'),
    `# Written by scripts/setup.mjs --local. Not committed.\nurl: http://localhost:4100\nsupabase_url: "${API}"\nsupabase_key: "${PUBLIC_KEY}"\nportal_env: local\n`);
}
if (DEMO && !LOCAL && !args.has('--demo-on-hosted')) {
  console.error('Sample data is for the local preview. Pass --demo-on-hosted if you really want it on a hosted project.');
  process.exit(1);
}

// ---------------------------------------------------------------------------
const localDir = join(root, '.local');
const accountsFile = join(localDir, LOCAL ? 'accounts.json' : 'accounts.hosted.json');
mkdirSync(localDir, { recursive: true });
const saved = existsSync(accountsFile) ? JSON.parse(readFileSync(accountsFile, 'utf8')) : {};
const secret = (n) => randomBytes(n).toString('base64url');

const ACCOUNTS = [
  { key: 'owner', email: process.env.ISRK_OWNER_EMAIL || 'contact@ayushpatel.com', name: 'Ayush Patel',
    level: 'superadmin', owner: true, affiliation: 'Owner & Superadmin', city: 'Seoul' },
  // Two shared walkthrough accounts: one sees the portal as an admin, the
  // other as an ordinary member. Suspend both before real members join.
  { key: 'testadmin', email: process.env.ISRK_TEST_ADMIN_EMAIL || 'isrk.testadmin@ayushpatel.com', name: 'ISRK Test Admin',
    level: 'admin', affiliation: 'Shared test account', city: 'Seoul', short: true },
  { key: 'testuser', email: process.env.ISRK_TEST_USER_EMAIL || 'isrk.testuser@ayushpatel.com', name: 'ISRK Test User',
    level: 'member', affiliation: 'Shared test account', city: 'Seoul', short: true },
  // The Embassy's own login: read-only, with its picture and its seat on the Board.
  { key: 'embassy', email: process.env.ISRK_EMBASSY_EMAIL || 'isrk.embassy@ayushpatel.com', name: 'Embassy of India, Seoul',
    level: 'embassy', affiliation: 'Advisory member of the Board', city: 'Seoul', short: true,
    photo: 'assets/img/embassy.jpg', seat: 'Embassy of India' },
];
const DEMO_ACCOUNTS = [
  ['president', 'president', 'Demo President'],
  ['vp', 'vice_president', 'Demo Vice President'],
  ['vp2', 'vice_president', 'Demo Vice President (Culture)'],
  ['vp3', 'vice_president', 'Demo Vice President (Sports)'],
  ['es', 'executive_secretary', 'Demo Executive Secretary'],
  ['es2', 'executive_secretary', 'Demo Secretary (Events)'],
  ['es3', 'executive_secretary', 'Demo Secretary (Media)'],
  ['es4', 'executive_secretary', 'Demo Secretary (Sports)'],
  ['es5', 'executive_secretary', 'Demo Secretary (Outreach)'],
  ['rep', 'representative', 'Demo Representative'],
  ['member', 'member', 'Demo Member'],
  ['pending', 'member', 'Demo Applicant'],
].map(([key, level, name]) => ({
  key, level, name, email: `demo-${key}@isrk.test`, affiliation: 'Sample account', city: 'Seoul',
  short: true, pending: key === 'pending',
}));

async function http(method, path, { token, body, key = PUBLIC_KEY, prefer } = {}) {
  const res = await fetch(API + path, {
    method,
    headers: {
      apikey: key, Authorization: `Bearer ${token || key}`,
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(prefer ? { Prefer: prefer } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const err = new Error(`${method} ${path} -> ${res.status} ${data?.message || data?.msg || data?.error_description || text}`);
    err.status = res.status; err.data = data;
    throw err;
  }
  return data;
}
const admin = (method, path, body) => http(method, path, { key: SERVICE_KEY, body, prefer: 'return=representation' });

async function ensureAccount(a) {
  const password = saved[a.key]?.password || (a.short ? `isrk-${secret(6)}` : secret(18));
  const meta = { full_name: a.name, affiliation: a.affiliation, city: a.city };
  let id;
  try {
    const u = await admin('POST', '/auth/v1/admin/users', { email: a.email, password, email_confirm: true, user_metadata: meta });
    id = u.id;
  } catch (e) {
    if (e.status !== 422 && e.status !== 400) throw e;
    const list = await admin('GET', '/auth/v1/admin/users?page=1&per_page=1000');
    const found = (list.users || list).find((u) => u.email === a.email);
    if (!found) throw e;
    id = found.id;
    await admin('PUT', `/auth/v1/admin/users/${id}`, { password, user_metadata: meta });
  }
  await admin('PATCH', `/rest/v1/profiles?id=eq.${id}`, {
    full_name: a.name, affiliation: a.affiliation, city: a.city, level: a.level,
    status: a.pending ? 'pending' : 'active', ...(a.owner ? { is_owner: true } : {}),
  });
  if (a.photo) {
    // A picture and a seat on the org chart, unless somebody has already set them.
    const [profile] = await admin('GET', `/rest/v1/profiles?select=photo_at&id=eq.${id}`);
    if (profile && !profile.photo_at) {
      const res = await fetch(`${API}/storage/v1/object/avatars/${id}.jpg`, { method: 'POST', body: readFileSync(join(root, a.photo)),
        headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, 'Content-Type': 'image/jpeg', 'x-upsert': 'true' } });
      if (!res.ok) throw new Error(`Photo upload failed: ${res.status} ${await res.text()}`);
      await admin('PATCH', `/rest/v1/profiles?id=eq.${id}`, { photo_at: new Date().toISOString() });
    }
  }
  if (a.seat) {
    await admin('PATCH', `/rest/v1/org_positions?title=eq.${encodeURIComponent(a.seat)}&holder_profile_id=is.null&holder_org_id=is.null`, { holder_profile_id: id });
  }
  saved[a.key] = { email: a.email, password, name: a.name, level: a.level };
  return { ...a, id, password };
}

async function signIn(a) {
  const s = await http('POST', '/auth/v1/token?grant_type=password', { body: { email: a.email, password: a.password } });
  const token = s.access_token;
  return {
    id: a.id, name: a.name,
    add: async (table, row) => (await http('POST', `/rest/v1/${table}`, { token, body: row, prefer: 'return=representation' }))[0],
    get: (query) => http('GET', `/rest/v1/${query}`, { token }),
    patch: (query, row) => http('PATCH', `/rest/v1/${query}`, { token, body: row }),
    rpc: (fn, params) => http('POST', `/rest/v1/rpc/${fn}`, { token, body: params }),
  };
}

// ---------------------------------------------------------------------------
const accounts = {};
for (const a of [...ACCOUNTS, ...(DEMO ? DEMO_ACCOUNTS : [])]) {
  if (ONLY.length && !ONLY.includes(a.key)) continue;   // an existing account keeps its password and profile
  accounts[a.key] = await ensureAccount(a);
}
writeFileSync(accountsFile, JSON.stringify(saved, null, 2) + '\n', { mode: 0o600 });
console.log(`Accounts ready (${Object.keys(accounts).length}). Passwords: ${accountsFile}`);

if (DEMO) await seedDemo();

async function seedDemo() {
  const owner = await signIn(accounts.owner);
  if ((await owner.get('discussions?select=id&limit=1')).length) {
    console.log('Sample data already present; skipped.');
    return;
  }
  const [test, tester, president, vp, es, rep, member, vp2, vp3, es2, es3, es4, es5] = await Promise.all(
    ['testadmin', 'testuser', 'president', 'vp', 'es', 'rep', 'member', 'vp2', 'vp3', 'es2', 'es3', 'es4', 'es5'].map((k) => signIn(accounts[k])));
  const embassy = accounts.embassy;   // read-only: it is assigned things, and does nothing itself
  const workflows = Object.fromEntries((await owner.get('workflows?select=id,key&key=not.is.null')).map((w) => [w.key, w.id]));
  const day = 86400000;
  const at = (days, h = 18, m = 0) => {   // a time `days` from today, in Korea Standard Time
    const d = new Date(Date.now() + days * day);
    return `${d.toISOString().slice(0, 10)}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00+09:00`;
  };
  const on = (days) => new Date(Date.now() + days * day).toISOString().slice(0, 10);
  const submit = (who, key, title, entityId, details = '', data = {}) => who.rpc('submit_request',
    { p_workflow: workflows[key] || key, p_title: title, p_details: details, p_data: data, p_entity_id: entityId });
  const approve = async (request, ...approvers) => {
    for (const who of approvers) await who.rpc('act_on_request', { p_request: request, p_action: 'approve', p_note: '' });
  };
  const comment = (who, entity, id, body) => who.add('comments', { entity, entity_id: id, body });

  // Organisations: MoU partners named on isrk.in, plus a sample association.
  const orgs = {};
  for (const [name, short_name, kind, city] of [
    ['Embassy of India, Seoul', 'Embassy', 'government', 'Seoul'],
    ['IITAAK', 'IITAAK', 'association', 'Seoul'],
    ['KOINA', '', 'partner', ''], ['SPIC MACAY', '', 'partner', ''], ['SENTBE', '', 'partner', ''],
    ['RIST', '', 'partner', ''], ['UCC', '', 'partner', ''], ['ACN', '', 'partner', ''],
    ['Chakra Indian Restaurant', '', 'partner', ''],
    ['Honorary Consulate General of Korea in Hyderabad', '', 'partner', 'Hyderabad'],
    ['Sample University Indian Students Association', 'Sample ISA', 'association', 'Daejeon'],
  ]) orgs[name] = (await owner.add('organisations', { name, short_name, kind, city })).id;

  // Org chart holders.
  const positions = Object.fromEntries((await owner.get('org_positions?select=id,title')).map((p) => [p.title, p.id]));
  await owner.patch(`org_positions?id=eq.${positions['President']}`, { holder_profile_id: president.id });
  await owner.patch(`org_positions?id=eq.${positions['Vice President']}`, { title: 'Vice President, Education', holder_profile_id: vp.id });
  await owner.add('org_positions', { title: 'Vice President, Culture', tier: 'vice_president', holder_profile_id: vp2.id, sort: 2 });
  await owner.add('org_positions', { title: 'Vice President, Sports', tier: 'vice_president', holder_profile_id: vp3.id, sort: 3 });
  await owner.patch(`org_positions?id=eq.${positions['Executive Secretary']}`, { title: 'Executive Secretary, Education', holder_profile_id: es.id });
  for (const [n, title, who] of [[2, 'Events', es2], [3, 'Media', es3], [4, 'Sports', es4], [5, 'Outreach', es5]]) {
    await owner.add('org_positions', { title: `Executive Secretary, ${title}`, tier: 'executive_secretary', holder_profile_id: who.id, sort: n });
  }
  await owner.add('org_positions', { title: 'Sample University', tier: 'university_representative', holder_profile_id: rep.id, sort: 1 });
  await owner.add('org_positions', { title: 'Sample Institute of Technology', tier: 'university_representative', holder_profile_id: member.id, sort: 2 });
  await owner.add('org_positions', { title: 'Seoul & Gyeonggi', tier: 'regional_representative', holder_profile_id: rep.id, sort: 1 });
  await owner.add('org_positions', { title: 'Daejeon & Chungcheong', tier: 'regional_representative', sort: 2 });
  await owner.add('org_positions', { title: 'Busan & Gyeongsang', tier: 'regional_representative', sort: 3 });

  // Teams and sub-teams.
  const culture = await rep.add('teams', { name: 'Events & Culture', purpose: 'Festivals, sports days and community gatherings.' });
  const republic = await rep.add('teams', { name: 'Republic Day 2027 working group', purpose: 'Plans the 26 January celebration.', parent_id: culture.id, is_open: false });
  const careers = await vp.add('teams', { name: 'Academic & Careers', purpose: 'Scholarships, mentoring, jobs and research opportunities.' });
  const outreach = await es.add('teams', { name: 'Outreach & Social Media', purpose: 'Official channels, notices and partner communication.' });
  await member.add('team_members', { team_id: culture.id, profile_id: member.id, role: 'member' });
  await rep.add('team_members', { team_id: republic.id, profile_id: member.id, role: 'member' });
  await rep.add('team_members', { team_id: republic.id, profile_id: test.id, role: 'member' });
  await rep.add('team_members', { team_id: republic.id, organisation_id: orgs['Sample University Indian Students Association'] });
  await vp.add('team_members', { team_id: careers.id, profile_id: rep.id, role: 'member' });
  await es.add('team_members', { team_id: outreach.id, profile_id: test.id, role: 'lead' });
  await test.add('team_members', { team_id: culture.id, profile_id: test.id, role: 'member' });
  await tester.add('team_members', { team_id: culture.id, profile_id: tester.id, role: 'member' });
  await rep.add('team_members', { team_id: republic.id, profile_id: tester.id, role: 'member' });

  // Discussions.
  const d1 = await rep.add('discussions', { title: 'Airport pickup volunteers for the spring intake', body: 'New students start arriving in late February. Can each city name two volunteers and a backup? Please reply with your city and the dates you can cover.' });
  await comment(member, 'discussion', d1.id, 'Daejeon: I can cover the last week of February.');
  await comment(es, 'discussion', d1.id, 'Thank you. I will open a sign-up sheet once we have three cities confirmed.');
  await owner.patch(`discussions?id=eq.${d1.id}`, { pinned: true });
  const d2 = await member.add('discussions', { title: 'Guide to opening a bank account as a new student', body: 'I drafted a two-page guide from my own experience. Could someone who arrived this year check that the steps are still right?' });
  await comment(rep, 'discussion', d2.id, 'Happy to review. Please share the draft in the Academic & Careers team.');
  const d3 = await rep.add('discussions', { title: 'Venue shortlist for Republic Day', body: 'Three options so far. Capacity and cost are in the working-group notes. We need to choose by the end of the month.', team_id: republic.id });
  await comment(test, 'discussion', d3.id, 'The second option is closest to the subway, which helps families.');
  await president.add('discussions', { title: 'Priorities for the first half of 2027', body: 'Leadership thread: please list the three things you want the organisation to finish before July.', min_rank: 60 });

  // Decisions and votes.
  const v1 = await president.add('decisions', { title: 'Use this portal for all approvals from January 2027', body: 'If adopted, posts, events, MoUs and expenses are approved here instead of over chat.', closes_at: at(10, 23, 59) });
  for (const [who, option] of [[president, 0], [vp, 0], [es, 0], [rep, 0], [member, 1], [vp2, 2]]) await who.rpc('cast_vote', { p_decision: v1.id, p_option: option });
  await comment(member, 'decision', v1.id, 'Voting no for now: I would like a short walkthrough for representatives first.');
  const v2 = await rep.add('decisions', { title: 'Date for the spring orientation', body: 'Pick the Saturday that works best for your university.', options: ['6 March', '13 March', '20 March'], closes_at: at(6, 18), anonymous: true });
  for (const [who, option] of [[rep, 0], [member, 1], [es, 0], [vp, 0]]) await who.rpc('cast_vote', { p_decision: v2.id, p_option: option });
  const v3 = await vp.add('decisions', { title: 'Annual membership contribution', body: 'Leadership vote on keeping the voluntary contribution unchanged for 2027.', options: ['Keep unchanged', 'Review in June'], min_rank: 60, voter_min_rank: 60 });
  for (const [who, option] of [[vp, 0], [es, 0], [president, 0]]) await who.rpc('cast_vote', { p_decision: v3.id, p_option: option });
  await vp.rpc('close_decision', { p_decision: v3.id, p_outcome: 'Kept unchanged for 2027. To be revisited at the June meeting.' });
  await es.add('decisions', { title: 'Representatives call moves to the third Saturday', body: 'Agreed at the December call.', kind: 'record', outcome: 'From January the monthly representatives call is on the third Saturday at 20:00.' });

  // Posts (approval line: Executive Secretary -> President).
  const p1 = await rep.add('posts', { title: 'Republic Day 2027: save the date', body: 'We will celebrate Republic Day on 26 January in Seoul. Programme and registration details will follow in early January. Everyone is welcome.', audience: 'public' });
  await approve(await submit(rep, 'post', p1.title, p1.id), es, president);
  const p2 = await es.add('posts', { title: 'Winter break office hours', body: 'Between 24 December and 2 January, requests are reviewed twice a week. For anything urgent, contact your representative.', audience: 'members' });
  await approve(await submit(es, 'post', p2.title, p2.id), owner, president);
  const p3 = await member.add('posts', { title: 'Scholarship information session for master\'s students', body: 'A one-hour online session on scholarships open to current master\'s students, with time for questions.', audience: 'public' });
  await approve(await submit(member, 'post', p3.title, p3.id, 'Please publish before the application window opens.'), es);
  await tester.add('posts', { title: 'Draft: tips for your first week in Korea', body: 'Things I wish I had known: transport card, alien registration, and where to find Indian groceries.', audience: 'members' });
  await test.add('posts', { title: 'Draft: welcome note for new representatives', body: 'A short welcome and the three things every new representative should do in their first week.', audience: 'members' });

  // Events (approval line: Executive Secretary -> Vice President).
  const e1 = await rep.add('events', { title: 'Republic Day 2027 celebration', description: 'Flag hoisting, cultural programme and lunch.', starts_at: at(45, 10, 30), ends_at: at(45, 14, 0), location: 'Seoul (venue to be confirmed)', team_id: republic.id, audience: 'public', capacity: 300 });
  await approve(await submit(rep, 'event', e1.title, e1.id), es, vp);
  const e2 = await rep.add('events', { title: 'New Year meet-up', description: 'Informal dinner for members in and around Seoul.', starts_at: at(28, 18, 30), ends_at: at(28, 21, 0), location: 'Itaewon, Seoul', team_id: culture.id, capacity: 60 });
  await approve(await submit(rep, 'event', e2.title, e2.id), es, vp);
  const e3 = await es.add('events', { title: 'Monthly representatives call', description: 'Updates from each university and open questions.', starts_at: at(7, 20, 0), ends_at: at(7, 21, 0), location: 'Online' });
  await approve(await submit(es, 'event', e3.title, e3.id), owner, vp);
  const e4 = await vp.add('events', { title: 'Spring semester orientation', description: 'Welcome session for the March intake: campus life, banking, health insurance and visas.', starts_at: at(84, 14, 0), ends_at: at(84, 17, 0), location: 'Online and Seoul', team_id: careers.id, audience: 'public' });
  await approve(await submit(vp, 'event', e4.title, e4.id), es);
  const e5 = await rep.add('events', { title: 'Winter football friendly', description: 'Seoul and Daejeon teams.', starts_at: at(-7, 14, 0), ends_at: at(-7, 16, 0), location: 'Daejeon', team_id: culture.id });
  await approve(await submit(rep, 'event', e5.title, e5.id), es, vp);
  await es.rpc('set_event_status', { p_event: e5.id, p_status: 'completed' });
  await test.add('events', { title: 'Draft: research poster evening', description: 'Members present their research posters to each other.', starts_at: at(60, 18, 0), ends_at: at(60, 20, 30), location: 'Daejeon' });
  for (const [who, event, response] of [[member, e1, 'going'], [test, e1, 'going'], [tester, e1, 'maybe'], [es, e1, 'going'], [vp2, e1, 'going'], [vp, e1, 'maybe'],
    [member, e2, 'going'], [rep, e2, 'going'], [test, e2, 'maybe'], [rep, e3, 'going'], [president, e3, 'going']]) {
    await who.add('event_rsvps', { event_id: event.id, response });
  }
  await comment(member, 'event', e1.id, 'Can we bring family members who are visiting?');
  await comment(rep, 'event', e1.id, 'Yes. Please add them when registration opens so we can plan lunch.');

  // Milestones.
  await es.add('milestones', { title: 'Move approvals onto the portal', description: 'All five approval lines in use by every team.', due_on: on(20), status: 'in_progress', progress: 60, owner_id: es.id });
  await rep.add('milestones', { title: 'Republic Day venue booked', due_on: on(18), status: 'in_progress', progress: 40, owner_id: rep.id, team_id: republic.id });
  await vp.add('milestones', { title: 'Representative in every partner university', description: 'Fill the remaining vacancies before the spring intake.', due_on: on(75), status: 'planned', progress: 10, owner_id: vp.id });
  await es.add('milestones', { title: 'Annual report 2026 published', due_on: on(48), status: 'planned', progress: 0, owner_id: es.id });
  await vp.add('milestones', { title: 'Renew expiring MoUs', due_on: on(-3), status: 'blocked', progress: 30, owner_id: vp.id, description: 'Waiting for two partners to confirm signatories.' });
  await rep.add('milestones', { title: 'Autumn sports day wrap-up', due_on: on(-20), status: 'done', progress: 100, owner_id: rep.id, team_id: culture.id });

  // Finance (approval line: Executive Secretary -> President).
  const money = async (who, row, ...approvers) => {
    const f = await who.add('finance_entries', row);
    if (approvers.length) await approve(await submit(who, 'finance', row.description, f.id), ...approvers);
    return f;
  };
  await money(es, { kind: 'income', category: 'Contributions', amount: 1200000, occurred_on: on(-40), description: 'Voluntary member contributions, autumn' }, owner, president);
  await money(vp, { kind: 'income', category: 'Sponsorship', amount: 800000, occurred_on: on(-25), description: 'Sponsor support for Republic Day' }, es, president);
  await money(rep, { kind: 'expense', category: 'Events', amount: 300000, occurred_on: on(-12), description: 'Venue deposit, New Year meet-up', event_id: e2.id }, es, president);
  await money(rep, { kind: 'expense', category: 'Events', amount: 145000, occurred_on: on(-7), description: 'Pitch rental, winter football friendly', event_id: e5.id }, es, president);
  await money(es, { kind: 'expense', category: 'Operations', amount: 66000, occurred_on: on(-5), description: 'Video-call subscription, six months' }, owner, president);
  await money(member, { kind: 'expense', category: 'Printing', amount: 85000, occurred_on: on(-2), description: 'Banners and name tags, Republic Day', event_id: e1.id }, es);
  const refused = await money(member, { kind: 'expense', category: 'Travel', amount: 54000, occurred_on: on(-9), description: 'Taxi to venue visit' });
  const refusedReq = await submit(member, 'finance', 'Taxi to venue visit', refused.id);
  await es.rpc('act_on_request', { p_request: refusedReq, p_action: 'reject', p_note: 'Please attach the receipt and resubmit.' });
  await money(test, { kind: 'expense', category: 'Printing', amount: 32000, occurred_on: on(-1), description: 'Draft: orientation handouts' });
  await money(tester, { kind: 'expense', category: 'Travel', amount: 18000, occurred_on: on(-3), description: 'Bus fare, venue visit' }, es);

  // Social media: official channels listed on isrk.in.
  const channels = {};
  for (const [platform, handle, url, purpose, manager] of [
    ['Instagram', '@teamisrk', 'https://www.instagram.com/teamisrk', 'Event photos and announcements', test.id],
    ['YouTube', 'ISRK', 'https://www.youtube.com/channel/UCVtezYzITvXCpl54UPPIJTQ/streams', 'Live streams and recordings', es.id],
    ['Facebook', 'ISRK group', 'https://www.facebook.com/share/g/1Jev7ykSSE/', 'Community group', rep.id],
    ['LinkedIn', 'ISRK group', 'https://www.linkedin.com/groups/13929925/', 'Jobs and research opportunities', vp.id],
  ]) channels[platform] = (await es.add('sns_channels', { platform, handle, url, purpose, manager_id: manager })).id;
  const s1 = await rep.add('sns_posts', { channel_id: channels.Instagram, title: 'Republic Day save-the-date', caption: 'Save the date: Republic Day 2027 in Seoul, 26 January. Details soon.', scheduled_for: at(3, 12, 0) });
  await approve(await submit(rep, 'sns_post', s1.title, s1.id), es);
  const s2 = await member.add('sns_posts', { channel_id: channels.LinkedIn, title: 'Call for mentors', caption: 'We are looking for researchers and professionals to mentor new students this spring.', scheduled_for: at(9, 10, 0) });
  await submit(member, 'sns_post', s2.title, s2.id);
  const s3 = await rep.add('sns_posts', { channel_id: channels.Instagram, title: 'Football friendly photos', caption: 'Thank you to everyone who played and cheered in Daejeon.', scheduled_for: at(-6, 19, 0) });
  await approve(await submit(rep, 'sns_post', s3.title, s3.id), es);
  await test.rpc('mark_sns_posted', { p_post: s3.id, p_url: 'https://www.instagram.com/teamisrk' });
  await test.add('sns_posts', { channel_id: channels.YouTube, title: 'Draft: orientation live stream', caption: 'Join the spring orientation live.', scheduled_for: at(84, 14, 0) });

  // Community groups listed on isrk.in.
  for (const [name, platform, link, manager] of [
    ['ISRK community', 'WhatsApp', 'https://chat.whatsapp.com/KdrmdYrla6WFHnt6E7wMVL', rep.id],
    ['ISRK open chat', 'KakaoTalk', 'https://open.kakao.com/o/g5y5TPli', es.id],
    ['ISRK channel', 'Telegram', 'https://t.me/+U30rQW7o4KWYPExs', rep.id],
  ]) await rep.add('groups', { name, platform, region: 'All Korea', purpose: 'General community group', link, manager_id: manager });

  // MoUs (approval line: Executive Secretary -> Vice President -> President).
  const m1 = await rep.add('mous', { title: 'Sample MoU: remittance support for students', partner: 'Sample partner', summary: 'Reduced transfer fees for members and a joint information session each semester.', starts_on: on(-200), ends_on: on(165) });
  await approve(await submit(rep, 'mou', m1.title, m1.id), es, vp, president);
  const m2 = await vp.add('mous', { title: 'Sample MoU: cultural programme exchange', partner: 'Sample partner', summary: 'Two cultural programmes a year, co-hosted.', starts_on: on(20), ends_on: on(385) });
  await approve(await submit(vp, 'mou', m2.title, m2.id, 'Renewal of last year\'s terms with one extra programme.'), es);

  // Request types: one registered by an admin, one still waiting.
  const steps = (...s) => s.map(([label, level]) => ({ label, level }));
  const wName = await rep.add('workflows', { name: 'Use of the ISRK name or logo', description: 'For partner flyers, student-club posters and joint events.',
    fields: [{ label: 'Where it will appear', required: true }, { label: 'Organisation asking', required: true }],
    steps: steps(['Records check', 'admin'], ['Brand approval', 'executive_secretary']) });
  await owner.rpc('review_workflow', { p_workflow: wName.id, p_status: 'registered', p_note: '' });
  await member.add('workflows', { name: 'Travel reimbursement for representatives', description: 'Train or bus fares for representatives attending in-person meetings.',
    fields: [{ label: 'Journey', required: true }, { label: 'Amount (KRW)', required: true }],
    steps: steps(['Operations review', 'executive_secretary'], ['Final approval', 'president']) });
  await submit(member, wName.id, 'Logo on the Sample ISA welcome poster', null, 'A4 poster for the March welcome party.',
    { 'Where it will appear': 'Campus notice boards and Instagram', 'Organisation asking': 'Sample University Indian Students Association' });
  const letter = await submit(member, 'letter', 'Membership confirmation letter', null, 'Needed for a scholarship application.',
    { 'Addressed to': 'Scholarship committee', 'Needed by': on(14) });
  await comment(es, 'request', letter, 'Please confirm the spelling of your name as it appears on your passport.');
  await approve(await submit(rep, 'letter', 'Thank-you letter to the football venue', null, '', { 'Addressed to': 'Venue manager' }), es, president);
  await submit(rep, 'sponsorship', 'Catering sponsor for Republic Day', null, 'Lunch for 300 in exchange for a banner and a mention.',
    { 'Organisation or company': 'Sample partner', 'What they offer': 'Lunch for 300 guests', 'What they ask for': 'Banner at the venue' });

  // Meetings and minutes
  const mt1 = await es.add('meetings', { title: 'Executive committee: monthly meeting', kind: 'committee', held_at: at(-6, 20, 0), location: 'Online', chair_id: president.id, recorder_id: es.id,
    attendees: [president.id, vp.id, es.id, rep.id, test.id], apologies: 'Embassy liaison',
    agenda: '1. Welcome and apologies\n2. Minutes of the last meeting\n3. Republic Day 2027 preparations\n4. Spring semester orientation\n5. Sponsorship\n6. Any other business',
    minutes: '# Republic Day 2027\nThe working group presented the draft programme. The venue shortlist is down to two halls in Seoul; the final choice depends on the quotation for sound and lighting.\n\n- The stage programme is about two hours long, including lunch.\n- Registration opens through the portal this week.\n\n# Spring semester orientation\nThe session will run online and in Seoul on the same afternoon. Volunteers are needed for the banking and housing walkthroughs.\n\n# Sponsorship\nTwo partner associations offered to cover printing. A **sponsorship letter template** will be shared so that every team asks in the same way.',
    decisions: '- Registration for Republic Day opens on the portal this week.\n- The orientation runs online and in person on the same day.\n- All sponsorship requests use the shared letter template.', status: 'published' });
  await es.add('meeting_actions', { meeting_id: mt1.id, title: 'Confirm the Republic Day venue', owner_id: rep.id, due_on: on(5) });
  await es.add('meeting_actions', { meeting_id: mt1.id, title: 'Share the sponsorship letter template', owner_id: tester.id, due_on: on(-1) });
  await es.add('meeting_actions', { meeting_id: mt1.id, title: 'Publish the spring orientation notice', owner_id: es.id, due_on: on(12) });
  await es.add('meeting_actions', { meeting_id: mt1.id, title: 'Ask for a quotation for sound and lighting', owner_id: vp.id, due_on: on(-3), status: 'done' });
  await comment(rep, 'meeting', mt1.id, 'The second hall confirmed availability for the morning. I will circulate both quotations by Friday.');
  const mt2 = await rep.add('meetings', { title: 'Republic Day 2027 working group: kick-off', kind: 'team', held_at: at(-14, 19, 0), location: 'Seoul', chair_id: rep.id, recorder_id: rep.id,
    attendees: [rep.id, member.id, tester.id, vp.id], guests: 'Two volunteers from the Daejeon chapter',
    agenda: '1. Roles\n2. Draft programme\n3. Budget\n4. Next steps',
    minutes: 'Roles were agreed and the first draft of the stage programme was put together. The budget request goes to the Executive Secretary once the venue is confirmed.',
    decisions: '- Performer registrations are collected through a portal form.', status: 'published' });
  await rep.add('meeting_actions', { meeting_id: mt2.id, title: 'Collect performer registrations', owner_id: tester.id, due_on: on(9) });
  await rep.add('meeting_actions', { meeting_id: mt2.id, title: 'Draft the budget request', owner_id: rep.id, due_on: on(3) });
  await es.add('meetings', { title: 'Annual general meeting (draft agenda)', kind: 'agm', held_at: at(30, 15, 0), location: 'Seoul', chair_id: president.id, recorder_id: es.id,
    agenda: '1. Report of the President\n2. Accounts for the year\n3. Election of office bearers\n4. Any other business', status: 'draft' });

  // Forms and surveys
  const reply = (who, form, answers) => who.rpc('submit_form', { p_form: form.id, p_answers: answers });
  const fm1 = await rep.add('forms', { title: 'Republic Day 2027: registration', kind: 'registration', status: 'open', closes_at: at(20, 23, 0), results_to: 'respondents', event_id: e1.id,
    description: 'Let us know whether you are coming so that we can plan seating and lunch.', confirmation: 'Thank you. See you on Republic Day!',
    fields: [{ id: 'attend', type: 'yesno', label: 'Will you attend?', required: true },
      { id: 'guests', type: 'number', label: 'How many guests are you bringing?', help: 'Enter 0 if you are coming alone.', show_if: { field: 'attend', equals: 'Yes' } },
      { id: 'meal', type: 'choice', label: 'Meal preference', options: ['Vegetarian', 'Non-vegetarian', 'Vegan', 'No meal needed'], required: true, show_if: { field: 'attend', equals: 'Yes' } },
      { id: 'help', type: 'multi', label: 'Would you like to take part?', options: ['Sing', 'Dance', 'Recite or speak', 'Help backstage', 'Just watching'] },
      { id: 'note', type: 'paragraph', label: 'Anything we should know?' }] });
  await reply(member, fm1, { attend: 'Yes', guests: '1', meal: 'Vegetarian', help: ['Dance', 'Help backstage'] });
  await reply(es, fm1, { attend: 'Yes', guests: '0', meal: 'Non-vegetarian', help: ['Just watching'] });
  await reply(vp, fm1, { attend: 'Yes', guests: '2', meal: 'Vegetarian', help: ['Recite or speak'], note: 'Arriving from Daejeon by the 9 am train.' });
  await reply(president, fm1, { attend: 'Yes', guests: '1', meal: 'Vegan', help: ['Recite or speak'] });
  await reply(es2, fm1, { attend: 'No', note: 'A colleague will attend in my place.' });
  const fm2 = await es.add('forms', { title: 'Winter football friendly: feedback', kind: 'feedback', status: 'open', anonymous: true, closes_at: at(3, 23, 0), results_to: 'audience', event_id: e5.id,
    description: 'Two minutes, anonymous. Tell us how the day went.',
    fields: [{ id: 'overall', type: 'rating', label: 'How would you rate the day overall?', required: true },
      { id: 'again', type: 'scale', label: 'How likely are you to come to the next one?', max: 10, low: 'Not likely', high: 'Certain' },
      { id: 'good', type: 'multi', label: 'What worked well?', options: ['Venue', 'Timing', 'Organisation', 'Refreshments', 'Travel arrangements'] },
      { id: 'change', type: 'paragraph', label: 'What should we change next time?' }] });
  await reply(member, fm2, { overall: '5', again: '9', good: ['Venue', 'Organisation'], change: 'A slightly later start would help people travelling from Seoul.' });
  await reply(rep, fm2, { overall: '4', again: '8', good: ['Organisation', 'Refreshments'] });
  await reply(tester, fm2, { overall: '4', again: '10', good: ['Venue', 'Timing', 'Organisation'], change: 'More water at the pitch side.' });
  await reply(vp, fm2, { overall: '5', again: '9', good: ['Venue', 'Travel arrangements'] });
  const fm3 = await vp.add('forms', { title: 'Volunteers for the spring orientation', kind: 'form', status: 'open', closes_at: at(40, 23, 0), results_to: 'owners', event_id: e4.id,
    description: 'We need a few hands for the March orientation. You can change your answer until the form closes.',
    fields: [{ id: 'where', type: 'multi', label: 'Where can you help?', options: ['Welcome desk', 'Banking walkthrough', 'Housing walkthrough', 'Online chat moderation', 'Photography'], required: true },
      { id: 'when', type: 'choice', label: 'When are you available?', options: ['Morning', 'Afternoon', 'All day'], required: true },
      { id: 'lang', type: 'dropdown', label: 'Which language are you most comfortable presenting in?', options: ['English', 'Hindi', 'Korean', 'Telugu', 'Tamil', 'Other'] },
      { id: 'phone', type: 'phone', label: 'Phone number on the day' }] });
  await reply(tester, fm3, { where: ['Welcome desk', 'Photography'], when: 'Afternoon', lang: 'English' });
  await reply(member, fm3, { where: ['Housing walkthrough'], when: 'All day', lang: 'Hindi' });
  const fm4 = await es.add('forms', { title: 'Preferred day for the monthly call', kind: 'poll', status: 'open', results_to: 'audience',
    fields: [{ id: 'day', type: 'choice', label: 'Which evening suits you best?', options: ['Monday', 'Wednesday', 'Friday', 'Sunday'], required: true }] });
  for (const [who, day2] of [[rep, 'Wednesday'], [member, 'Sunday'], [tester, 'Wednesday'], [vp, 'Wednesday'], [president, 'Friday']]) await reply(who, fm4, { day: day2 });
  await es.patch(`forms?id=eq.${fm4.id}`, { status: 'closed' });
  await test.add('forms', { title: 'Member census 2027 (draft)', kind: 'survey', description: 'A yearly headcount by university and city.',
    fields: [{ id: 'uni', type: 'text', label: 'University or institute', required: true }, { id: 'city', type: 'text', label: 'City', required: true },
      { id: 'level', type: 'choice', label: 'What are you studying or doing?', options: ['Bachelor', 'Master', 'PhD', 'Postdoc', 'Working professional'], required: true }] });

  // Documents
  const doc1 = await es.add('documents', { title: 'New student arrival checklist', kind: 'guide', folder: 'Onboarding', status: 'published', editors: 'audience',
    body: '# Before you fly\n- Keep printed copies of your admission letter and visa.\n- Bring passport photos for the residence card.\n\n# First week\n1. Apply for the residence card at the immigration office.\n2. Open a bank account once the card application is filed.\n3. Get a transport card and a local SIM.\n\n# Who to ask\nYour university representative is listed in the **Org chart**. For anything urgent, post in the Discussions.' });
  await rep.patch(`documents?id=eq.${doc1.id}`, { body: '# Before you fly\n- Keep printed copies of your admission letter and visa.\n- Bring passport photos for the residence card.\n- Join your university group listed under Groups.\n\n# First week\n1. Apply for the residence card at the immigration office.\n2. Open a bank account once the card application is filed.\n3. Get a transport card and a local SIM.\n4. Register for the national health insurance.\n\n# Who to ask\nYour university representative is listed in the **Org chart**. For anything urgent, post in the Discussions.' });
  await vp.add('documents', { title: 'Event planning template', kind: 'template', folder: 'Events', status: 'published',
    body: '# Basics\n- Name of the event:\n- Date, time and venue:\n- Team and owner:\n\n# Budget\n- Income expected:\n- Costs expected:\n\n# Checklist\n1. Raise the event for approval.\n2. Open a registration form.\n3. Build the program and list the material.\n4. Publish the notice and schedule the social posts.\n5. After the event: feedback form, minutes and the finance entries.' });
  await es.add('documents', { title: 'Code of conduct', kind: 'policy', folder: 'Governance', status: 'published',
    body: 'ISRK is a community of students and researchers. Everyone is expected to treat each other with respect.\n\n# In short\n- Be kind and assume good intent.\n- No harassment or discrimination of any kind.\n- Keep members\' personal details private.\n\n# Raising a concern\nUse the **VOC corner** with "Only for the leadership" ticked, or write to the support address at the bottom of every page.' });
  const doc4 = await rep.add('documents', { title: 'Republic Day 2027: MC script', kind: 'script', folder: 'Events', status: 'published', editors: 'owners', owner_id: tester.id,
    body: '# Opening\nGood morning and a very warm welcome to the Republic Day celebration of the Indian community in Korea.\n\n# Flag hoisting\nMay I request everyone to rise for the hoisting of the national flag, followed by the national anthem.\n\n# Cultural programme\nWe begin with a classical dance performance, followed by a medley of patriotic songs.' });
  await comment(member, 'document', doc4.id, 'Could we add a line welcoming the families who are joining for the first time?');
  await president.add('documents', { title: 'Sponsorship strategy 2027 (draft)', kind: 'report', folder: 'Governance', min_rank: 60,
    body: '# Aim\nCover the fixed costs of the three flagship events through partner sponsorship.\n\n# Open questions\n- Which partners to approach first.\n- What recognition is offered in return.' });

  // Programs: running order, people and addMaterial
  const pg1 = await rep.add('programs', { title: 'Republic Day 2027: stage programme', description: 'The running order for the morning. Times follow from the start time and the length of each part.',
    starts_at: at(45, 10, 30), venue: 'Seoul (venue to be confirmed)', status: 'rehearsal', owner_id: rep.id, event_id: e1.id });
  const addPart = async (sort, row) => rep.add('program_items', { program_id: pg1.id, sort: sort * 10, ...row });
  await addPart(1, { title: 'Welcome by the MC', kind: 'opening', duration_min: 5, owner_id: rep.id, status: 'ready', cue: 'House lights up, MC microphone on' });
  const flagItem = await addPart(2, { title: 'Flag hoisting and national anthem', kind: 'ceremony', duration_min: 10, owner_id: president.id, status: 'ready', cue: 'Anthem track; everyone stands' });
  await addPart(3, { title: 'Address by the Embassy representative', kind: 'speech', duration_min: 10, owner_id: embassy.id, status: 'planned', due_on: on(30) });
  const danceItem = await addPart(4, { title: 'Classical dance performance', kind: 'dance', duration_min: 8, owner_id: member.id, assignees: [tester.id], performers: 'Kathak group (4 dancers)', status: 'in_progress', due_on: on(25), cue: 'Stage wash, track from the laptop' });
  const medleyItem = await addPart(5, { title: 'Patriotic song medley', kind: 'song', duration_min: 7, owner_id: tester.id, assignees: [member.id], performers: 'Choir of 8', status: 'in_progress', due_on: on(6) });
  const videoItem = await addPart(6, { title: 'Year in review video', kind: 'video', duration_min: 6, owner_id: es.id, status: 'planned', due_on: on(-2), cue: 'Lights down, projector on' });
  await addPart(7, { title: 'Quiz for children', kind: 'game', duration_min: 12, owner_id: vp.id, status: 'planned', due_on: on(28) });
  await addPart(8, { title: 'Awards for volunteers', kind: 'award', duration_min: 10, owner_id: president.id, status: 'planned', due_on: on(35) });
  await addPart(9, { title: 'Vote of thanks', kind: 'closing', duration_min: 5, owner_id: rep.id, status: 'planned' });
  await addPart(10, { title: 'Lunch', kind: 'break', duration_min: 45, status: 'ready' });
  const addMaterial = (who, row) => who.add('program_resources', { program_id: pg1.id, ...row });
  await addMaterial(rep, { kind: 'song', title: 'National anthem, instrumental track', item_id: flagItem.id, owner_id: rep.id, status: 'ready', notes: '52 seconds, plays from the stage laptop' });
  await addMaterial(es, { kind: 'video', title: 'Year in review video, final cut', item_id: videoItem.id, owner_id: es.id, status: 'in_progress', due_on: on(10), notes: 'Full HD, under 6 minutes' });
  await addMaterial(es, { kind: 'caption', title: 'Captions for the video (Korean and English)', item_id: videoItem.id, owner_id: tester.id, status: 'needed', due_on: on(14) });
  await addMaterial(rep, { kind: 'song', title: 'Medley backing track', item_id: medleyItem.id, owner_id: tester.id, status: 'in_progress', due_on: on(4), notes: 'Three songs, one continuous file' });
  await addMaterial(rep, { kind: 'script', title: 'MC script', owner_id: rep.id, status: 'review', due_on: on(20), notes: 'Kept under Documents' });
  await addMaterial(member, { kind: 'costume', title: 'Dance costumes', item_id: danceItem.id, owner_id: member.id, status: 'in_progress', due_on: on(22) });
  await addMaterial(member, { kind: 'image', title: 'Stage backdrop design', owner_id: member.id, status: 'ready' });
  await addMaterial(vp, { kind: 'equipment', title: 'Wireless microphones (4)', owner_id: vp.id, status: 'needed', due_on: on(40) });
  await comment(vp, 'program', pg1.id, 'The quiz needs a second microphone for the children. I have added it to the equipment list.');
  const pg2 = await vp.add('programs', { title: 'Spring semester orientation: session plan', starts_at: at(84, 14, 0), venue: 'Online and Seoul', status: 'planning', owner_id: vp.id, event_id: e4.id });
  for (const [n, title, kind, len, owner] of [[1, 'Welcome and introductions', 'opening', 10, vp.id], [2, 'Residence card and banking', 'speech', 30, es.id], [3, 'Break', 'break', 10, null],
    [4, 'Housing and health insurance', 'speech', 30, tester.id], [5, 'Questions and answers', 'other', 25, vp.id]]) {
    await vp.add('program_items', { program_id: pg2.id, sort: n * 10, title, kind, duration_min: len, owner_id: owner, due_on: owner ? on(70) : null });
  }
  await vp.add('program_resources', { program_id: pg2.id, kind: 'slides', title: 'Orientation slide deck', owner_id: vp.id, status: 'in_progress', due_on: on(60) });
  const pg3 = await rep.add('programs', { title: 'Winter football friendly: day plan', starts_at: at(-7, 14, 0), venue: 'Daejeon', status: 'done', owner_id: rep.id, event_id: e5.id });
  for (const [n, title, kind, len] of [[1, 'Warm-up', 'opening', 15], [2, 'First half', 'game', 35], [3, 'Half-time', 'break', 10], [4, 'Second half', 'game', 35], [5, 'Team photo', 'closing', 10]]) {
    await rep.add('program_items', { program_id: pg3.id, sort: n * 10, title, kind, duration_min: len, owner_id: rep.id, status: 'done' });
  }

  // VOC corner
  const voc = async (who, row, supporters = [], reply = null) => {
    const v = await who.add('voc_items', row);
    for (const s of supporters) await s.add('voc_support', { item_id: v.id });
    if (reply) await es.rpc('respond_voc', { p_item: v.id, p_status: reply[0], p_response: reply[1] });
  };
  await voc(member, { kind: 'suggestion', title: 'Airport pickup volunteers for new arrivals', body: 'Many new students land at Incheon without a local SIM or a transport card. A list of volunteers per intake would help a lot.' },
    [rep, tester, test], ['planned', 'Good idea. We will open a volunteer list before the March intake and announce it in Notices.']);
  await voc(tester, { kind: 'problem', title: 'Event reminders arrive too late', body: 'The reminder for the last meet-up reached me the same morning. A reminder two days before would be more useful.' }, [member, rep]);
  await voc(rep, { kind: 'question', title: 'Can alumni who moved abroad stay in the groups?', body: 'Several alumni asked whether they can remain in the city groups after leaving Korea.' }, [],
    ['done', 'Yes. Alumni are welcome to stay in the community groups; representative roles are for members currently in Korea.']);
  await voc(member, { kind: 'praise', title: 'Thank you for the orientation session', body: 'The banking and housing walkthrough saved me days. Thanks to everyone who organised it.' }, [tester, rep, vp]);
  await voc(tester, { kind: 'suggestion', title: 'A mentor for first-semester students', body: 'Pair each new student with a senior from the same university for the first semester.', is_private: true });

  console.log('Sample data created.');
}
