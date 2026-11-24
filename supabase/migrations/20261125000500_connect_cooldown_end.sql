-- People of Singapore — the 2-day wait after a request ends without a match counts from when it ended, not from
-- when it was sent (security audit 2026-11-24, g13; docs/security/2026-11-24-fixes-plan.md B3). Before, a request
-- declined or expired more than 2 days after it was sent imposed no wait at all.
--
-- A request ends at decided_at (declined, withdrawn) or at created_at + connect_expiry_days (expired). The expiry
-- is stamped lazily (expire_connections sets decided_at when it first notices), so an expired request's end is the
-- earlier of the two.
--
-- Also (security audit lead, owner 2026-11-24): a sender's concurrent sends are serialised by an advisory lock, so
-- parallel requests cannot all pass the daily-limit count before any of them is inserted.
--
-- Otherwise unchanged from 20261124000100_connect_cooldown_2_days.sql; create or replace keeps its grants.
-- Safe to re-run.

create or replace function public.send_connect_v2(p_to uuid, p_intent text, p_note text default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  me uuid := auth.uid();
  r connections;
  v_note text := left(nullif(btrim(coalesce(p_note, '')), ''), 200);
begin
  if me is null then return jsonb_build_object('ok', false, 'state', 'signed_out'); end if;
  if not is_member(me) then return jsonb_build_object('ok', false, 'state', 'not_member'); end if;
  if p_to = me then return jsonb_build_object('ok', false, 'state', 'self'); end if;
  if not is_member(p_to) or is_blocked(me, p_to) then return jsonb_build_object('ok', false, 'state', 'not_found'); end if;
  if p_intent not in ('coffee', 'work', 'ideas', 'build', 'hangout') then
    return jsonb_build_object('ok', false, 'state', 'invalid');
  end if;

  -- one send at a time per sender, until this transaction ends
  perform pg_advisory_xact_lock(hashtext('send_connect_v2:' || me::text));

  perform expire_connections(me, p_to);

  select * into r from connections
   where status in ('pending', 'accepted')
     and ((from_id = me and to_id = p_to) or (from_id = p_to and to_id = me))
   limit 1;

  if found and r.status = 'accepted' then
    return jsonb_build_object('ok', false, 'state', 'connected', 'id', r.id);
  end if;
  if found and r.from_id = me then
    return jsonb_build_object('ok', false, 'state', 'already_sent', 'id', r.id);
  end if;
  if found then
    -- they already asked you: that's a match (your note isn't needed any more)
    update connections set status = 'accepted', decided_at = now(), to_seen_at = coalesce(to_seen_at, now())
     where id = r.id;
    return jsonb_build_object('ok', true, 'state', 'matched', 'id', r.id, 'intent', r.intent, 'other', p_to);
  end if;

  if exists (
    select 1 from connections
     where from_id = me and to_id = p_to
       and status in ('declined', 'expired', 'withdrawn')
       and least(coalesce(decided_at, created_at + make_interval(days => connect_setting('connect_expiry_days', 14))),
                 created_at + make_interval(days => connect_setting('connect_expiry_days', 14)))
           > now() - make_interval(days => connect_setting('connect_cooldown_days', 2))
  ) then
    return jsonb_build_object('ok', false, 'state', 'cooldown');
  end if;

  if (select count(*) from connections where from_id = me and created_at > now() - interval '1 day')
     >= connect_setting('connect_daily_limit', 10) then
    return jsonb_build_object('ok', false, 'state', 'limit');
  end if;

  insert into connections (from_id, to_id, intent, note) values (me, p_to, p_intent, v_note) returning * into r;
  return jsonb_build_object('ok', true, 'state', 'sent', 'id', r.id, 'intent', r.intent, 'other', p_to, 'note', r.note);
end $$;
