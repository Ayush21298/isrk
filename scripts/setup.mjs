#!/usr/bin/env node
// ISRK portal — account setup and (optionally) sample data.
// Copyright (c) Ayush Patel. All rights reserved.
//
//   node scripts/setup.mjs --local --demo     local preview: accounts + sample data
//   node scripts/setup.mjs                    hosted project: owner + the two test accounts only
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
];
const DEMO_ACCOUNTS = [
  ['president', 'president', 'Demo President'],
  ['vp', 'vice_president', 'Demo Vice President'],
  ['es', 'executive_secretary', 'Demo Executive Secretary'],
  ['rep', 'representative', 'Demo Representative'],
  ['embassy', 'embassy', 'Demo Embassy Liaison'],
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
for (const a of [...ACCOUNTS, ...(DEMO ? DEMO_ACCOUNTS : [])]) accounts[a.key] = await ensureAccount(a);
writeFileSync(accountsFile, JSON.stringify(saved, null, 2) + '\n', { mode: 0o600 });
console.log(`Accounts ready (${Object.keys(accounts).length}). Passwords: ${accountsFile}`);

if (DEMO) await seedDemo();

async function seedDemo() {
  const owner = await signIn(accounts.owner);
  if ((await owner.get('discussions?select=id&limit=1')).length) {
    console.log('Sample data already present; skipped.');
    return;
  }
  const [test, tester, president, vp, es, rep, embassy, member] = await Promise.all(
    ['testadmin', 'testuser', 'president', 'vp', 'es', 'rep', 'embassy', 'member'].map((k) => signIn(accounts[k])));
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
  await owner.patch(`org_positions?id=eq.${positions['Vice President']}`, { holder_profile_id: vp.id });
  await owner.patch(`org_positions?id=eq.${positions['Executive Secretary']}`, { holder_profile_id: es.id });
  await owner.patch(`org_positions?id=eq.${positions['Embassy of India']}`, { holder_org_id: orgs['Embassy of India, Seoul'] });
  await owner.add('org_positions', { title: 'Vice President', tier: 'vice_president', sort: 2 });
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
  for (const [who, option] of [[president, 0], [vp, 0], [es, 0], [rep, 0], [member, 1], [embassy, 2]]) await who.rpc('cast_vote', { p_decision: v1.id, p_option: option });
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
  for (const [who, event, response] of [[member, e1, 'going'], [test, e1, 'going'], [tester, e1, 'maybe'], [es, e1, 'going'], [embassy, e1, 'going'], [vp, e1, 'maybe'],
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
