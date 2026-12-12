-- An unguessable revision identifies an approval + block snapshot. It grants
-- no access to profile data. Rotating it in the same transaction as a block
-- or status change invalidates all earlier snapshots on every device.
create table public.nearby_revisions (
  member_id uuid primary key references public.profiles(id) on delete cascade,
  revision uuid unique not null default gen_random_uuid()
);
alter table public.nearby_revisions enable row level security;
revoke all on public.nearby_revisions from public, anon, authenticated;

create function public.rotate_nearby_revision() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'profiles' then
    insert into public.nearby_revisions(member_id) values (new.id)
    on conflict (member_id) do update set revision = gen_random_uuid();
  else
    update public.nearby_revisions set revision = gen_random_uuid() where member_id = new.blocker_id;
  end if;
  return new;
end $$;
revoke all on function public.rotate_nearby_revision() from public, anon, authenticated;
create trigger nearby_status after insert or update of status on public.profiles
  for each row execute function public.rotate_nearby_revision();
create trigger nearby_block after insert or update on public.blocks
  for each row execute function public.rotate_nearby_revision();
insert into public.nearby_revisions(member_id) select id from public.profiles on conflict do nothing;

-- Return only the caller's own exclusions. The room applies them both ways.
create function public.nearby_access() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'uid', auth.uid(), 'revision', revision,
    'blocked', coalesce((select jsonb_agg(blocked_id) from public.blocks where blocker_id = auth.uid()), '[]'::jsonb)
  ) from public.nearby_revisions where member_id = auth.uid() and public.is_member(auth.uid())
$$;
revoke all on function public.nearby_access() from public, anon;
grant execute on function public.nearby_access() to authenticated;

-- The room holds no login tokens between requests. A publishable key can
-- check only known random revisions, never query by user id or list members.
create function public.nearby_current(p_revisions uuid[]) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(revision), '[]'::jsonb) from public.nearby_revisions
  where cardinality(p_revisions) <= 160 and revision = any(p_revisions)
$$;
revoke all on function public.nearby_current(uuid[]) from public;
grant execute on function public.nearby_current(uuid[]) to anon, authenticated;
