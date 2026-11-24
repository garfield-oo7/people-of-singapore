// A member hidden by moderation stays hidden and has no member powers until an admin says otherwise
// (security audit 2026-11-24: g05, g06, g07, g08, g14; docs/security/2026-11-24-fixes-plan.md B1).

export default async function moderation(t) {
  const admin = await t.user({ name: 'Ada Admin' });
  await t.sql(`insert into public.admins (user_id) values ($1)`, [admin.id]);
  const profile = JSON.stringify({ name: 'Some Person', role: 'Designer' });
  const status = async (who) => (await t.sql(`select status from public.profiles where id = $1`, [who.id]))[0]?.status;
  const count = async (sql, params) => (await t.sql(`select count(*)::int as n from ${sql}`, params))[0].n;

  // The real moderation flow: a reporter matches the member, reports them, and an admin hides them.
  const hide = async (member) => {
    const reporter = await t.user({ name: 'Ana Reporter' });
    const conn = await t.rpc(reporter, 'send_connect_v2', member.id, 'coffee', null);
    await t.rpc(member, 'respond_connect_v2', conn.id, true);
    await t.rpc(reporter, 'report_member', conn.id, 'rude');
    const [report] = await t.sql(`select id from public.reports where reporter_id = $1 and reported_id = $2`, [reporter.id, member.id]);
    await t.rpc(admin, 'admin_resolve_report', report.id, true);
    t.eq(await status(member), 'hidden', 'the reported member is hidden');
    return { reporter, report };
  };

  // g05: a hidden member cannot delete their row, which would erase the reporter's block and the report link
  {
    const hal = await t.user({ name: 'Hal Hidden' });
    const { reporter, report } = await hide(hal);
    t.eq(await t.error(hal, `delete from public.profiles where id = $1`, [hal.id]), '42501', 'a member cannot delete their own profile');
    t.eq(await t.error('anon', `delete from public.profiles where id = $1`, [hal.id]), '42501', 'a guest cannot delete profiles');
    t.eq(await count(`public.blocks where blocker_id = $1 and blocked_id = $2`, [reporter.id, hal.id]), 1, "the reporter's block survives");
    t.eq((await t.sql(`select reported_id from public.reports where id = $1`, [report.id]))[0].reported_id, hal.id, 'the report still names the member');
    t.eq(await status(hal), 'hidden', 'the member is still hidden');
  }

  // g06: someone else's code does not bring a hidden member back
  const [{ code: founder }] = await t.sql(`select public.issue_invites(null, 1) as code`);

  // hidden stays out of chat (with U6's receipts): after the moderation hide and every way back this branch closes,
  // the hidden member still reads, acks, types and catches up on nothing in a match that was never blocked
  {
    const zoe = await t.user({ name: 'Zoe Hidden' });
    const pal = await t.user({ name: 'Pal Stays' });
    const c = await t.rpc(pal, 'send_connect_v2', zoe.id, 'coffee', null);
    await t.rpc(zoe, 'respond_connect_v2', c.id, true);
    const m = (await t.rpc(pal, 'send_message', c.id, 'Still around?')).message.id;
    t.eq((await t.rpc(zoe, 'thread_messages', c.id)).map((x) => x.id), [m], 'a member reads their thread');
    await hide(zoe);
    t.eq(await t.error(zoe, `delete from public.profiles where id = $1`, [zoe.id]), '42501', 'they cannot delete the hidden profile');
    t.eq((await t.rpc(zoe, 'redeem_invite', founder, profile)).state, 'hidden', 'nor redeem their way back');
    t.eq((await t.rpc(zoe, 'submit_application', JSON.stringify({ why: 'I would like to come back please.' }), profile)).state, 'hidden', 'nor apply again');
    t.eq(await status(zoe), 'hidden', 'so they stay hidden');
    t.eq(await t.rpc(zoe, 'thread_messages', c.id), [], 'a hidden member reads nothing');
    t.eq((await t.rpc(zoe, 'ack_messages', [m], 'seen')).state, 'not_member', 'acks nothing');
    t.eq((await t.rpc(zoe, 'send_typing', c.id)).state, 'not_member', 'types nothing');
    t.eq(await t.rpc(zoe, 'chat_inbox'), [], 'catches up on nothing');
    t.eq((await t.rpc(zoe, 'message_receipts', c.id, [m])).state, 'not_member', 'and gets no receipts');
    t.eq((await t.rpc(zoe, 'send_message', c.id, 'hello?')).ok, false, 'and sends nothing');
  }
  {
    const ben = await t.user({ name: 'Ben Hidden' });
    await hide(ben);
    t.eq(await t.rpc(ben, 'redeem_invite', founder, profile), { ok: false, state: 'hidden' }, 'a hidden member cannot redeem an invite');
    t.eq(await status(ben), 'hidden', 'redeeming leaves the member hidden');
    t.eq((await t.sql(`select state from public.invites where code = $1`, [founder]))[0].state, 'available', 'the refused code is not used up');
  }

  // g08: the codes a hidden member issued stop working, and the gate does not name them
  {
    const ivy = await t.user({ name: 'Ivy Hidden', role: 'Banned Broker' });
    const newcomer = await t.user({ status: null });
    const [{ code: shared }, { code: kept }, { code: spare }] = await t.sql(`select public.issue_invites($1, 3) as code`, [ivy.id]);
    t.eq((await t.rpc(ivy, 'create_invite_link', shared, 'a friend')).ok, true, 'a member shares an invite link');
    await t.rpc(ivy, 'create_invite_link', kept, 'another friend');
    await hide(ivy);
    t.eq(await t.rpc('anon', 'check_invite', shared), { state: 'invalid' }, "a hidden member's shared link reads invalid");
    t.eq((await t.rpc(newcomer, 'redeem_invite', shared, profile)).ok, false, "nobody joins on a hidden member's link");
    t.eq(await status(newcomer), undefined, 'the newcomer gets no profile from that link');
    t.eq((await t.rpc(ivy, 'create_invite_link', spare, 'still sharing')).state, 'not_member', 'a hidden member cannot share a code');
    await t.sql(`update public.invites set sent_at = now() - interval '31 days' where code = $1`, [kept]);
    await t.rpc(ivy, 'my_invites');
    t.eq(await count(`public.invites where owner = $1`, [ivy.id]), 3, 'a hidden member is not given fresh codes');
  }

  // g14 and g07: a hidden member cannot answer a request that was waiting for them, or report
  {
    const gus = await t.user({ name: 'Gus Hidden' });
    const cat = await t.user({ name: 'Cat Asker' });
    const waiting = await t.rpc(cat, 'send_connect_v2', gus.id, 'coffee', null);
    await hide(gus);
    t.eq((await t.rpc(gus, 'respond_connect_v2', waiting.id, true)).state, 'not_member', 'a hidden member cannot accept');
    t.eq((await t.rpc(gus, 'respond_connect_v2', waiting.id, false)).state, 'not_member', 'a hidden member cannot decline');
    t.eq((await t.sql(`select status from public.connections where id = $1`, [waiting.id]))[0].status, 'pending', 'the request stays pending');
    t.eq((await t.rpc(gus, 'report_member', waiting.id, 'revenge')).state, 'not_member', 'a hidden member cannot report');
    t.eq(await count(`public.reports where reporter_id = $1`, [gus.id]), 0, 'no report is filed');
  }

  // controls: founder codes still work for a newcomer
  {
    const [{ code: founder }] = await t.sql(`select public.issue_invites(null, 1) as code`);
    const newcomer = await t.user({ status: null });
    t.eq(
      await t.rpc('anon', 'check_invite', founder),
      { state: 'ok', inviter_name: 'The founders', inviter_role: 'People of Singapore' },
      'a founder code is still ok',
    );
    t.eq(await t.rpc(newcomer, 'redeem_invite', founder, profile), { ok: true }, 'a newcomer redeems a founder code');
    t.eq(await status(newcomer), 'approved', 'the newcomer is approved');
  }

  // g07: one open report per reporter about a person; a repeat still answers ok but adds no row
  const eve = await t.user({ name: 'Eve Reporter' });
  {
    const dan = await t.user({ name: 'Dan Pest' });
    const pest = await t.rpc(dan, 'send_connect_v2', eve.id, 'coffee', null);
    t.eq((await t.rpc(eve, 'report_member', pest.id, 'spam')).ok, true, 'a member reports a request');
    t.eq((await t.rpc(eve, 'report_member', pest.id, 'spam again')).ok, true, 'a repeat report answers ok');
    t.eq(await count(`public.reports where reporter_id = $1 and reported_id = $2`, [eve.id, dan.id]), 1, 'a repeat report adds no row');
  }

  // g07: a daily cap per reporter (setting report_daily_limit, default 10)
  await t.sql(`insert into public.app_settings (key, value) values ('report_daily_limit', '1')`);
  try {
    const fay = await t.user({ name: 'Fay Pest' });
    const second = await t.rpc(fay, 'send_connect_v2', eve.id, 'coffee', null);
    t.eq((await t.rpc(eve, 'report_member', second.id, 'more spam')).state, 'limit', 'reports past the daily cap are refused');
  } finally {
    await t.sql(`delete from public.app_settings where key = 'report_daily_limit'`);
  }
}
