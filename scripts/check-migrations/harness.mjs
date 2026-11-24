// The handle every file in assert/ receives. Each call runs in its own committed transaction (now()
// is frozen inside one), as the role it names, with the JWT claims and Realtime topic PostgREST and
// Realtime would set for that caller.
//
// who: 'postgres' (superuser, for setup and time travel), 'anon', 'service_role', or a member from
// t.user() (role authenticated, claims sub + email).

import { randomUUID } from 'node:crypto';

export function harness(db) {
  let checks = 0;
  const failures = [];

  // the role, JWT claims and Realtime topic a real caller's transaction carries
  async function enter(tx, who, topic) {
    if (who === 'postgres') return;
    const role = typeof who === 'string' ? who : 'authenticated';
    const claims = role === 'authenticated' ? { sub: who.id, role, email: who.email } : { role };
    await tx.query(`select set_config('request.jwt.claims', $1, true), set_config('realtime.topic', $2, true)`, [
      JSON.stringify(claims),
      topic,
    ]);
    await tx.exec(`set local role ${role}`);
  }

  async function as(who, text, params = [], { topic = '' } = {}) {
    return db.transaction(async (tx) => {
      await enter(tx, who, topic);
      return (await tx.query(text, params)).rows;
    });
  }

  const t = {
    as,
    sql: (text, params) => as('postgres', text, params),
    // a whole SQL file as the superuser in one implicit transaction, as a migration is applied (re-run checks)
    exec: (text) => db.exec(text),

    // select public.<fn>($1, $2, ...) as the caller; returns the function's value
    async rpc(who, fn, ...args) {
      const list = args.map((_, i) => `$${i + 1}`).join(', ');
      const [row] = await as(who, `select public.${fn}(${list}) as r`, args);
      return row.r;
    },

    // SQLSTATE of the error the statement raises, or null when it succeeds
    async error(who, text, params) {
      try {
        await as(who, text, params);
        return null;
      } catch (e) {
        return e.code ?? String(e.message);
      }
    },

    // A member: an auth.users row plus a profile with this status (status null = signed in, no profile).
    async user({ status = 'approved', name = 'Test Member', role = 'Tester' } = {}) {
      const id = randomUUID();
      const email = `${id.slice(0, 8)}@check.test`;
      await t.sql(`insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())`, [id, email]);
      if (status) {
        await t.sql(`insert into public.profiles (id, name, role, status) values ($1, $2, $3, $4)`, [id, name, role, status]);
      }
      return { id, email };
    },

    // Broadcasts recorded by the realtime.send stand-in for one topic, oldest first.
    async broadcasts(topic) {
      return t.sql(`select event, payload, private from realtime.messages where topic = $1 order by id`, [topic]);
    },

    // May this caller join a private channel on this topic? Supabase Realtime's join check: inside one
    // transaction it writes a probe message with only the topic and extension (private and event keep the
    // table defaults, false and null), reads that one row back by id as the caller, and rolls back. Existing
    // rows play no part, and a policy that tests private or event fails here as it would on join.
    async canJoin(who, topic) {
      let visible = false;
      await db.transaction(async (tx) => {
        const [probe] = (
          await tx.query(`insert into realtime.messages (topic, extension) values ($1, 'broadcast') returning id`, [topic])
        ).rows;
        await enter(tx, who, topic);
        visible = (await tx.query(`select id from realtime.messages where id = $1`, [probe.id])).rows.length === 1;
        await tx.rollback();
      });
      return visible;
    },

    ok(cond, what) {
      checks++;
      if (!cond) failures.push(what);
    },

    eq(actual, expected, what) {
      const a = JSON.stringify(actual);
      const e = JSON.stringify(expected);
      t.ok(a === e, `${what}: expected ${e}, got ${a}`);
    },

    // A table the caller must not read: either no privilege (42501) or row-level security hides every row.
    // The table must hold rows, or an empty result proves nothing.
    async closed(who, table, what) {
      const [{ n }] = await t.sql(`select count(*)::int as n from ${table}`);
      if (n === 0) return t.fail(`${what}: ${table} is empty, so the check proves nothing`);
      try {
        const rows = await as(who, `select * from ${table}`);
        t.ok(rows.length === 0, `${what}: ${rows.length} rows visible`);
      } catch (e) {
        t.ok(e.code === '42501', `${what}: ${e.message}`);
      }
    },

    fail(what) {
      checks++;
      failures.push(what);
    },
  };

  return { t, result: () => ({ checks, failures }) };
}
