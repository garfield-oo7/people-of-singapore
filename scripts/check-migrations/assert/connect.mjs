// Connect requests, the chat thread they open, blocks, and the Realtime broadcasts and topic policy.

export default async function connect(t) {
  const ana = await t.user({ name: 'Ana Member' });
  const ben = await t.user({ name: 'Ben Member' });
  const cat = await t.user({ name: 'Cat Outsider' });
  const pen = await t.user({ status: 'pending', name: 'Pen Pending' });
  const send = async (who, to, intent = 'coffee') => (await t.rpc(who, 'send_connect_v2', to, intent, null)).state;

  t.eq(
    await t.error('anon', `select public.send_connect_v2($1, 'coffee', null)`, [ben.id]),
    '42501',
    'a guest cannot ask',
  );
  t.eq(await send(pen, ben.id), 'not_member', 'a pending member cannot ask');
  t.eq(await send(ana, ana.id), 'self', 'nobody asks themselves');
  t.eq(await send(ana, pen.id), 'not_found', 'a pending member cannot be asked');
  t.eq(await send(ana, ben.id, 'karaoke'), 'invalid', 'an unknown intent is refused');

  const sent = await t.rpc(ana, 'send_connect_v2', ben.id, 'coffee', 'Kopi at Lau Pa Sat?');
  t.eq(sent.state, 'sent', 'a member asks another');
  t.eq(await send(ana, ben.id), 'already_sent', 'asking twice is refused');
  const request = (await t.broadcasts(`user:${ben.id}`)).find((b) => b.event === 'connections');
  t.ok(request, 'the request is broadcast on the recipient topic');
  t.eq(request?.private, true, 'the request broadcast is private');

  t.eq((await t.rpc(cat, 'respond_connect_v2', sent.id, true)).state, 'not_found', 'only the person asked can answer');
  t.eq((await t.rpc(ben, 'respond_connect_v2', sent.id, true)).state, 'matched', 'accepting makes a match');

  t.eq((await t.rpc(ana, 'send_message', sent.id, 'See you at noon')).state, 'sent', 'a matched member writes');
  t.eq((await t.rpc(cat, 'send_message', sent.id, 'Hi')).state, 'not_found', 'an outsider cannot write in the thread');
  t.eq(await t.rpc(cat, 'thread_messages', sent.id), [], 'an outsider reads nothing');
  t.eq(
    (await t.rpc(ben, 'thread_messages', sent.id)).map((m) => m.body),
    ['See you at noon'],
    'the other side reads the thread',
  );
  await t.closed(ana, 'public.messages', 'messages are closed to direct reads');
  await t.closed(ana, 'public.connections', 'connections are closed to direct reads');

  const message = (await t.broadcasts(`user:${ben.id}`)).find((b) => b.event === 'message' && b.payload.body === 'See you at noon');
  t.ok(message, 'a message is broadcast on the recipient topic');
  t.eq(message?.private, true, 'the message broadcast is private');
  t.ok(await t.canJoin(ben, `user:${ben.id}`), 'a member may join their own topic');
  t.ok(!(await t.canJoin(ben, `user:${ana.id}`)), "a member may not join someone else's topic");
  t.ok(!(await t.canJoin(cat, `user:${ben.id}`)), "an outsider may not join a member's topic");
  t.ok(!(await t.canJoin('anon', `user:${ben.id}`)), 'a guest may not join a member topic');

  t.eq((await t.rpc(ben, 'block_member', ana.id)).ok, true, 'a member blocks another');
  t.eq(await t.rpc(ana, 'thread_messages', sent.id), [], 'a block deletes the thread for both');
  t.eq(await send(ana, ben.id), 'not_found', 'a blocked member cannot ask again');

  const empty = await t.rpc(cat, 'send_connect_v2', ben.id, 'coffee', null);
  t.eq((await t.rpc(ben, 'respond_connect_v2', empty.id, true)).state, 'matched', 'a match starts with an empty chat');
  t.eq((await t.rpc(ana, 'remove_connect', empty.id)).ok, false, 'an outsider cannot unmatch another pair');
  t.eq((await t.rpc(cat, 'remove_connect', empty.id)).ok, true, 'unmatching an empty chat confirms the removed match');
  t.ok(!(await t.rpc(ben, 'my_connections_v2')).some((c) => c.id === empty.id), 'unmatch removes the chat for the other member');
  t.eq((await t.rpc(cat, 'remove_connect', empty.id)).ok, false, 'a removed match is no longer open');

  const declined = await t.rpc(cat, 'send_connect_v2', ben.id, 'coffee', null);
  t.eq((await t.rpc(ben, 'respond_connect_v2', declined.id, false)).state, 'declined', 'a member can say not now');
  t.eq((await t.rpc(cat, 'my_connections_v2')).find((c) => c.id === declined.id)?.state, 'pending', 'the sender does not learn about a decline');
  t.eq((await t.rpc(ben, 'withdraw_connect', declined.id)).ok, false, 'only the sender can withdraw');
  const [before] = await t.sql('select decided_at from public.connections where id = $1', [declined.id]);
  t.eq((await t.rpc(cat, 'withdraw_connect', declined.id)).ok, true, 'the sender can clear a request that still looks pending');
  t.ok(!(await t.rpc(cat, 'my_connections_v2')).some((c) => c.id === declined.id), 'withdrawal clears the request from the sender’s list');
  const [after] = await t.sql('select decided_at from public.connections where id = $1', [declined.id]);
  t.eq(after.decided_at, before.decided_at, 'withdrawing a declined request leaves the cooldown start unchanged');
}
