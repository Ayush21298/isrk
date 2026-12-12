---
# Jekyll stamps the build time on the imports below, so a browser never runs a mix of old and new files.
layout: null
sitemap: false
---
// ISRK portal — forms and surveys: build, share, answer, and read the results.
// Copyright (c) Ayush Patel. All rights reserved.
import { sb, q, rpc, state, h, clear, page, section, card, btn, badge, statusBadge, empty, meta, tabs, table, richText, formModal, confirmAction, attempt, modal, toast, go, ago, fmtDateTime, toLocalInput, personName, myRank, isAdmin, peopleOptions, audienceOptions, scopeFields, scopeTags, download, fileSlug, copyLink, dueBadge, icon, readOnly } from './core.js?v={{ site.time | date: "%s" }}';
import { toCsv } from './export.js?v={{ site.time | date: "%s" }}';

const KINDS = [['form', 'Form'], ['survey', 'Survey'], ['registration', 'Registration'], ['feedback', 'Feedback'], ['poll', 'Quick poll']];
const TYPES = [['text', 'Short answer'], ['paragraph', 'Long answer'], ['choice', 'One choice'], ['multi', 'Several choices'], ['dropdown', 'Drop-down list'], ['yesno', 'Yes or no'],
  ['scale', 'Scale (1 to N)'], ['rating', 'Star rating'], ['number', 'Number'], ['date', 'Date'], ['time', 'Time'], ['email', 'Email address'], ['phone', 'Phone number'], ['url', 'Web address'], ['section', 'Section heading']];
const RESULTS_TO = [['owners', 'Only the owners of this form'], ['respondents', 'Everyone who has answered'], ['audience', 'Everyone who can see the form']];
const label = (list, key) => (list.find(([k]) => k === key) || [key, key])[1];
const HAS_OPTIONS = ['choice', 'multi', 'dropdown'];
const BRANCHABLE = ['choice', 'dropdown', 'yesno', 'multi'];
const newId = () => `q${Math.random().toString(36).slice(2, 9)}`;
const manages = (f) => f.created_by === state.me.id || f.owner_id === state.me.id || isAdmin();
const isOpen = (f) => f.status === 'open' && (!f.closes_at || new Date(f.closes_at) > new Date());
const choicesOf = (f) => (f.type === 'yesno' ? ['Yes', 'No'] : f.type === 'rating' ? ['1', '2', '3', '4', '5']
  : f.type === 'scale' ? Array.from({ length: Math.min(10, Math.max(2, Number(f.max) || 5)) }, (_, i) => String(i + 1)) : (f.options || []));

const TEMPLATES = [
  ['Blank form', 'Start with an empty page.', 'form', []],
  ['Event registration', 'Who is coming, with what needs.', 'registration', [
    { type: 'yesno', label: 'Will you attend?', required: true }, { type: 'number', label: 'How many guests are you bringing?', help: 'Enter 0 if you are coming alone.' },
    { type: 'choice', label: 'Meal preference', options: ['Vegetarian', 'Non-vegetarian', 'Vegan', 'No meal needed'], required: true },
    { type: 'phone', label: 'Phone number on the day' }, { type: 'paragraph', label: 'Anything we should know?' }]],
  ['Feedback survey', 'How did it go, and what should change.', 'feedback', [
    { type: 'rating', label: 'How would you rate it overall?', required: true }, { type: 'scale', label: 'How likely are you to recommend it to a friend?', max: 10, low: 'Not likely', high: 'Very likely' },
    { type: 'multi', label: 'What worked well?', options: ['Content', 'Venue', 'Timing', 'Food', 'Organisation'] }, { type: 'paragraph', label: 'What should we do differently next time?' }]],
  ['Volunteer sign-up', 'Who can help with what.', 'form', [
    { type: 'multi', label: 'Where can you help?', options: ['Registration desk', 'Stage and sound', 'Food and logistics', 'Photography', 'Clean-up'], required: true },
    { type: 'choice', label: 'When are you available?', options: ['Morning', 'Afternoon', 'Evening', 'All day'], required: true }, { type: 'text', label: 'Relevant experience' }]],
  ['Quick poll', 'One question, one answer each.', 'poll', [{ type: 'choice', label: 'Your question', options: ['Option 1', 'Option 2'], required: true }]],
];

// ---------------------------------------------------------------------------
// Question builder
// ---------------------------------------------------------------------------
function questionBuilder(initial) {
  const items = (initial || []).map((f) => ({ ...f, options: [...(f.options || [])] }));
  const box = h('div', { class: 'qb' });
  const move = (i, by) => { const [it] = items.splice(i, 1); items.splice(i + by, 0, it); draw(); };
  const draw = () => {
    clear(box).append(...items.map((f, i) => {
      const earlier = items.slice(0, i).filter((x) => BRANCHABLE.includes(x.type) && x.label);
      const row = (...kids) => h('div', { class: 'qb-row' }, kids);
      const field = (text, control) => h('label', { class: 'qb-field' }, h('span', null, text), control);
      const typeSel = h('select', { 'aria-label': 'Answer type', onchange: (e) => { f.type = e.target.value; if (HAS_OPTIONS.includes(f.type) && !f.options.length) f.options = ['Option 1', 'Option 2']; draw(); } }, TYPES.map(([v, t]) => h('option', { value: v }, t)));
      typeSel.value = f.type;
      const cond = h('select', { 'aria-label': 'Show only when', onchange: (e) => { f.show_if = e.target.value ? { field: e.target.value, equals: choicesOf(items.find((x) => x.id === e.target.value))[0] || '' } : null; draw(); } },
        h('option', { value: '' }, 'Always shown'), earlier.map((x) => h('option', { value: x.id }, `Only if “${x.label.slice(0, 40)}” is…`)));
      cond.value = f.show_if && earlier.some((x) => x.id === f.show_if.field) ? f.show_if.field : '';
      if (!cond.value) f.show_if = null;
      const condValue = f.show_if ? h('select', { 'aria-label': 'Answer that shows this question', onchange: (e) => { f.show_if.equals = e.target.value; } }, choicesOf(items.find((x) => x.id === f.show_if.field)).map((o) => h('option', { value: o }, o))) : null;
      if (condValue) condValue.value = f.show_if.equals;
      return h('fieldset', { class: 'qb-item' },
        h('legend', null, f.type === 'section' ? 'Section' : `Question ${items.slice(0, i + 1).filter((x) => x.type !== 'section').length}`),
        row(field(f.type === 'section' ? 'Heading' : 'Question', h('input', { type: 'text', value: f.label || '', required: true, oninput: (e) => { f.label = e.target.value; } })), field('Answer type', typeSel)),
        row(field(f.type === 'section' ? 'Introduction (optional)' : 'Help text (optional)', h('input', { type: 'text', value: f.help || '', oninput: (e) => { f.help = e.target.value; } }))),
        HAS_OPTIONS.includes(f.type) ? row(field('Choices, one per line', h('textarea', { rows: Math.min(8, Math.max(3, f.options.length + 1)), oninput: (e) => { f.options = [...new Set(e.target.value.split('\n').map((s) => s.trim()).filter(Boolean))]; } }, f.options.join('\n')))) : null,
        f.type === 'scale' ? row(field('Highest number', h('input', { type: 'number', min: 2, max: 10, value: f.max || 5, oninput: (e) => { f.max = Number(e.target.value) || 5; } })),
          field('Label for 1', h('input', { type: 'text', value: f.low || '', oninput: (e) => { f.low = e.target.value; } })), field('Label for the highest', h('input', { type: 'text', value: f.high || '', oninput: (e) => { f.high = e.target.value; } }))) : null,
        h('div', { class: 'qb-foot' },
          f.type === 'section' ? null : h('label', { class: 'inline-check' }, h('input', { type: 'checkbox', checked: Boolean(f.required), onchange: (e) => { f.required = e.target.checked; } }), 'Required'),
          earlier.length ? h('span', { class: 'qb-cond' }, cond, condValue) : null,
          h('span', { class: 'qb-tools' },
            h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Move up', disabled: i === 0, onclick: () => move(i, -1) }, icon('up', 16)),
            h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Move down', disabled: i === items.length - 1, onclick: () => move(i, 1) }, icon('down', 16)),
            h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Duplicate', onclick: () => { items.splice(i + 1, 0, { ...f, id: newId(), options: [...f.options], show_if: f.show_if ? { ...f.show_if } : null }); draw(); } }, icon('copy', 16)),
            h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Remove', onclick: () => { items.splice(i, 1); draw(); } }, icon('trash', 16)))));
    }), h('div', { class: 'qb-add' }, btn('Add a question', () => { items.push({ id: newId(), type: 'text', label: '', options: [], required: false }); draw(); box.querySelector('.qb-item:last-of-type input').focus(); }, 'default', 'plus'),
      btn('Add a section', () => { items.push({ id: newId(), type: 'section', label: '', options: [] }); draw(); box.querySelector('.qb-item:last-of-type input').focus(); }, 'ghost')));
  };
  draw();
  const read = () => items.map((f) => {
    const out = { id: f.id || newId(), type: f.type, label: (f.label || '').trim() };
    if (f.help && f.help.trim()) out.help = f.help.trim();
    if (f.type !== 'section' && f.required) out.required = true;
    if (HAS_OPTIONS.includes(f.type)) out.options = f.options;
    if (f.type === 'scale') { out.max = Math.min(10, Math.max(2, Number(f.max) || 5)); if (f.low) out.low = f.low; if (f.high) out.high = f.high; }
    if (f.show_if && f.show_if.field) out.show_if = { field: f.show_if.field, equals: f.show_if.equals };
    return out;
  });
  return { el: box, read };
}

async function formEditor(f, done, template) {
  const builder = questionBuilder(f ? f.fields : (template ? template[3].map((x) => ({ ...x, id: newId() })) : []));
  formModal({ title: f ? 'Edit form' : `New form: ${template ? template[0] : 'blank'}`, wide: true, submit: f ? 'Save' : 'Save as draft',
    intro: f ? null : 'The form is saved as a draft. Open it for answers when it is ready.',
    fields: [{ name: 'title', label: 'Title', required: true, value: f ? f.title : (template && template[3].length ? template[0] : '') },
      { name: 'description', label: 'Introduction', type: 'textarea', rows: 3, value: f && f.description, hint: 'Shown above the questions.' },
      { name: 'kind', label: 'Type', type: 'select', required: true, options: KINDS, value: f ? f.kind : (template ? template[2] : 'form') },
      { name: 'fields', label: 'Questions', type: 'custom', render: () => builder.el, read: builder.read },
      { name: 'closes_at', label: 'Deadline for answers', type: 'datetime-local', value: f ? toLocalInput(f.closes_at) : '' },
      { name: 'max_responses', label: 'Stop after this many answers', type: 'number', min: 1, value: f && f.max_responses, hint: 'Leave empty for no limit. Useful for limited seats.' },
      f ? null : { name: 'anonymous', label: 'Anonymous', type: 'checkbox', hint: ' Answers are stored without names. Nobody, including admins, can see who answered what. This cannot be changed later.' },
      { name: 'allow_edit', label: 'Let people change their answer', type: 'checkbox', value: f ? f.allow_edit : true, hint: ' Until the form closes. Not available for anonymous forms.' },
      { name: 'results_to', label: 'Who can see the results', type: 'select', required: true, options: RESULTS_TO, value: (f && f.results_to) || 'owners' },
      { name: 'confirmation', label: 'Message after answering', value: f && f.confirmation, placeholder: 'Thank you. Your answer has been recorded.' },
      { name: 'owner_id', label: 'Second owner', type: 'select', nullable: true, options: peopleOptions('None'), value: f ? f.owner_id : null },
      ...(f ? [{ name: 'min_rank', label: 'Who can see and answer it', type: 'select', numeric: true, required: true, options: audienceOptions(), value: f.min_rank }] : await scopeFields())],
    onSubmit: async (v) => {
      if (!v.fields.some((x) => x.type !== 'section')) throw new Error('Add at least one question.');
      const rec = f ? await q(sb.from('forms').update(v).eq('id', f.id).select().single()) : await q(sb.from('forms').insert(v).select().single());
      done(rec);
    } });
}
function chooseTemplate(done) {
  const dialog = modal('New form', h('div', { class: 'picker' }, TEMPLATES.map((t) => h('button', { type: 'button', class: 'picker-item', onclick: () => { dialog.close(); formEditor(null, done, t); } },
    h('strong', null, t[0]), h('span', null, t[1]), h('small', null, t[3].length ? `${t[3].length} questions to start from` : 'Add your own questions')))));
}

// ---------------------------------------------------------------------------
// Answering
// ---------------------------------------------------------------------------
function answerForm(f, mine, onDone) {
  const values = { ...(mine ? mine.answers : {}) };
  const blocks = new Map();
  const shown = (x) => { if (!x.show_if || !x.show_if.field) return true; const v = values[x.show_if.field]; return Array.isArray(v) ? v.includes(x.show_if.equals) : String(v ?? '') === String(x.show_if.equals); };
  const refresh = () => f.fields.forEach((x) => { const el = blocks.get(x.id); const on = shown(x); el.hidden = !on; el.querySelectorAll('input,select,textarea').forEach((c) => { c.disabled = !on; }); });
  const set = (id, v) => { values[id] = v; refresh(); };
  const control = (x) => {
    const name = `ans-${x.id}`;
    const radios = (opts, cls) => h('div', { class: cls, role: 'radiogroup', 'aria-label': x.label }, opts.map((o) => h('label', { class: 'opt' },
      h('input', { type: 'radio', name, value: o, required: x.required, checked: String(values[x.id] ?? '') === o, onchange: () => set(x.id, o) }), h('span', null, x.type === 'rating' ? '★'.repeat(Number(o)) : o))));
    if (x.type === 'paragraph') return h('textarea', { rows: 4, required: x.required, 'aria-label': x.label, oninput: (e) => set(x.id, e.target.value) }, values[x.id] || '');
    if (x.type === 'choice' || x.type === 'yesno') return radios(choicesOf(x), 'opts');
    if (x.type === 'rating') return radios(choicesOf(x), 'opts opts-row');
    if (x.type === 'scale') return h('div', { class: 'scale' }, x.low ? h('span', { class: 'muted' }, x.low) : null, radios(choicesOf(x), 'opts opts-row'), x.high ? h('span', { class: 'muted' }, x.high) : null);
    if (x.type === 'multi') { const picked = new Set(Array.isArray(values[x.id]) ? values[x.id] : []); values[x.id] = [...picked];
      return h('div', { class: 'opts', role: 'group', 'aria-label': x.label }, x.options.map((o) => h('label', { class: 'opt' }, h('input', { type: 'checkbox', value: o, checked: picked.has(o), onchange: (e) => { if (e.target.checked) picked.add(o); else picked.delete(o); set(x.id, x.options.filter((y) => picked.has(y))); } }), h('span', null, o)))); }
    if (x.type === 'dropdown') { const s = h('select', { required: x.required, 'aria-label': x.label, onchange: (e) => set(x.id, e.target.value) }, h('option', { value: '' }, 'Choose…'), x.options.map((o) => h('option', { value: o }, o))); s.value = values[x.id] || ''; return s; }
    const type = { number: 'number', date: 'date', time: 'time', email: 'email', phone: 'tel', url: 'url' }[x.type] || 'text';
    return h('input', { type, required: x.required, value: values[x.id] ?? '', step: x.type === 'number' ? 'any' : null, 'aria-label': x.label, placeholder: x.type === 'url' ? 'https://' : null, oninput: (e) => set(x.id, e.target.value) });
  };
  const error = h('p', { class: 'form-error', role: 'alert', hidden: true });
  const button = h('button', { type: 'submit', class: 'btn btn-primary' }, mine ? 'Update my answer' : 'Send my answer');
  let n = 0;
  const form = h('form', { class: 'form answer', onsubmit: async (e) => {
    e.preventDefault(); error.hidden = true;
    const out = {};
    for (const x of f.fields) {
      if (x.type === 'section' || !shown(x)) continue;
      const v = values[x.id];
      if (x.type === 'multi' && x.required && !(v || []).length) { error.textContent = `Please choose at least one: ${x.label}`; error.hidden = false; blocks.get(x.id).scrollIntoView({ block: 'center' }); return; }
      if (v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length)) out[x.id] = Array.isArray(v) ? v : String(v).trim();
    }
    button.disabled = true;
    try { await rpc('submit_form', { p_form: f.id, p_answers: out }); onDone(); } catch (err) { error.textContent = err.message; error.hidden = false; } finally { button.disabled = false; }
  } }, f.fields.map((x) => {
    const el = x.type === 'section' ? h('div', { class: 'answer-section' }, h('h3', null, x.label), x.help ? h('p', { class: 'muted' }, x.help) : null)
      : h('div', { class: 'field answer-q' }, h('span', { class: 'label' }, `${++n}. ${x.label}`, x.required ? h('span', { class: 'req', title: 'Required' }, ' *') : null), x.help ? h('small', null, x.help) : null, control(x));
    blocks.set(x.id, el);
    return el;
  }), error, h('div', { class: 'form-actions' }, h('span', { class: 'muted' }, f.anonymous ? 'Your answer is anonymous.' : `Answering as ${state.me.full_name}.`), button));
  refresh();
  return form;
}

// ---------------------------------------------------------------------------
// Results
// ---------------------------------------------------------------------------
function resultsView(f, results, responses) {
  const bars = (x, stats) => {
    const opts = [...new Set([...choicesOf(x), ...Object.keys(stats.counts || {})])];
    const top = Math.max(1, ...opts.map((o) => stats.counts[o] || 0));
    const total = x.type === 'multi' ? stats.answered : opts.reduce((s, o) => s + (stats.counts[o] || 0), 0);
    const numeric = ['scale', 'rating'].includes(x.type) && total ? (opts.reduce((s, o) => s + Number(o) * (stats.counts[o] || 0), 0) / total).toFixed(1) : null;
    return [numeric ? h('p', { class: 'stat' }, h('strong', null, numeric), ` average out of ${opts.length}`) : null,
      h('ul', { class: 'bars' }, opts.map((o) => { const n = stats.counts[o] || 0; const pct = total ? Math.round((n / total) * 100) : 0;
        return h('li', { title: `${o}: ${n} (${pct}%)` }, h('span', { class: 'bars-label' }, o), h('span', { class: 'bars-track' }, h('span', { class: 'bars-fill', style: `width:${(n / top) * 100}%` })), h('span', { class: 'bars-value' }, `${n} · ${pct}%`)); }))];
  };
  const texts = (x) => { const list = (responses || []).map((r) => r.answers[x.id]).filter((v) => v !== undefined && v !== ''); return list.length ? h('ul', { class: 'answers-list' }, list.slice(0, 200).map((v) => h('li', null, String(v)))) : null; };
  return [h('p', { class: 'stat' }, h('strong', null, results.total), ` ${results.total === 1 ? 'answer' : 'answers'} so far`),
    ...f.fields.filter((x) => x.type !== 'section').map((x) => { const s = results.fields[x.id] || { answered: 0, counts: {} };
      return card({ class: 'card result' }, h('h3', null, x.label), meta(label(TYPES, x.type), `${s.answered} answered`),
        s.counts ? bars(x, s) : x.type === 'number' ? (s.answered ? h('p', { class: 'stat' }, h('strong', null, s.avg), ` average · lowest ${s.min} · highest ${s.max}`) : null) : texts(x)); })];
}

function answersTable(f, responses, redraw) {
  const qs = f.fields.filter((x) => x.type !== 'section');
  const who = (r) => (f.anonymous ? 'Anonymous' : r.respondent_id ? personName(r.respondent_id) : 'Former member');
  const cell = (v) => (Array.isArray(v) ? v.join('; ') : v === undefined || v === null ? '' : String(v));
  const csv = () => download(`${fileSlug(f.title)}-answers.csv`, toCsv([['Answered', 'Member', ...qs.map((x) => x.label)],
    ...responses.map((r) => [new Date(r.created_at).toISOString().slice(0, 16).replace('T', ' '), who(r), ...qs.map((x) => cell(r.answers[x.id]))])]), 'text/csv;charset=utf-8');
  return [h('p', null, btn('Download answers (CSV)', csv, 'default', 'download')),
    responses.length ? table([{ label: 'Answered', cell: (r) => ago(r.updated_at || r.created_at) }, { label: 'Member', cell: who },
      ...qs.map((x) => ({ label: x.label.length > 28 ? `${x.label.slice(0, 27)}…` : x.label, cell: (r) => cell(r.answers[x.id]) })),
      { label: '', cell: (r) => btn('Remove', () => confirmAction('Remove this answer?', 'The answer is deleted and no longer counts in the results.', 'Remove', async () => { await q(sb.from('form_responses').delete().eq('id', r.id)); redraw(); }), 'ghost') }], responses)
      : empty('No answers yet.')];
}

async function formDetail(el, id, sub) {
  const f = (await q(sb.from('forms').select('*').eq('id', id)))[0];
  if (!f) return page(el, { title: 'Form not found', back: ['#/forms', 'Forms'] }, empty('This form does not exist, or you do not have access to it.'));
  const boss = manages(f);
  const [done, responses] = await Promise.all([
    q(sb.from('form_respondents').select('form_id').eq('form_id', id).eq('profile_id', state.me.id)),
    q(sb.from('form_responses').select('*').eq('form_id', id).order('created_at', { ascending: false })),
  ]);
  const answered = done.length > 0;
  const mine = responses.find((r) => r.respondent_id === state.me.id) || null;
  const mayAnswer = !readOnly() && isOpen(f) && (!answered || (f.allow_edit && !f.anonymous));
  const maySeeResults = boss || f.results_to === 'audience' || (f.results_to === 'respondents' && answered);
  const tab = sub || (f.status === 'draft' || (mayAnswer && !answered) ? 'answer' : maySeeResults ? 'results' : 'answer');
  const redraw = (t) => (t ? go(`forms/${id}/${t}`) : formDetail(el, id, sub));
  const setStatus = (status, text) => async () => { if (await attempt(() => q(sb.from('forms').update({ status }).eq('id', id)), text)) formDetail(el, id, sub); };
  let body;
  if (tab === 'results') {
    body = maySeeResults ? resultsView(f, await rpc('form_results', { p_form: id }), boss ? responses : null) : empty(f.results_to === 'respondents' ? 'The results are shown once you have answered.' : 'Only the owners of this form can see its results.');
  } else if (tab === 'answers' && boss) {
    body = answersTable(f, responses, () => formDetail(el, id, 'answers'));
  } else if (f.status === 'draft') {
    body = [h('p', { class: 'notice' }, icon('lock', 16), ' This form is a draft. Below is how it will look; nobody else can see it until it is opened.'), card(null, answerForm(f, null, () => toast('This is a preview. Open the form to collect answers.')))];
  } else if (!mayAnswer) {
    body = empty(answered ? (f.confirmation || 'Thank you. Your answer has been recorded.') : 'This form is closed.', maySeeResults ? btn('See the results', () => redraw('results')) : null);
  } else {
    body = card(null, answered ? h('p', { class: 'notice' }, icon('check', 16), ' You have already answered. You can change your answer until the form closes.') : null,
      answerForm(f, mine, () => { toast(f.confirmation || 'Thank you. Your answer has been recorded.'); if (maySeeResults || f.results_to === 'respondents') go(`forms/${id}/results`); else formDetail(el, id, null); }));
  }
  page(el, { title: f.title, back: ['#/forms', 'Forms & surveys'],
    lead: h('span', { class: 'tags' }, statusBadge(isOpen(f) || f.status !== 'open' ? f.status : 'closed'), badge(label(KINDS, f.kind)), f.anonymous ? badge('Anonymous', 'info') : null, scopeTags(f), answered ? badge('You answered', 'good') : null),
    actions: boss ? [
      f.status === 'draft' ? btn('Open for answers', setStatus('open', 'The form is open.'), 'primary', 'check') : null,
      f.status === 'open' ? btn('Close', setStatus('closed', 'The form is closed.'), 'default', 'lock') : null,
      f.status === 'closed' ? btn('Reopen', setStatus('open', 'The form is open again.'), 'default') : null,
      btn('Edit', () => formEditor(f, () => formDetail(el, id, sub)), 'default', 'pencil'),
      btn('Copy link', () => copyLink(`forms/${id}`), 'default', 'copy'),
      btn('Duplicate', async () => { const { id: _i, created_at: _c, updated_at: _u, created_by: _b, status: _s, ...rest } = f;
        const copy = await q(sb.from('forms').insert({ ...rest, title: `${f.title} (copy)` }).select().single()); toast('A draft copy was created.'); go(`forms/${copy.id}`); }, 'default'),
      f.created_by === state.me.id || isAdmin() ? btn('Delete', () => confirmAction('Delete this form?', 'The form and every answer to it are removed. This cannot be undone.', 'Delete', async () => { await q(sb.from('forms').delete().eq('id', id)); go('forms'); }), 'danger') : null]
      : [btn('Copy link', () => copyLink(`forms/${id}`), 'default', 'copy')] },
  f.description ? richText(f.description) : null,
  meta(f.closes_at ? `${new Date(f.closes_at) > new Date() ? 'Closes' : 'Closed'} ${fmtDateTime(f.closes_at)}` : 'No deadline', f.max_responses ? `Limited to ${f.max_responses} answers` : null,
    `Results: ${label(RESULTS_TO, f.results_to).toLowerCase()}`, `By ${personName(f.created_by)}`),
  tabs([['answer', f.status === 'draft' ? 'Preview' : 'Answer'], maySeeResults ? ['results', 'Results'] : null, boss ? ['answers', 'Answers', responses.length] : null].filter(Boolean), tab, (k) => go(`forms/${id}/${k}`)),
  body);
}

export async function forms(el, id, sub) {
  if (id) return formDetail(el, id, sub);
  const tab = sub || 'open';
  const [rows, done, counts] = await Promise.all([
    q(sb.from('forms').select('id,title,kind,status,closes_at,anonymous,owner_id,team_id,min_rank,created_by,created_at').order('created_at', { ascending: false })),
    q(sb.from('form_respondents').select('form_id').eq('profile_id', state.me.id)),
    q(sb.from('form_responses').select('form_id')),
  ]);
  const answered = new Set(done.map((d) => d.form_id));
  const count = (id2) => counts.filter((c) => c.form_id === id2).length;
  const open = rows.filter((f) => isOpen(f));
  const mine = rows.filter(manages);
  const closed = rows.filter((f) => f.status !== 'draft' && !isOpen(f));
  const start = () => chooseTemplate((rec) => go(`forms/${rec.id}`));
  const list = (items, emptyText) => (items.length ? h('div', { class: 'list' }, items.map((f) => h('a', { class: 'list-item', href: `#/forms/${f.id}` },
    h('div', null, h('h3', null, f.title), meta(label(KINDS, f.kind), f.closes_at ? `${new Date(f.closes_at) > new Date() ? 'closes' : 'closed'} ${fmtDateTime(f.closes_at)}` : 'no deadline',
      manages(f) ? `${count(f.id)} ${count(f.id) === 1 ? 'answer' : 'answers'}` : `by ${personName(f.created_by)}`)),
    h('div', { class: 'tags' }, f.status === 'draft' ? statusBadge('draft') : null, isOpen(f) && !answered.has(f.id) ? dueBadge(f.closes_at) : null,
      answered.has(f.id) ? badge('Answered', 'good') : isOpen(f) ? badge('Waiting for you', 'warn') : null, scopeTags(f))))) : empty(emptyText));
  page(el, { title: 'Forms & surveys', lead: 'Registrations, surveys, sign-ups and quick polls, with live results.', actions: [btn('New form', start, 'primary', 'plus')] },
    tabs([['open', 'Open', open.filter((f) => !answered.has(f.id)).length], ['mine', 'My forms', mine.length], ['closed', 'Closed']], tab, (k) => go(`forms//${k}`)),
    tab === 'mine' ? list(mine, 'You have not created a form yet.') : tab === 'closed' ? list(closed, 'No form has closed yet.') : list(open, 'No form is open at the moment.'));
}
