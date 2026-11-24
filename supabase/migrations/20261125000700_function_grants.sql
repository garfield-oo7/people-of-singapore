-- People of Singapore — explicit EXECUTE grants for the functions the 2026-11-24 security migrations create or
-- re-create (orchestrator follow-up to the soft-launch facts §10, 2026-11-24).
--
-- A function nobody revoked keeps Postgres's default PUBLIC EXECUTE, and projects created before late 2026
-- (production) also grant every new function to anon and authenticated (20261011182137_api_grants.sql). These were
-- left open:
--   invite_state(invites)            internal: only check_invite, redeem_invite and my_invites call it (all security
--                                    definer). Open, anyone could ask it about a hand-built invites row.
--   application_profile_valid(jsonb) internal: submit_application and approve_application call it.
--   redeem_invite(text, jsonb)       signed in only (the /api/invite/redeem route calls it with the user's token).
--   approve_application(uuid, text)  signed in only (the /api/admin/approve route calls it with the admin's token).
-- check_invite stays open to anon: a signed-out visitor checks an invite link before signing in. Every other
-- function these migrations touch already has the grants it needs; scripts/check-migrations/assert/
-- function-grants.mjs pins all of them. Safe to re-run.

revoke execute on function public.invite_state(public.invites) from public, anon, authenticated;
revoke execute on function public.application_profile_valid(jsonb) from public, anon, authenticated;

revoke execute on function public.redeem_invite(text, jsonb) from public, anon;
grant execute on function public.redeem_invite(text, jsonb) to authenticated;

revoke execute on function public.approve_application(uuid, text) from public, anon;
grant execute on function public.approve_application(uuid, text) to authenticated;
