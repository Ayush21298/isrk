---
# Jekyll stamps the build time on the imports below, so a browser never runs a mix of old and new files.
layout: null
sitemap: false
---
// ISRK Member Portal — help: usage guide, FAQ and the VOC corner.
// Copyright (c) Ayush Patel. All rights reserved.
import { sb, q, rpc, state, h, page, section, card, btn, badge, statusBadge, empty, meta, tabs, icon, paragraphs, formModal, confirmAction, attempt, go, ago, fmtDate, personName, myRank, cfg, readOnly } from './core.js?v={{ site.time | date: "%s" }}';

const link = (href, text) => h('a', { href }, text);
const mail = () => h('a', { href: `mailto:${cfg.support.email}` }, cfg.support.email);

// ---------------------------------------------------------------------------
// Usage guide
// ---------------------------------------------------------------------------
const GUIDE = [
  ['start', 'Getting started', 'home', () => [
    ['Create your account', ['Choose "Create an account" on the sign-in page and give your name, university or organisation, and city.', 'An admin approves every new account. Until then you see a "Waiting for approval" page; you do not need to do anything.']],
    ['Find your way around', ['The menu on the left lists every area. On a phone, the bar at the bottom of the screen opens the Dashboard, Approvals, Calendar and Deadlines, and "More" opens the full menu, where you also sign out. The ISRK logo at the top takes you back to the home page. The ', link('#/dashboard', 'Dashboard'), ' gathers what needs your attention: approvals and forms waiting for you, your deadlines, open votes, coming events and the latest minutes. It refreshes itself every minute.', 'Click your name at the top to update your profile and add a photo.']],
    ['Your photo', ['Open your profile and choose a picture. It is cropped to a square and shown beside your name, in the Members directory and on the org chart. You can replace or remove it at any time; admins can do the same when needed.']],
    ['Make it comfortable', ['Pick a theme at the bottom of the menu: Light, Sand, Forest, Dim, Dark or High contrast. "Match my device" follows your phone or computer.']],
  ]],
  ['demo', 'Demo mode', 'globe', () => [
    ['What it is', ['With the Demo switch on (top of the page), the portal shows a sample organisation so that you can see how everything looks when it is in use.', 'Nothing you do in Demo mode is saved, and it never touches real ISRK records. Reload the page and the sample is fresh again.']],
    ['Working for real', ['Switch Demo off to see and change real ISRK data. The portal remembers your choice the next time you sign in, on any device.']],
  ]],
  ['levels', 'Levels', 'shield', () => [
    ['What your level means', ['Every member has one level: Everyone, Representative, Executive Secretary, Vice President, President, Admin or Superadmin. Your level decides what you can see, start and approve.', 'Your level is shown on the Dashboard. Admins set levels on the ', link('#/admin', 'Admin'), ' page.']],
    ['The Embassy', ['The Embassy of India has its own login as an advisory member of the Board. It can see what the organisation is doing, including team work. It does not add or change records.']],
    ['Who sees each section', ['Admins choose, section by section, the lowest level that can open it, and separately whether the Embassy can. A section that is closed to you does not appear in your menu.']],
    ['What admins may do', ['The superadmin decides which powers admins have: managing members, editing the org chart, changing visibility, Demo settings, photos, closing votes, exports and overriding an approval step. An admin can never change, suspend or remove a superadmin.']],
  ]],
  ['talk', 'Discussions, decisions and votes', 'chat', () => [
    ['Discussions', ['Start a thread for the whole organisation or for one of your teams in ', link('#/discussions', 'Discussions'), '. Choose who can read it, then reply underneath.']],
    ['Decisions and votes', ['In ', link('#/decisions', 'Decisions & votes'), ' you can open a vote with options and a closing date, or simply record a decision that was taken.', 'A vote can be secret (only totals are shown) or open (names are shown). You can change your vote until it closes. The outcome stays on record.']],
  ]],
  ['approvals', 'Approvals', 'stamp', () => [
    ['How an approval works', ['Posts on the site, MoUs, events, income and expenses, and social media posts each follow a fixed approval line, for example Executive Secretary, then President.', 'Write a draft, then choose "Submit for approval". It moves one step at a time. Nobody can approve their own request.']],
    ['Following a request', [link('#/approvals', 'Approvals'), ' shows what is waiting for you, what you have raised, and the full history of each request with every signature and note.']],
    ['New kinds of request', ['Need something else approved, such as a reference letter? Under "Request types" any member can propose a new kind of request with its own approval line. Once an admin registers it, everyone can use it.']],
  ]],
  ['records', 'Meetings, forms and documents', 'notes', () => [
    ['Meetings and minutes', ['Record a meeting in ', link('#/meetings', 'Meetings & minutes'), ': who attended, the agenda, the minutes and what was decided. It stays a draft until you publish it.', 'Add action items with an owner and a deadline. The owner marks their item done, and open items appear in everybody\'s deadlines.']],
    ['Forms and surveys', ['Build a registration, survey or poll in ', link('#/forms', 'Forms & surveys'), ' from a template or from scratch. Questions can be required, and can appear only when an earlier answer matches.', 'A form can be anonymous, can close on a date or after a number of answers, and shows live results. Owners download the answers as a spreadsheet file.']],
    ['Documents', [link('#/documents', 'Documents'), ' holds shared texts such as policies, scripts and handbooks, in folders. Every edit keeps the earlier version, which can be viewed and restored. Documents can be downloaded and printed.']],
  ]],
  ['programs', 'Programs and deadlines', 'list', () => [
    ['Programs', ['A program in ', link('#/programs', 'Programs'), ' is the running order of an occasion: each part with its length, owner, assignees and performers. Clock times and the program chart follow from the start time.', 'Under Material, track every video, song, script, caption, slide and piece of equipment: who is preparing it, by when, and whether it is ready.']],
    ['Deadlines', [link('#/deadlines', 'Deadlines'), ' gathers every date in one list: milestones, action items, forms that close, program parts and material, votes and events. "Mine" shows what is yours; overdue items are marked.']],
  ]],
  ['plan', 'Calendar, events and milestones', 'calendar', () => [
    ['Events', ['Plan an event in the ', link('#/calendar', 'Calendar'), ', submit it for approval, and it appears for everyone once approved. Members answer Going, Maybe or Not going.', 'The calendar also shows meetings, programs and deadlines, so one month view tells you everything that is coming.']],
    ['Milestones', [link('#/milestones', 'Milestones'), ' track what the organisation or a team is working towards: who owns it, when it is due and how far along it is.']],
  ]],
  ['money', 'Finance', 'wallet', () => [
    ['Recording money', ['Add income or an expense in ', link('#/finance', 'Finance'), ' with the amount, category and a link to the receipt, then submit it for approval.', 'Only approved entries count towards the totals.']],
  ]],
  ['outreach', 'Social media, groups and MoUs', 'share', () => [
    ['Social media', [link('#/social', 'Social media'), ' lists the official channels and who manages each one. Draft a post, get it approved, and mark it as posted with its link.']],
    ['Groups', [link('#/groups', 'Groups'), ' is the directory of community chat groups by city and campus.']],
    ['MoUs', [link('#/mous', 'MoUs'), ' keeps partner agreements with their dates, so renewals are not missed.']],
  ]],
  ['org', 'Org chart, teams and members', 'tree', () => [
    ['Org chart', ['The ', link('#/orgchart', 'Org chart'), ' shows the organisation level by level: the Board (the President, with the Embassy of India as advisory member), then the Vice Presidents, then the Executive Secretaries, then the university and regional representatives. Photos are shown where members have added one. Admins keep it up to date.']],
    ['Teams and sub-teams', ['Anyone can start a team in ', link('#/teams', 'Teams'), ', add members or whole organisations, and create sub-teams under it. Open teams can be joined freely.']],
    ['Members and organisations', [link('#/members', 'Members'), ' is the directory of approved members. ', link('#/organisations', 'Organisations'), ' lists partner bodies that can be added to teams.']],
  ]],
  ['admin', 'For admins', 'shield', () => [
    ['Members and levels', ['On the ', link('#/admin', 'Admin'), ' page, approve new members, set levels, suspend an account, and replace or remove a photo.']],
    ['Who sees what', ['Under "Who sees what", choose for each section the lowest level that can open it, and whether the Embassy can. The change takes effect at once and is written to the activity log.']],
    ['Exports', ['Under "Export data", choose the sections and download them as an Excel workbook, CSV files, JSON or a printable report. Every export is logged.']],
    ['Admin permissions', ['Superadmins see one more tab, "Admin permissions", where they tick what admins may do. Anything unticked is reserved for superadmins.']],
  ]],
  ['voice', 'Having your say', 'megaphone', () => [
    ['VOC corner', ['Use the ', link('#/voc', 'VOC corner'), ' for suggestions, problems, questions and thanks. You can keep an entry private. The Executive Secretary and above reply to each one.']],
    ['More help', ['The ', link('#/faq', 'FAQ'), ' answers common questions. For anything else, write to ', mail(), '.']],
  ]],
];

export async function guide(el) {
  page(el, { title: 'Member Portal usage guide', lead: 'A short tour of what the Member Portal does and how to use each part.',
    actions: [h('a', { class: 'btn', href: '#/faq' }, 'FAQ'), h('a', { class: 'btn', href: '#/voc' }, 'VOC corner')] },
  h('nav', { class: 'guide-toc', 'aria-label': 'In this guide' }, GUIDE.map(([id, title, ic]) =>
    h('button', { type: 'button', class: 'guide-chip', onclick: () => { const t = document.getElementById(`guide-${id}`); if (t) { t.scrollIntoView({ block: 'start' }); t.focus(); } } }, icon(ic, 16), title))),
  GUIDE.map(([id, title, ic, body]) => h('section', { class: 'block guide-part', id: `guide-${id}`, tabindex: '-1' },
    h('h2', null, icon(ic, 20), ' ', title),
    h('div', { class: 'grid grid-3' }, body().map(([heading, paras]) => card(null, h('h3', null, heading),
      // A paragraph is either plain text or a run of text and links ending at the next plain sentence.
      groupParas(paras).map((p) => h('p', null, p))))))));
}
// Guide paragraphs mix strings and links; a new paragraph starts at each string that follows a full stop.
function groupParas(parts) {
  const out = [];
  let cur = [];
  parts.forEach((p, i) => {
    const prev = parts[i - 1];
    if (cur.length && typeof p === 'string' && typeof prev === 'string') { out.push(cur); cur = []; }
    cur.push(p);
  });
  if (cur.length) out.push(cur);
  return out;
}

// ---------------------------------------------------------------------------
// FAQ
// ---------------------------------------------------------------------------
const FAQ = [
  ['Accounts and sign-in', [
    ['I created an account. Why can I not get in?', () => ['Every new account is approved by an admin first. You will see "Waiting for approval" until then. If it takes long, write to ', mail(), '.']],
    ['I forgot my password.', () => ['On the sign-in page choose "Forgot your password?" and follow the link sent to your email. If no email arrives, write to ', mail(), '.']],
    ['Do I stay signed in?', () => ['Yes, on the same browser, until you sign out. The home page shows "Open dashboard" while you are signed in. Sign out on shared computers.']],
    ['How do I change my name, university or city?', () => ['Click your name or picture at the top of the page and edit your profile.']],
  ]],
  ['Demo mode', [
    ['What is the Demo switch?', () => ['It shows a sample organisation instead of real ISRK records, so you can explore safely. Nothing you do in Demo mode is saved.']],
    ['I added something and it disappeared.', () => ['You were probably in Demo mode, where nothing is saved. Switch Demo off at the top of the page and add it again.']],
    ['Will it switch back on by itself?', () => ['No. Your choice is saved with your account and used every time you sign in, on any device.']],
  ]],
  ['Levels and permissions', [
    ['What is my level and who sets it?', () => ['Your level is shown on the Dashboard. Admins set levels. The owner alone decides who is a superadmin.']],
    ['Why can I not see or do something a colleague can?', () => ['What you can see and do depends on your level and on the teams you belong to. Admins can also close a section to some levels. Ask an admin if you think your level is wrong.']],
    ['A section has gone from my menu.', () => ['An admin has closed it to your level. Nothing is lost: it returns as soon as it is opened again.']],
    ['What can the Embassy see and do?', () => ['The Embassy sees the sections the admins show it, including team work. It does not add, change, vote, comment or approve. Drafts and admin-only records stay private.']],
    ['Can an admin remove or suspend a superadmin?', () => ['No. Only the owner can change a superadmin, and nobody can change the owner. The superadmin also decides which powers admins have.']],
  ]],
  ['Approvals', [
    ['Who approves my request?', () => ['Each kind of request has a fixed approval line, shown on the request itself. It moves one step at a time, and you can follow it under ', link('#/approvals//raised', 'Approvals'), '.']],
    ['Can I change or cancel a request?', () => ['You can withdraw a request while it is waiting. The attached record goes back to a draft, which you can edit and submit again.']],
    ['Can I approve my own request?', () => ['No. Nobody approves their own request.']],
    ['The kind of request I need does not exist.', () => ['Propose it under ', link('#/approvals//types', 'Request types'), ' with the approval line you suggest. An admin registers it and it becomes available to everyone.']],
  ]],
  ['Votes', [
    ['Are votes secret?', () => ['Whoever opens a vote chooses. In a secret vote only the totals are shown; in an open vote names are shown next to choices. This is stated on each vote.']],
    ['Can I change my vote?', () => ['Yes, until the vote closes.']],
  ]],
  ['Teams and events', [
    ['Who can create a team?', () => ['Any approved member. The person who creates a team leads it and can add members, organisations and sub-teams.']],
    ['Who can see an event?', () => ['Approved events are visible to all members. Events marked public also appear on the portal home page.']],
  ]],
  ['Meetings, forms, documents and programs', [
    ['Who can see minutes I am still writing?', () => ['Only you, the chair, the note-taker and leadership, until you choose "Publish minutes".']],
    ['Is an anonymous form really anonymous?', () => ['Yes. Answers are stored without names. The portal only remembers that you answered, so you cannot answer twice. A form cannot be switched from anonymous to named later.']],
    ['Can I change my answer to a form?', () => ['If the form allows it and is still open, open the form again and send your answer again. Anonymous answers cannot be changed.']],
    ['I edited a document by mistake.', () => ['Open the document, choose History and restore the earlier version. Nothing is lost: the restore is itself kept as a new version.']],
    ['Where do I see everything I have to do?', () => [link('#/deadlines', 'Deadlines'), ' lists every item with a date that is yours, across all sections, with overdue items first. The Dashboard shows the same at a glance.']],
  ]],
  ['Privacy and support', [
    ['Who can see my email address?', () => ['Only admins. Other members see your name, university or organisation, city, level and photo.']],
    ['Who can see my photo?', () => ['Members of the Member Portal. The picture is stored as an ordinary web image, so anyone who is given its direct link could open it. Remove it at any time from your profile.']],
    ['Can the organisation\'s data be taken out?', () => ['Yes. Admins can export members and records as Excel, CSV, JSON or a printable report. Each export is written to the activity log.']],
    ['Where do I send feedback or report a problem?', () => ['Use the ', link('#/voc', 'VOC corner'), '. For anything urgent or private, write to ', mail(), '.']],
    ['Who runs the Member Portal?', () => [`The Member Portal is owned and developed by ${cfg.support.name} and supported by ${cfg.supporter.name}.`]],
  ]],
];

export async function faq(el) {
  page(el, { title: 'Frequently asked questions', lead: 'Quick answers to common questions.',
    actions: [h('a', { class: 'btn', href: '#/guide' }, 'Usage guide'), h('a', { class: 'btn', href: '#/voc' }, 'Ask in the VOC corner')] },
  FAQ.map(([group, items]) => section(group, h('div', { class: 'faq' }, items.map(([question, answer]) =>
    h('details', { class: 'faq-item' }, h('summary', null, question), h('p', null, answer())))))),
  h('p', { class: 'notice' }, icon('mail', 16), ' Still stuck? Write to ', mail(), '.'));
}

// ---------------------------------------------------------------------------
// VOC corner (voice of the community)
// ---------------------------------------------------------------------------
const KINDS = [['suggestion', 'Suggestion'], ['problem', 'Problem'], ['question', 'Question'], ['praise', 'Thanks']];
const KIND_TONE = { suggestion: 'info', problem: 'bad', question: 'warn', praise: 'good' };
const VOC_STATUS = [['new', 'New'], ['under_review', 'Under review'], ['planned', 'Planned'], ['done', 'Done'], ['declined', 'Declined']];
const kindLabel = (k) => (KINDS.find(([key]) => key === k) || [k, k])[1];
const OPEN = ['new', 'under_review', 'planned'];

export async function voc(el, id, sub) {
  const tab = sub || 'open';
  const [items, support] = await Promise.all([
    q(sb.from('voc_items').select('*').order('created_at', { ascending: false })),
    q(sb.from('voc_support').select('*')),
  ]);
  const me = state.me.id;
  const canReply = myRank() >= 60;
  const redraw = () => voc(el, null, tab);
  const agree = (v) => support.filter((s) => s.item_id === v.id);
  const share = (v) => formModal({ title: v ? 'Edit your entry' : 'Share feedback',
    intro: 'Tell us what would make ISRK or this portal better, what is not working, or what went well.',
    fields: [{ name: 'kind', label: 'What kind of feedback is it?', type: 'select', required: true, options: KINDS, value: v ? v.kind : 'suggestion' },
      { name: 'title', label: 'In one line', required: true, value: v && v.title },
      { name: 'body', label: 'Details', type: 'textarea', rows: 5, value: v && v.body },
      { name: 'is_private', label: 'Keep this private', type: 'checkbox', value: v && v.is_private, hint: ' Only you and the Executive Secretary and above will see it.' }],
    submit: v ? 'Save' : 'Send',
    onSubmit: async (values) => { await q(v ? sb.from('voc_items').update(values).eq('id', v.id) : sb.from('voc_items').insert(values)); redraw(); } });
  const reply = (v) => formModal({ title: 'Reply', intro: v.title,
    fields: [{ name: 'p_status', label: 'Status', type: 'select', required: true, options: VOC_STATUS, value: v.status === 'new' ? 'under_review' : v.status },
      { name: 'p_response', label: 'Reply', type: 'textarea', rows: 5, value: v.response }],
    onSubmit: async (values) => { await rpc('respond_voc', { p_item: v.id, ...values }); redraw(); } });
  const toggleAgree = (v, mine) => async () => {
    if (await attempt(() => q(mine ? sb.from('voc_support').delete().eq('item_id', v.id).eq('profile_id', me) : sb.from('voc_support').insert({ item_id: v.id })))) redraw();
  };
  const shown = items.filter((v) => (tab === 'mine' ? v.created_by === me : tab === 'answered' ? !OPEN.includes(v.status) : OPEN.includes(v.status)))
    .sort((a, b) => (tab === 'open' ? agree(b).length - agree(a).length : 0));
  const entry = (v) => {
    const supporters = agree(v);
    const mine = supporters.some((s) => s.profile_id === me);
    const own = v.created_by === me;
    return card({ class: 'card voc-item' },
      h('div', { class: 'tags' }, badge(kindLabel(v.kind), KIND_TONE[v.kind]), statusBadge(v.status === 'under_review' ? 'in_review' : v.status === 'new' ? 'open' : v.status),
        v.is_private ? h('span', { class: 'badge badge-muted' }, icon('lock', 12), ' Private') : null),
      h('h3', null, v.title), meta(own ? 'You' : personName(v.created_by), ago(v.created_at)),
      paragraphs(v.body),
      v.response ? h('div', { class: 'voc-reply' }, h('p', { class: 'meta' }, h('strong', null, 'Reply'), v.responded_by ? ` from ${personName(v.responded_by)}` : '', v.responded_at ? ` · ${fmtDate(v.responded_at)}` : ''), paragraphs(v.response)) : null,
      h('div', { class: 'row-actions' },
        readOnly() ? h('span', { class: 'muted' }, `${supporters.length} agree`) : h('button', { type: 'button', class: mine ? 'btn btn-primary' : 'btn', 'aria-pressed': String(mine), onclick: toggleAgree(v, mine) }, icon('check', 15), mine ? 'You agree' : 'I agree', h('span', { class: 'count' }, supporters.length)),
        canReply ? btn(v.response ? 'Edit reply' : 'Reply', () => reply(v)) : null,
        own && v.status === 'new' ? btn('Edit', () => share(v), 'ghost') : null,
        (own && v.status === 'new') || myRank() >= 90 ? btn('Remove', () => confirmAction('Remove this entry?', 'This cannot be undone.', 'Remove',
          async () => { await q(sb.from('voc_items').delete().eq('id', v.id)); redraw(); }), 'ghost') : null));
  };
  page(el, { title: 'VOC corner', lead: 'Voice of the community: suggestions, problems, questions and thanks. Every entry gets a reply.',
    actions: [btn('Share feedback', () => share(null), 'primary', 'plus')] },
  tabs([['open', 'Open', items.filter((v) => OPEN.includes(v.status)).length], ['answered', 'Answered'], ['mine', 'Mine']], tab, (k) => go(`voc//${k}`)),
  shown.length ? h('div', { class: 'stack' }, shown.map(entry))
    : empty(tab === 'mine' ? 'You have not shared anything yet.' : tab === 'answered' ? 'Nothing has been closed yet.' : 'Nothing is open. Be the first to share an idea.', btn('Share feedback', () => share(null), 'primary')));
}
