// Isolated databases for the booking-engine integration specs. LOOPBACK ONLY: each spec run creates
// its own throw-away database inside the local docker Postgres (test/local-db), never anything else.
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');

const ADMIN_URL = process.env.BOOKING_TEST_ADMIN_URL || `postgres://postgres:postgres@127.0.0.1:${process.env.LOCAL_DB_PORT || '54332'}/postgres`;
const ROOT = path.resolve(__dirname, '..', '..', '..');
const BOOKING_RE = /^34[0-6]_booking_/;
const WASH_RE = /^32[0-3]_/; // other session's wash-queue migrations (only read & applied in a temp DB)

function assertLoopback(url) {
  const host = new URL(url).hostname;
  if (!['127.0.0.1', 'localhost', '::1', '[::1]'].includes(host)) {
    throw new Error(`Refusing non-loopback database host: ${host}`);
  }
}

function dbUrl(name) {
  const u = new URL(ADMIN_URL);
  u.pathname = '/' + name;
  return u.toString();
}

function allMigrations() {
  const dirs = [path.join(ROOT, 'src/database/migrations'), path.join(ROOT, 'src/database/migrations_pending')];
  return dirs
    .flatMap((d) => fs.readdirSync(d).filter((f) => f.endsWith('.sql')).map((f) => ({ f, p: path.join(d, f) })))
    .sort((a, b) => a.f.localeCompare(b.f));
}

async function applyFiles(client, files) {
  for (const { f, p } of files) {
    try {
      await client.query(fs.readFileSync(p, 'utf8'));
      await client.query('INSERT INTO schema_migrations (filename) VALUES ($1) ON CONFLICT DO NOTHING', [f]);
    } catch (e) {
      throw new Error(`migration ${f} failed: ${e.message}`);
    }
  }
}

async function createDb(name) {
  assertLoopback(ADMIN_URL);
  const admin = new Client({ connectionString: ADMIN_URL });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  await admin.query(`CREATE DATABASE ${name}`);
  await admin.end();
  const c = new Client({ connectionString: dbUrl(name) });
  await c.connect();
  await c.query(fs.readFileSync(path.join(ROOT, 'test/local-db/bootstrap.sql'), 'utf8'));
  await c.query('CREATE TABLE IF NOT EXISTS schema_migrations (id SERIAL PRIMARY KEY, filename TEXT UNIQUE NOT NULL, applied_at TIMESTAMPTZ DEFAULT now())');
  return c;
}

async function dropDb(name) {
  const admin = new Client({ connectionString: ADMIN_URL });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  await admin.end();
}

module.exports = { ADMIN_URL, ROOT, BOOKING_RE, WASH_RE, assertLoopback, dbUrl, allMigrations, applyFiles, createDb, dropDb };
