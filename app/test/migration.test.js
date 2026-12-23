// Tests scripts/migrate-from-sqlite.js: builds a database with the ORIGINAL SQLite schema,
// migrates it twice (must be idempotent) and checks content, history, users, sessions,
// messages and files. Needs TEST_DATABASE_URL (local; the "portfolio" schema is reset).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { fork } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { startFakeBlob } from "./helpers/fake-blob.js";
import { hashPassword, verifyPassword } from "../lib/auth.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DB = process.env.TEST_DATABASE_URL;
const local = DB && ["localhost", "127.0.0.1", "::1"].includes(new URL(DB).hostname);
const skip = !DB ? "TEST_DATABASE_URL not set" : !local && process.env.TEST_DATABASE_ALLOW_RESET !== "1" ? "refusing to reset a non-local database" : false;
const PNG = fs.readFileSync(path.join(HERE, "..", "public", "assets", "img", "logo.png"));

let dir, sqlitePath, blob, pgc, sqliteHash;
const sha = (f) => crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex");

function run(args) {
  return new Promise((ok) => {
    let out = "";
    const p = fork(path.join(HERE, "..", "scripts", "migrate-from-sqlite.js"), args, {
      env: { ...process.env, DATABASE_URL: DB, BLOB_READ_WRITE_TOKEN: blob.token, VERCEL_BLOB_API_URL: blob.url },
      stdio: ["ignore", "pipe", "pipe", "ipc"], execArgv: ["--disable-warning=ExperimentalWarning"],
    });
    p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (out += d));
    p.on("exit", (code) => ok({ code, out }));
  });
}

before(async () => {
  if (skip) return;
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "jr-mig-"));
  fs.mkdirSync(path.join(dir, "uploads"));
  fs.writeFileSync(path.join(dir, "uploads", "logo-abc123.png"), PNG);
  fs.writeFileSync(path.join(dir, "uploads", "evil-000000.png"), "<html>");
  sqlitePath = path.join(dir, "portfolio.db");
  const s = new DatabaseSync(sqlitePath);
  // Original schema, verbatim from the pre-migration lib/db.js.
  s.exec(`
    CREATE TABLE content (key TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT (datetime('now')), updated_by TEXT);
    CREATE TABLE revisions (id INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT NOT NULL, data TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')), created_by TEXT);
    CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL UNIQUE COLLATE NOCASE, pass_hash TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')));
    CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE, expires_at INTEGER NOT NULL);
    CREATE TABLE messages (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, email TEXT NOT NULL, company TEXT, subject TEXT, message TEXT NOT NULL, page TEXT, is_read INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')));`);
  const settings = { general: { siteName: "Old Site", logo: "/uploads/logo-abc123.png", external: "https://other.example/uploads/logo-abc123.png" } };
  const posts = { items: [{ title: "Old", slug: "old", published: true, body: "![x](/uploads/logo-abc123.png) and [doc](/uploads/missing-111111.pdf)" }] };
  s.prepare("INSERT INTO content VALUES (?, ?, '2025-01-02 03:04:05', 'old@example.com')").run("settings", JSON.stringify(settings));
  s.prepare("INSERT INTO content VALUES (?, ?, '2025-01-02 03:04:06', 'old@example.com')").run("posts", JSON.stringify(posts));
  s.prepare("INSERT INTO revisions (key, data, created_at, created_by) VALUES ('settings', ?, '2025-01-01 00:00:00', 'seed')").run(JSON.stringify({ general: { logo: "/uploads/logo-abc123.png" } }));
  s.prepare("INSERT INTO revisions (key, data, created_at, created_by) VALUES ('settings', '{}', '2025-01-01 00:00:01', 'old@example.com')").run();
  s.prepare("INSERT INTO users (email, pass_hash, created_at) VALUES ('Old@Example.com', ?, '2024-12-31 10:00:00')").run(await hashPassword("old-password-123"));
  s.prepare("INSERT INTO sessions VALUES ('live-token-hash', 1, ?)").run(Date.now() + 864e5);
  s.prepare("INSERT INTO sessions VALUES ('expired-token-hash', 1, ?)").run(Date.now() - 1000);
  s.prepare("INSERT INTO messages (name, email, subject, message, is_read, created_at) VALUES ('Ada', 'ada@example.com', 'S1', 'First', 1, '2025-02-01 09:00:00')").run();
  s.prepare("INSERT INTO messages (name, email, company, subject, message, page, created_at) VALUES ('Bo', 'bo@example.com', 'Co', 'S2', 'Second', '/contact', '2025-02-02 09:00:00')").run();
  s.close();
  sqliteHash = sha(sqlitePath);

  blob = await startFakeBlob();
  pgc = new pg.Client({ connectionString: DB.replace(/[?&]sslmode=disable/, ""), ssl: false });
  await pgc.connect();
  await pgc.query("DROP SCHEMA IF EXISTS portfolio CASCADE");
});

after(async () => {
  await pgc?.end();
  await blob?.close();
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
});

test("dry run writes nothing", { skip }, async () => {
  const m = await run(["--sqlite", sqlitePath, "--dry-run"]);
  assert.equal(m.code, 1, "dry run needs the schema to exist");
  assert.match(m.out, /db:migrate/);
  const mig = fork(path.join(HERE, "..", "scripts", "migrate.js"), { env: { ...process.env, DATABASE_URL: DB }, stdio: "ignore" });
  await new Promise((ok) => mig.on("exit", ok));
  const r = await run(["--sqlite", sqlitePath, "--dry-run"]);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /DRY RUN/);
  assert.equal((await pgc.query("SELECT COUNT(*)::int n FROM portfolio.content")).rows[0].n, 0);
  assert.equal(blob.files.size, 0);
});

test("migrates everything, rewrites file references, and is repeatable", { skip }, async () => {
  // Simulate the new app having started first: seeded content + an env-created admin.
  await pgc.query("INSERT INTO portfolio.content (key, data, updated_by) VALUES ('settings', '{\"general\":{}}', 'seed')");
  const first = await run(["--sqlite", sqlitePath]);
  assert.equal(first.code, 0, first.out);
  assert.match(first.out, /bad signature: evil-000000\.png/);
  assert.match(first.out, /missing-111111\.pdf/, "reports references to files that don't exist");

  const url = `${blob.url}/files/uploads/logo-abc123.png`;
  assert.ok(blob.files.has("uploads/logo-abc123.png"));
  assert.ok(!blob.files.has("uploads/evil-000000.png"));
  const settings = JSON.parse((await pgc.query("SELECT data FROM portfolio.content WHERE key='settings'")).rows[0].data);
  assert.equal(settings.general.siteName, "Old Site", "seed row replaced by the real content");
  assert.equal(settings.general.logo, url);
  assert.equal(settings.general.external, "https://other.example/uploads/logo-abc123.png", "other hosts untouched");
  const posts = JSON.parse((await pgc.query("SELECT data FROM portfolio.content WHERE key='posts'")).rows[0].data);
  assert.equal(posts.items[0].body, `![x](${url}) and [doc](/uploads/missing-111111.pdf)`);
  const meta = (await pgc.query("SELECT to_char(updated_at AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS') t, updated_by FROM portfolio.content WHERE key='posts'")).rows[0];
  assert.deepEqual(meta, { t: "2025-01-02 03:04:06", updated_by: "old@example.com" });

  const revs = (await pgc.query("SELECT legacy_id, data, created_by FROM portfolio.revisions ORDER BY legacy_id")).rows;
  assert.equal(revs.length, 2);
  assert.ok(revs[0].data.includes(url), "history references rewritten too");
  const users = (await pgc.query("SELECT id, email, pass_hash FROM portfolio.users")).rows;
  assert.equal(users.length, 1);
  assert.ok(await verifyPassword("old-password-123", users[0].pass_hash), "old password still works");
  const sessions = (await pgc.query("SELECT token_hash, user_id FROM portfolio.sessions")).rows;
  assert.deepEqual(sessions, [{ token_hash: "live-token-hash", user_id: users[0].id }], "only unexpired sessions");
  const msgs = (await pgc.query("SELECT name, company, page, is_read, legacy_id, to_char(created_at AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS') t FROM portfolio.messages ORDER BY legacy_id")).rows;
  assert.deepEqual(msgs.map((m) => [m.name, m.is_read, m.legacy_id, m.t]), [["Ada", true, 1, "2025-02-01 09:00:00"], ["Bo", false, 2, "2025-02-02 09:00:00"]]);

  // Second run: nothing duplicated.
  const second = await run(["--sqlite", sqlitePath]);
  assert.equal(second.code, 0, second.out);
  assert.match(second.out, /content: already identical: 2/);
  assert.match(second.out, /revisions: already migrated: 2/);
  assert.match(second.out, /messages: already migrated: 2/);
  for (const [t, n] of [["content", 2], ["revisions", 2], ["users", 1], ["sessions", 1], ["messages", 2]]) {
    assert.equal((await pgc.query(`SELECT COUNT(*)::int n FROM portfolio.${t}`)).rows[0].n, n, t);
  }
  assert.equal(sha(sqlitePath), sqliteHash, "SQLite file untouched");
  assert.ok(fs.existsSync(path.join(dir, "uploads", "logo-abc123.png")), "local files untouched");
});

test("content edited in the new system is kept unless --force-content", { skip }, async () => {
  await pgc.query(`UPDATE portfolio.content SET data = '{"general":{"siteName":"Newer"}}', updated_by = 'new@example.com' WHERE key = 'settings'`);
  const r = await run(["--sqlite", sqlitePath]);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /already edited in the new database/);
  assert.match((await pgc.query("SELECT data FROM portfolio.content WHERE key='settings'")).rows[0].data, /Newer/);
  const f = await run(["--sqlite", sqlitePath, "--force-content"]);
  assert.equal(f.code, 0, f.out);
  assert.match((await pgc.query("SELECT data FROM portfolio.content WHERE key='settings'")).rows[0].data, /Old Site/);
  const backup = await pgc.query("SELECT data FROM portfolio.revisions WHERE created_by = 'migration-backup'");
  assert.match(backup.rows[0].data, /Newer/, "replaced value kept in history");
});
