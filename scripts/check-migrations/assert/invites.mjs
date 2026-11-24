// Invite codes come from the database's strong random source, so knowing or setting the session's random() seed
// predicts nothing (security audit 2026-11-24, invite-code lead; agents/v3-g18-glm invite-oracle-v3).

export default async function invites(t) {
  const draw = async () =>
    (await t.sql(`with s as materialized (select setseed(0.25)) select public.gen_invite_code() as c from s`))[0].c;
  const codes = [await draw(), await draw(), await draw()];
  t.ok(codes.every((c) => /^SGP-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/.test(c)), `invite codes keep their format: ${codes}`);
  t.eq(new Set(codes).size, 3, 'the same random() seed does not repeat an invite code');
}
