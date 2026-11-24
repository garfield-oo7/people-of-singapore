-- People of Singapore — a member hidden by moderation stays hidden, and has no member powers, until an admin
-- says otherwise (security audit 2026-11-24: g05, g06, g07, g08, g14; docs/security/2026-11-24-fixes-plan.md B1).
--
-- Hiding (admin_resolve_report with p_hide) sets profiles.status = 'hidden'. Until now a hidden member could undo
-- it, or act as a member anyway:
--   g05  delete their own profile row (erasing the blocks others placed on them and the report's link to them),
--        then insert a fresh 'pending' one
--   g06  redeem anyone else's invite code, which upserted their profile back to 'approved'
--   g08  keep sharing, renewing and vouching with their own codes, and the gate showed their name
--   g14  accept or decline connect requests that were waiting for them
--   g07  file reports, and anyone could file unlimited reports
-- Each function below is the latest earlier version with only the guard added (and pg_temp last on the
-- search_path); create or replace keeps the grants.
--
-- Safe to re-run.

-- ---------------------------------------------------------------------------
-- g05: nobody deletes a profile through the API. Deleting an account stays an admin action (the auth user,
-- which cascades). No client code deleted profiles.
-- ---------------------------------------------------------------------------

drop policy if exists "delete own profile" on public.profiles;
revoke delete on public.profiles from anon, authenticated;

-- ---------------------------------------------------------------------------
-- g08: a code whose owner is not an approved member is invalid (founder codes have no owner). Reversible: if an
-- admin un-hides the member, their codes work again. Was 20261008102020_invites.sql.
-- ---------------------------------------------------------------------------

create or replace function public.invite_state(r public.invites) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select case
    when r.code is null then 'invalid'
    when r.state = 'revoked' then 'invalid'
    when r.state = 'used' then 'used'
    when r.state = 'expired' then 'expired'
    when r.state = 'sent' and r.sent_at < now() - make_interval(days => public.setting_int('invite_sent_expiry_days', 30)) then 'expired'
    when r.owner is not null and not public.is_member(r.owner) then 'invalid'
    when r.owner is not null and r.owner = auth.uid() then 'own'
    else 'ok'
  end
$$;

-- The gate names only an approved inviter. Was 20261017090000_check_invite_name.sql.
create or replace function public.check_invite(p_code text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  r public.invites;
  st text;
  who public.profiles;
begin
  select * into r from public.invites where code = upper(trim(p_code));
  st := public.invite_state(r);
  if st <> 'ok' then
    return jsonb_build_object('state', st);
  end if;
  select * into who from public.profiles where id = r.owner and status = 'approved';
  return jsonb_build_object(
    'state', 'ok',
    'inviter_name', coalesce(who.name, 'The founders'),
    'inviter_role', coalesce(who.role, 'People of Singapore')
  );
end $$;

-- Only a member turns a code into a link. Was 20261008102020_invites.sql.
create or replace function public.create_invite_link(p_code text, p_note text) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  uid uuid := auth.uid();
  r public.invites;
begin
  if uid is null then
    return jsonb_build_object('ok', false, 'state', 'signed_out');
  end if;
  if not public.is_member(uid) then
    return jsonb_build_object('ok', false, 'state', 'not_member');
  end if;
  select * into r from public.invites where code = upper(trim(p_code)) and owner = uid for update;
  if r.code is null then
    return jsonb_build_object('ok', false, 'state', 'invalid');
  end if;
  if r.state <> 'available' then
    return jsonb_build_object('ok', false, 'state', r.state);
  end if;
  update public.invites
    set state = 'sent', sent_at = now(), note = left(nullif(trim(coalesce(p_note, '')), ''), 40)
    where code = r.code
    returning * into r;
  return jsonb_build_object('ok', true, 'code', r.code, 'sent_at', r.sent_at);
end $$;

-- Only a member's unused links come back as fresh codes; anyone still sees their own list.
-- Was 20261008102020_invites.sql.
create or replace function public.my_invites() returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  uid uuid := auth.uid();
  exp_days int := public.setting_int('invite_sent_expiry_days', 30);
  old record;
  fresh text;
begin
  if uid is null then
    return '[]'::jsonb;
  end if;

  -- a link unused for exp_days is dead; its slot comes back as a fresh code
  if public.is_member(uid) then
    for old in
      select code, note from public.invites
      where owner = uid and state = 'sent' and sent_at < now() - make_interval(days => exp_days)
      for update
    loop
      update public.invites set state = 'expired' where code = old.code;
      fresh := public.gen_invite_code();
      insert into public.invites (code, owner, renewed_from) values (fresh, uid, coalesce(old.note, ''));
    end loop;
  end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'code', i.code,
      'state', i.state,
      'note', i.note,
      'sent_at', i.sent_at,
      'expires_at', case when i.sent_at is null then null else i.sent_at + make_interval(days => exp_days) end,
      'renewed_from', i.renewed_from,
      'joined', case when i.state = 'used' then jsonb_build_object(
        'name', coalesce(p.name, 'A new member'),
        'role', p.role,
        'at', i.used_at
      ) end
    ) order by i.created_at, i.code)
    from public.invites i
    left join public.profiles p on p.id = i.used_by and p.status = 'approved'
    where i.owner = uid and i.state in ('available', 'sent', 'used')
  ), '[]'::jsonb);
end $$;

-- ---------------------------------------------------------------------------
-- g06: an invite approves a waiting or turned-down person, never a hidden one. The caller's own profile row is
-- locked first, so an admin's hide and a redeem cannot interleave. The body is
-- 20261125000100_goal.sql's (parity U3: the goal travels with the profile) with only the hidden guard added, so
-- this file keeps U3's goal whichever branch merges first.
-- ---------------------------------------------------------------------------

create or replace function public.redeem_invite(p_code text, p_profile jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  uid uuid := auth.uid();
  r public.invites;
  st text;
  mine text;
  -- the whitespace String.trim() removes
  ws constant text := E' \t\n\r\f\u000b\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff';
  g_text text;
  g_emoji text;
begin
  if uid is null then
    return jsonb_build_object('ok', false, 'state', 'signed_out');
  end if;

  select status into mine from public.profiles where id = uid for update;
  if mine = 'hidden' then
    return jsonb_build_object('ok', false, 'state', 'hidden');
  end if;

  select * into r from public.invites where code = upper(trim(p_code)) for update;
  st := public.invite_state(r);
  if st <> 'ok' then
    return jsonb_build_object('ok', false, 'state', st);
  end if;

  g_text := case when jsonb_typeof(p_profile -> 'note_text') = 'string' then p_profile ->> 'note_text' end;
  g_text := nullif(btrim(left(btrim(coalesce(g_text, ''), ws), 100), ws), '');
  g_emoji := case when jsonb_typeof(p_profile -> 'note_emoji') = 'string' then p_profile ->> 'note_emoji' end;
  g_emoji := nullif(btrim(coalesce(g_emoji, ''), ws), '');
  if g_text is null or char_length(g_emoji) > 16 then
    g_emoji := null;
  end if;

  insert into public.profiles as p (
    id, name, role, company, location, building, previously, open_to_work, skills,
    portfolio, linkedin, x, character, spot, status, invited_by, note_text, note_emoji
  ) values (
    uid,
    p_profile ->> 'name',
    p_profile ->> 'role',
    nullif(p_profile ->> 'company', ''),
    coalesce(nullif(p_profile ->> 'location', ''), 'Raffles Place'),
    nullif(p_profile ->> 'building', ''),
    nullif(p_profile ->> 'previously', ''),
    coalesce((p_profile ->> 'open_to_work')::boolean, false),
    coalesce(array(select jsonb_array_elements_text(p_profile -> 'skills')), '{}'),
    nullif(p_profile ->> 'portfolio', ''),
    nullif(p_profile ->> 'linkedin', ''),
    nullif(p_profile ->> 'x', ''),
    coalesce(nullif(p_profile ->> 'character', ''), 'designer'),
    coalesce(nullif(p_profile ->> 'spot', ''), 'junction'),
    'approved',
    r.owner,
    g_text,
    g_emoji
  )
  on conflict (id) do update set
    name = excluded.name, role = excluded.role, company = excluded.company,
    location = excluded.location, building = excluded.building, previously = excluded.previously,
    open_to_work = excluded.open_to_work, skills = excluded.skills, portfolio = excluded.portfolio,
    linkedin = excluded.linkedin, x = excluded.x, character = excluded.character, spot = excluded.spot,
    -- an invite approves an application that was waiting (or turned down) too
    status = 'approved', invited_by = excluded.invited_by,
    note_text = case when excluded.note_text is null then p.note_text else excluded.note_text end,
    note_emoji = case when excluded.note_text is null then p.note_emoji else excluded.note_emoji end,
    note_expires_at = case when excluded.note_text is null then p.note_expires_at end;

  update public.invites set state = 'used', used_by = uid, used_at = now() where code = r.code;

  if not exists (select 1 from public.invites where owner = uid) then
    perform public.issue_invites(uid, public.setting_int('invites_per_member', 2));
  end if;

  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------------------
-- g14: only a member answers a request; the answer applies only to a request still pending (two answers at
-- once cannot both land). Was 20261011080848_chat_phase_a.sql.
-- ---------------------------------------------------------------------------

create or replace function public.respond_connect_v2(p_id uuid, p_accept boolean) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  me uuid := auth.uid();
  r connections;
begin
  if me is null then return jsonb_build_object('ok', false, 'state', 'signed_out'); end if;
  if not is_member(me) then return jsonb_build_object('ok', false, 'state', 'not_member'); end if;
  select * into r from connections where id = p_id and to_id = me;
  if not found then return jsonb_build_object('ok', false, 'state', 'not_found'); end if;
  perform expire_connections(r.from_id, r.to_id);
  select * into r from connections where id = p_id;
  if r.status <> 'pending' then return jsonb_build_object('ok', false, 'state', r.status); end if;
  if p_accept and (not is_member(r.from_id) or is_blocked(me, r.from_id)) then
    return jsonb_build_object('ok', false, 'state', 'not_found');
  end if;

  update connections
     set status = case when p_accept then 'accepted' else 'declined' end,
         decided_at = now(),
         to_seen_at = coalesce(to_seen_at, now())
   where id = p_id and status = 'pending';
  if not found then
    return jsonb_build_object('ok', false, 'state', (select status from connections where id = p_id));
  end if;
  return jsonb_build_object('ok', true, 'state', case when p_accept then 'matched' else 'declined' end,
                            'id', p_id, 'intent', r.intent, 'other', r.from_id);
end $$;

-- ---------------------------------------------------------------------------
-- g07: only a member reports; one open report per reporter about a person (a repeat still blocks and answers
-- ok, but adds no row); at most report_daily_limit (default 10) new reports a day per reporter.
-- Was 20261011080848_chat_phase_a.sql.
-- ---------------------------------------------------------------------------

create or replace function public.report_member(p_conn uuid, p_reason text default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  me uuid := auth.uid();
  c connections;
  v_other uuid;
begin
  if not is_member(me) then return jsonb_build_object('ok', false, 'state', 'not_member'); end if;
  -- one report at a time per reporter, so two at once cannot both pass the duplicate and daily checks
  perform pg_advisory_xact_lock(hashtext('report_member:' || me::text));
  select * into c from connections where id = p_conn and me in (from_id, to_id);
  if not found then return jsonb_build_object('ok', false, 'state', 'not_found'); end if;
  v_other := case when c.from_id = me then c.to_id else c.from_id end;
  if exists (select 1 from reports where reporter_id = me and reported_id = v_other and status = 'open') then
    perform block_member(v_other);
    return jsonb_build_object('ok', true);
  end if;
  if (select count(*) from reports where reporter_id = me and created_at > now() - interval '1 day')
     >= connect_setting('report_daily_limit', 10) then
    return jsonb_build_object('ok', false, 'state', 'limit');
  end if;
  insert into reports (reporter_id, reported_id, reason, snapshot) values (
    me, v_other, left(nullif(btrim(coalesce(p_reason, '')), ''), 500),
    jsonb_build_object(
      'connection', jsonb_build_object('id', c.id, 'from_id', c.from_id, 'to_id', c.to_id, 'intent', c.intent,
                                       'note', c.note, 'status', c.status, 'created_at', c.created_at),
      'reported', (select jsonb_build_object('id', p.id, 'name', p.name, 'role', p.role) from profiles p where p.id = v_other),
      'messages', (select coalesce(jsonb_agg(jsonb_build_object('from', x.sender_id, 'body', x.body, 'at', x.created_at) order by x.created_at), '[]'::jsonb)
                     from (select * from messages where connection_id = c.id order by created_at desc limit 20) x)));
  perform block_member(v_other);
  return jsonb_build_object('ok', true);
end $$;
