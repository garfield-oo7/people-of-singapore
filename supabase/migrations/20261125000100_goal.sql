-- People of Singapore — the GOAL from signup goes live with the profile (parity plan U3).
-- Signup has an optional "what are you looking for?" step, like the live cities. The answer travels in the
-- profile snapshot as note_text + note_emoji (the columns the goal has used since 20261007000000_status.sql):
-- the application keeps the snapshot as sent, and approve_application / redeem_invite now copy the goal onto
-- the profile with the rest of it. A goal from signup has no end date (note_expires_at null).
-- The snapshot is untrusted JSON (the apply route takes it without a sign-in), so both functions trim it,
-- cut it to 100 characters, drop it when blank and drop an emoji longer than the column allows: a bad goal
-- never blocks an ACCEPT or an invite. With no goal in the snapshot an existing profile keeps its own. "Blank" is
-- any whitespace the clients' String.trim() drops (tabs, newlines, no-break and ideographic spaces), and a goal
-- that is not a JSON string is no goal.
-- ACCEPT never touches the goal of a profile that is already approved: someone who applied, then joined by invite
-- while the application waited, and then set (or cleared) a goal keeps that goal and its end date when the older
-- application is accepted later.
-- Both functions are otherwise unchanged from 20261006181812_payments_review.sql and 20261003193100_access.sql;
-- create or replace keeps their grants.
--
-- Safe to re-run.

create or replace function public.approve_application(p_id uuid, p_note text default null) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  a public.applications;
  p jsonb;
  -- the whitespace String.trim() removes
  ws constant text := E' \t\n\r\f\u000b\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff';
  g_text text;
  g_emoji text;
begin
  if not public.is_admin() then
    return jsonb_build_object('ok', false, 'state', 'not_admin');
  end if;

  select * into a from public.applications where id = p_id for update;
  if a.id is null then
    return jsonb_build_object('ok', false, 'state', 'missing');
  end if;
  if a.status not in ('paid', 'under_review') then
    return jsonb_build_object('ok', false, 'state', 'not_reviewable', 'status', a.status);
  end if;

  p := a.profile;
  g_text := case when jsonb_typeof(p -> 'note_text') = 'string' then p ->> 'note_text' end;
  g_text := nullif(btrim(left(btrim(coalesce(g_text, ''), ws), 100), ws), '');
  g_emoji := case when jsonb_typeof(p -> 'note_emoji') = 'string' then p ->> 'note_emoji' end;
  g_emoji := nullif(btrim(coalesce(g_emoji, ''), ws), '');
  if g_text is null or char_length(g_emoji) > 16 then
    g_emoji := null;
  end if;

  insert into public.profiles as pr (
    id, name, role, company, location, building, previously, open_to_work, skills,
    portfolio, linkedin, x, character, spot, status, note_text, note_emoji
  ) values (
    a.user_id,
    p ->> 'name',
    p ->> 'role',
    nullif(p ->> 'company', ''),
    coalesce(nullif(p ->> 'location', ''), 'Raffles Place'),
    nullif(p ->> 'building', ''),
    nullif(p ->> 'previously', ''),
    coalesce((p ->> 'open_to_work')::boolean, false),
    coalesce(array(select jsonb_array_elements_text(p -> 'skills')), '{}'),
    nullif(p ->> 'portfolio', ''),
    nullif(p ->> 'linkedin', ''),
    nullif(p ->> 'x', ''),
    coalesce(nullif(p ->> 'character', ''), 'designer'),
    coalesce(nullif(p ->> 'spot', ''), 'junction'),
    'approved',
    g_text,
    g_emoji
  )
  on conflict (id) do update set
    name = excluded.name, role = excluded.role, company = excluded.company,
    location = excluded.location, building = excluded.building, previously = excluded.previously,
    open_to_work = excluded.open_to_work, skills = excluded.skills, portfolio = excluded.portfolio,
    linkedin = excluded.linkedin, x = excluded.x, character = excluded.character, spot = excluded.spot,
    status = 'approved',
    -- an approved member's goal is theirs (they may have joined by invite and set one since applying)
    note_text = case when pr.status = 'approved' or excluded.note_text is null then pr.note_text else excluded.note_text end,
    note_emoji = case when pr.status = 'approved' or excluded.note_text is null then pr.note_emoji else excluded.note_emoji end,
    note_expires_at = case when pr.status = 'approved' or excluded.note_text is null then pr.note_expires_at end;

  if not exists (select 1 from public.invites where owner = a.user_id) then
    perform public.issue_invites(a.user_id, public.setting_int('invites_per_member', 2));
  end if;

  update public.applications
    set status = 'approved', reviewer = auth.uid(), reason = nullif(trim(p_note), ''), decided_at = now()
    where id = a.id;

  return jsonb_build_object('ok', true);
end $$;

create or replace function public.redeem_invite(p_code text, p_profile jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  r public.invites;
  st text;
  -- the whitespace String.trim() removes
  ws constant text := E' \t\n\r\f\u000b\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff';
  g_text text;
  g_emoji text;
begin
  if uid is null then
    return jsonb_build_object('ok', false, 'state', 'signed_out');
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
