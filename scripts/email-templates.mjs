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
const SUPPORTER_URL = pick(/^supporter:[\s\S]*?^ {2}url: *(\S+)/m, 'https://www.iitalumkorea.org/');

// The site's light theme.
const C = { paper: '#e4e8ee', card: '#f7f8fa', line: '#d5dbe4', ink: '#142d55', navy: '#1c3e73', text: '#1e2735', muted: '#525c6c', saffron: '#f39931', green: '#2a7d2e', foot: '#12284a', footText: '#c5cee0', footLink: '#f2f4f7', note: '#d9e3f2' };
const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";

const button = (label) => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:28px 0 8px;">
                <tr><td align="center" bgcolor="${C.navy}" style="border-radius:8px;">
                  <a href="{{ .ConfirmationURL }}" target="_blank" style="display:inline-block;padding:13px 26px;font-family:${FONT};font-size:16px;font-weight:600;line-height:1.2;color:#f7f9fc;text-decoration:none;border-radius:8px;">${label}</a>
                </td></tr>
              </table>
              <p style="margin:0 0 24px;font-family:${FONT};font-size:13px;line-height:1.5;color:${C.muted};">This link works for one hour and can be used once.</p>`;

const fallback = `<p style="margin:0;padding-top:20px;border-top:1px solid ${C.line};font-family:${FONT};font-size:13px;line-height:1.55;color:${C.muted};">Button not working? Copy this address into your browser:<br><a href="{{ .ConfirmationURL }}" style="color:${C.navy};word-break:break-all;">{{ .ConfirmationURL }}</a></p>`;

const note = (title, text) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px;">
                <tr><td bgcolor="${C.note}" style="padding:14px 16px;border-left:3px solid ${C.navy};border-radius:6px;font-family:${FONT};font-size:14px;line-height:1.55;color:${C.text};"><strong style="color:${C.ink};">${title}</strong> ${text}</td></tr>
              </table>`;

const p = (html) => `<p style="margin:0 0 14px;font-family:${FONT};font-size:16px;line-height:1.6;color:${C.text};">${html}</p>`;
const quiet = (html) => `<p style="margin:0 0 20px;font-family:${FONT};font-size:14px;line-height:1.55;color:${C.muted};">${html}</p>`;

function layout({ title, preheader, body }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light">
  <meta name="supported-color-schemes" content="light">
  <title>${title}</title>
</head>
<body style="margin:0;padding:0;background-color:${C.paper};">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${preheader}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.paper}" style="background-color:${C.paper};">
    <tr><td align="center" style="padding:28px 12px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">
        <tr><td style="border-radius:12px 12px 0 0;overflow:hidden;font-size:0;line-height:0;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            <tr>
              <td width="33.33%" height="5" bgcolor="${C.saffron}" style="height:5px;font-size:0;line-height:0;border-radius:12px 0 0 0;">&nbsp;</td>
              <td width="33.34%" height="5" bgcolor="#ffffff" style="height:5px;font-size:0;line-height:0;">&nbsp;</td>
              <td width="33.33%" height="5" bgcolor="${C.green}" style="height:5px;font-size:0;line-height:0;border-radius:0 12px 0 0;">&nbsp;</td>
            </tr>
          </table>
        </td></tr>
        <tr><td bgcolor="${C.card}" style="padding:24px 32px 20px;border-left:1px solid ${C.line};border-right:1px solid ${C.line};border-bottom:1px solid ${C.line};">
          <table role="presentation" cellpadding="0" cellspacing="0" border="0">
            <tr>
              <td style="padding-right:12px;"><a href="${SITE}/" target="_blank" style="text-decoration:none;"><img src="${SITE}/assets/img/isrk-mark.png" width="94" height="40" alt="ISRK" style="display:block;border:0;font-family:${FONT};font-size:22px;font-weight:700;color:${C.navy};"></a></td>
              <td style="padding-left:12px;border-left:1px solid #b4bfce;font-family:${FONT};font-size:12px;font-weight:600;letter-spacing:2px;text-transform:uppercase;color:${C.muted};">Member Portal</td>
            </tr>
          </table>
        </td></tr>
        <tr><td bgcolor="${C.card}" style="padding:32px 32px 28px;border-left:1px solid ${C.line};border-right:1px solid ${C.line};">
              <h1 style="margin:0 0 16px;font-family:${FONT};font-size:24px;line-height:1.25;font-weight:700;letter-spacing:-0.3px;color:${C.ink};">${title}</h1>
              ${body}
        </td></tr>
        <tr><td bgcolor="${C.foot}" style="padding:22px 32px;border-radius:0 0 12px 12px;font-family:${FONT};font-size:13px;line-height:1.6;color:${C.footText};">
          <strong style="color:${C.footLink};">Indian Students &amp; Researchers in Korea</strong><br>
          Questions? Write to <a href="mailto:${SUPPORT}" style="color:${C.footLink};">${SUPPORT}</a><br>
          Supported by <a href="${SUPPORTER_URL}" target="_blank" style="color:${C.footLink};">${SUPPORTER}</a>
          <div style="margin-top:14px;padding-top:12px;border-top:1px solid #2c4468;font-size:12px;color:#a9b5cf;">&copy; Ayush Patel. All rights reserved. You are receiving this because this address was used on the <a href="${SITE}/" target="_blank" style="color:#a9b5cf;">ISRK Member Portal</a>.</div>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>
`;
}

export const EMAILS = {
  confirmation: {
    subject: 'Confirm your ISRK Member Portal account',
    title: 'Confirm your email address',
    preheader: 'One step left: confirm that this address is yours.',
    body: [p('Welcome, and thank you for creating an account on the ISRK Member Portal.'), p('Confirm that <strong>{{ .Email }}</strong> is your address to finish signing up.'), button('Confirm my email'),
      note('What happens next.', 'An admin reviews every new account. You can use the portal as soon as yours is approved.'), quiet('If you did not create this account, you can ignore this email and nothing will happen.'), fallback].join('\n              '),
  },
  recovery: {
    subject: 'Reset your ISRK Member Portal password',
    title: 'Reset your password',
    preheader: 'Choose a new password for your ISRK Member Portal account.',
    body: [p('We received a request to reset the password for <strong>{{ .Email }}</strong>.'), p('Choose a new password to get back into your account.'), button('Choose a new password'),
      quiet('If you did not ask for this, ignore this email. Your password stays as it is.'), fallback].join('\n              '),
  },
  magic_link: {
    subject: 'Your ISRK Member Portal sign-in link',
    title: 'Sign in to the Member Portal',
    preheader: 'Use this link to sign in. No password needed.',
    body: [p('Use the button below to sign in as <strong>{{ .Email }}</strong>. No password is needed.'), button('Sign in'),
      quiet('If you did not ask to sign in, you can ignore this email.'), fallback].join('\n              '),
  },
  email_change: {
    subject: 'Confirm your new ISRK Member Portal email address',
    title: 'Confirm your new email address',
    preheader: 'Confirm the new address for your ISRK Member Portal account.',
    body: [p('You asked to change the address you sign in with from <strong>{{ .Email }}</strong> to <strong>{{ .NewEmail }}</strong>.'), button('Confirm the new address'),
      quiet('If you did not ask for this change, ignore this email and write to us. Your address stays as it is.'), fallback].join('\n              '),
  },
  invite: {
    subject: 'You are invited to the ISRK Member Portal',
    title: 'You are invited',
    preheader: 'Accept your invitation to the ISRK Member Portal.',
    body: [p('You have been invited to the ISRK Member Portal, where Indian Students &amp; Researchers in Korea discuss, decide, plan and keep the record.'), button('Accept the invitation'),
      quiet('If you were not expecting this, you can ignore this email.'), fallback].join('\n              '),
  },
  reauthentication: {
    subject: 'Your ISRK Member Portal confirmation code',
    title: 'Confirm it is you',
    preheader: 'Your confirmation code for the ISRK Member Portal.',
    body: [p('Enter this code in the Member Portal to continue:'),
      `<p style="margin:20px 0 24px;font-family:'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace;font-size:30px;font-weight:700;letter-spacing:6px;color:${C.ink};">{{ .Token }}</p>`,
      quiet('The code works for one hour. If you did not ask for it, ignore this email.')].join('\n              '),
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
