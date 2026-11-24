-- Projects created before late 2026 (production) give the API roles broad access to every new object
-- in public (see 20261011182137_api_grants.sql); newer ones (staging) give none. The gate runs every
-- leg under both. This file is the older default, applied after supabase.sql for the "broad" model.

grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
