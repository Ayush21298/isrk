---
# Jekyll stamps the build time on the imports below, so a browser never runs a mix of old and new files.
layout: null
sitemap: false
---
// ISRK portal — data export for admins and superadmins.
// Copyright (c) Ayush Patel. All rights reserved.
import { sb, q, rpc, state, h, btn, table, attempt, toast, download, printSheet, personName, team, org, levelOf, isAdmin, cfg, icon, fmtDateTime } from './core.js?v={{ site.time | date: "%s" }}';
import { toCsv, xlsx, zip, stamp } from './export.js?v={{ site.time | date: "%s" }}';

// What can be exported. Each section is one or more tables; `Members` also carries email addresses.
const SECTIONS = [
  ['members', 'Members', 'Names, email addresses, levels and status', ['members']],
  ['org', 'Org chart, teams and organisations', 'Positions, teams and their members, partner organisations', ['org_positions', 'teams', 'team_members', 'organisations']],
  ['notices', 'Notices', 'Published and draft notices', ['posts']],
  ['talk', 'Discussions and decisions', 'Threads, comments, decisions and vote outcomes', ['discussions', 'comments', 'decisions']],
  ['approvals', 'Approvals', 'Requests, each approval step, and the request types', ['requests', 'request_actions', 'workflows']],
  ['events', 'Events and milestones', 'Calendar events, replies and milestones', ['events', 'event_rsvps', 'milestones']],
  ['meetings', 'Meetings and minutes', 'Agendas, minutes, decisions and action items', ['meetings', 'meeting_actions']],
  ['forms', 'Forms and surveys', 'Every form with its questions and answers', ['forms', 'form_responses']],
  ['documents', 'Documents', 'Shared documents with their current text', ['documents']],
  ['programs', 'Programs', 'Running orders, assignments and material', ['programs', 'program_items', 'program_resources']],
  ['finance', 'Finance', 'Income and expense entries', ['finance_entries']],
  ['outreach', 'Outreach', 'Social media channels and posts, groups and MoUs', ['sns_channels', 'sns_posts', 'groups', 'mous']],
  ['voc', 'VOC corner', 'Feedback entries and replies', ['voc_items']],
  ['log', 'Activity log', 'Who did what, and when', ['audit_log']],
];
const FORMATS = [
  ['xlsx', 'Excel workbook', 'One .xlsx file with a sheet per table. Opens in Excel, Numbers, LibreOffice and Google Sheets.'],
  ['csv', 'CSV files', 'A .zip with one .csv per table, for any spreadsheet or database tool.'],
  ['json', 'JSON', 'One .json file with every field exactly as stored, for backups and developers.'],
  ['print', 'Printable report', 'Opens the print dialog: print it, or choose “Save as PDF”.'],
];
const PEOPLE = ['created_by', 'updated_by', 'owner_id', 'chair_id', 'recorder_id', 'profile_id', 'holder_profile_id', 'manager_id', 'respondent_id', 'actor', 'actor_id', 'proposed_by', 'reviewed_by', 'responded_by', 'saved_by', 'lead_id'];
const PEOPLE_LISTS = ['attendees', 'assignees'];
const PARENTS = { program_id: 'programs', meeting_id: 'meetings', form_id: 'forms', event_id: 'events', decision_id: 'decisions', request_id: 'requests', workflow_id: 'workflows', channel_id: 'sns_channels', document_id: 'documents', parent_id: 'org_positions' };
const human = (s) => { const t = s.replace(/_id$/, '').replace(/_/g, ' '); return t.charAt(0).toUpperCase() + t.slice(1); };
const TABLE_NAMES = { posts: 'Notices', sns_channels: 'Social channels', sns_posts: 'Social posts', mous: 'MoUs', voc_items: 'VOC corner', audit_log: 'Activity log', event_rsvps: 'Event replies', request_actions: 'Approval steps', workflows: 'Request types', org_positions: 'Org chart', finance_entries: 'Finance' };
const tableName = (t) => TABLE_NAMES[t] || human(t);

async function loadTable(name) {
  if (name === 'members') return (await rpc('admin_members')).map((m) => ({ full_name: m.full_name, email: m.email, level: levelOf(m.level).label, is_owner: m.is_owner, status: m.status, affiliation: m.affiliation, city: m.city, joined: m.created_at, id: m.id }));
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const page = await q(sb.from(name).select('*').range(from, from + 999));
    rows.push(...page);
    if (page.length < 1000) break;
  }
  return rows;
}

// Turns stored rows into a readable sheet: names instead of identifiers, one header row.
function sheet(name, rows, all) {
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))].filter((c) => c !== 'id' || name === 'members');
  const titleOf = (tableKey, id) => { const row = (all[tableKey] || []).find((x) => x.id === id); return row ? (row.title || row.name || id) : id; };
  const cell = (c, v) => {
    if (v === null || v === undefined) return '';
    if (PEOPLE.includes(c)) return personName(v);
    if (PEOPLE_LISTS.includes(c)) return (v || []).map(personName).join('; ');
    if (c === 'team_id') return team(v) ? team(v).name : v;
    if (c === 'organisation_id' || c === 'org_id') return org(v) ? org(v).name : v;
    if (PARENTS[c]) return titleOf(PARENTS[c], v);
    if (c === 'min_rank' || typeof v === 'number') return v;
    if (typeof v === 'boolean') return v ? 'Yes' : 'No';
    if (name === 'form_responses' && c === 'answers') { const f = (all.forms || []).find((x) => x.id === rows.find((r) => r.answers === v).form_id); return Object.entries(v).map(([k, a]) => `${((f && f.fields.find((x) => x.id === k)) || { label: k }).label}: ${Array.isArray(a) ? a.join('; ') : a}`).join(' | '); }
    if (name === 'forms' && c === 'fields') return v.map((x) => x.label).join(' | ');
    if (typeof v === 'object') return JSON.stringify(v);
    return v;
  };
  return { name: tableName(name), rows: [cols.map(human), ...rows.map((r) => cols.map((c) => cell(c, r[c])))] };
}

async function run(format, picked) {
  if (!isAdmin()) throw new Error('Only admins can export the organisation\'s data.');
  const sections = SECTIONS.filter(([key]) => picked.includes(key));
  if (!sections.length) throw new Error('Choose at least one section.');
  await rpc('log_export', { p_format: format, p_sections: sections.map(([, label]) => label) });
  const names = [...new Set(sections.flatMap(([, , , tables]) => tables))];
  const all = {};
  for (const name of names) all[name] = await loadTable(name);
  const info = { source: state.demo ? 'ISRK Member Portal (Demo sample data)' : 'ISRK Member Portal', exported_at: new Date().toISOString(), exported_by: state.me.full_name, sections: sections.map(([, label]) => label) };
  const base = `isrk-export-${stamp()}${state.demo ? '-demo' : ''}`;
  const sheets = names.map((n) => sheet(n, all[n], all));
  const about = { name: 'About', rows: [['ISRK Member Portal export', ''], ['Source', info.source], ['Exported', fmtDateTime(info.exported_at)], ['Exported by', info.exported_by], ['Sections', info.sections.join(', ')],
    ['Rows', sheets.reduce((n, s) => n + s.rows.length - 1, 0)], ['Note', 'This file contains personal data of ISRK members. Store and share it with care.']] };
  if (format === 'xlsx') download(`${base}.xlsx`, xlsx([about, ...sheets]));
  else if (format === 'csv') download(`${base}.zip`, zip([['about.csv', toCsv(about.rows)], ...sheets.map((s, i) => [`${String(i + 1).padStart(2, '0')}-${names[i].replace(/_/g, '-')}.csv`, toCsv(s.rows)])]));
  else if (format === 'json') download(`${base}.json`, JSON.stringify({ ...info, people: Object.fromEntries([...state.people.values()].map((p) => [p.id, p.full_name])), tables: all }, null, 2), 'application/json');
  else {
    const short = (v) => { const s = v === null || v === undefined ? '' : String(v); return s.length > 90 ? `${s.slice(0, 88)}…` : s; };
    printSheet('ISRK Member Portal: data export', h('p', null, `${info.source} · exported ${fmtDateTime(info.exported_at)} by ${info.exported_by}`),
      sheets.map((s) => { const [head, ...rows] = s.rows; const keep = head.map((c, i) => i).filter((i) => !['Created at', 'Updated at', 'Sort', 'Request', 'Entity'].includes(head[i])).slice(0, 8);
        return [h('h2', null, `${s.name} (${rows.length})`), rows.length ? table(keep.map((i) => ({ label: head[i], cell: (r) => short(r[i]) })), rows) : h('p', null, 'No records.')]; }));
  }
  return sheets.reduce((n, s) => n + s.rows.length - 1, 0);
}

// The Export tab of the admin console.
export function exportPanel() {
  const boxes = SECTIONS.map(([key, label, hint]) => { const input = h('input', { type: 'checkbox', checked: true, value: key, id: `ex-${key}` }); return { key, input, el: h('label', { class: 'check-row', for: `ex-${key}` }, input, h('span', null, h('strong', null, label), h('small', null, hint))) }; });
  const radios = FORMATS.map(([key, label, hint], i) => { const input = h('input', { type: 'radio', name: 'ex-format', value: key, checked: i === 0, id: `exf-${key}` }); return { key, input, el: h('label', { class: 'check-row', for: `exf-${key}` }, input, h('span', null, h('strong', null, label), h('small', null, hint))) }; });
  const go = btn('Export', async () => {
    go.disabled = true;
    const format = radios.find((r) => r.input.checked).key;
    try { const n = await run(format, boxes.filter((b) => b.input.checked).map((b) => b.key)); toast(format === 'print' ? 'The report is ready to print.' : `Export ready: ${n} records.`); } catch (e) { toast(e.message, 'bad'); }
    go.disabled = false;
  }, 'primary', 'download');
  const all = (on) => () => boxes.forEach((b) => { b.input.checked = on; });
  return [h('p', { class: 'notice' }, icon('shield', 16), ` Exports are for admins and superadmins only, and each one is written to the activity log. The files contain members' personal data, so keep them safe.${state.demo ? ' Demo mode is on: this exports the sample organisation, not real records.' : ''}`),
    h('div', { class: 'export' },
      h('fieldset', { class: 'export-part' }, h('legend', null, 'What to include'), h('p', { class: 'row-actions' }, btn('Select all', all(true), 'ghost'), btn('Select none', all(false), 'ghost')), boxes.map((b) => b.el)),
      h('fieldset', { class: 'export-part' }, h('legend', null, 'Format'), radios.map((r) => r.el), h('p', null, go),
        h('p', { class: 'muted' }, `The file is put together in your browser from what your level can see, and saved straight to your device. Nothing is sent to another service. Support: ${cfg.support.email}`)))];
}
