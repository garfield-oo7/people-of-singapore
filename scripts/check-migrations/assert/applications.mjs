// Applying and ACCEPT: the profile has the shape the review page renders, a hidden member cannot come back
// through the queue, and ACCEPT publishes only what the mailbox's owner stands behind (security audit
// 2026-11-24: g01, g03, g19; docs/security/2026-11-24-fixes-plan.md B2).

export default async function applications(t) {
  const admin = await t.user({ name: 'Ada Admin' });
  await t.sql(`insert into public.admins (user_id) values ($1)`, [admin.id]);
  const why = { why: 'I build things for people in this city every day.' };
  const good = { name: 'Real Owner', role: 'Designer', location: 'Raffles Place', skills: ['react'] };
  const submit = (who, profile) => t.rpc(who, 'submit_application', JSON.stringify(why), JSON.stringify(profile));
  const status = async (id) => (await t.sql(`select status from public.profiles where id = $1`, [id]))[0]?.status;
  const queued = async (userId, profile) =>
    (
      await t.sql(
        `insert into public.applications (user_id, email, why, profile, status)
         select id, email, $2, $3, 'under_review' from auth.users where id = $1 returning id`,
        [userId, why.why, JSON.stringify(profile)],
      )
    )[0].id;

  // g01: a profile the review page cannot render is refused at the door
  {
    const ann = await t.user({ status: null });
    for (const [what, profile] of [
      ['no name', { role: 'Designer' }],
      ['no role', { name: 'Ann Applicant' }],
      ['a number for a name', { name: 123, role: 'Designer' }],
      ['a number for a location', { name: 'Ann Applicant', role: 'Designer', location: 5 }],
      ['a string for skills', { name: 'Ann Applicant', role: 'Designer', skills: 'abc' }],
      ['a number among skills', { name: 'Ann Applicant', role: 'Designer', skills: ['ok', 7] }],
      ['an open_to_work that is no boolean', { name: 'Ann Applicant', role: 'Designer', open_to_work: 'maybe' }],
      ['a profile that is no object', ['Ann Applicant']],
    ]) {
      t.eq((await submit(ann, profile)).state, 'invalid', `an application with ${what} is invalid`);
    }
    t.eq((await submit(ann, good)).ok, true, 'a well-formed application is saved');
    const full = {
      ...good, company: null, building: null, previously: null, open_to_work: false, portfolio: null,
      linkedin: null, x: null, character: 'designer', spot: 'junction', note_text: { odd: 1 }, note_emoji: ['?'],
    };
    t.eq((await submit(ann, full)).ok, true, 'empty optional fields and extra keys (a goal) are fine');
  }

  // g19: a member hidden by moderation cannot apply again, and ACCEPT never brings them back
  {
    const reporter = await t.user({ name: 'Ria Reporter' });
    const hal = await t.user({ name: 'Hal Hidden' });
    const appId = await queued(hal.id, good); // applied, joined by invite while waiting, then got reported
    const conn = await t.rpc(reporter, 'send_connect_v2', hal.id, 'coffee', null);
    await t.rpc(hal, 'respond_connect_v2', conn.id, true);
    await t.rpc(reporter, 'report_member', conn.id, 'rude');
    const [report] = await t.sql(`select id from public.reports where reporter_id = $1`, [reporter.id]);
    await t.rpc(admin, 'admin_resolve_report', report.id, true);
    t.eq((await submit(hal, good)).state, 'hidden', 'a hidden member cannot apply');
    t.eq(await t.rpc(admin, 'approve_application', appId, null), { ok: false, state: 'applicant_hidden' }, 'ACCEPT refuses a hidden applicant');
    t.eq(await status(hal.id), 'hidden', 'the applicant stays hidden');
  }

  // g03: an application filed for an email nobody has confirmed waits for its owner
  {
    const id = (await t.sql(`insert into auth.users (id, email) values (gen_random_uuid(), 'victim@check.test') returning id`))[0].id;
    const owner = { id, email: 'victim@check.test' };
    const appId = await queued(id, { name: 'Attacker Picked', role: 'Founder', portfolio: 'https://evil.example/look' });
    t.eq(await t.rpc(admin, 'approve_application', appId, null), { ok: false, state: 'email_unconfirmed' }, 'ACCEPT waits for a confirmed email');
    t.eq(await status(id), undefined, 'nothing is published');

    // the owner signs in with the emailed code, which confirms the email: the snapshot is still not theirs
    // (filed a minute ago, confirmed now: the real order of events)
    await t.sql(`update public.applications set created_at = now() - interval '1 minute' where id = $1`, [appId]);
    await t.sql(`update auth.users set email_confirmed_at = now() where id = $1`, [id]);
    t.eq(await t.rpc(admin, 'approve_application', appId, null), { ok: false, state: 'email_unconfirmed' }, 'signing in alone does not make an earlier snapshot theirs');
    // they send their own, which replaces it
    const mine = await submit(owner, { name: 'Real Victim', role: 'Real Role' });
    t.eq([mine.ok, mine.id, mine.status], [true, appId, 'under_review'], 'the confirmed owner replaces an application filed before they confirmed');
    t.eq(await t.rpc(admin, 'approve_application', appId, null), { ok: true }, 'ACCEPT then publishes');
    const [live] = await t.sql(`select name, portfolio from public.profiles where id = $1`, [id]);
    t.eq(live, { name: 'Real Victim', portfolio: null }, "the owner's own profile goes live");
  }

  // g03: a not-yet-sent application filed before the email was confirmed becomes the owner's when they send theirs
  {
    const id = (await t.sql(`insert into auth.users (id, email) values (gen_random_uuid(), 'drafted@check.test') returning id`))[0].id;
    const appId = (
      await t.sql(
        `insert into public.applications (user_id, email, why, profile, status, created_at)
         values ($1, 'drafted@check.test', $2, $3, 'submitted', now() - interval '1 minute') returning id`,
        [id, why.why, JSON.stringify({ name: 'Attacker Picked', role: 'Founder' })],
      )
    )[0].id;
    await t.sql(`update auth.users set email_confirmed_at = now() where id = $1`, [id]);
    const mine = await submit({ id, email: 'drafted@check.test' }, { name: 'Real Drafter', role: 'Real Role' });
    t.eq([mine.ok, mine.id], [true, appId], 'the confirmed owner sends their own over the unsent one');
    await t.sql(`update public.applications set status = 'under_review' where id = $1`, [appId]);
    t.eq(await t.rpc(admin, 'approve_application', appId, null), { ok: true }, 'ACCEPT publishes what the owner sent');
    t.eq((await t.sql(`select name from public.profiles where id = $1`, [id]))[0].name, 'Real Drafter', "the owner's profile goes live");
  }

  // g12: an application finished for one account after the browser switched to another is refused
  {
    const zed = await t.user({ status: null });
    const res = await t.rpc(zed, 'submit_application', JSON.stringify({ ...why, for: 'someone-else@check.test' }), JSON.stringify(good));
    t.eq(res.state, 'other_account', 'an application meant for another email is refused');
    t.eq((await t.sql(`select count(*)::int n from public.applications where user_id = $1`, [zed.id]))[0].n, 0, 'nothing is filed');
    const own = await t.rpc(zed, 'submit_application', JSON.stringify({ ...why, for: zed.email.toUpperCase() }), JSON.stringify(good));
    t.eq(own.ok, true, 'one meant for this email is filed');
  }

  // an older application that no longer fits the profile shape is refused, not crashed on
  {
    const kim = await t.user({ status: null });
    const appId = await queued(kim.id, { role: 'No Name' });
    t.eq(await t.rpc(admin, 'approve_application', appId, null), { ok: false, state: 'invalid_profile' }, 'ACCEPT refuses a snapshot it cannot publish');
  }

  // joined by invite while the application waited: ACCEPT closes the application and leaves the live profile alone
  {
    const mia = await t.user({ name: 'Mia Member' });
    const appId = await queued(mia.id, { name: 'Old Snapshot', role: 'Old role' });
    t.eq(await t.rpc(admin, 'approve_application', appId, null), { ok: true }, 'ACCEPT of an older application succeeds');
    t.eq((await t.sql(`select name from public.profiles where id = $1`, [mia.id]))[0].name, 'Mia Member', "the member's live profile is unchanged");
    t.eq((await t.sql(`select status from public.applications where id = $1`, [appId]))[0].status, 'approved', 'the application is closed as approved');
  }

  // control: an application filed after confirming is not rewritten once it is in review
  {
    const ola = await t.user({ status: null });
    const saved = await submit(ola, good);
    await t.sql(`update public.applications set status = 'under_review' where id = $1`, [saved.id]);
    t.eq((await submit(ola, { name: 'Changed Mind', role: 'Other' })).state, 'in_review', 'a confirmed application in review is not rewritten');
  }

  // g02/g03: nobody applies for an email without signing in; the server path is closed
  t.eq(
    await t.error('service_role', `select public.submit_application_for('x@check.test', '{}', '{}')`),
    '42501',
    'submit_application_for is closed to the server too',
  );

  // the review page learns who is hidden or unconfirmed through an admin-only function
  {
    const una = (await t.sql(`insert into auth.users (id, email) values (gen_random_uuid(), 'una@check.test') returning id`))[0].id;
    const mem = await t.user({ name: 'Max Member' });
    const rows = await t.as(admin, `select * from public.admin_applicant_state($1) order by email_confirmed_at nulls first`, [[una, mem.id]]);
    t.eq(
      rows.map((r) => [r.user_id, r.profile_status, r.email_confirmed_at !== null]),
      [
        [una, null, false],
        [mem.id, 'approved', true],
      ],
      'admin_applicant_state reports profile status and when the email was confirmed',
    );
    t.ok((await t.error(mem, `select * from public.admin_applicant_state($1)`, [[una]])) !== null, 'admin_applicant_state is closed to members');
    t.eq(await t.error('anon', `select * from public.admin_applicant_state($1)`, [[una]]), '42501', 'admin_applicant_state is closed to guests');
  }

}
