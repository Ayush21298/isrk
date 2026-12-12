-- ISRK portal — defaults: the predefined approval lines and a starting org
-- chart. Everything here can be changed later from the admin console.
-- Copyright (c) Ayush Patel. All rights reserved.

insert into public.workflows (key, name, description, entity, fields, steps, status) values
  ('post', 'Website post or notice',
   'Publish a notice or article on the portal. Public posts are also shown to visitors.',
   'post', '[]',
   '[{"label": "Operations review", "level": "executive_secretary"},
     {"label": "Final approval", "level": "president"}]', 'registered'),
  ('mou', 'Memorandum of Understanding',
   'Sign or renew an MoU with a partner organisation.',
   'mou', '[]',
   '[{"label": "Operations review", "level": "executive_secretary"},
     {"label": "Leadership review", "level": "vice_president"},
     {"label": "Signature approval", "level": "president"}]', 'registered'),
  ('event', 'Event',
   'Put an event on the organisation calendar and open it for RSVPs.',
   'event', '[]',
   '[{"label": "Operations review", "level": "executive_secretary"},
     {"label": "Leadership approval", "level": "vice_president"}]', 'registered'),
  ('finance', 'Income or expense entry',
   'Record income or claim an expense. Entries count towards the books once approved.',
   'finance', '[]',
   '[{"label": "Operations review", "level": "executive_secretary"},
     {"label": "Final approval", "level": "president"}]', 'registered'),
  ('sns_post', 'Social media post',
   'Post on one of the official social media channels.',
   'sns_post', '[]',
   '[{"label": "Content approval", "level": "executive_secretary"}]', 'registered'),
  ('letter', 'Official letter or certificate',
   'Request a letter, certificate or statement issued in the organisation''s name.',
   null,
   '[{"label": "Addressed to", "required": true}, {"label": "Needed by", "required": false}]',
   '[{"label": "Drafting and review", "level": "executive_secretary"},
     {"label": "Signature approval", "level": "president"}]', 'registered'),
  ('sponsorship', 'Sponsorship or partnership proposal',
   'Propose a sponsor or partner before any commitment is made on the organisation''s behalf.',
   null,
   '[{"label": "Organisation or company", "required": true}, {"label": "What they offer", "required": true},
     {"label": "What they ask for", "required": false}]',
   '[{"label": "Leadership review", "level": "vice_president"},
     {"label": "Final approval", "level": "president"}]', 'registered');

-- Starting org chart: offices only, no holders. Admins fill it in.
insert into public.org_positions (title, tier, note, sort) values
  ('President', 'board', '', 1),
  ('Embassy of India', 'board', 'Advisory member', 2),
  ('Vice President', 'vice_president', '', 1),
  ('Executive Secretary', 'executive_secretary', '', 1);
