// Who sees and changes profiles, and which tables and functions stay closed to the API roles.

export default async function profiles(t) {
  const ana = await t.user({ name: 'Ana Member' });
  const pen = await t.user({ status: 'pending', name: 'Pen Pending' });
  const newcomer = await t.user({ status: null });
  const admin = await t.user({ name: 'Ada Admin' });
  await t.sql(`insert into public.admins (user_id) values ($1)`, [admin.id]);
  await t.sql(`insert into public.member_settings (user_id) values ($1)`, [ana.id]);

  const sees = async (who, id) => (await t.as(who, `select id from public.profiles where id = $1`, [id])).length === 1;
  t.ok(await sees('anon', ana.id), 'a guest sees an approved profile');
  t.ok(!(await sees('anon', pen.id)), 'a guest does not see a pending profile');
  t.ok(await sees(pen, pen.id), 'a pending member sees their own profile');
  t.ok(!(await sees(ana, pen.id)), "a member does not see someone else's pending profile");

  t.eq(
    await t.error(pen, `update public.profiles set status = 'approved' where id = $1`, [pen.id]),
    '42501',
    'a pending member cannot approve themselves',
  );
  await t.as(ana, `update public.profiles set role = 'Lead designer' where id = $1`, [ana.id]);
  await t.as(ana, `update public.profiles set role = 'Changed by Ana' where id = $1`, [pen.id]);
  const roles = await t.sql(`select id, role from public.profiles where id in ($1, $2)`, [ana.id, pen.id]);
  const roleOf = (id) => roles.find((r) => r.id === id).role;
  t.eq(roleOf(ana.id), 'Lead designer', 'a member edits their own role');
  t.eq(roleOf(pen.id), 'Tester', "a member cannot edit someone else's profile");

  const insert = `insert into public.profiles (id, name, role, status) values ($1, 'New Comer', 'Tester', $2)`;
  t.eq(await t.error(newcomer, insert, [newcomer.id, 'approved']), '42501', 'a new member cannot insert an approved profile');
  t.eq(await t.error(newcomer, insert, [ana.id, 'pending']), '42501', "a new member cannot insert someone else's profile");
  t.eq(await t.error(newcomer, insert, [newcomer.id, 'pending']), null, 'a new member inserts their own pending profile');

  await t.closed(ana, 'public.admins', 'members cannot read the admin list');
  await t.closed('anon', 'public.member_settings', 'guests cannot read email settings');
  t.eq(await t.rpc(ana, 'is_admin'), false, 'is_admin is false for a member');
  t.eq(await t.rpc(admin, 'is_admin'), true, 'is_admin is true for an admin');

  for (const [fn, call] of [
    ['issue_invites', `select public.issue_invites($1, 2)`],
    ['submit_application_for', `select public.submit_application_for('x@check.test', '{}', '{}')`],
    ['chat_digest_due', `select * from public.chat_digest_due()`],
  ]) {
    const params = fn === 'issue_invites' ? [ana.id] : [];
    t.eq(await t.error(ana, call, params), '42501', `${fn} is closed to members`);
    t.eq(await t.error('anon', call, params), '42501', `${fn} is closed to guests`);
  }
  t.eq(await t.error('service_role', `select * from public.chat_digest_due()`), null, 'the server runs chat_digest_due');

  t.eq((await t.rpc('anon', 'check_invite', 'SGP-NOCODE')).state !== 'ok', true, 'an unknown invite code is not ok');
}
