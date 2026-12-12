---
# Jekyll stamps the build time on the imports below, so a browser never runs a mix of old and new files.
layout: null
sitemap: false
---
// ISRK portal — discussions, decisions and votes, and the shared comment thread.
// Copyright (c) Ayush Patel. All rights reserved.
import { sb, q, rpc, state, h, page, section, card, btn, badge, statusBadge, empty, meta, paragraphs, avatar, tabs, formModal, confirmAction, attempt, go, ago, fmtDateTime, personName, team, myRank, isAdmin, audienceLabel, audienceOptions, options, myTeams, toLocalInput, listBuilder, clear, icon, adminCan, readOnly } from './core.js?v={{ site.time | date: "%s" }}';

const memberships = () => q(sb.from('team_members').select('team_id,profile_id').eq('profile_id', state.me.id));

// ---------------------------------------------------------------------------
// Comment thread, used on discussions, decisions, requests and events
// ---------------------------------------------------------------------------
export async function commentThread(entity, entityId, { closed } = {}) {
  const box = h('section', { class: 'block comments' });
  const draw = async () => {
    const rows = await q(sb.from('comments').select('*').eq('entity', entity).eq('entity_id', entityId).order('created_at'));
    const input = h('textarea', { rows: 3, required: true, 'aria-label': 'Write a comment', placeholder: 'Write a comment' });
    clear(box).append(
      h('h2', null, `Comments${rows.length ? ` (${rows.length})` : ''}`),
      rows.length ? h('ul', { class: 'thread' }, rows.map((c) => h('li', null, avatar(personName(c.created_by), state.people.get(c.created_by)),
        h('div', null,
          h('p', { class: 'thread-head' }, h('strong', null, personName(c.created_by)), ' ', h('span', { class: 'muted' }, ago(c.created_at)),
            c.created_by === state.me.id || isAdmin()
              ? h('button', { type: 'button', class: 'link-btn', onclick: async () => { if (await attempt(() => q(sb.from('comments').delete().eq('id', c.id)))) draw(); } }, 'Delete') : null),
          paragraphs(c.body)))))
        : h('p', { class: 'muted' }, 'No comments yet.'),
      closed ? h('p', { class: 'muted' }, 'This thread is closed.') : readOnly() ? null
        : h('form', { class: 'comment-form', onsubmit: async (e) => {
          e.preventDefault();
          if (await attempt(() => q(sb.from('comments').insert({ entity, entity_id: entityId, body: input.value.trim() })))) draw();
        } }, input, h('button', { type: 'submit', class: 'btn btn-primary' }, 'Comment')));
  };
  await draw();
  return box;
}

const scope = (row) => [row.team_id && team(row.team_id) ? badge(team(row.team_id).name, 'info') : null,
  row.min_rank > 10 ? badge(audienceLabel(row.min_rank), 'muted') : null];

async function teamAndAudienceFields() {
  const mine = myTeams(await memberships());
  return [
    { name: 'team_id', label: 'Team', type: 'select', nullable: true, options: options(mine, (t) => t.name, 'Whole organisation'), hint: 'Choose a team to keep this within that team.' },
    { name: 'min_rank', label: 'Who can see it', type: 'select', numeric: true, value: 10, options: audienceOptions(), required: true },
  ];
}

// ---------------------------------------------------------------------------
// Discussions
// ---------------------------------------------------------------------------
export async function discussions(el, id) {
  if (id) return discussionDetail(el, id);
  const [rows, counts] = await Promise.all([
    q(sb.from('discussions').select('*').order('pinned', { ascending: false }).order('created_at', { ascending: false })),
    q(sb.from('comments').select('entity_id').eq('entity', 'discussion')),
  ]);
  const replies = counts.reduce((m, c) => m.set(c.entity_id, (m.get(c.entity_id) || 0) + 1), new Map());
  const start = async () => formModal({ title: 'Start a discussion', submit: 'Start discussion',
    fields: [{ name: 'title', label: 'Topic', required: true }, { name: 'body', label: 'What would you like to discuss?', type: 'textarea', rows: 6 }, ...(await teamAndAudienceFields())],
    onSubmit: async (v) => { const d = await q(sb.from('discussions').insert(v).select().single()); go(`discussions/${d.id}`); } });
  page(el, { title: 'Discussions', lead: 'Talk things through in the open, organisation-wide or within a team.', actions: [btn('Start a discussion', start, 'primary', 'plus')] },
    rows.length ? h('div', { class: 'list' }, rows.map((d) => h('a', { class: 'list-item', href: `#/discussions/${d.id}` },
      h('div', null,
        h('h3', null, d.pinned ? icon('pin', 15) : null, d.title),
        meta(personName(d.created_by), ago(d.created_at), `${replies.get(d.id) || 0} ${replies.get(d.id) === 1 ? 'reply' : 'replies'}`)),
      h('div', { class: 'tags' }, scope(d), d.status === 'closed' ? statusBadge('closed') : null))))
      : empty('No discussions yet.', btn('Start the first one', start, 'primary')));
}

async function discussionDetail(el, id) {
  const d = (await q(sb.from('discussions').select('*').eq('id', id)))[0];
  if (!d) return page(el, { title: 'Discussion not found', back: ['#/discussions', 'Discussions'] }, empty('It may have been removed, or it is not shared with you.'));
  const mine = d.created_by === state.me.id;
  const update = (patch, done) => async () => { if (await attempt(() => q(sb.from('discussions').update(patch).eq('id', id)), done)) discussionDetail(el, id); };
  page(el, { title: d.title, back: ['#/discussions', 'Discussions'], actions: [
    mine || myRank() >= 60 ? btn(d.status === 'open' ? 'Close' : 'Reopen', update({ status: d.status === 'open' ? 'closed' : 'open' }, d.status === 'open' ? 'Discussion closed.' : 'Discussion reopened.')) : null,
    myRank() >= 60 ? btn(d.pinned ? 'Unpin' : 'Pin', update({ pinned: !d.pinned })) : null,
    mine || isAdmin() ? btn('Delete', () => confirmAction('Delete this discussion?', 'The discussion and its comments are removed for everyone.', 'Delete',
      async () => { await q(sb.from('discussions').delete().eq('id', id)); go('discussions'); }), 'danger') : null,
  ] },
  h('div', { class: 'tags' }, statusBadge(d.status), scope(d)),
  meta(`Started by ${personName(d.created_by)}`, fmtDateTime(d.created_at)),
  card({ class: 'card prose' }, d.body ? paragraphs(d.body) : h('p', { class: 'muted' }, 'No description.')),
  await commentThread('discussion', id, { closed: d.status === 'closed' }));
}

// ---------------------------------------------------------------------------
// Decisions and votes
// ---------------------------------------------------------------------------
const isOpen = (d) => d.status === 'open' && (!d.closes_at || new Date(d.closes_at) > new Date());

export async function decisions(el, id, sub) {
  if (id) return decisionDetail(el, id);
  const rows = await q(sb.from('decisions').select('*').order('created_at', { ascending: false }));
  const filter = sub || 'open';
  const shown = rows.filter((d) => (filter === 'open' ? isOpen(d) : !isOpen(d)));
  const canOpen = myRank() >= 10;
  const start = async () => {
    const opts = listBuilder(['Yes', 'No', 'Abstain'], (v) => { const i = h('input', { type: 'text', value: v || '', 'aria-label': 'Option' }); return { el: i, read: () => i.value.trim() }; }, 'Add option');
    formModal({ title: 'Open a decision', submit: 'Open', wide: true,
      intro: myRank() >= 50 ? null : 'You can open decisions inside your teams. Organisation-wide decisions are opened by Representatives and above.',
      fields: [
        { name: 'title', label: 'Question or decision', required: true },
        { name: 'body', label: 'Background', type: 'textarea' },
        { name: 'kind', label: 'Type', type: 'select', value: 'vote', required: true, options: [['vote', 'Vote: members choose an option'], ['record', 'Record: note a decision already made']] },
        { name: 'options', label: 'Options (for a vote)', type: 'custom', render: () => opts.el, read: opts.read },
        { name: 'outcome', label: 'Decision (for a record)', type: 'textarea', rows: 2 },
        ...(await teamAndAudienceFields()),
        { name: 'voter_min_rank', label: 'Who can vote', type: 'select', numeric: true, value: 10, options: audienceOptions(), required: true },
        { name: 'closes_at', label: 'Voting closes', type: 'datetime-local', value: toLocalInput(Date.now() + 7 * 86400000) },
        { name: 'anonymous', label: 'Secret ballot', type: 'checkbox', hint: ' Only totals are shown, never who voted for what.' },
      ],
      onSubmit: async (v) => {
        if (v.kind === 'vote' && v.options.length < 2) throw new Error('A vote needs at least two options.');
        if (v.kind === 'record') { v.options = ['Noted', 'Not noted']; v.closes_at = null; }
        const d = await q(sb.from('decisions').insert(v).select().single());
        if (v.kind === 'record') await rpc('close_decision', { p_decision: d.id, p_outcome: v.outcome, p_cancel: false });
        go(`decisions/${d.id}`);
      } });
  };
  page(el, { title: 'Decisions & votes', lead: 'Put a question to a vote, or keep a record of what was decided.', actions: [canOpen ? btn('Open a decision', start, 'primary', 'plus') : null] },
    tabs([['open', 'Open', rows.filter(isOpen).length], ['closed', 'Decided']], filter, (k) => go(`decisions//${k}`)),
    shown.length ? h('div', { class: 'list' }, shown.map((d) => h('a', { class: 'list-item', href: `#/decisions/${d.id}` },
      h('div', null, h('h3', null, d.title),
        meta(personName(d.created_by), isOpen(d) && d.closes_at ? `Closes ${fmtDateTime(d.closes_at)}` : ago(d.created_at)),
        d.outcome && !isOpen(d) ? h('p', { class: 'outcome' }, d.outcome) : null),
      h('div', { class: 'tags' }, badge(d.kind === 'record' ? 'Record' : d.anonymous ? 'Secret ballot' : 'Vote', 'muted'), scope(d),
        statusBadge(isOpen(d) ? 'open' : d.status === 'open' ? 'closed' : d.status)))))
      : empty(filter === 'open' ? 'Nothing is open for a vote right now.' : 'No decisions recorded yet.'));
}

async function decisionDetail(el, id) {
  const d = (await q(sb.from('decisions').select('*').eq('id', id)))[0];
  if (!d) return page(el, { title: 'Decision not found', back: ['#/decisions', 'Decisions & votes'] }, empty('It may have been removed, or it is not shared with you.'));
  const tally = d.kind === 'vote' ? await rpc('decision_tally', { p_decision: id }) : null;
  const open = isOpen(d);
  const canVote = open && d.kind === 'vote' && myRank() >= d.voter_min_rank;
  const vote = (i) => async () => { if (await attempt(() => rpc('cast_vote', { p_decision: id, p_option: i }), 'Your vote is recorded.')) decisionDetail(el, id); };
  const top = tally ? Math.max(1, ...tally.counts) : 1;
  page(el, { title: d.title, back: ['#/decisions', 'Decisions & votes'], actions: [
    d.status === 'open' && (d.created_by === state.me.id || adminCan('decisions')) && d.kind === 'vote'
      ? btn('Close and record outcome', () => formModal({ title: 'Close this vote', submit: 'Close vote',
        fields: [{ name: 'outcome', label: 'Outcome', type: 'textarea', rows: 3, required: true, hint: 'One or two sentences on what was decided.' }],
        onSubmit: async (v) => { await rpc('close_decision', { p_decision: id, p_outcome: v.outcome, p_cancel: false }); decisionDetail(el, id); } }), 'primary') : null,
    d.status === 'open' && (d.created_by === state.me.id || adminCan('decisions')) && d.kind === 'vote'
      ? btn('Cancel vote', () => confirmAction('Cancel this vote?', 'Votes already cast are kept but no outcome is recorded.', 'Cancel vote',
        async () => { await rpc('close_decision', { p_decision: id, p_outcome: '', p_cancel: true }); decisionDetail(el, id); }), 'danger') : null,
  ] },
  h('div', { class: 'tags' }, statusBadge(open ? 'open' : d.status === 'open' ? 'closed' : d.status),
    badge(d.kind === 'record' ? 'Record' : d.anonymous ? 'Secret ballot' : 'Open ballot', 'muted'), scope(d)),
  meta(`Opened by ${personName(d.created_by)}`, fmtDateTime(d.created_at), d.closes_at ? `${open ? 'Closes' : 'Closed'} ${fmtDateTime(d.closes_at)}` : null),
  d.body ? card({ class: 'card prose' }, paragraphs(d.body)) : null,
  d.outcome ? card({ class: 'card outcome-card' }, h('h2', null, 'Outcome'), paragraphs(d.outcome)) : null,
  tally ? section(`Votes (${tally.total})`,
    h('ul', { class: 'tally' }, d.options.map((label, i) => h('li', { class: tally.mine === i ? 'is-mine' : null },
      h('div', { class: 'tally-row' }, h('span', { class: 'tally-label' }, label, tally.mine === i ? badge('Your vote', 'info') : null),
        h('span', { class: 'tally-count' }, `${tally.counts[i]} · ${tally.total ? Math.round((tally.counts[i] / tally.total) * 100) : 0}%`)),
      h('div', { class: 'meter', role: 'img', 'aria-label': `${label}: ${tally.counts[i]} of ${tally.total} votes` }, h('span', { style: `width:${(tally.counts[i] / top) * 100}%` })),
      canVote ? btn(tally.mine === i ? 'Selected' : tally.mine === null ? 'Vote' : 'Change to this', vote(i), tally.mine === i ? 'default' : 'primary') : null))),
    open && !canVote && d.kind === 'vote' ? h('p', { class: 'muted' }, `Voting is open to: ${audienceLabel(d.voter_min_rank)}.`) : null,
    !d.anonymous && tally.ballots.length ? h('details', { class: 'ballots' }, h('summary', null, 'Who voted'),
      h('ul', null, tally.ballots.map((b) => h('li', null, `${b.name}: ${d.options[b.option]}`)))) : null,
    d.anonymous ? h('p', { class: 'muted' }, icon('lock', 14), ' Secret ballot: only totals are shown.') : null) : null,
  await commentThread('decision', id));
}
