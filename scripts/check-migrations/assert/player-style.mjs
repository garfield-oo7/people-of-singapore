export default async function playerStyle(t) {
  const a = await t.user({ name: 'Local Artist' });
  const b = await t.user({ name: 'Other Artist' });
  await t.as(a, 'update public.profiles set look = $1::jsonb where id = $2', ['{"version":1}', a.id]);
  t.eq((await t.as('anon', 'select look from public.profiles where id = $1', [a.id]))[0].look.version, 1, 'approved appearance is visible');
  await t.as(a, "insert into public.member_settings(user_id, philosophy) values ($1, 'Small steps')", [a.id]);
  const read = async who => t.as(who, 'select philosophy from public.member_settings where user_id = $1', [a.id]);
  t.eq((await read(b)).length, 0, 'another player cannot read the private statement');
  t.eq((await read(a))[0].philosophy, 'Small steps', 'the author can recover their statement');
  t.eq(await t.error(a, "update public.member_settings set philosophy = repeat('x', 161) where user_id = $1", [a.id]), '23514', 'statement length is bounded');
  t.eq(await t.error(a, "update public.profiles set look = jsonb_build_object('top', repeat('x',600)) where id = $1", [a.id]), '23514', 'appearance payloads are bounded');
}
