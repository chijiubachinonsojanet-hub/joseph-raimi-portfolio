import crypto from "node:crypto";
import { promisify } from "node:util";
import { query } from "./db.js";

const SESSION_DAYS = 7;
export const COOKIE = "jr_admin";
export const MIN_PASSWORD = 10;

/* ---------- Passwords (scrypt) ----------
   Same parameters and stored format as before, so existing hashes keep working.
   Async so hashing doesn't block other requests handled by the same instance. */
const scrypt = promisify(crypto.scrypt);
const SCRYPT = { N: 16384, r: 8, p: 1 };

export async function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = await scrypt(pw, salt, 64, SCRYPT);
  return `scrypt$${salt.toString("base64")}$${hash.toString("base64")}`;
}
export async function verifyPassword(pw, stored) {
  const [alg, saltB64, hashB64] = String(stored).split("$");
  if (alg !== "scrypt" || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, "base64");
  const actual = await scrypt(pw, Buffer.from(saltB64, "base64"), expected.length, SCRYPT);
  return crypto.timingSafeEqual(actual, expected);
}

/* ---------- Users ---------- */
export async function countUsers() {
  return (await query("SELECT COUNT(*)::int AS n FROM portfolio.users")).rows[0].n;
}
export async function findUserByEmail(email) {
  const { rows } = await query("SELECT id, email, pass_hash FROM portfolio.users WHERE lower(email) = lower($1)", [email]);
  return rows[0] || null;
}
export async function getPassHash(userId) {
  const { rows } = await query("SELECT pass_hash FROM portfolio.users WHERE id = $1", [userId]);
  return rows[0]?.pass_hash;
}
export async function setPassword(userId, pw) {
  await query("UPDATE portfolio.users SET pass_hash = $1 WHERE id = $2", [await hashPassword(pw), userId]);
}
/* Returns false if the email belongs to another account. */
export async function setEmail(userId, email) {
  try {
    await query("UPDATE portfolio.users SET email = $1 WHERE id = $2", [email, userId]);
    return true;
  } catch (e) {
    if (e.code === "23505") return false; // unique_violation
    throw e;
  }
}

/* ---------- First admin from environment ---------- */
export async function ensureAdmin(env = process.env) {
  if ((await countUsers()) > 0) return;
  const email = (env.ADMIN_EMAIL || "").trim();
  const pw = env.ADMIN_PASSWORD || "";
  if (!email || pw.length < MIN_PASSWORD) {
    console.warn(`[auth] No admin account yet. Set ADMIN_EMAIL and ADMIN_PASSWORD (min ${MIN_PASSWORD} chars) and restart/redeploy.`);
    return;
  }
  // Only inserts while the table is still empty, so concurrent cold starts can't create two admins.
  const { rowCount } = await query(
    `INSERT INTO portfolio.users (email, pass_hash)
     SELECT $1, $2 WHERE NOT EXISTS (SELECT 1 FROM portfolio.users) ON CONFLICT DO NOTHING`,
    [email, await hashPassword(pw)]);
  if (rowCount) console.log("[auth] Created the first admin account from ADMIN_EMAIL.");
}

/* ---------- Sessions ---------- */
export const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");

export async function createSession(res, userId, secure) {
  const token = crypto.randomBytes(32).toString("base64url");
  const expires = Date.now() + SESSION_DAYS * 864e5;
  await query("DELETE FROM portfolio.sessions WHERE expires_at < $1", [Date.now()]);
  await query("INSERT INTO portfolio.sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)", [sha(token), userId, expires]);
  res.cookie(COOKIE, token, {
    httpOnly: true, sameSite: "strict", secure, path: "/", maxAge: SESSION_DAYS * 864e5,
  });
}

export async function destroySession(req, res, secure) {
  const token = req.cookies?.[COOKIE];
  if (token) await query("DELETE FROM portfolio.sessions WHERE token_hash = $1", [sha(token)]);
  res.clearCookie(COOKIE, { httpOnly: true, sameSite: "strict", secure, path: "/" });
}

export async function currentUser(req) {
  const token = req.cookies?.[COOKIE];
  if (!token) return null;
  if (req._user !== undefined) return req._user; // once per request
  const { rows } = await query(
    `SELECT u.id, u.email FROM portfolio.sessions s JOIN portfolio.users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > $2`, [sha(token), Date.now()]);
  req._user = rows[0] || null;
  return req._user;
}

export async function revokeOtherSessions(userId, req) {
  const keep = req.cookies?.[COOKIE] ? sha(req.cookies[COOKIE]) : "";
  await query("DELETE FROM portfolio.sessions WHERE user_id = $1 AND token_hash != $2", [userId, keep]);
}

/* Minimal cookie parser (avoids another dependency). */
export function cookies(req, _res, next) {
  req.cookies = {};
  for (const part of (req.headers.cookie || "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0) {
      try { req.cookies[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim()); }
      catch { /* ignore malformed cookie */ }
    }
  }
  next();
}

/* API guard. Mutations also require a custom header, which a cross-site
   form can't send without a CORS preflight (CSRF defence on top of SameSite). */
export async function requireAuth(req, res, next) {
  const user = await currentUser(req);
  if (!user) return res.status(401).json({ error: "Not signed in." });
  if (req.method !== "GET" && req.get("X-Admin-Request") !== "1") {
    return res.status(403).json({ error: "Missing request header." });
  }
  req.user = user;
  next();
}

/* ---------- Rate limiter (shared through the database) ----------
   Serverless instances don't share memory, so an in-memory limiter would reset on every
   cold start and be multiplied by the number of instances. This keeps the same limits
   using a sliding-window estimate over two fixed windows stored in Postgres. */
export function rateLimit({ bucket, windowMs, max, message }) {
  return async (req, res, next) => {
    const now = Date.now();
    const windowStart = now - (now % windowMs);
    const key = sha(`${bucket}:${req.ip || "unknown"}`);
    const { rows } = await query(
      `WITH cur AS (
         INSERT INTO portfolio.rate_limits (bucket, key, window_start, hits) VALUES ($1, $2, $3, 1)
         ON CONFLICT (bucket, key, window_start) DO UPDATE SET hits = portfolio.rate_limits.hits + 1
         RETURNING hits)
       SELECT (SELECT hits FROM cur) AS cur,
              COALESCE((SELECT hits FROM portfolio.rate_limits WHERE bucket = $1 AND key = $2 AND window_start = $4), 0) AS prev`,
      [bucket, key, windowStart, windowStart - windowMs]);
    const elapsed = (now - windowStart) / windowMs;
    const estimate = rows[0].prev * (1 - elapsed) + rows[0].cur;
    if (Math.random() < 0.02) {
      query("DELETE FROM portfolio.rate_limits WHERE window_start < $1", [now - 864e5]).catch(() => {});
    }
    if (estimate > max) return res.status(429).json({ error: message });
    next();
  };
}
