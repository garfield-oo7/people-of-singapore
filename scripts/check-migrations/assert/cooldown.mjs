// After a request ends without a match (declined, withdrawn or expired) the sender waits 2 days before asking the
// same person again (owner, Q10), whether the setting row says so or is missing. The 2 days count from when the
// request ended, not from when it was sent (security audit 2026-11-24, g13).

export default async function cooldown(t) {
  const pair = async () => [await t.user({ name: 'Ana Asker' }), await t.user({ name: 'Ben Busy' })];
  const ago = (col, days) => `${col} = now() - ${Number(days)} * interval '1 day'`;

  // declined the day it was sent, `days` ago
  const askAgainAfter = async (days) => {
    const [ana, ben] = await pair();
    const first = await t.rpc(ana, 'send_connect_v2', ben.id, 'coffee', null);
    await t.rpc(ben, 'respond_connect_v2', first.id, false);
    await t.sql(`update public.connections set ${ago('created_at', days)}, ${ago('decided_at', days)} where id = $1`, [first.id]);
    return (await t.rpc(ana, 'send_connect_v2', ben.id, 'work', null)).state;
  };

  // sent `sent` days ago and left unanswered, then declined just now (or, with decline false, never answered)
  const askAfterLateEnd = async (sent, decline) => {
    const [ana, ben] = await pair();
    const first = await t.rpc(ana, 'send_connect_v2', ben.id, 'coffee', null);
    await t.sql(`update public.connections set ${ago('created_at', sent)} where id = $1`, [first.id]);
    if (decline) await t.rpc(ben, 'respond_connect_v2', first.id, false);
    return (await t.rpc(ana, 'send_connect_v2', ben.id, 'work', null)).state;
  };

  const [setting] = await t.sql(`select value from public.app_settings where key = 'connect_cooldown_days'`);
  t.eq(setting?.value, 2, 'connect_cooldown_days is 2');
  t.eq(await askAgainAfter(1), 'cooldown', 'one day after a decline the sender still waits');
  t.eq(await askAgainAfter(3), 'sent', 'three days after a decline the sender can ask again');
  t.eq(await askAfterLateEnd(5, true), 'cooldown', 'a request declined on its fifth day still makes the sender wait');
  // a request expires on day 14 (connect_expiry_days)
  t.eq(await askAfterLateEnd(15, false), 'cooldown', 'a day after a request expired the sender still waits');
  t.eq(await askAfterLateEnd(17, false), 'sent', 'three days after a request expired the sender can ask again');

  await t.sql(`delete from public.app_settings where key = 'connect_cooldown_days'`);
  try {
    t.eq(await askAgainAfter(1), 'cooldown', 'with the setting missing, one day still waits');
    t.eq(await askAgainAfter(3), 'sent', 'with the setting missing, three days can ask again');
  } finally {
    await t.sql(`insert into public.app_settings (key, value) values ('connect_cooldown_days', $1)`, [setting?.value ?? 2]);
  }
}
