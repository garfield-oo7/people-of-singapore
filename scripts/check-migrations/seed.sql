-- Rows a live database already holds, written against the schema at the upgrade base. The upgrade leg
-- loads them after the base migrations and before the new ones, so a new migration must apply on top of
-- real data (a not-null column with no default, a tightened check, a unique index all fail here).
-- Keep it to columns that exist at the oldest base the gate is run from.

insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-4000-8000-00000000000a', 'ana@seed.test',   now() - interval '90 days'),
  ('00000000-0000-4000-8000-00000000000b', 'ben@seed.test',   now() - interval '80 days'),
  ('00000000-0000-4000-8000-00000000000c', 'chloe@seed.test', now() - interval '10 days'),
  ('00000000-0000-4000-8000-00000000000d', 'dev@seed.test',   now() - interval '120 days'),
  ('00000000-0000-4000-8000-00000000000e', 'eve@seed.test',   null);

insert into public.profiles (id, name, role, company, location, skills, character, spot, status, note_text, note_emoji,
                             note_expires_at, invited_by, created_at) values
  ('00000000-0000-4000-8000-00000000000a', 'Ana Seed', 'Designer', 'Studio', 'Raffles Place', '{figma}', 'designer',
   'junction', 'approved', 'Coffee after 6?', '☕', now() + interval '1 day', null, now() - interval '90 days'),
  ('00000000-0000-4000-8000-00000000000b', 'Ben Seed', 'Engineer', null, 'Tanjong Pagar', '{}', 'developer',
   'junction', 'approved', null, null, null, '00000000-0000-4000-8000-00000000000a', now() - interval '80 days'),
  ('00000000-0000-4000-8000-00000000000c', 'Chloe Seed', 'Founder', null, 'Raffles Place', '{}', 'designer',
   'junction', 'pending', null, null, null, null, now() - interval '10 days'),
  ('00000000-0000-4000-8000-00000000000d', 'Dev Seed', 'Product', 'Bank', 'Raffles Place', '{}', 'developer',
   'junction', 'hidden', null, null, null, null, now() - interval '120 days');

insert into public.admins (user_id) values ('00000000-0000-4000-8000-00000000000d');

insert into public.invites (code, owner, state, sent_at, used_by, used_at, note) values
  ('SGP-SEED01', '00000000-0000-4000-8000-00000000000a', 'used', now() - interval '81 days',
   '00000000-0000-4000-8000-00000000000b', now() - interval '80 days', 'Ben'),
  ('SGP-SEED02', '00000000-0000-4000-8000-00000000000a', 'available', null, null, null, null),
  ('SGP-SEED03', null, 'sent', now() - interval '3 days', null, null, 'founder code');

insert into public.applications (id, user_id, email, why, profile, status, whatsapp) values
  ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-00000000000c', 'chloe@seed.test',
   'I build things for the people who work around Raffles Place.', '{"name": "Chloe Seed", "role": "Founder"}',
   'submitted', '+6591234567');

insert into public.member_settings (user_id, emails) values ('00000000-0000-4000-8000-00000000000a', false);

insert into public.connections (id, from_id, to_id, intent, note, status, created_at, decided_at, last_message_at) values
  ('00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-00000000000a',
   '00000000-0000-4000-8000-00000000000b', 'coffee', 'Hi Ben', 'accepted', now() - interval '20 days',
   now() - interval '19 days', now() - interval '2 days'),
  ('00000000-0000-4000-8000-0000000000c2', '00000000-0000-4000-8000-00000000000b',
   '00000000-0000-4000-8000-00000000000d', 'work', null, 'declined', now() - interval '5 days',
   now() - interval '4 days', null);

insert into public.messages (connection_id, sender_id, body, created_at) values
  ('00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-00000000000a', 'Lunch at Lau Pa Sat?',
   now() - interval '3 days'),
  ('00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-00000000000b', 'Sure, Thursday.',
   now() - interval '2 days');

insert into public.reports (reporter_id, reported_id, snapshot, reason) values
  ('00000000-0000-4000-8000-00000000000b', '00000000-0000-4000-8000-00000000000d',
   '{"messages": []}', 'spam');
