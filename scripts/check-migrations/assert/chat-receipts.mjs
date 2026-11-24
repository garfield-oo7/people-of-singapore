// Chat receipts and typing (parity U6): only the recipient acknowledges a message, acknowledgements
// never go backwards, and typing reaches only the other person in an accepted, unblocked match, at most
// once every 2 seconds. Run as the sender, the recipient, an outsider, a blocked, an unmatched and a former member.

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const MIGRATIONS = join(import.meta.dirname, '../../../supabase/migrations');
// by suffix, so the merger can renumber the file
const migration = () => readFileSync(join(MIGRATIONS, readdirSync(MIGRATIONS).find((f) => f.endsWith('_chat_receipts.sql'))), 'utf8');

export default async function chatReceipts(t) {
  // the upgrade leg's seeded history (and the fresh leg's nothing): no message starts out delivered or seen
  const [{ n: preset }] = await t.sql(`select count(*)::int as n from public.messages where delivered_at is not null or seen_at is not null`);
  t.eq(preset, 0, 'no message is delivered or seen before its recipient acknowledges it');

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
  const typedAt = Date.parse(typing?.payload.at);
  t.ok(Number.isFinite(typedAt) && Math.abs(Date.now() - typedAt) < 60_000, 'typing carries the server time it was sent');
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

  // the thread read follows the same rules as the inbox: no thread for either side of a block...
  t.eq(await t.rpc(gus, 'thread_messages', blocked), [], 'the blocker cannot read the blocked thread');
  t.eq(await t.rpc(fay, 'thread_messages', blocked), [], 'the blocked member cannot read the thread');
  // ...nor for a former member whose match is still accepted (moderation hid them)
  const jo = await t.user({ name: 'Jo Former' });
  const kim = await t.user({ name: 'Kim Stays' });
  const kept = await match(jo, kim);
  const j1 = await say(jo, kept, 'Still there?');
  t.eq((await t.rpc(jo, 'thread_messages', kept)).map((m) => m.id), [j1], 'a member reads their thread');
  await t.sql(`update public.profiles set status = 'hidden' where id = $1`, [jo.id]);
  t.eq(await t.rpc(jo, 'thread_messages', kept), [], 'a former member cannot read their old thread');
  t.eq(await t.rpc(kim, 'thread_messages', kept), [], 'nor can the other side once they are gone');

  // receipts of your own older messages, for refreshing ticks after a reconnect
  const rec = await t.rpc(ana, 'message_receipts', conn, [m1, m2, b1]);
  t.eq(rec.ok, true, 'the sender asks for receipts');
  t.eq(rec.receipts.map((r) => r.id).sort(), [m1, m2].sort(), 'only the caller’s own messages come back');
  const r1now = rec.receipts.find((r) => r.id === m1);
  t.ok(r1now?.delivered_at && r1now?.seen_at, 'with their current receipts');
  t.eq(Object.keys(r1now ?? {}).sort(), ['delivered_at', 'id', 'seen_at'], 'and nothing else (no body)');
  t.eq((await t.rpc(ben, 'message_receipts', conn, [m1])).receipts, [], 'the recipient gets nothing for messages they did not send');
  t.eq((await t.rpc(cat, 'message_receipts', conn, [m1])).state, 'not_found', 'an outsider gets nothing');
  t.eq((await t.rpc(pen, 'message_receipts', conn, [m1])).state, 'not_member', 'a pending member gets nothing');
  t.eq((await t.rpc(ana, 'message_receipts', conn, Array.from({ length: 201 }, () => m1))).state, 'too_many', 'at most 200 ids at once');
  t.eq((await t.rpc(fay, 'message_receipts', blocked, [f1])).state, 'not_found', 'a block stops it');
  t.eq((await t.rpc(jo, 'message_receipts', kept, [j1])).state, 'not_member', 'a former member gets nothing');
  t.eq((await t.rpc(dan, 'message_receipts', ended, [e1])).state, 'not_found', 'an ended match gets nothing');
  t.eq(await t.error('anon', `select public.message_receipts($1, $2)`, [conn, [m1]]), '42501', 'a guest cannot ask for receipts');
  t.eq(await t.error(ana, `select public.readable_thread($1)`, [conn]), '42501', 'the thread guard is not callable directly');

  // grants as hosted Supabase leaves them (no default grants on new objects): nothing reaches PUBLIC, the RPCs go
  // to signed-in callers only, the guard to nobody, and the closed table to no API role
  for (const [fn, api] of [
    ['ack_messages(uuid[], text)', true],
    ['chat_inbox()', true],
    ['thread_messages(uuid, timestamptz, int)', true],
    ['message_receipts(uuid, uuid[])', true],
    ['send_typing(uuid)', true],
    ['readable_thread(uuid)', false],
  ]) {
    const [g] = await t.sql(
      `select p.proacl is not null as explicit,
              exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0 and a.privilege_type = 'EXECUTE') as public_exec,
              has_function_privilege('anon', p.oid, 'execute') as anon,
              has_function_privilege('authenticated', p.oid, 'execute') as authed
         from pg_proc p where p.oid = 'public.${fn}'::regprocedure`,
    );
    t.eq(g, { explicit: true, public_exec: false, anon: false, authed: api }, `grants on ${fn}`);
  }
  const [tg] = await t.sql(
    `select c.relrowsecurity as rls,
            exists (select 1 from aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a
                     where a.grantee = 0) as public_any,
            has_table_privilege('anon', c.oid, 'select,insert,update,delete') as anon,
            has_table_privilege('authenticated', c.oid, 'select,insert,update,delete') as authed
       from pg_class c where c.oid = 'public.chat_typing'::regclass`,
  );
  t.eq(tg, { rls: true, public_any: false, anon: false, authed: false }, 'chat_typing: RLS on, no API role or PUBLIC privilege');

  // upgrade: a thread the recipient opened before receipts existed. The app fetched the newest 50 of 51 messages
  // and marked the thread read, so the oldest never reached their client. Re-applying the migration over it must
  // leave every receipt unset (no backfill from the read time) and change nothing else.
  const hal = await t.user({ name: 'Hal Upgrade' });
  const ivy = await t.user({ name: 'Ivy Upgrade' });
  const old = await match(hal, ivy);
  await t.sql(
    `insert into public.messages (connection_id, sender_id, body, created_at)
     select $1, $2, 'Before receipts ' || n, now() - interval '2 days' + n * interval '1 minute' from generate_series(1, 51) n`,
    [old, hal.id],
  );
  const page = await t.rpc(ivy, 'thread_messages', old, null, 50);
  t.ok(page.length === 50 && !page.some((m) => m.body === 'Before receipts 1'), 'the recipient fetched the newest 50, not the 51st');
  await t.rpc(ivy, 'mark_read', old);
  const [{ read }] = await t.sql(`select to_read_at is not null as read from public.connections where id = $1`, [old]);
  t.ok(read, 'the thread has a read time');
  const snapshot = () => t.sql(`select id, delivered_at, seen_at from public.messages order by id`);
  const before51 = await snapshot();
  await t.exec(migration());
  const [unfetched] = await t.sql(`select delivered_at, seen_at from public.messages where connection_id = $1 and body = 'Before receipts 1'`, [old]);
  t.eq(unfetched, { delivered_at: null, seen_at: null }, 'the unfetched 51st message stays undelivered after the upgrade');
  const [{ filled }] = await t.sql(`select count(*)::int as filled from public.messages where connection_id = $1 and (delivered_at is not null or seen_at is not null)`, [old]);
  t.eq(filled, 0, 'no message in the read thread is marked delivered or seen by the upgrade');
  t.eq(await snapshot(), before51, 're-running the migration changes no receipt');
  t.eq((await t.rpc(ivy, 'chat_inbox')).length, 51, 'all 51 wait in the inbox for the recipient to acknowledge');

  // deletion: chat_typing rows go with the chat and with the person
  t.ok((await t.sql(`select 1 from public.chat_typing where connection_id = $1`, [conn])).length > 0, 'the chat has typing rows');
  await t.sql(`delete from public.connections where id = $1`, [conn]);
  t.eq(await t.sql(`select 1 from public.chat_typing where connection_id = $1`, [conn]), [], 'deleting a chat deletes its typing rows');
  const lu = await t.user({ name: 'Lu Leaving' });
  const mo = await t.user({ name: 'Mo Staying' });
  const bye = await match(lu, mo);
  t.eq((await t.rpc(lu, 'send_typing', bye)).state, 'sent', 'a member about to leave types');
  await t.sql(`delete from auth.users where id = $1`, [lu.id]);
  t.eq(await t.sql(`select 1 from public.chat_typing where user_id = $1`, [lu.id]), [], 'deleting an account deletes its typing rows');
}
