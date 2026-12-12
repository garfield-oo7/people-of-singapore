#!/usr/bin/env node
// Replays supabase/migrations in order on PGlite (Postgres in WebAssembly, pinned in package.json) with
// stand-ins for what hosted Supabase provides (scripts/check-migrations/supabase.sql), then runs every
// scripts/check-migrations/assert/*.mjs as the roles a real caller has. Legs, each under both grant models
// (broad = production's older defaults, strict = staging's none):
//   fresh    every migration in the working tree on an empty database
//   upgrade  the migrations at --base, then seed.sql (live-like rows), then the ones added since
// --schema also checks that supabase/schema.sql is exactly the header plus every migration, and replays
// that one file. Run it on the integrated branch only: worker branches leave schema.sql to the merger.
//
// The upgrade base is --base <ref>, else the newest merge-base of HEAD with `singapore` and `origin/singapore`. If
// those two merge-bases have diverged, the gate stops and asks for --base.
// When no migration was added since the base the upgrade leg exercises none, and the run says so: on the
// integrated branch itself, pass --base <tip before the merge>.
// Migrations present at the base must be unchanged. Supabase tracks a migration by its 14-digit version, so no two
// files may share one, and every new version must be later than the newest version at the base.
//
// Hosted target: production and rehearsal both run PostgreSQL 17.12 (checked 2026-11-25, before the launch push).
//
// Usage: node scripts/check-migrations.mjs [--base <ref>] [--schema]

import { PGlite } from '@electric-sql/pglite';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { harness } from './check-migrations/harness.mjs';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const ROOT = git('rev-parse', '--show-toplevel').trim();
const DIR = 'supabase/migrations';
const HERE = join(ROOT, 'scripts/check-migrations');
const NAME = /^\d{14}_[a-z0-9_]+\.sql$/;

const argv = process.argv.slice(2);
const flag = (name) => argv.includes(name);
const option = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : undefined);

const failures = [];
const fail = (msg) => failures.push(msg);

function treeMigrations() {
  return readdirSync(join(ROOT, DIR))
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .map((name) => ({ name, sql: readFileSync(join(ROOT, DIR, name), 'utf8') }));
}

const tryGit = (...args) => {
  try {
    return git(...args).trim();
  } catch {
    return null;
  }
};
const isAncestor = (a, b) => tryGit('merge-base', '--is-ancestor', a, b) !== null;

// --base wins. Otherwise the newest merge-base of HEAD with the local and the remote `singapore`: a stale
// local branch must not hide migrations the remote already has.
function resolveBase() {
  const given = option('--base');
  if (given) {
    const ref = tryGit('rev-parse', '--verify', `${given}^{commit}`);
    if (!ref) throw new Error(`cannot resolve the upgrade base ${given}`);
    return ref;
  }
  const local = tryGit('rev-parse', '--verify', 'singapore^{commit}');
  const remote = tryGit('rev-parse', '--verify', 'origin/singapore^{commit}');
  if (local && remote && local !== remote && isAncestor(local, remote)) {
    console.log(`warning: local singapore (${local.slice(0, 7)}) is behind origin/singapore (${remote.slice(0, 7)}); git fetch and update it`);
  }
  const bases = [local, remote].filter(Boolean).map((ref) => tryGit('merge-base', 'HEAD', ref)).filter(Boolean);
  if (!bases.length) throw new Error('cannot find singapore or origin/singapore for the upgrade base; pass --base <ref>');
  const [a, b = a] = bases;
  if (isAncestor(a, b)) return b;
  if (isAncestor(b, a)) return a;
  // diverged: either one could hide an edit to a migration only the other has
  throw new Error(
    `the merge-bases with singapore (${a.slice(0, 7)}) and origin/singapore (${b.slice(0, 7)}) have diverged; pass --base <ref> (the deployed tip)`,
  );
}

function baseMigrations(ref) {
  return git('ls-tree', '--name-only', ref, `${DIR}/`)
    .split('\n')
    .filter((p) => p.endsWith('.sql'))
    .sort()
    .map((path) => ({ name: path.slice(DIR.length + 1), sql: git('show', `${ref}:${path}`) }));
}

const stubs = readFileSync(join(HERE, 'supabase.sql'), 'utf8');
const broad = readFileSync(join(HERE, 'broad-grants.sql'), 'utf8');
const seed = readFileSync(join(HERE, 'seed.sql'), 'utf8');

async function database(model) {
  const db = await PGlite.create();
  await db.exec(stubs);
  if (model === 'broad') await db.exec(broad);
  return db;
}

// One file = one implicit transaction (simple query protocol), as `supabase db push` applies it.
async function apply(db, { name, sql }) {
  try {
    await db.exec(sql);
  } catch (e) {
    const line = e.position ? ` (line ${sql.slice(0, Number(e.position)).split('\n').length})` : '';
    throw new Error(`${name}${line}: ${e.message}`);
  }
}

const assertions = await Promise.all(
  readdirSync(join(HERE, 'assert'))
    .filter((f) => f.endsWith('.mjs'))
    .sort()
    .map(async (f) => ({ name: f, run: (await import(join(HERE, 'assert', f))).default })),
);

async function assertAll(db) {
  const { t, result } = harness(db);
  for (const a of assertions) {
    try {
      await a.run(t);
    } catch (e) {
      t.fail(`${a.name} threw: ${e.message}`);
    }
  }
  const r = result();
  if (r.checks === 0) r.failures.push('no assertion ran');
  return r;
}

async function leg(label, build) {
  const started = Date.now();
  let db;
  try {
    db = await build();
    const { checks, failures: bad } = await assertAll(db);
    for (const f of bad) fail(`${label}: ${f}`);
    const secs = ((Date.now() - started) / 1000).toFixed(1);
    console.log(`${bad.length ? 'FAIL' : 'ok  '} ${label}: ${checks - bad.length}/${checks} checks (${secs}s)`);
  } catch (e) {
    fail(`${label}: ${e.message}`);
    console.log(`FAIL ${label}: ${e.message}`);
  } finally {
    await db?.close();
  }
}

const tree = treeMigrations();
for (const m of tree) if (!NAME.test(m.name)) fail(`${DIR}/${m.name}: name must be <14-digit version>_<snake_case>.sql`);
const version = (name) => name.slice(0, 14);
const byVersion = Map.groupBy(tree, (m) => version(m.name));
for (const [v, files] of byVersion)
  if (files.length > 1) fail(`version ${v} is used by ${files.map((m) => m.name).join(' and ')}; each migration needs its own`);

let baseRef;
try {
  baseRef = resolveBase();
} catch (e) {
  console.error(`check-migrations: ${e.message}`);
  process.exit(1);
}
const base = baseMigrations(baseRef);
const inTree = new Map(tree.map((m) => [m.name, m.sql]));
const newest = base.at(-1)?.name ?? '';
const newestVersion = version(newest);
for (const m of base) {
  if (!inTree.has(m.name)) fail(`${DIR}/${m.name} exists at the base but was deleted; migrations are append-only`);
  else if (inTree.get(m.name) !== m.sql) fail(`${DIR}/${m.name} changed since the base; add a new migration instead`);
}
const baseNames = new Set(base.map((m) => m.name));
const added = tree.filter((m) => !baseNames.has(m.name));
for (const m of added)
  if (version(m.name) <= newestVersion) fail(`${DIR}/${m.name}: version is not later than ${newest}, the newest at the base`);

console.log(`base ${baseRef.slice(0, 7)}: ${base.length} migrations; ${added.length} added since: ${added.map((m) => m.name).join(', ') || 'none'}`);
if (!added.length) {
  console.log(`note: no migration added since ${baseRef.slice(0, 7)}, so the upgrade legs exercise no upgrade; pass --base <older ref> to test one`);
}

for (const model of ['broad', 'strict']) {
  await leg(`fresh ${model}`, async () => {
    const db = await database(model);
    for (const m of tree) await apply(db, m);
    return db;
  });
  await leg(`upgrade ${model}`, async () => {
    const db = await database(model);
    for (const m of base) await apply(db, m);
    await apply(db, { name: 'seed.sql', sql: seed });
    for (const m of added) await apply(db, m);
    return db;
  });
}

if (flag('--schema')) {
  const header = readFileSync(join(ROOT, 'supabase/schema.header.sql'), 'utf8');
  const generated = header + tree.map((m) => `\n-- ==== ${DIR}/${m.name}\n${m.sql}`).join('');
  if (generated !== readFileSync(join(ROOT, 'supabase/schema.sql'), 'utf8')) {
    fail('supabase/schema.sql is not the header plus every migration; regenerate it with the command in schema.header.sql');
  }
  await leg('schema.sql strict', async () => {
    const db = await database('strict');
    await apply(db, { name: 'schema.sql', sql: generated });
    return db;
  });
}

if (failures.length) {
  console.error(`\ncheck-migrations: ${failures.length} failure(s)`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log('check-migrations: ok');
