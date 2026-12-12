-- Declined requests remain pending in the sender’s view. Let that sender clear the entry
-- without advancing the cooldown start when the recipient already declined.
create or replace function public.withdraw_connect(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  update connections
     set status = 'withdrawn',
         decided_at = case when status = 'pending' then now() else decided_at end
   where id = p_id and from_id = auth.uid() and status in ('pending', 'declined');
  return jsonb_build_object('ok', found);
end $$;
