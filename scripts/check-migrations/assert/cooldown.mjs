// After a declined request the sender waits 2 days before asking the same person again (owner, Q10),
// whether the setting row says so or is missing.

export default async function cooldown(t) {
  const askAgainAfter = async (days) => {
    const ana = await t.user({ name: 'Ana Asker' });
    const ben = await t.user({ name: 'Ben Busy' });
    const first = await t.rpc(ana, 'send_connect_v2', ben.id, 'coffee', null);
    await t.rpc(ben, 'respond_connect_v2', first.id, false);
    await t.sql(`update public.connections set created_at = now() - $2::int * interval '1 day' where id = $1`, [
      first.id,
      days,
    ]);
    return (await t.rpc(ana, 'send_connect_v2', ben.id, 'work', null)).state;
  };

  const [setting] = await t.sql(`select value from public.app_settings where key = 'connect_cooldown_days'`);
  t.eq(setting?.value, 2, 'connect_cooldown_days is 2');
  t.eq(await askAgainAfter(1), 'cooldown', 'one day after a decline the sender still waits');
  t.eq(await askAgainAfter(3), 'sent', 'three days after a decline the sender can ask again');

  await t.sql(`delete from public.app_settings where key = 'connect_cooldown_days'`);
  try {
    t.eq(await askAgainAfter(1), 'cooldown', 'with the setting missing, one day still waits');
    t.eq(await askAgainAfter(3), 'sent', 'with the setting missing, three days can ask again');
  } finally {
    await t.sql(`insert into public.app_settings (key, value) values ('connect_cooldown_days', $1)`, [setting?.value ?? 2]);
  }
}
