// The goal (note_* columns): the one chosen in signup reaches the live profile on both ways in, everyone who can
// see the profile sees it (and a new one), an unrelated profile edit keeps it, and a bad goal never blocks a join.

import { randomUUID } from 'node:crypto';

const profile = (name, goal) => ({
  name,
  role: 'Product Designer',
  company: 'Studio',
  location: 'Raffles Place',
  building: null,
  previously: null,
  open_to_work: false,
  skills: ['Figma'],
  portfolio: null,
  linkedin: null,
  x: null,
  character: 'designer',
  spot: 'junction',
  ...goal,
});
const answers = { why: 'I build things for the people who work around Raffles Place.', whatsapp: '' };

export default async function goal(t) {
  const admin = await t.user({ name: 'Ada Admin' });
  await t.sql(`insert into public.admins (user_id) values ($1)`, [admin.id]);
  const ben = await t.user({ name: 'Ben Member' });
  const goalOf = async (who, id) =>
    (await t.as(who, `select note_text, note_emoji, note_expires_at from public.profiles where id = $1`, [id]))[0] ?? null;

  // apply (free, no sign-in): the route's service-role RPC stores the snapshot, an admin accepts it
  const applyAndApprove = async (snapshot) => {
    const id = randomUUID();
    const email = `${id.slice(0, 8)}@apply.test`;
    await t.sql(`insert into auth.users (id, email) values ($1, $2)`, [id, email]);
    const sent = await t.rpc('service_role', 'submit_application_for', email, JSON.stringify(answers), JSON.stringify(snapshot));
    t.eq(sent.status, 'under_review', `${snapshot.name}: the application goes to review`);
    t.eq((await t.rpc(admin, 'approve_application', sent.id, null)).ok, true, `${snapshot.name}: an admin accepts it`);
    return id;
  };

  const ana = await applyAndApprove(profile('Ana Applies', { note_text: 'Looking for a co-founder', note_emoji: '🤝' }));
  t.eq(
    await goalOf('postgres', ana),
    { note_text: 'Looking for a co-founder', note_emoji: '🤝', note_expires_at: null },
    'apply -> approval: the signup goal is on the live profile, with no end date',
  );
  const [stored] = await t.sql(`select profile ->> 'note_text' as g from public.applications where user_id = $1`, [ana]);
  t.eq(stored?.g, 'Looking for a co-founder', 'the application keeps the goal in its snapshot');

  // signed-in apply (the paid path): the same snapshot through submit_application
  const sam = await t.user({ status: null });
  const mine = await t.rpc(sam, 'submit_application', JSON.stringify(answers), JSON.stringify(profile('Sam Signed', { note_text: 'Anyone up for kopi?', note_emoji: '☕' })));
  t.eq(mine.status, 'submitted', 'a signed-in applicant submits');
  await t.sql(`update public.applications set status = 'under_review' where id = $1`, [mine.id]);
  await t.rpc(admin, 'approve_application', mine.id, null);
  t.eq((await goalOf('postgres', sam.id))?.note_text, 'Anyone up for kopi?', 'signed-in apply -> approval keeps the goal');

  // invite: redeem_invite publishes the profile with its goal in one step
  const [{ code }] = await t.sql(`select public.issue_invites($1, 1) as code`, [ben.id]);
  const ivy = await t.user({ status: null });
  const redeemed = await t.rpc(ivy, 'redeem_invite', code, JSON.stringify(profile('Ivy Invited', { note_text: 'Hiring — ask me about it', note_emoji: '💼' })));
  t.eq(redeemed.ok, true, 'an invite is redeemed');
  t.eq(
    await goalOf('postgres', ivy.id),
    { note_text: 'Hiring — ask me about it', note_emoji: '💼', note_expires_at: null },
    'invite: the signup goal is on the live profile',
  );

  // no goal in signup: nothing is made up
  const nia = await applyAndApprove(profile('Nia NoGoal', {}));
  t.eq((await goalOf('postgres', nia))?.note_text, null, 'skipping the goal step leaves no goal');

  // a bad goal never blocks a join: cut to 100 characters, an oversize emoji dropped, blank = none
  const long = await applyAndApprove(profile('Lou Long', { note_text: `  ${'x'.repeat(300)}  `, note_emoji: '🤝'.repeat(20) }));
  const lg = await goalOf('postgres', long);
  t.eq([lg?.note_text?.length, lg?.note_emoji], [100, null], 'an oversize goal is cut, an oversize emoji dropped, and the join goes through');
  const blank = await applyAndApprove(profile('Bea Blank', { note_text: '   ', note_emoji: '🤝' }));
  t.eq(await goalOf('postgres', blank), { note_text: null, note_emoji: null, note_expires_at: null }, 'a blank goal is no goal');

  // re-joining without a goal keeps the one you have; with one, it replaces it and clears its end date
  await t.as(ivy, `update public.profiles set note_text = 'Mine', note_emoji = '🧪', note_expires_at = now() + interval '1 hour' where id = $1`, [ivy.id]);
  const [{ code: again }] = await t.sql(`select public.issue_invites($1, 1) as code`, [ben.id]);
  await t.rpc(ivy, 'redeem_invite', again, JSON.stringify(profile('Ivy Invited', {})));
  t.eq((await goalOf('postgres', ivy.id))?.note_text, 'Mine', 'a join with no goal keeps the existing one');
  const [{ code: third }] = await t.sql(`select public.issue_invites($1, 1) as code`, [ben.id]);
  await t.rpc(ivy, 'redeem_invite', third, JSON.stringify(profile('Ivy Invited', { note_text: 'New goal', note_emoji: '' })));
  t.eq(
    await goalOf('postgres', ivy.id),
    { note_text: 'New goal', note_emoji: null, note_expires_at: null },
    'a join with a goal replaces the old one and its end date',
  );

  // everyone who can see the profile sees the goal, and a newly published one
  t.eq((await goalOf('anon', ana))?.note_text, 'Looking for a co-founder', 'a guest reads the goal');
  t.eq((await goalOf(ben, ana))?.note_text, 'Looking for a co-founder', 'another member reads the goal');
  const anaUser = { id: ana, email: 'ana@apply.test' };
  await t.as(anaUser, `update public.profiles set note_text = 'Looking for early users', note_emoji = '🧪' where id = $1`, [ana]);
  t.eq((await goalOf(ben, ana))?.note_text, 'Looking for early users', 'a second member reads a newly published goal');
  t.eq((await goalOf('anon', ana))?.note_emoji, '🧪', 'a guest reads the new emoji');

  // the profile editor writes these columns; none of them touches the goal
  await t.as(
    anaUser,
    `update public.profiles set name = 'Ana Applies', role = 'Design Lead', company = null, location = 'Tanjong Pagar',
       building = 'A tool', previously = 'Bank', open_to_work = true, skills = '{figma}', portfolio = null,
       linkedin = null, x = null, character = 'designer', spot = 'junction' where id = $1`,
    [ana],
  );
  t.eq(
    [(await goalOf(ben, ana))?.note_text, (await goalOf(ben, ana))?.note_emoji],
    ['Looking for early users', '🧪'],
    'editing unrelated profile fields keeps the goal',
  );
  t.eq(
    await t.error(ben, `update public.profiles set note_text = 'Hijacked' where id = $1`, [ana]),
    null,
    "an update on someone else's goal runs",
  );
  t.eq((await goalOf('postgres', ana))?.note_text, 'Looking for early users', "but changes nothing on someone else's profile");

  // a pending member's goal is theirs alone until they are approved
  const pen = await t.user({ status: 'pending', name: 'Pen Pending' });
  await t.as(pen, `update public.profiles set note_text = 'Pending goal' where id = $1`, [pen.id]);
  t.eq((await goalOf(pen, pen.id))?.note_text, 'Pending goal', 'a pending member sees their own goal');
  t.eq(await goalOf('anon', pen.id), null, "a guest does not see a pending member's goal");
  t.eq(await goalOf(ben, pen.id), null, "another member does not see a pending member's goal");

  // upgrade leg: a goal set before this migration is still there
  const [seeded] = await t.sql(`select note_text from public.profiles where id = '00000000-0000-4000-8000-00000000000a'`);
  if (seeded) t.eq(seeded.note_text, 'Coffee after 6?', 'an existing goal survives the migration');
}
