// The room learns only a verified caller's own block list.
export default async function nearby(t) {
  const ana = await t.user({ name: 'Nearby A' });
  const ben = await t.user({ name: 'Nearby B' });
  const pending = await t.user({ status: 'pending', name: 'Nearby Pending' });
  t.eq(await t.error('anon', 'select public.nearby_access()'), '42501', 'guest cannot read chat exclusions');
  t.eq(await t.rpc(pending, 'nearby_access'), null, 'pending member cannot participate');
  const current = async revision => (await t.as('anon', 'select public.nearby_current(array[$1::uuid]) as ids', [revision]))[0].ids;
  const before = await t.rpc(ana, 'nearby_access');
  t.eq((await current(before.revision))[0], before.revision, 'the room can validate a known revision');
  t.eq(await t.error(ana, 'select * from public.nearby_revisions'), '42501', 'members cannot enumerate revisions');
  await t.rpc(ana, 'block_member', ben.id);
  const access = await t.rpc(ana, 'nearby_access');
  t.eq((await current(before.revision)).length, 0, 'a committed block invalidates the old access immediately');
  t.eq(access.uid, ana.id, 'the session determines identity');
  t.eq(access.blocked[0], ben.id, 'a user can read their own block');
  t.eq((await t.rpc(ben, 'nearby_access')).blocked.length, 0, 'the blocked person cannot read the other side');
  await t.sql("update public.profiles set status = 'hidden' where id = $1", [ana.id]);
  t.eq((await current(access.revision)).length, 0, 'moderation invalidates old access immediately');
  t.eq(await t.rpc(ana, 'nearby_access'), null, 'a hidden speaker cannot rejoin');
}
