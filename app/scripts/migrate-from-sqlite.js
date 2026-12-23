// One-off, repeatable migration of the old Docker data (SQLite + uploads folder) into
// Postgres (Supabase) and Vercel Blob.
//
//   node scripts/migrate-from-sqlite.js --sqlite ./data/portfolio.db [--uploads ./data/uploads]
//                                       [--dry-run] [--force-content] [--replace-user-passwords]
//
// Needs DATABASE_URL, and BLOB_READ_WRITE_TOKEN unless --skip-files.
//
// Safety:
//  - The SQLite file is opened READ-ONLY and the uploads folder is only read. Nothing is deleted.
//  - All database writes happen in ONE transaction: on any error nothing is written.
//  - Re-running is safe: revisions/messages are keyed by their old SQLite id (legacy_id),
//    files already in Blob are reused, identical content is skipped, users are matched by email.
//  - Content already edited in the new system is NOT overwritten unless --force-content
//    (and then the current value is kept as a revision first).
//  - --dry-run does everything except uploads, then rolls the transaction back.
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { put, head, BlobNotFoundError } from "@vercel/blob";
import { migrate, getPool, closePool } from "../lib/db.js";
import { ALLOWED, isAllowed, signatureOk, extOf, validName } from "../lib/storage.js";

/* ---------- Arguments ---------- */
const args = process.argv.slice(2);
const flag = (n) => args.includes(`--${n}`);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const SQLITE = path.resolve(opt("sqlite", "./data/portfolio.db"));
const UPLOADS = path.resolve(opt("uploads", path.join(path.dirname(SQLITE), "uploads")));
const DRY = flag("dry-run");
const SKIP_FILES = flag("skip-files");
const FORCE_CONTENT = flag("force-content");
const REPLACE_PW = flag("replace-user-passwords");
const TOKEN = process.env.BLOB_READ_WRITE_TOKEN || "";

const log = (...a) => console.log(...a);
const problems = [];
const warn = (m) => { problems.push(m); console.warn(`  ! ${m}`); };

if (!fs.existsSync(SQLITE)) { console.error(`SQLite database not found: ${SQLITE}`); process.exit(1); }
if (!SKIP_FILES && !DRY && !TOKEN) { console.error("BLOB_READ_WRITE_TOKEN is required to migrate uploads (or pass --skip-files)."); process.exit(1); }

log(`Source database : ${SQLITE} (read-only)`);
log(`Source uploads  : ${SKIP_FILES ? "(skipped)" : UPLOADS}`);
log(`Mode            : ${DRY ? "DRY RUN (nothing will be written)" : "LIVE"}\n`);

const src = new DatabaseSync(SQLITE, { readOnly: true });
const all = (sql) => src.prepare(sql).all();


/* ---------- 1. Files → Vercel Blob ---------- */
const urlMap = new Map(); // "/uploads/name" -> blob URL
async function migrateFiles() {
  if (SKIP_FILES) return;
  if (!fs.existsSync(UPLOADS)) { warn(`Uploads folder not found: ${UPLOADS} (no files migrated)`); return; }
  const names = fs.readdirSync(UPLOADS).filter((f) => !f.startsWith("."));
  log(`Files: ${names.length} found`);
  for (const name of names) {
    const full = path.join(UPLOADS, name);
    if (!fs.statSync(full).isFile()) continue;
    const buf = fs.readFileSync(full);
    if (!isAllowed(name) || !signatureOk(name, buf)) { warn(`Skipped file with unsupported type or bad signature: ${name}`); continue; }
    if (!validName(name)) warn(`Unusual file name (kept as-is): ${name}`);
    const pathname = `uploads/${name}`;
    if (DRY) { urlMap.set(`/uploads/${name}`, `https://<blob-store>/${pathname}`); log(`  would upload ${name}`); continue; }
    let url;
    try {
      const b = await head(pathname, { token: TOKEN });
      if (b.size !== buf.length) throw new Error(`A different file already exists in Blob at ${pathname}`);
      url = b.url;
      log(`  exists   ${name}`);
    } catch (e) {
      if (!(e instanceof BlobNotFoundError)) throw e;
      url = (await put(pathname, buf, { access: "public", contentType: ALLOWED[extOf(name)], addRandomSuffix: false, token: TOKEN })).url;
      log(`  uploaded ${name}`);
    }
    urlMap.set(`/uploads/${name}`, url);
  }
}

/* Rewrite "/uploads/<name>" references (JSON values, Markdown links/images) to Blob URLs.
   Only exact, known file names are replaced; absolute URLs on other hosts are left alone. */
const REF = /(^|["'(\s=])(\/uploads\/[A-Za-z0-9._-]+)/g;
const rewrite = (text) => text.replace(REF, (m, pre, ref) => (urlMap.has(ref) ? pre + urlMap.get(ref) : m));

/* ---------- 2. Database ---------- */
const report = {};
const count = (k, n = 1) => { report[k] = (report[k] || 0) + n; };

async function migrateDb(c) {
  /* Content */
  for (const r of all("SELECT key, data, updated_at, updated_by FROM content")) {
    const data = rewrite(r.data);
    JSON.parse(data); // must still be valid JSON
    const cur = (await c.query("SELECT data, updated_by FROM portfolio.content WHERE key = $1 FOR UPDATE", [r.key])).rows[0];
    if (cur && cur.data === data) { count("content: already identical"); continue; }
    if (cur && cur.updated_by !== "seed" && !FORCE_CONTENT) {
      warn(`Content "${r.key}" was already edited in the new database; kept it (use --force-content to replace).`);
      count("content: kept newer edit");
      continue;
    }
    if (cur && cur.updated_by !== "seed") {
      await c.query("INSERT INTO portfolio.revisions (key, data, created_by) VALUES ($1, $2, $3)", [r.key, cur.data, "migration-backup"]);
    }
    await c.query(
      `INSERT INTO portfolio.content (key, data, updated_at, updated_by) VALUES ($1, $2, $3::timestamp AT TIME ZONE 'UTC', $4)
       ON CONFLICT (key) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at, updated_by = excluded.updated_by`,
      [r.key, data, r.updated_at, r.updated_by]);
    count(cur ? "content: replaced seed" : "content: inserted");
  }

  /* Version history */
  for (const r of all("SELECT id, key, data, created_at, created_by FROM revisions ORDER BY id")) {
    const { rowCount } = await c.query(
      `INSERT INTO portfolio.revisions (key, data, created_at, created_by, legacy_id)
       VALUES ($1, $2, $3::timestamp AT TIME ZONE 'UTC', $4, $5) ON CONFLICT (legacy_id) DO NOTHING`,
      [r.key, rewrite(r.data), r.created_at, r.created_by, r.id]);
    count(rowCount ? "revisions: inserted" : "revisions: already migrated");
  }

  /* Admin users (matched by email, case-insensitive) */
  const userMap = new Map();
  for (const u of all("SELECT id, email, pass_hash, created_at FROM users ORDER BY id")) {
    const cur = (await c.query("SELECT id, pass_hash FROM portfolio.users WHERE lower(email) = lower($1)", [u.email])).rows[0];
    if (cur) {
      userMap.set(u.id, cur.id);
      if (cur.pass_hash === u.pass_hash) { count("users: already migrated"); continue; }
      if (REPLACE_PW) {
        await c.query("UPDATE portfolio.users SET pass_hash = $1 WHERE id = $2", [u.pass_hash, cur.id]);
        count("users: password replaced from SQLite");
      } else {
        warn(`Admin ${u.email} already exists with a different password; kept the new one (use --replace-user-passwords to restore the old one).`);
        count("users: kept existing");
      }
      continue;
    }
    const others = (await c.query("SELECT email FROM portfolio.users")).rows.map((x) => x.email);
    if (others.length) warn(`Adding admin ${u.email}; the database also has: ${others.join(", ")}.`);
    const { rows } = await c.query(
      "INSERT INTO portfolio.users (email, pass_hash, created_at) VALUES ($1, $2, $3::timestamp AT TIME ZONE 'UTC') RETURNING id",
      [u.email, u.pass_hash, u.created_at]);
    userMap.set(u.id, rows[0].id);
    count("users: inserted");
  }

  /* Unexpired sessions (keeps admins signed in) */
  for (const s of all(`SELECT token_hash, user_id, expires_at FROM sessions WHERE expires_at > ${Date.now()}`)) {
    if (!userMap.has(s.user_id)) continue;
    const { rowCount } = await c.query(
      "INSERT INTO portfolio.sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3) ON CONFLICT (token_hash) DO NOTHING",
      [s.token_hash, userMap.get(s.user_id), s.expires_at]);
    count(rowCount ? "sessions: inserted" : "sessions: already migrated");
  }

  /* Contact messages */
  for (const m of all("SELECT * FROM messages ORDER BY id")) {
    const { rowCount } = await c.query(
      `INSERT INTO portfolio.messages (name, email, company, subject, message, page, is_read, created_at, legacy_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::timestamp AT TIME ZONE 'UTC', $9) ON CONFLICT (legacy_id) DO NOTHING`,
      [m.name, m.email, m.company, m.subject, m.message, m.page, !!m.is_read, m.created_at, m.id]);
    count(rowCount ? "messages: inserted" : "messages: already migrated");
  }

  /* ---------- 3. Verification (inside the same transaction) ---------- */
  log("\nVerifying…");
  const n = async (sql, p) => (await c.query(sql, p)).rows[0].n;
  const srcRev = all("SELECT id FROM revisions").map((r) => r.id);
  const srcMsg = all("SELECT id FROM messages").map((r) => r.id);
  const gotRev = await n("SELECT COUNT(*)::int AS n FROM portfolio.revisions WHERE legacy_id = ANY($1::int[])", [srcRev]);
  const gotMsg = await n("SELECT COUNT(*)::int AS n FROM portfolio.messages WHERE legacy_id = ANY($1::int[])", [srcMsg]);
  log(`  revisions: ${gotRev}/${srcRev.length} present`);
  log(`  messages : ${gotMsg}/${srcMsg.length} present`);
  if (gotRev !== srcRev.length) warn("Not every revision is present in Postgres.");
  if (gotMsg !== srcMsg.length) warn("Not every message is present in Postgres.");
  for (const u of all("SELECT email FROM users")) {
    if (!(await n("SELECT COUNT(*)::int AS n FROM portfolio.users WHERE lower(email) = lower($1)", [u.email]))) warn(`Admin ${u.email} missing.`);
  }
  // Any /uploads/ reference left in content points at a file that wasn't migrated.
  for (const r of (await c.query("SELECT key, data FROM portfolio.content")).rows) {
    const left = [...r.data.matchAll(REF)].map((m) => m[2]).filter((ref) => !urlMap.has(ref));
    if (left.length) warn(`Content "${r.key}" still references local files not found in the uploads folder: ${[...new Set(left)].join(", ")} (they now redirect through /uploads/ only if present in Blob).`);
  }
}

async function verifyFiles() {
  if (DRY || SKIP_FILES) return;
  let ok = 0;
  for (const [ref, url] of urlMap) {
    const r = await fetch(url, { method: "HEAD" });
    if (r.ok) ok++; else warn(`Blob file not reachable (${r.status}): ${ref} -> ${url}`);
  }
  log(`  files    : ${ok}/${urlMap.size} reachable in Blob`);
}

/* ---------- Run ---------- */
let exit = 0;
try {
  if (!DRY) await migrate({ log });
  else if (!(await getPool().query("SELECT to_regclass('portfolio.content') AS t")).rows[0].t) {
    throw new Error("The Postgres schema doesn't exist yet. Run `npm run db:migrate` first (or run without --dry-run).");
  }
  await migrateFiles();
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext('portfolio.sqlite-import'))");
    await migrateDb(client);
    await client.query(DRY ? "ROLLBACK" : "COMMIT");
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
  await verifyFiles();
  log("\nSummary:");
  for (const [k, v] of Object.entries(report).sort()) log(`  ${k}: ${v}`);
  if (!SKIP_FILES) log(`  files mapped to Blob: ${urlMap.size}`);
  log(problems.length ? `\nFinished with ${problems.length} warning(s) above. Review them before deleting anything.` : "\nFinished with no warnings.");
  if (DRY) log("Dry run: the database transaction was rolled back and no files were uploaded.");
  log("The SQLite file and uploads folder were not modified. Keep them until you have checked the live site.");
} catch (e) {
  console.error("\nMigration FAILED, no database changes were committed:", e.message);
  exit = 1;
} finally {
  src.close();
  await closePool();
  process.exitCode = exit;
}
