import crypto from "node:crypto";
import { db } from "./db.js";

const SESSION_DAYS = 7;
const COOKIE = "jr_admin";
export const MIN_PASSWORD = 10;

/* ---------- Passwords (scrypt) ---------- */
export function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString("base64")}$${hash.toString("base64")}`;
}
export function verifyPassword(pw, stored) {
  const [alg, saltB64, hashB64] = String(stored).split("$");
  if (alg !== "scrypt") return false;
  const expected = Buffer.from(hashB64, "base64");
  const actual = crypto.scryptSync(pw, Buffer.from(saltB64, "base64"), expected.length, { N: 16384, r: 8, p: 1 });
  return crypto.timingSafeEqual(actual, expected);
}

/* ---------- First admin from environment ---------- */
export function ensureAdmin() {
  const count = db.prepare("SELECT COUNT(*) AS n FROM users").get().n;
  if (count > 0) return;
  const email = (process.env.ADMIN_EMAIL || "").trim();
  const pw = process.env.ADMIN_PASSWORD || "";
  if (!email || pw.length < MIN_PASSWORD) {
    console.warn(`[auth] No admin account yet. Set ADMIN_EMAIL and ADMIN_PASSWORD (min ${MIN_PASSWORD} chars) and restart.`);
    return;
  }
  db.prepare("INSERT INTO users (email, pass_hash) VALUES (?, ?)").run(email, hashPassword(pw));
  console.log(`[auth] Created admin account for ${email}.`);
}

/* ---------- Sessions ---------- */
const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");

export function createSession(res, userId, secure) {
  const token = crypto.randomBytes(32).toString("base64url");
  const expires = Date.now() + SESSION_DAYS * 864e5;
  db.prepare("DELETE FROM sessions WHERE expires_at < ?").run(Date.now());
  db.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)").run(sha(token), userId, expires);
  res.cookie(COOKIE, token, {
    httpOnly: true, sameSite: "strict", secure, path: "/", maxAge: SESSION_DAYS * 864e5,
  });
}

export function destroySession(req, res) {
  const token = req.cookies?.[COOKIE];
  if (token) db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(sha(token));
  res.clearCookie(COOKIE, { path: "/" });
}

export function currentUser(req) {
  const token = req.cookies?.[COOKIE];
  if (!token) return null;
  const row = db.prepare(`SELECT u.id, u.email FROM sessions s JOIN users u ON u.id = s.user_id
                          WHERE s.token_hash = ? AND s.expires_at > ?`).get(sha(token), Date.now());
  return row || null;
}

export function revokeOtherSessions(userId, req) {
  const keep = req.cookies?.[COOKIE] ? sha(req.cookies[COOKIE]) : "";
  db.prepare("DELETE FROM sessions WHERE user_id = ? AND token_hash != ?").run(userId, keep);
}

/* Minimal cookie parser (avoids another dependency). */
export function cookies(req, _res, next) {
  req.cookies = {};
  for (const part of (req.headers.cookie || "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0) req.cookies[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  next();
}

/* API guard. Mutations also require a custom header, which a cross-site
   form can't send without a CORS preflight (CSRF defence on top of SameSite). */
export function requireAuth(req, res, next) {
  const user = currentUser(req);
  if (!user) return res.status(401).json({ error: "Not signed in." });
  if (req.method !== "GET" && req.get("X-Admin-Request") !== "1") {
    return res.status(403).json({ error: "Missing request header." });
  }
  req.user = user;
  next();
}

/* ---------- Simple in-memory rate limiter ---------- */
export function rateLimit({ windowMs, max, message }) {
  const hits = new Map();
  return (req, res, next) => {
    const now = Date.now();
    const key = req.ip;
    const list = (hits.get(key) || []).filter((t) => now - t < windowMs);
    if (list.length >= max) return res.status(429).json({ error: message });
    list.push(now);
    hits.set(key, list);
    if (hits.size > 5000) hits.clear();
    next();
  };
}
