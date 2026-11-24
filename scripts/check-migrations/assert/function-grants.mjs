// Who may call each function the 2026-11-24 security migrations create or re-create (20261125000300-000700).
// A function nobody revoked keeps Postgres's default PUBLIC EXECUTE (and, on older Supabase projects, an explicit
// grant to anon and authenticated), so anything internal must say so. Expected: anon / authenticated may execute.

const EXPECTED = [
  // signed-out visitors check an invite link before signing in (src/game/access.ts)
  ['check_invite(text)', true, true],
  // internal: only security-definer functions call these (check_invite, redeem_invite, my_invites; submit/approve)
  ['invite_state(invites)', false, false],
  ['application_profile_valid(jsonb)', false, false],
  ['gen_invite_code()', false, false],
  ['submit_application_for(text,jsonb,jsonb)', false, false],
  // signed-in callers (each also checks auth.uid(), membership or is_admin() inside)
  ['redeem_invite(text,jsonb)', false, true],
  ['approve_application(uuid,text)', false, true],
  ['admin_applicant_state(uuid[])', false, true],
  ['submit_application(jsonb,jsonb)', false, true],
  ['create_invite_link(text,text)', false, true],
  ['my_invites()', false, true],
  ['respond_connect_v2(uuid,boolean)', false, true],
  ['report_member(uuid,text)', false, true],
  ['send_connect_v2(uuid,text,text)', false, true],
];

export default async function functionGrants(t) {
  for (const [sig, anon, authenticated] of EXPECTED) {
    const [row] = await t.sql(
      `select has_function_privilege('anon', $1::regprocedure, 'execute') anon,
              has_function_privilege('authenticated', $1::regprocedure, 'execute') authenticated`,
      [`public.${sig}`],
    );
    t.eq([row.anon, row.authenticated], [anon, authenticated], `${sig}: anon ${anon ? 'may' : 'may not'}, authenticated ${authenticated ? 'may' : 'may not'} execute`);
  }
}
