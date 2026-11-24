// Chat receipts and typing (parity U6): only the recipient acknowledges a message, acknowledgements
// never go backwards, and typing reaches only the other person in an accepted, unblocked match, at most
// once every 2 seconds. Run as the sender, the recipient, an outsider, a blocked and an unmatched member.

export default async function chatReceipts(t) {
  const ana = await t.user({ name: 'Ana Sender' });
  const ben = await t.user({ name: 'Ben Recipient' });
  const cat = await t.user({ name: 'Cat Outsider' });
  const pen = await t.user({ status: 'pending', name: 'Pen Pending' });

  const match = async (a, b) => {
    const { id } = await t.rpc(a, 'send_connect_v2', b.id, 'coffee', null);
    await t.rpc(b, 'respond_connect_v2', id, true);
    return id;
  };
  const say = async (who, conn, body) => (await t.rpc(who, 'send_message', conn, body)).message.id;
  const ack = async (who, ids, kind) => t.rpc(who, 'ack_messages', ids, kind);
  const row = async (id) => (await t.sql(`select delivered_at, seen_at from public.messages where id = $1`, [id]))[0];
  const receipts = async (who) => (await t.broadcasts(`user:${who.id}`)).filter((b) => b.event === 'receipt');
  const typings = async (who) => (await t.broadcasts(`user:${who.id}`)).filter((b) => b.event === 'typing');

  const conn = await match(ana, ben);
  const m1 = await say(ana, conn, 'Kopi at 3?');
  const m2 = await say(ana, conn, 'Lau Pa Sat side');
  const b1 = await say(ben, conn, 'On my way');

  // guests can call none of it
  for (const call of [
    [`select public.ack_messages($1, 'seen')`, [[m1]]],
    [`select public.chat_inbox()`, []],
    [`select public.send_typing($1)`, [conn]],
  ]) {
    t.eq(await t.error('anon', ...call), '42501', `a guest cannot run ${call[0]}`);
  }

  // only the recipient acknowledges
  t.eq((await ack(ana, [m1], 'seen')).n, 0, 'the sender cannot ack their own message');
  t.eq((await ack(cat, [m1], 'delivered')).n, 0, 'an outsider cannot ack');
  t.eq((await ack(pen, [m1], 'seen')).state, 'not_member', 'a pending member cannot ack');
  t.eq((await ack(ben, [m1], 'read')).state, 'invalid', 'an unknown ack kind is refused');
  t.eq((await ack(ben, Array.from({ length: 201 }, () => m1), 'seen')).state, 'too_many', 'at most 200 ids at once');
  t.eq(await row(m1), { delivered_at: null, seen_at: null }, 'refused acks change nothing');
  t.eq((await receipts(ana)).length, 0, 'refused acks broadcast nothing');

  // catch-up lists what the recipient hasn't acknowledged, and only theirs
  t.eq((await t.rpc(ben, 'chat_inbox')).map((m) => m.id), [m1, m2], 'the inbox holds unacknowledged messages to you');
  t.eq((await t.rpc(ana, 'chat_inbox')).map((m) => m.id), [b1], "the inbox never holds your own messages");
  t.eq(await t.rpc(cat, 'chat_inbox'), [], "an outsider's inbox is empty");

  // delivered, then seen
  t.eq((await ack(ben, [m1, m2], 'delivered')).n, 2, 'the recipient acks delivered');
  const d1 = await row(m1);
  t.ok(d1.delivered_at && !d1.seen_at, 'delivered sets delivered only');
  t.eq(await t.rpc(ben, 'chat_inbox'), [], 'delivered messages leave the inbox');
  const [r1] = await receipts(ana);
  t.eq(r1?.private, true, 'the receipt broadcast is private');
  t.eq(r1?.payload.connection_id, conn, 'the receipt names the chat');
  t.eq(r1?.payload.receipts.map((r) => r.id).sort(), [m1, m2].sort(), 'the receipt lists both messages');
  t.eq((await receipts(ben)).length, 0, "no receipt on the recipient's own topic");
  t.eq((await receipts(cat)).length, 0, "no receipt on an outsider's topic");

  t.eq((await ack(ben, [m1], 'seen')).n, 1, 'the recipient acks seen');
  const s1 = await row(m1);
  t.ok(s1.seen_at && +s1.delivered_at === +d1.delivered_at, 'seen keeps the first delivered time');

  // never backwards, and a repeat is silent
  await t.sql(`update public.messages set delivered_at = delivered_at - interval '1 hour', seen_at = seen_at - interval '1 hour' where id = $1`, [m1]);
  const before = await row(m1);
  const sentReceipts = (await receipts(ana)).length;
  t.eq((await ack(ben, [m1], 'delivered')).n, 0, 'delivered after seen changes nothing');
  t.eq((await ack(ben, [m1], 'seen')).n, 0, 'seen twice changes nothing');
  t.eq(await row(m1), before, 'acks never move a time');
  t.eq((await receipts(ana)).length, sentReceipts, 'a repeat ack broadcasts nothing');

  const m3 = await say(ana, conn, 'Here');
  t.eq((await ack(ben, [m3], 'seen')).n, 1, 'seen before delivered is accepted');
  const s3 = await row(m3);
  t.ok(s3.delivered_at && s3.seen_at, 'seen also sets delivered');
  t.eq((await ack(ben, [m3], 'delivered')).n, 0, 'delivered after seen is a no-op');

  // the sender reads the receipts with the thread; nobody writes them directly
  const thread = await t.rpc(ana, 'thread_messages', conn);
  const m1Out = thread.find((m) => m.id === m1);
  t.ok(m1Out?.delivered_at && m1Out?.seen_at, 'thread_messages carries the receipts');
  t.eq(await t.error(ben, `update public.messages set seen_at = now() where id = $1`, [m2]), '42501', 'the recipient cannot write seen directly');
  t.eq(await t.error(ana, `update public.messages set delivered_at = null where id = $1`, [m1]), '42501', 'the sender cannot clear a receipt');

  // typing
  t.eq((await t.rpc(ana, 'send_typing', conn)).state, 'sent', 'a matched member sends typing');
  const [typing] = await typings(ben);
  t.eq(typing?.payload.connection_id, conn, 'typing reaches the other person');
  t.eq(typing?.payload.ttl, 6, 'typing carries its expiry');
  t.eq(typing?.private, true, 'the typing broadcast is private');
  t.eq((await typings(ana)).length, 0, 'typing never echoes to the typist');
  t.eq((await typings(cat)).length, 0, 'typing never reaches an outsider');
  t.eq((await t.rpc(ana, 'send_typing', conn)).state, 'slow_down', 'typing again at once is rate-limited');
  t.eq((await typings(ben)).length, 1, 'a rate-limited typing broadcasts nothing');
  await t.sql(`update public.chat_typing set at = at - interval '3 seconds' where user_id = $1`, [ana.id]);
  t.eq((await t.rpc(ana, 'send_typing', conn)).state, 'sent', 'typing is allowed again after 2 seconds');
  t.eq((await t.rpc(ben, 'send_typing', conn)).state, 'sent', 'the rate limit is per person');
  t.eq((await t.rpc(cat, 'send_typing', conn)).state, 'not_found', 'an outsider cannot send typing');
  t.eq((await t.rpc(pen, 'send_typing', conn)).state, 'not_member', 'a pending member cannot send typing');
  t.eq(
    await t.error(ana, `insert into public.chat_typing (user_id, connection_id) values ($1, $2)`, [ana.id, conn]),
    '42501',
    'nobody writes chat_typing directly',
  );
  await t.closed(ana, 'public.chat_typing', 'chat_typing is closed to direct reads');

  // unmatched: a request not yet accepted, and a match that ended with its messages still there
  const asked = (await t.rpc(cat, 'send_connect_v2', ana.id, 'work', null)).id;
  t.eq((await t.rpc(cat, 'send_typing', asked)).state, 'not_found', 'no typing on a request that is not a match');
  t.eq((await t.rpc(ana, 'send_typing', asked)).state, 'not_found', 'nor from the person asked');
  const dan = await t.user({ name: 'Dan Unmatched' });
  const eli = await t.user({ name: 'Eli Unmatched' });
  const ended = await match(dan, eli);
  const e1 = await say(dan, ended, 'See you');
  await t.sql(`update public.connections set status = 'removed' where id = $1`, [ended]);
  t.eq((await ack(eli, [e1], 'seen')).n, 0, 'an unmatched member cannot ack');
  t.eq(await t.rpc(eli, 'chat_inbox'), [], "an unmatched chat leaves the inbox");
  t.eq((await t.rpc(dan, 'send_typing', ended)).state, 'not_found', 'an unmatched member cannot send typing');
  t.eq(await row(e1), { delivered_at: null, seen_at: null }, 'the unmatched message stays unacknowledged');

  // blocked: the match is still accepted and the message still there, but a block stands between them
  const fay = await t.user({ name: 'Fay Blocked' });
  const gus = await t.user({ name: 'Gus Blocker' });
  const blocked = await match(fay, gus);
  const f1 = await say(fay, blocked, 'Hello?');
  await t.sql(`insert into public.blocks (blocker_id, blocked_id) values ($1, $2)`, [gus.id, fay.id]);
  t.eq((await ack(gus, [f1], 'delivered')).n, 0, 'the blocker cannot ack');
  t.eq(await t.rpc(gus, 'chat_inbox'), [], 'a blocked chat leaves the inbox');
  t.eq((await t.rpc(fay, 'send_typing', blocked)).state, 'not_found', 'the blocked member cannot send typing');
  t.eq((await t.rpc(gus, 'send_typing', blocked)).state, 'not_found', 'the blocker cannot send typing');
  t.eq((await typings(gus)).length + (await typings(fay)).length, 0, 'no typing crosses a block');
  t.eq(await row(f1), { delivered_at: null, seen_at: null }, 'the blocked message stays unacknowledged');
}
