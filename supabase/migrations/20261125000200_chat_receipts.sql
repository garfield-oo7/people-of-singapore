-- People of Singapore — CHAT RECEIPTS + TYPING (parity plan U6)
--
-- Per-message ticks, the way peopleofsf.com shows them:
--   sent       the database accepted the message (a row in messages)
--   delivered  the recipient's client received it and said so (ack_messages 'delivered')
--   seen       the recipient's client had it on screen, in the open thread, with the tab visible
--              (ack_messages 'seen'). Not "read up to now": mark_read keeps doing that for unread counts.
-- Only the recipient can set either, each is set once and never cleared, and seen implies delivered.
-- The sender hears each change as a 'receipt' broadcast on their private topic "user:<id>".
--
-- Typing: send_typing relays a short-lived 'typing' event to the other person in an accepted, unblocked
-- match, at most once every 2 seconds per person and chat. The client hides it ttl seconds after its server time.
--
-- messages and the new chat_typing table stay closed to direct reads and writes; everything goes
-- through the functions below. Safe to re-run.

-- ---------------------------------------------------------------------------
-- receipts
-- ---------------------------------------------------------------------------

alter table public.messages add column if not exists delivered_at timestamptz;
alter table public.messages add column if not exists seen_at timestamptz;

alter table public.messages drop constraint if exists messages_seen_implies_delivered;
alter table public.messages add constraint messages_seen_implies_delivered check (seen_at is null or delivered_at is not null);

-- Messages from before this migration keep both receipts empty. The thread-wide read time can't stand in for
-- delivered: the app fetches only the newest page, so an older message can sit before the read time without ever
-- having reached the recipient's client. Their client acknowledges each message as it fetches it.

-- The recipient acknowledges messages they received ('delivered') or had on screen ('seen'). Messages that
-- aren't theirs to acknowledge are skipped; the answer counts the ones that changed.
create or replace function public.ack_messages(p_ids uuid[], p_kind text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  v_seen boolean := p_kind = 'seen';
  v_changed jsonb;
  g jsonb;
  n int := 0;
begin
  if me is null then return jsonb_build_object('ok', false, 'state', 'signed_out'); end if;
  if p_kind is null or p_kind not in ('delivered', 'seen') then return jsonb_build_object('ok', false, 'state', 'invalid'); end if;
  if not is_member(me) then return jsonb_build_object('ok', false, 'state', 'not_member'); end if;
  if coalesce(cardinality(p_ids), 0) > 200 then return jsonb_build_object('ok', false, 'state', 'too_many'); end if;

  -- one statement, so two acks racing for the same row change it once (the WHERE is rechecked under the lock)
  with changed as (
    update messages m
       set delivered_at = coalesce(m.delivered_at, now()),
           seen_at = case when v_seen then coalesce(m.seen_at, now()) else m.seen_at end
      from connections c
     where m.id = any(p_ids)
       and c.id = m.connection_id
       and m.sender_id <> me
       and me in (c.from_id, c.to_id)
       and c.status = 'accepted'
       and is_member(m.sender_id)
       and not is_blocked(c.from_id, c.to_id)
       and (m.delivered_at is null or (v_seen and m.seen_at is null))
    returning m.id, m.connection_id, m.sender_id, m.delivered_at, m.seen_at
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'connection_id', x.connection_id, 'sender_id', x.sender_id, 'receipts', x.receipts)), '[]'::jsonb)
    into v_changed
    from (select connection_id, sender_id,
                 jsonb_agg(jsonb_build_object('id', id, 'delivered_at', delivered_at, 'seen_at', seen_at)) as receipts
            from changed group by connection_id, sender_id) x;

  for g in select * from jsonb_array_elements(v_changed) loop
    perform notify_user((g ->> 'sender_id')::uuid, 'receipt',
      jsonb_build_object('connection_id', g -> 'connection_id', 'receipts', g -> 'receipts'));
    n := n + jsonb_array_length(g -> 'receipts');
  end loop;
  return jsonb_build_object('ok', true, 'state', 'acked', 'n', n);
end $$;

-- Catch-up after a reconnect: messages to you that your client hasn't acknowledged yet, oldest first.
create or replace function public.chat_inbox() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'connection_id', x.connection_id, 'sender_id', x.sender_id,
                                               'body', x.body, 'created_at', x.created_at,
                                               'delivered_at', x.delivered_at, 'seen_at', x.seen_at)
                            order by x.created_at), '[]'::jsonb)
    from (select m.* from messages m
            join connections c on c.id = m.connection_id
           where auth.uid() in (c.from_id, c.to_id)
             and m.sender_id <> auth.uid()
             and m.delivered_at is null
             and c.status = 'accepted'
             and is_member(auth.uid())
             and is_member(m.sender_id)
             and not is_blocked(c.from_id, c.to_id)
           order by m.created_at
           limit 200) x
$$;

-- The chat the caller may read: an accepted match they're in, both of them still members, no block between
-- them (the same rules as chat_inbox and ack_messages).
create or replace function public.readable_thread(p_conn uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select t.id from my_thread(p_conn) t
   where t.id is not null and is_member(auth.uid()) and not is_blocked(t.from_id, t.to_id)
$$;

-- thread_messages, same signature, now with each message's receipts. It reads through readable_thread, which also
-- asks for the caller's own membership and no block (my_thread alone checks only the other person).
create or replace function public.thread_messages(p_conn uuid, p_before timestamptz default null, p_limit int default 50) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'connection_id', x.connection_id, 'sender_id', x.sender_id,
                                               'body', x.body, 'created_at', x.created_at,
                                               'delivered_at', x.delivered_at, 'seen_at', x.seen_at)
                            order by x.created_at), '[]'::jsonb)
    from (select * from messages
           where connection_id = readable_thread(p_conn)
           and created_at < coalesce(p_before, 'infinity'::timestamptz)
           order by created_at desc
           limit least(greatest(coalesce(p_limit, 50), 1), 100)) x
$$;

-- The current receipts of your own messages in one chat, by id (at most 200): after a reconnect the client refreshes
-- the ticks of older messages it has loaded, whose receipt broadcasts it may have missed.
create or replace function public.message_receipts(p_conn uuid, p_ids uuid[]) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  v_conn uuid;
begin
  if me is null then return jsonb_build_object('ok', false, 'state', 'signed_out'); end if;
  if not is_member(me) then return jsonb_build_object('ok', false, 'state', 'not_member'); end if;
  if coalesce(cardinality(p_ids), 0) > 200 then return jsonb_build_object('ok', false, 'state', 'too_many'); end if;
  v_conn := readable_thread(p_conn);
  if v_conn is null then return jsonb_build_object('ok', false, 'state', 'not_found'); end if;
  return jsonb_build_object('ok', true, 'state', 'ok', 'receipts', coalesce((
    select jsonb_agg(jsonb_build_object('id', m.id, 'delivered_at', m.delivered_at, 'seen_at', m.seen_at))
      from messages m
     where m.connection_id = v_conn and m.sender_id = me and m.id = any(p_ids)), '[]'::jsonb));
end $$;

-- ---------------------------------------------------------------------------
-- typing
-- ---------------------------------------------------------------------------

-- when each person last sent a typing event in each chat (the rate limit)
create table if not exists public.chat_typing (
  user_id        uuid not null references public.profiles (id) on delete cascade,
  connection_id  uuid not null references public.connections (id) on delete cascade,
  at             timestamptz not null default now(),
  primary key (user_id, connection_id)
);
alter table public.chat_typing enable row level security;

create or replace function public.send_typing(p_conn uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  c connections;
begin
  if me is null then return jsonb_build_object('ok', false, 'state', 'signed_out'); end if;
  if not is_member(me) then return jsonb_build_object('ok', false, 'state', 'not_member'); end if;
  c := my_thread(p_conn);
  if c.id is null or is_blocked(c.from_id, c.to_id) then return jsonb_build_object('ok', false, 'state', 'not_found'); end if;

  insert into chat_typing (user_id, connection_id, at) values (me, c.id, now())
  on conflict (user_id, connection_id) do update set at = excluded.at
   where chat_typing.at <= now() - interval '2 seconds';
  if not found then return jsonb_build_object('ok', false, 'state', 'slow_down'); end if;

  -- at: the server's time, so the client can drop an event that arrives late or after the message that ended it
  perform notify_user(case when c.from_id = me then c.to_id else c.from_id end, 'typing',
    jsonb_build_object('connection_id', c.id, 'from', me, 'ttl', 6, 'at', now()));
  return jsonb_build_object('ok', true, 'state', 'sent');
end $$;

-- ---------------------------------------------------------------------------
-- grants
-- ---------------------------------------------------------------------------

revoke execute on function public.readable_thread(uuid) from anon, authenticated, public;

revoke execute on function
  public.ack_messages(uuid[], text), public.chat_inbox(), public.thread_messages(uuid, timestamptz, int),
  public.send_typing(uuid), public.message_receipts(uuid, uuid[])
from anon, authenticated, public;

grant execute on function
  public.ack_messages(uuid[], text), public.chat_inbox(), public.thread_messages(uuid, timestamptz, int),
  public.send_typing(uuid), public.message_receipts(uuid, uuid[])
to authenticated;

-- closed tables: only the security-definer functions above read or write them (hosted projects add no default
-- grants either way)
revoke all on public.chat_typing, public.messages from anon, authenticated, public;
