// PostgreSQL storage (Supabase in production; any Postgres 14+ works).
// Replaces the old SQLite file, which can't live on Vercel's read-only, per-request filesystem.
// All queries are parameterised. Tables live in the "portfolio" schema (see db/migrations).
import pg from "pg";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
export const MIGRATIONS_DIR = path.join(here, "..", "db", "migrations");

/* ---------- Connection ---------- */
/* SSL: Supabase requires TLS. If DATABASE_CA_CERT holds the project's CA certificate (PEM,
   downloadable from Supabase → Database settings), the server certificate is fully verified.
   Without it the connection is still encrypted, but the certificate chain isn't checked.
   "sslmode=disable" in the URL turns TLS off (local Docker Postgres only). */
export function poolConfig(env = process.env) {
  const raw = env.DATABASE_URL;
  if (!raw) throw new Error("DATABASE_URL is not set. See .env.example.");
  const url = new URL(raw);
  const sslmode = url.searchParams.get("sslmode");
  // pg lets URL parameters override the ssl option below, so decide SSL here and strip them.
  for (const p of ["sslmode", "sslcert", "sslkey", "sslrootcert", "uselibpqcompat"]) url.searchParams.delete(p);
  const ca = (env.DATABASE_CA_CERT || "").replace(/\\n/g, "\n").trim();
  const ssl = sslmode === "disable" ? false : ca ? { ca, rejectUnauthorized: true } : { rejectUnauthorized: false };
  return {
    connectionString: url.toString(),
    ssl,
    // Small pool: each serverless instance gets its own. Use Supabase's pooler (port 6543).
    max: Number(env.DATABASE_POOL_MAX) || 5,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
    allowExitOnIdle: true,
  };
}

let pool = null;
export function getPool() {
  if (!pool) {
    pool = new pg.Pool(poolConfig());
    pool.on("error", (e) => console.error("[db] idle client error:", e.message));
  }
  return pool;
}
export async function closePool() {
  if (pool) { const p = pool; pool = null; await p.end(); }
}

export const query = (text, params) => getPool().query(text, params);

/* Run fn(client) inside a transaction. */
export async function tx(fn) {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const out = await fn(client);
    await client.query("COMMIT");
    return out;
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

/* Timestamps go to the admin in the same "YYYY-MM-DD HH:MM:SS" (UTC) format SQLite produced. */
export const ts = (col) => `to_char(${col} AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')`;

/* ---------- Migrations ---------- */
export async function migrate({ log = console.log } = {}) {
  await query(`CREATE SCHEMA IF NOT EXISTS portfolio;
               CREATE TABLE IF NOT EXISTS portfolio.schema_migrations (
                 name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now());
               ALTER TABLE portfolio.schema_migrations ENABLE ROW LEVEL SECURITY;`);
  const files = fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith(".sql")).sort();
  const applied = [];
  for (const name of files) {
    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, name), "utf8");
    const done = await tx(async (c) => {
      // Serialise concurrent migrators (two containers starting at once).
      await c.query("SELECT pg_advisory_xact_lock(hashtext('portfolio.migrate'))");
      const { rowCount } = await c.query("SELECT 1 FROM portfolio.schema_migrations WHERE name = $1", [name]);
      if (rowCount) return false;
      await c.query(sql);
      await c.query("INSERT INTO portfolio.schema_migrations (name) VALUES ($1)", [name]);
      return true;
    });
    if (done) { applied.push(name); log(`[db] applied migration ${name}`); }
  }
  return applied;
}

/* ---------- Content & version history ---------- */
const MAX_REVISIONS_PER_KEY = 50;

export async function getContent(key) {
  const { rows } = await query("SELECT data FROM portfolio.content WHERE key = $1", [key]);
  return rows[0] ? JSON.parse(rows[0].data) : null;
}

export async function getAllContent() {
  const { rows } = await query("SELECT key, data FROM portfolio.content");
  return Object.fromEntries(rows.map((r) => [r.key, JSON.parse(r.data)]));
}

export async function getContentMeta() {
  const { rows } = await query(`SELECT key, ${ts("updated_at")} AS updated_at, updated_by FROM portfolio.content`);
  return rows;
}

/* Insert seed content only where a section doesn't exist yet (no revision, as before). */
export async function insertContentIfMissing(key, data, by) {
  const { rowCount } = await query(
    "INSERT INTO portfolio.content (key, data, updated_by) VALUES ($1, $2, $3) ON CONFLICT (key) DO NOTHING",
    [key, JSON.stringify(data), by || null]);
  return rowCount > 0;
}

export async function setContent(key, data, by) {
  const json = JSON.stringify(data);
  return tx(async (c) => {
    // One save per section at a time, so concurrent saves can't lose a revision.
    await c.query("SELECT pg_advisory_xact_lock(hashtext('portfolio.content:' || $1))", [key]);
    const { rows } = await c.query("SELECT data FROM portfolio.content WHERE key = $1", [key]);
    const prev = rows[0];
    if (prev && prev.data === json) return false;
    if (prev) {
      await c.query("INSERT INTO portfolio.revisions (key, data, created_by) VALUES ($1, $2, $3)", [key, prev.data, by || null]);
      await c.query(`DELETE FROM portfolio.revisions WHERE key = $1 AND id NOT IN
                     (SELECT id FROM portfolio.revisions WHERE key = $1 ORDER BY created_at DESC, id DESC LIMIT $2)`,
                    [key, MAX_REVISIONS_PER_KEY]);
    }
    await c.query(`INSERT INTO portfolio.content (key, data, updated_at, updated_by) VALUES ($1, $2, now(), $3)
                   ON CONFLICT (key) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at, updated_by = excluded.updated_by`,
                  [key, json, by || null]);
    return true;
  });
}

export async function listRevisions(key) {
  const { rows } = await query(
    `SELECT id, ${ts("created_at")} AS created_at, created_by FROM portfolio.revisions
     WHERE key = $1 ORDER BY created_at DESC, id DESC`, [key]);
  return rows;
}

export async function getRevision(id) {
  if (!Number.isSafeInteger(id) || id < 1 || id > 2147483647) return null;
  const { rows } = await query("SELECT key, data FROM portfolio.revisions WHERE id = $1", [id]);
  return rows[0] ? { key: rows[0].key, data: JSON.parse(rows[0].data) } : null;
}

/* ---------- Messages ---------- */
const MSG_COLS = `id, name, email, company, subject, message, page, is_read::int AS is_read, ${ts("created_at")} AS created_at`;

export async function addMessage(m) {
  await query(`INSERT INTO portfolio.messages (name, email, company, subject, message, page) VALUES ($1, $2, $3, $4, $5, $6)`,
              [m.name, m.email, m.company, m.subject, m.message, m.page]);
}
export async function listMessages(limit) {
  const { rows } = await query(
    `SELECT ${MSG_COLS} FROM portfolio.messages ORDER BY created_at DESC, id DESC ${limit ? "LIMIT $1" : ""}`,
    limit ? [limit] : []);
  return rows;
}
export async function messageCounts() {
  const { rows } = await query(
    "SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE NOT is_read)::int AS unread FROM portfolio.messages");
  return rows[0];
}
const validId = (id) => Number.isSafeInteger(id) && id > 0 && id <= 2147483647;
export async function setMessageRead(id, isRead) {
  if (!validId(id)) return;
  await query("UPDATE portfolio.messages SET is_read = $1 WHERE id = $2", [!!isRead, id]);
}
export async function deleteMessage(id) {
  if (!validId(id)) return;
  await query("DELETE FROM portfolio.messages WHERE id = $1", [id]);
}
