-- Report whether the match was removed. An empty chat has no message rows to delete.
create or replace function public.remove_connect(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  update connections set status = 'removed', decided_at = now()
   where id = p_id and auth.uid() in (from_id, to_id) and status = 'accepted';
  if not found then return jsonb_build_object('ok', false); end if;
  delete from messages where connection_id = p_id;
  return jsonb_build_object('ok', true);
end $$;
