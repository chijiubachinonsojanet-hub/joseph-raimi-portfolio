// SQLite storage (built into Node, no native modules needed).
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

export const DATA_DIR = path.resolve(process.env.DATA_DIR || "./data");
export const UPLOAD_DIR = path.join(DATA_DIR, "uploads");
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

export const db = new DatabaseSync(path.join(DATA_DIR, "portfolio.db"));
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS content (
    key        TEXT PRIMARY KEY,
    data       TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_by TEXT
  );
  CREATE TABLE IF NOT EXISTS revisions (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    key        TEXT NOT NULL,
    data       TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    created_by TEXT
  );
  CREATE INDEX IF NOT EXISTS revisions_key ON revisions (key, id DESC);

  CREATE TABLE IF NOT EXISTS users (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    email      TEXT NOT NULL UNIQUE COLLATE NOCASE,
    pass_hash  TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id    INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS messages (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    name       TEXT NOT NULL,
    email      TEXT NOT NULL,
    company    TEXT,
    subject    TEXT,
    message    TEXT NOT NULL,
    page       TEXT,
    is_read    INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

const MAX_REVISIONS_PER_KEY = 50;

export function getContent(key) {
  const row = db.prepare("SELECT data FROM content WHERE key = ?").get(key);
  return row ? JSON.parse(row.data) : null;
}

export function getContentMeta() {
  return db.prepare("SELECT key, updated_at, updated_by FROM content").all();
}

export function setContent(key, data, by) {
  const json = JSON.stringify(data);
  const prev = db.prepare("SELECT data FROM content WHERE key = ?").get(key);
  if (prev && prev.data === json) return false;
  db.exec("BEGIN");
  try {
    if (prev) {
      db.prepare("INSERT INTO revisions (key, data, created_by) VALUES (?, ?, ?)").run(key, prev.data, by || null);
      db.prepare(`DELETE FROM revisions WHERE key = ? AND id NOT IN
                  (SELECT id FROM revisions WHERE key = ? ORDER BY id DESC LIMIT ?)`).run(key, key, MAX_REVISIONS_PER_KEY);
    }
    db.prepare(`INSERT INTO content (key, data, updated_at, updated_by) VALUES (?, ?, datetime('now'), ?)
                ON CONFLICT (key) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at, updated_by = excluded.updated_by`)
      .run(key, json, by || null);
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  return true;
}

export function listRevisions(key) {
  return db.prepare("SELECT id, created_at, created_by FROM revisions WHERE key = ? ORDER BY id DESC").all(key);
}

export function getRevision(id) {
  const row = db.prepare("SELECT key, data FROM revisions WHERE id = ?").get(id);
  return row ? { key: row.key, data: JSON.parse(row.data) } : null;
}
