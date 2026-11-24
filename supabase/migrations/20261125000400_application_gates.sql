-- People of Singapore — what goes into the review queue, and what ACCEPT may publish (security audit 2026-11-24:
-- g01, g02, g03, g19; docs/security/2026-11-24-fixes-plan.md B2).
--
--   g01  an application's profile had no type check, so a number for a name (or a string for skills) reached the
--        review page and crashed it. submit_application now refuses a profile the page cannot render.
--   g19  a member hidden by moderation could apply again, and ACCEPT made them approved. Now a hidden member
--        cannot apply, and ACCEPT refuses a hidden applicant ('applicant_hidden').
--   g02  /api/apply/submit told anyone whether an email belonged to a member, an account or an applicant.
--   g12  an application finished on sign-in names the email it was checked for ('for' in the answers); if the
--        browser has since switched to another account, it is refused ('other_account').
--   g03  it also let anyone apply in someone else's name, and ACCEPT published that as their profile.
--        Applying now needs the emailed sign-in code first (owner, 2026-11-24), so the route is gone and its
--        function is closed to the server as well. ACCEPT waits until the applicant's email is confirmed
--        and the application was filed after that ('email_unconfirmed'), which also covers applications already
--        queued without one: the confirmed owner replaces an application filed for their email before they ever
--        confirmed it, and only then can it be accepted. ACCEPT also refuses a snapshot that doesn't fit a profile
--        ('invalid_profile'), and for someone who joined by invite while it waited it closes the application and
--        leaves their live profile alone.
-- The review page reads hidden / unconfirmed through admin_applicant_state (admins only).
--
-- approve_application is 20261125000100_goal.sql's (parity U3: the goal travels with the profile) with only the
-- two gates added; submit_application is 20261013170000_application_one_question.sql's. create or replace keeps
-- their grants. Safe to re-run.

-- ---------------------------------------------------------------------------
-- g01: the profile shape the review page renders and ACCEPT copies onto profiles
-- ---------------------------------------------------------------------------

create or replace function public.application_profile_valid(p jsonb) returns boolean
language sql immutable set search_path = public, pg_temp as $$
  -- coalesce: a missing name or role makes the comparisons NULL, and NULL must read as invalid
  select coalesce(case when jsonb_typeof(p) is distinct from 'object' then false else
    jsonb_typeof(p -> 'name') = 'string' and char_length(p ->> 'name') >= 2
    and jsonb_typeof(p -> 'role') = 'string' and char_length(p ->> 'role') >= 2
    and not exists (
      select 1 from jsonb_each(p) e
       where (e.key in ('company', 'location', 'building', 'previously', 'portfolio', 'linkedin', 'x', 'character', 'spot')
              and jsonb_typeof(e.value) not in ('string', 'null'))
          or (e.key = 'open_to_work' and jsonb_typeof(e.value) not in ('boolean', 'null'))
          -- case, not or: only case guarantees the scalar test runs before jsonb_array_elements could raise
          or (e.key = 'skills' and case when jsonb_typeof(e.value) <> 'array' then true
              else exists (select 1 from jsonb_array_elements(e.value) s where jsonb_typeof(s) <> 'string') end))
  end, false)
$$;

-- ---------------------------------------------------------------------------
-- Applying, signed in (the emailed code confirmed the email)
-- ---------------------------------------------------------------------------

create or replace function public.submit_application(p_answers jsonb, p_profile jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  uid uuid := auth.uid();
  mail text := auth.jwt() ->> 'email';
  cur public.applications;
  confirmed timestamptz;
  new_id uuid;
  wa text := nullif(trim(coalesce(p_answers ->> 'whatsapp', '')), '');
begin
  if uid is null or mail is null then
    return jsonb_build_object('ok', false, 'state', 'signed_out');
  end if;

  -- g12: finished after a sign-in for this email; another tab may have switched the account since that check
  if p_answers ? 'for' and lower(p_answers ->> 'for') is distinct from lower(mail) then
    return jsonb_build_object('ok', false, 'state', 'other_account');
  end if;

  -- hidden by moderation: only an admin brings them back
  if exists (select 1 from public.profiles where id = uid and status = 'hidden') then
    return jsonb_build_object('ok', false, 'state', 'hidden');
  end if;

  -- already in the city: nothing to apply for
  if exists (select 1 from public.profiles where id = uid and status = 'approved') then
    return jsonb_build_object('ok', false, 'state', 'member');
  end if;

  if not public.application_profile_valid(p_profile) then
    return jsonb_build_object('ok', false, 'state', 'invalid');
  end if;

  select * into cur from public.applications
    where user_id = uid and status not in ('rejected', 'refunded')
    for update;

  if cur.id is not null and cur.status not in ('draft', 'submitted') then
    -- filed for this email before its owner ever confirmed it (someone else may have typed it): theirs to replace.
    -- The replacement is filed now, by the confirmed owner, which is what lets ACCEPT publish it.
    select email_confirmed_at into confirmed from auth.users where id = uid;
    if cur.status = 'under_review' and confirmed is not null and cur.created_at < confirmed then
      begin
        update public.applications set
          email = mail,
          why = trim(p_answers ->> 'why'),
          whatsapp = wa,
          profile = p_profile,
          created_at = now()
        where id = cur.id;
      exception when check_violation or not_null_violation then
        return jsonb_build_object('ok', false, 'state', 'invalid');
      end;
      return jsonb_build_object('ok', true, 'id', cur.id, 'status', cur.status);
    end if;
    -- paid: the reviewer is looking at exactly what was paid for
    return jsonb_build_object('ok', false, 'state', 'in_review', 'status', cur.status);
  end if;

  begin
    if cur.id is not null then
      update public.applications set
        email = mail,
        why = trim(p_answers ->> 'why'),
        whatsapp = wa,
        profile = p_profile,
        status = 'submitted',
        -- filed now, by the signed-in owner (an unsent row may predate their confirming the email)
        created_at = now()
      where id = cur.id;
      new_id := cur.id;
    else
      insert into public.applications (user_id, email, why, whatsapp, profile)
      values (
        uid, mail,
        trim(p_answers ->> 'why'),
        wa,
        p_profile
      )
      returning id into new_id;
    end if;
  exception when check_violation or not_null_violation then
    return jsonb_build_object('ok', false, 'state', 'invalid');
  end;

  return jsonb_build_object('ok', true, 'id', new_id, 'status', 'submitted');
end $$;

-- g02/g03: applying for an email without signing in is gone (the route is deleted); the function stays for a
-- rollback but nobody may call it.
revoke execute on function public.submit_application_for(text, jsonb, jsonb) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- ACCEPT
-- ---------------------------------------------------------------------------

create or replace function public.approve_application(p_id uuid, p_note text default null) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  a public.applications;
  p jsonb;
  st text;
  confirmed timestamptz;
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

  -- g19: a hide stands until an admin lifts it by hand (locked, so a hide cannot land in between)
  select status into st from public.profiles where id = a.user_id for update;
  if st = 'hidden' then
    return jsonb_build_object('ok', false, 'state', 'applicant_hidden');
  end if;

  -- g03: publish only what the mailbox's owner filed: after their email was confirmed (an application filed
  -- before then may be someone else's; signing in later doesn't change that, sending it again does)
  select email_confirmed_at into confirmed from auth.users where id = a.user_id;
  if confirmed is null or a.created_at < confirmed then
    return jsonb_build_object('ok', false, 'state', 'email_unconfirmed');
  end if;

  -- an older snapshot that doesn't fit what a profile needs (the review page shows it as text)
  if public.application_profile_valid(a.profile) is not true then
    return jsonb_build_object('ok', false, 'state', 'invalid_profile');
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
    note_expires_at = case when pr.status = 'approved' or excluded.note_text is null then pr.note_expires_at end
  -- joined by invite while the application waited: their live profile is theirs, ACCEPT only closes the application
  where pr.status <> 'approved';

  if not exists (select 1 from public.invites where owner = a.user_id) then
    perform public.issue_invites(a.user_id, public.setting_int('invites_per_member', 2));
  end if;

  update public.applications
    set status = 'approved', reviewer = auth.uid(), reason = nullif(trim(p_note), ''), decided_at = now()
    where id = a.id;

  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------------------
-- The review page: is each applicant hidden by moderation, and has their email been confirmed?
-- ---------------------------------------------------------------------------

create or replace function public.admin_applicant_state(p_ids uuid[])
returns table (user_id uuid, profile_status text, email_confirmed_at timestamptz)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not is_admin() then raise exception 'admins only'; end if;
  return query
    select u.id, pr.status, u.email_confirmed_at
      from auth.users u
      left join public.profiles pr on pr.id = u.id
     where u.id = any(p_ids);
end $$;

revoke execute on function public.admin_applicant_state(uuid[]) from public, anon;
grant execute on function public.admin_applicant_state(uuid[]) to authenticated;
