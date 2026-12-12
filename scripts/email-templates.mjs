// ISRK Member Portal — the emails the login service sends (confirmation, password reset, ...).
// Copyright (c) Ayush Patel. All rights reserved.
//
//   node scripts/email-templates.mjs            write supabase/templates/*.html from the one layout below
//   node scripts/email-templates.mjs --apply    also set them on the hosted project
//                                               (needs SUPABASE_ACCESS_TOKEN and SUPABASE_PROJECT_REF)
//
// Emails cannot load the site's stylesheet, so the look is repeated here with inline styles
// and tables, which is what mail programs support. {{ .Name }} parts are filled in by the
// login service when it sends.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const cfg = readFileSync(join(root, '_config.yml'), 'utf8');
const pick = (re, fallback) => (cfg.match(re) || [])[1] || fallback;
const SITE = 'https://ayushpatel.com/isrk';
const SUPPORT = pick(/^support:[\s\S]*?^ {2}email: *(\S+)/m, 'isrk@ayushpatel.com');
const SUPPORTER = pick(/^supporter:[\s\S]*?^ {2}name: *(.+)$/m, 'IITAAK');
const SUPPORTER_ABOUT = pick(/^supporter:[\s\S]*?^ {2}about: *(.+)$/m, 'IIT Alumni, South Korea');
const SUPPORTER_URL = pick(/^supporter:[\s\S]*?^ {2}url: *(\S+)/m, 'https://www.iitalumkorea.org/');

// The site's light theme.
const C = { paper: '#e4e8ee', card: '#f7f8fa', hero: '#dbe3ee', tile: '#eef1f5', line: '#d5dbe4', lineStrong: '#b4bfce', ink: '#142d55', navy: '#1c3e73', text: '#1e2735', muted: '#525c6c', saffron: '#f39931', green: '#2a7d2e', foot: '#12284a', footText: '#c5cee0', footLink: '#f2f4f7', note: '#d9e3f2' };
const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";
const T = `font-family:${FONT};`;

const stripe = (radius) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            <tr>
              <td width="33.33%" height="5" bgcolor="${C.saffron}" style="height:5px;font-size:0;line-height:0;${radius ? 'border-radius:12px 0 0 0;' : ''}">&nbsp;</td>
              <td width="33.34%" height="5" bgcolor="#ffffff" style="height:5px;font-size:0;line-height:0;">&nbsp;</td>
              <td width="33.33%" height="5" bgcolor="${C.green}" style="height:5px;font-size:0;line-height:0;${radius ? 'border-radius:0 12px 0 0;' : ''}">&nbsp;</td>
            </tr>
          </table>`;

// A button that keeps its shape with images off, and fills the width on a phone.
const button = (label) => `<table role="presentation" class="btn" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 10px;">
                <tr><td align="center" bgcolor="${C.navy}" style="border-radius:10px;box-shadow:0 2px 6px rgba(20,45,85,.25);">
                  <a href="{{ .ConfirmationURL }}" target="_blank" style="display:inline-block;padding:15px 30px;${T}font-size:17px;font-weight:600;line-height:1.2;color:#f7f9fc;text-decoration:none;border-radius:10px;">${label} &rarr;</a>
                </td></tr>
              </table>
              <p style="margin:0 0 26px;${T}font-size:13px;line-height:1.5;color:${C.muted};">This link works for one hour and can be used once.</p>`;

const fallback = `<p style="margin:0;padding-top:20px;border-top:1px solid ${C.line};${T}font-size:13px;line-height:1.55;color:${C.muted};">Button not working? Copy this address into your browser:<br><a href="{{ .ConfirmationURL }}" style="color:${C.navy};word-break:break-all;">{{ .ConfirmationURL }}</a></p>`;

const note = (title, text) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px;">
                <tr><td bgcolor="${C.note}" style="padding:14px 16px;border-left:3px solid ${C.navy};border-radius:6px;${T}font-size:14px;line-height:1.55;color:${C.text};"><strong style="color:${C.ink};">${title}</strong> ${text}</td></tr>
              </table>`;

const heading = (text) => `<p style="margin:0 0 12px;${T}font-size:11px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:${C.navy};">${text}</p>`;

// Numbered steps, as on the site's "Three steps to your dashboard".
const steps = (rows) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px;">
${rows.map(([title, text, done], i) => `                <tr>
                  <td width="44" valign="top" style="padding:0 0 14px;">
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td width="30" height="30" align="center" valign="middle" bgcolor="${done ? C.navy : C.note}" style="width:30px;height:30px;border-radius:15px;${T}font-size:14px;font-weight:700;line-height:30px;color:${done ? '#f7f9fc' : C.navy};">${i + 1}</td></tr></table>
                  </td>
                  <td valign="top" style="padding:3px 0 14px;${T}font-size:15px;line-height:1.5;color:${C.muted};"><strong style="color:${C.ink};">${title}</strong><br>${text}</td>
                </tr>`).join('\n')}
              </table>`;

// The three groups from the site's "What's inside".
const inside = `${heading("What's inside")}
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px;">
                <tr>
${[['Work together', 'Discussions, votes, approvals, minutes, forms and documents.'], ['Plan and run', 'Dashboard, calendar, programs, milestones, deadlines and finance.'], ['Organise and reach out', 'Org chart, teams, members, social media, groups and MoUs.']].map(([t, d], i) => `${i ? `                  <td class="gap" width="8" style="width:8px;font-size:0;line-height:0;">&nbsp;</td>\n` : ''}                  <td class="tile" width="33%" valign="top" bgcolor="${C.tile}" style="padding:14px 14px 16px;border:1px solid ${C.line};border-top:3px solid ${[C.navy, C.saffron, C.green][i]};border-radius:8px;${T}font-size:13px;line-height:1.5;color:${C.muted};"><strong style="display:block;margin-bottom:4px;font-size:14px;color:${C.ink};">${t}</strong>${d}</td>`).join('\n')}
                </tr>
              </table>`;

const quiet = (html) => `<p style="margin:0 0 20px;${T}font-size:14px;line-height:1.55;color:${C.muted};">${html}</p>`;
const code = `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 24px;"><tr><td bgcolor="${C.tile}" style="padding:16px 26px;border:1px solid ${C.lineStrong};border-radius:10px;font-family:'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace;font-size:32px;font-weight:700;letter-spacing:8px;color:${C.ink};">{{ .Token }}</td></tr></table>`;

function layout({ title, lead, preheader, body }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="x-apple-disable-message-reformatting">
  <meta name="color-scheme" content="light">
  <meta name="supported-color-schemes" content="light">
  <title>${title}</title>
  <style>
    @media only screen and (max-width: 520px) {
      .outer { padding: 0 !important; }
      .pad { padding-left: 20px !important; padding-right: 20px !important; }
      .h1 { font-size: 23px !important; }
      .lead { font-size: 15px !important; }
      .btn { width: 100% !important; }
      .btn a { display: block !important; padding-left: 12px !important; padding-right: 12px !important; text-align: center !important; }
      .tile { display: block !important; width: auto !important; }
      .gap { display: block !important; width: 100% !important; height: 8px !important; }
      .foot-col { display: block !important; width: 100% !important; padding: 0 0 16px 0 !important; text-align: left !important; }
      .round-top, .round-top td { border-radius: 0 !important; }
      .round-bottom { border-radius: 0 !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background-color:${C.paper};-webkit-text-size-adjust:100%;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${preheader}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.paper}" style="background-color:${C.paper};">
    <tr><td class="outer" align="center" style="padding:28px 12px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;">
        <tr><td class="round-top" style="font-size:0;line-height:0;">
          ${stripe(true)}
        </td></tr>
        <tr><td class="pad" bgcolor="${C.card}" style="padding:20px 32px;border-bottom:1px solid ${C.line};">
          <table role="presentation" cellpadding="0" cellspacing="0" border="0">
            <tr>
              <td style="padding-right:12px;"><a href="${SITE}/" target="_blank" style="text-decoration:none;"><img src="${SITE}/assets/img/isrk-mark.png" width="94" height="40" alt="ISRK" style="display:block;border:0;${T}font-size:24px;font-weight:700;color:${C.navy};"></a></td>
              <td style="padding-left:12px;border-left:1px solid ${C.lineStrong};${T}font-size:12px;font-weight:600;letter-spacing:2px;text-transform:uppercase;color:${C.muted};">Member Portal</td>
            </tr>
          </table>
        </td></tr>
        <tr><td class="pad" bgcolor="${C.hero}" style="padding:34px 32px 30px;background-color:${C.hero};background-image:linear-gradient(180deg,#d9e1ec 0%,#eef1f5 100%);">
          <p style="margin:0 0 10px;${T}font-size:11px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:${C.navy};">Indian Students &amp; Researchers in Korea</p>
          <h1 class="h1" style="margin:0 0 12px;${T}font-size:28px;line-height:1.2;font-weight:700;letter-spacing:-0.4px;color:${C.ink};">${title}</h1>
          <p class="lead" style="margin:0;${T}font-size:16px;line-height:1.6;color:${C.text};">${lead}</p>
        </td></tr>
        <tr><td class="pad" bgcolor="${C.card}" style="padding:28px 32px 30px;">
              ${body}
        </td></tr>
        <tr><td style="font-size:0;line-height:0;">
          ${stripe(false)}
        </td></tr>
        <tr><td class="pad round-bottom" bgcolor="${C.foot}" style="padding:24px 32px 22px;border-radius:0 0 12px 12px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            <tr>
              <td class="foot-col" width="58%" valign="top" style="padding-right:16px;${T}font-size:13px;line-height:1.65;color:${C.footText};">
                <span style="display:block;margin-bottom:4px;font-size:10px;font-weight:700;letter-spacing:1.6px;text-transform:uppercase;color:#93a1bd;">Support</span>
                <a href="mailto:${SUPPORT}" style="color:${C.footLink};">${SUPPORT}</a><br>
                <a href="${SITE}/" target="_blank" style="color:${C.footLink};">ISRK Member Portal</a> &middot; <a href="https://isrk.in/" target="_blank" style="color:${C.footLink};">isrk.in</a>
              </td>
              <td class="foot-col" width="42%" valign="top" style="${T}font-size:13px;line-height:1.5;color:${C.footText};">
                <span style="display:block;margin-bottom:6px;font-size:10px;font-weight:700;letter-spacing:1.6px;text-transform:uppercase;color:#93a1bd;">Supported by</span>
                <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
                  <td style="padding-right:10px;"><a href="${SUPPORTER_URL}" target="_blank"><img src="${SITE}/assets/img/iitaak.png" width="70" height="36" alt="" style="display:block;border:0;border-radius:4px;"></a></td>
                  <td style="${T}font-size:13px;line-height:1.5;color:#a9b5cf;"><a href="${SUPPORTER_URL}" target="_blank" style="color:${C.footLink};">${SUPPORTER}</a><br>${SUPPORTER_ABOUT}</td>
                </tr></table>
              </td>
            </tr>
          </table>
          <p style="margin:16px 0 0;padding-top:14px;border-top:1px solid #2c4468;${T}font-size:12px;line-height:1.55;color:#a9b5cf;">&copy; Ayush Patel. All rights reserved. Designed &amp; developed by Ayush Patel.<br>You are receiving this because this address was used on the ISRK Member Portal.</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>
`;
}

const J = '\n              ';
export const EMAILS = {
  confirmation: {
    subject: 'Confirm your ISRK Member Portal account',
    title: 'Welcome to the Member Portal',
    lead: 'Thank you for creating an account. Confirm that <strong>{{ .Email }}</strong> is your address to finish signing up.',
    preheader: 'One step left: confirm that this address is yours.',
    body: [button('Confirm my email'), heading('Three steps to your dashboard'),
      steps([['Confirm your email', 'Use the button above. It takes a second.', true], ['Wait for approval', 'An admin approves every new account and sets your level.'], ['Sign in and look around', 'Demo mode shows a sample organisation, and nothing you do there is saved.']]),
      inside, quiet('If you did not create this account, you can ignore this email and nothing will happen.'), fallback].join(J),
  },
  recovery: {
    subject: 'Reset your ISRK Member Portal password',
    title: 'Reset your password',
    lead: 'We received a request to reset the password for <strong>{{ .Email }}</strong>. Choose a new one to get back into your account.',
    preheader: 'Choose a new password for your ISRK Member Portal account.',
    body: [button('Choose a new password'), note('Did not ask for this?', 'Ignore this email. Your password stays as it is, and nobody can change it without this link.'),
      quiet(`Still stuck? Write to <a href="mailto:${SUPPORT}" style="color:${C.navy};">${SUPPORT}</a> and we will help.`), fallback].join(J),
  },
  magic_link: {
    subject: 'Your ISRK Member Portal sign-in link',
    title: 'Sign in to the Member Portal',
    lead: 'Use the button below to sign in as <strong>{{ .Email }}</strong>. No password is needed.',
    preheader: 'Use this link to sign in. No password needed.',
    body: [button('Sign in'), quiet('If you did not ask to sign in, you can ignore this email.'), fallback].join(J),
  },
  email_change: {
    subject: 'Confirm your new ISRK Member Portal email address',
    title: 'Confirm your new email address',
    lead: 'You asked to change the address you sign in with from <strong>{{ .Email }}</strong> to <strong>{{ .NewEmail }}</strong>.',
    preheader: 'Confirm the new address for your ISRK Member Portal account.',
    body: [button('Confirm the new address'), note('Did not ask for this?', 'Ignore this email and write to us. Your address stays as it is.'), fallback].join(J),
  },
  invite: {
    subject: 'You are invited to the ISRK Member Portal',
    title: 'You are invited',
    lead: 'You have been invited to the ISRK Member Portal, where Indian Students &amp; Researchers in Korea discuss, decide, plan and keep the record.',
    preheader: 'Accept your invitation to the ISRK Member Portal.',
    body: [button('Accept the invitation'), inside, quiet('If you were not expecting this, you can ignore this email.'), fallback].join(J),
  },
  reauthentication: {
    subject: 'Your ISRK Member Portal confirmation code',
    title: 'Confirm it is you',
    lead: 'Enter this code in the Member Portal to continue.',
    preheader: 'Your confirmation code for the ISRK Member Portal.',
    body: [code, quiet('The code works for one hour. If you did not ask for it, ignore this email.')].join(J),
  },
};

const dir = join(root, 'supabase', 'templates');
mkdirSync(dir, { recursive: true });
const html = {};
for (const [key, e] of Object.entries(EMAILS)) { html[key] = layout(e); writeFileSync(join(dir, `${key}.html`), html[key]); }
console.log(`Wrote ${Object.keys(html).length} templates to supabase/templates/`);

if (process.argv.includes('--apply')) {
  const ref = process.env.SUPABASE_PROJECT_REF, token = process.env.SUPABASE_ACCESS_TOKEN;
  if (!ref || !token) { console.error('Set SUPABASE_PROJECT_REF and SUPABASE_ACCESS_TOKEN first.'); process.exit(1); }
  const body = {};
  for (const [key, e] of Object.entries(EMAILS)) { body[`mailer_subjects_${key}`] = e.subject; body[`mailer_templates_${key}_content`] = html[key]; }
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/config/auth`, { method: 'PATCH', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) { console.error(`The hosted project refused the update: status ${res.status}`); process.exit(1); }
  const saved = await res.json();
  const ok = Object.keys(EMAILS).filter((k) => saved[`mailer_templates_${k}_content`] === html[k] && saved[`mailer_subjects_${k}`] === EMAILS[k].subject);
  console.log(`Hosted project now uses: ${ok.join(', ')}${ok.length === Object.keys(EMAILS).length ? '' : ' (some were not saved)'}`);
}
