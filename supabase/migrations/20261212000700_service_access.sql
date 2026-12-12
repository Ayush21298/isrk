-- ISRK portal — explicit access for the service role.
-- Copyright (c) Ayush Patel. All rights reserved.
--
-- A Supabase project can be created with "Automatically expose new tables"
-- switched off, in which case no role is granted anything by default. Every
-- table above grants members exactly what they need; this does the same for
-- the service role, which only the setup script and server-side tools use
-- (it is the secret key and never reaches a browser).
grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
