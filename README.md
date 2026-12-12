# ISRK Member Portal

The member portal of Indian Students & Researchers in Korea (ISRK), published
at <https://ayushpatel.com/isrk/>.

Owner and superadmin: Ayush Patel · Supported by IITAAK ·
Support: isrk@ayushpatel.com

## How it is put together

| Part | Where | Notes |
|---|---|---|
| Pages | this repository, served by GitHub Pages | A project site under `ayushpatel.com/isrk/`. The repository must stay named `isrk`. |
| Database and login | Supabase (Postgres) | Structure and every permission rule live in `supabase/migrations/`. |
| Member Portal app | `app/` and `assets/js/` | Plain JavaScript, no build step. Talks to Supabase directly. |
| Demo sample | `assets/data/demo.json` | The sample organisation shown in Demo mode. Written by `scripts/export-demo.mjs`. |

What a person can read or change is decided by the database (row-level
security and checked functions), never by the pages. The two values in
`_config.yml` (`supabase_url`, `supabase_key`) are public by design. While
they are empty the portal shows a "being set up" notice.

Levels, highest first: Superadmin (the owner is the one who can grant it),
Admin, President, Vice President, Executive Secretary, Representative,
Embassy, Everyone. The Embassy's login can view but not change records.

Sections: discussions, decisions and votes, approvals, meetings and minutes,
forms and surveys, documents, calendar and events, programs, milestones,
deadlines, finance, social media, groups, MoUs, org chart, teams, members,
and a help area (usage guide, FAQ, VOC corner).

Admins choose which level can open each section (Admin → Who sees what).
The superadmin chooses what admins may do (Admin → Admin permissions).
Member photos are kept in a public storage bucket named `avatars`.

## Run it locally

Needs Docker and Node.js.

```sh
npx supabase start -x realtime,imgproxy,mailpit,postgres-meta,studio,edge-runtime,logflare,vector,supavisor
npx supabase db reset                      # rebuilds the database from supabase/migrations
node scripts/setup.mjs --local --demo      # accounts + sample data; writes _config.local.yml
node scripts/check-permissions.mjs         # checks that each level is held to its rules
node scripts/export-demo.mjs               # only after changing the sample: rewrites assets/data/demo.json
bundle exec jekyll serve --config _config.yml,_config.local.yml --port 4100
```

Open <http://localhost:4100/isrk/>. Sign-in details for the local accounts
are written to `.local/accounts.json`, which is never committed.

## Go live

1. Create a Supabase project and apply the migrations: `npx supabase link`,
   then `npx supabase db push --remote`.
2. In Supabase → Authentication → URL configuration, set the site URL to
   `https://ayushpatel.com/isrk/app/`.
3. Create the owner, the two shared test accounts (one Admin, one ordinary
   member) and the Embassy's login:
   `ISRK_API_URL=… ISRK_PUBLIC_KEY=… ISRK_SERVICE_KEY=… node scripts/setup.mjs`
   (the service key is a secret: pass it in the environment, never commit it).
4. Put the project URL and the publishable key in `_config.yml` and push.
5. In the GitHub repository: Settings → Pages → deploy from `main`, then
   turn on "Enforce HTTPS".
6. Connect an email sender in Supabase → Authentication → Emails → SMTP
   settings, so that sign-up confirmations and password resets can be sent.
7. Set the styled emails: `node scripts/email-templates.mjs --apply` (needs
   `SUPABASE_ACCESS_TOKEN` and `SUPABASE_PROJECT_REF`). The emails are built
   from one layout in that script and written to `supabase/templates/`.

## Before real members join

- Suspend the two shared test accounts. The test admin in particular can see
  member email addresses and suspend members.
- Keep email confirmation on in Supabase, so nobody can register with an
  address that is not theirs.

## Licence

All rights reserved. See `LICENSE`.
