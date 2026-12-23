// End-to-end tests against a real Postgres database and two separate function processes.
//
//   TEST_DATABASE_URL=postgres://postgres:pw@localhost:5432/postgres?sslmode=disable npm test
//
// WARNING: drops and recreates the "portfolio" schema in TEST_DATABASE_URL. It refuses to run
// against a non-local host unless TEST_DATABASE_ALLOW_RESET=1. Never point it at production.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { fork } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { startFakeBlob } from "./helpers/fake-blob.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DB = process.env.TEST_DATABASE_URL;
const local = DB && ["localhost", "127.0.0.1", "::1"].includes(new URL(DB).hostname);
const skip = !DB ? "TEST_DATABASE_URL not set" : !local && process.env.TEST_DATABASE_ALLOW_RESET !== "1" ? "refusing to reset a non-local database" : false;

const ADMIN = { email: "Admin@Example.com", password: "integration-pass-123" };
const PNG = fs.readFileSync(path.join(HERE, "..", "public", "assets", "img", "logo.png"));
const DATA_DIR = path.join(os.tmpdir(), `jr-must-not-exist-${process.pid}`);

let blob, A, B, procs = [];

function startInstance(env) {
  return new Promise((ok, fail) => {
    const p = fork(path.join(HERE, "helpers", "serve-function.js"), { env, stdio: ["ignore", "inherit", "inherit", "ipc"] });
    procs.push(p);
    p.once("message", (m) => ok(`http://127.0.0.1:${m.port}`));
    p.once("exit", (c) => fail(new Error(`instance exited ${c}`)));
  });
}

/* Small HTTP client with a cookie jar. */
function client(base, ip) {
  const jar = {};
  const call = async (method, url, { json, body, headers = {}, admin = true, redirect = "manual", on } = {}) => {
    const h = { "x-forwarded-for": ip, ...headers };
    const cookie = Object.entries(jar).map(([k, v]) => `${k}=${v}`).join("; ");
    if (cookie) h.cookie = cookie;
    if (admin && method !== "GET") h["x-admin-request"] = "1";
    if (json !== undefined) { h["content-type"] = "application/json"; body = JSON.stringify(json); }
    const r = await fetch((on || base) + url, { method, headers: h, body, redirect });
    for (const sc of r.headers.getSetCookie()) {
      const [kv] = sc.split(";");
      const [k, v] = kv.split("=");
      if (v) jar[k] = v; else delete jar[k];
      if (/Max-Age=0|Expires=Thu, 01 Jan 1970/i.test(sc)) delete jar[k];
    }
    const text = await r.text();
    let data; try { data = JSON.parse(text); } catch { data = text; }
    return { status: r.status, headers: r.headers, data, raw: r.headers.getSetCookie() };
  };
  return { call, jar };
}
let ipN = 0;
const freshIp = () => `203.0.113.${++ipN}`;

before(async () => {
  if (skip) return;
  const c = new pg.Client({ connectionString: DB.replace(/[?&]sslmode=disable/, ""), ssl: false });
  await c.connect();
  await c.query("DROP SCHEMA IF EXISTS portfolio CASCADE");
  await c.end();
  blob = await startFakeBlob();
  process.env.VERCEL_BLOB_API_URL = blob.url; // for the SDK's browser client used below
  const env = {
    ...process.env, DATABASE_URL: DB, VERCEL: "1", BLOB_READ_WRITE_TOKEN: blob.token, VERCEL_BLOB_API_URL: blob.url,
    ADMIN_EMAIL: ADMIN.email, ADMIN_PASSWORD: ADMIN.password, DATA_DIR,
  };
  delete env.COOKIE_SECURE; delete env.TRUST_PROXY;
  // Schema via the real migration script.
  const m = fork(path.join(HERE, "..", "scripts", "migrate.js"), { env, stdio: "inherit" });
  assert.equal(await new Promise((ok) => m.on("exit", ok)), 0);
  [A, B] = await Promise.all([startInstance(env), startInstance(env)]);
});

after(async () => {
  for (const p of procs) p.kill();
  await blob?.close();
});

test("public pages render with security headers", { skip }, async () => {
  const v = client(A, freshIp());
  for (const p of ["/", "/work", "/about", "/methodology", "/blog", "/contact", "/work-with-me"]) {
    const r = await v.call("GET", p);
    assert.equal(r.status, 200, p);
    assert.match(r.data, /<html/i);
  }
  const r = await v.call("GET", "/");
  assert.match(r.headers.get("content-security-policy"), /default-src 'self'.*script-src 'self'/);
  assert.equal(r.headers.get("content-security-policy").includes("vercel.com"), false, "public CSP unchanged");
  assert.equal(r.headers.get("x-content-type-options"), "nosniff");
  assert.equal(r.headers.get("x-frame-options"), "SAMEORIGIN");
  assert.equal((await v.call("GET", "/nope")).status, 404);
  const legacy = await v.call("GET", "/about.html");
  assert.equal(legacy.status, 301);
  assert.equal(legacy.headers.get("location"), "/about");
  for (const p of ["/css/style.css", "/js/main.js", "/assets/img/logo.png", "/admin", "/admin/static/admin.js", "/admin/static/vendor/blob-client.js"]) {
    assert.equal((await v.call("GET", p)).status, 200, p);
  }
});

test("login, secure cookie, session shared across instances, CSRF header, logout", { skip }, async () => {
  const ip = freshIp();
  const a = client(A, ip);
  assert.equal((await a.call("POST", "/admin/api/login", { json: { email: ADMIN.email, password: "wrong-password" } })).status, 401);
  assert.equal((await a.call("GET", "/admin/api/me")).status, 401);
  const r = await a.call("POST", "/admin/api/login", { json: { email: "admin@example.COM", password: ADMIN.password } });
  assert.equal(r.status, 200);
  const sc = r.raw.find((c) => c.startsWith("jr_admin="));
  assert.match(sc, /HttpOnly/); assert.match(sc, /SameSite=Strict/); assert.match(sc, /Secure/); assert.match(sc, /Max-Age=604800/);
  // Same cookie, different process: the session lives in Postgres.
  const me = await a.call("GET", "/admin/api/me", { on: B });
  assert.equal(me.status, 200);
  assert.equal(me.data.email, ADMIN.email);
  assert.match(me.headers.get("content-security-policy"), /connect-src 'self' https:\/\/vercel\.com/);
  // Mutations without the custom header are refused.
  const noHdr = await a.call("PUT", "/admin/api/content/home", { json: { data: {} }, admin: false });
  assert.equal(noHdr.status, 403);
  assert.equal((await a.call("POST", "/admin/api/logout")).status, 200);
  assert.equal(a.jar.jr_admin, undefined);
  const b = client(B, ip);
  b.jar.jr_admin = sc.split(";")[0].split("=")[1];
  assert.equal((await b.call("GET", "/admin/api/me")).status, 401, "logged-out token is dead on every instance");
});

async function signIn(base = A) {
  const c = client(base, freshIp());
  const r = await c.call("POST", "/admin/api/login", { json: ADMIN });
  assert.equal(r.status, 200);
  return c;
}

test("content edits are visible immediately on other instances; history and restore work", { skip }, async () => {
  const a = await signIn(A);
  const cur = (await a.call("GET", "/admin/api/content/settings")).data;
  assert.equal(cur.updated_by, "seed");
  const original = cur.data.general.siteName;
  const edited = structuredClone(cur.data);
  edited.general.siteName = "Integration Site Name";
  const put = await a.call("PUT", "/admin/api/content/settings", { json: { data: edited } });
  assert.equal(put.status, 200); assert.equal(put.data.changed, true);
  assert.equal((await a.call("PUT", "/admin/api/content/settings", { json: { data: edited } })).data.changed, false, "no-op save");
  const page = await client(B, freshIp()).call("GET", "/");
  assert.match(page.data, /Integration Site Name/, "instance B shows A's save (no stale cache)");
  const meta = (await a.call("GET", "/admin/api/content/settings", { on: B })).data;
  assert.match(meta.updated_at, /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/, "same timestamp format as SQLite");
  assert.equal(meta.updated_by, ADMIN.email);
  const revs = (await a.call("GET", "/admin/api/content/settings/revisions")).data.revisions;
  assert.equal(revs.length, 1);
  const rev = (await a.call("GET", `/admin/api/revisions/${revs[0].id}`, { on: B })).data;
  assert.equal(rev.data.general.siteName, original);
  assert.equal((await a.call("POST", `/admin/api/revisions/${revs[0].id}/restore`, { on: B })).status, 200);
  assert.match((await client(A, freshIp()).call("GET", "/")).data, new RegExp(original.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.equal((await a.call("GET", "/admin/api/revisions/999999")).status, 404);
  assert.equal((await a.call("GET", "/admin/api/revisions/abc")).status, 404);
  const dash = await a.call("GET", "/admin/api/dashboard");
  assert.equal(dash.status, 200);
  assert.ok(dash.data.edits.some((e) => e.key === "settings"));
  assert.equal((await a.call("GET", "/admin/api/export")).status, 200);
});

test("projects and blog posts: publish, draft preview, slugs", { skip }, async () => {
  const a = await signIn(A);
  const posts = (await a.call("GET", "/admin/api/content/posts")).data.data;
  posts.items = [
    ...(posts.items || []),
    { title: "Hello *World*", published: true, excerpt: "e", body: "Body **text**\n\n<script>alert(1)</script>" },
    { title: "Hello World", published: false, excerpt: "draft", body: "Draft body" },
  ];
  const saved = (await a.call("PUT", "/admin/api/content/posts", { json: { data: posts } })).data.data;
  const [pub, draft] = saved.items.slice(-2);
  assert.equal(pub.slug, "hello-world"); assert.equal(draft.slug, "hello-world-2");
  const anon = client(B, freshIp());
  const p = await anon.call("GET", "/blog/hello-world");
  assert.equal(p.status, 200);
  assert.ok(!p.data.includes("<script>alert(1)</script>"), "markdown HTML is escaped");
  assert.equal((await anon.call("GET", "/blog/hello-world-2?preview")).status, 404, "drafts hidden from visitors");
  assert.equal((await a.call("GET", "/blog/hello-world-2?preview", { on: B })).status, 200, "admin can preview on any instance");
  const proj = (await a.call("GET", "/admin/api/content/projects")).data.data;
  const n = proj.items.length;
  proj.items.push({ title: "New Project", published: true, summary: "s", caseStudy: { enabled: true } });
  assert.equal((await a.call("PUT", "/admin/api/content/projects", { json: { data: proj } })).status, 200);
  assert.equal((await anon.call("GET", "/work/new-project")).status, 200);
  proj.items = proj.items.slice(0, n);
  await a.call("PUT", "/admin/api/content/projects", { json: { data: proj } });
  assert.equal((await anon.call("GET", "/work/new-project")).status, 404);
});

test("contact form → inbox → read/unread → delete; honeypot; validation", { skip }, async () => {
  const v = client(A, freshIp());
  assert.equal((await v.call("POST", "/api/contact", { json: { name: "x", email: "bad", subject: "s", message: "m" }, admin: false })).status, 400);
  assert.equal((await v.call("POST", "/api/contact", { json: { name: "Bot", email: "b@b.co", subject: "s", message: "m", website: "spam" }, admin: false })).status, 200);
  const ok = await v.call("POST", "/api/contact", { json: { name: "Visitor", email: "v@example.com", subject: "Hi", message: "Integration message", company: "Co", page: "/contact" }, admin: false });
  assert.equal(ok.status, 200);
  const a = await signIn(B);
  const list = (await a.call("GET", "/admin/api/messages")).data.messages;
  const m = list.find((x) => x.message === "Integration message");
  assert.ok(m, "message saved and listed on another instance");
  assert.ok(!list.some((x) => x.name === "Bot"), "honeypot not stored");
  assert.equal(m.is_read, 0); assert.match(m.created_at, /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/);
  assert.deepEqual(Object.keys(m).sort(), ["company", "created_at", "email", "id", "is_read", "message", "name", "page", "subject"]);
  await a.call("PATCH", `/admin/api/messages/${m.id}`, { json: { is_read: 1 } });
  assert.equal((await a.call("GET", "/admin/api/messages", { on: A })).data.messages.find((x) => x.id === m.id).is_read, 1);
  const dash = (await a.call("GET", "/admin/api/dashboard")).data;
  assert.ok(dash.messages.total >= 1);
  assert.ok(dash.recentMessages.some((x) => x.id === m.id));
  await a.call("DELETE", `/admin/api/messages/${m.id}`);
  assert.ok(!(await a.call("GET", "/admin/api/messages")).data.messages.some((x) => x.id === m.id));
});

test("rate limits are shared between instances", { skip }, async () => {
  const ip = freshIp();
  const msg = { name: "R", email: "r@example.com", subject: "s", message: "m" };
  const codes = [];
  for (let i = 0; i < 7; i++) codes.push((await client(i % 2 ? A : B, ip).call("POST", "/api/contact", { json: msg, admin: false })).status);
  assert.deepEqual(codes.slice(0, 5), [200, 200, 200, 200, 200]);
  assert.deepEqual(codes.slice(5), [429, 429]);
  assert.equal((await client(A, freshIp()).call("POST", "/api/contact", { json: msg, admin: false })).status, 200, "other visitors unaffected");
  const lip = freshIp();
  const login = [];
  for (let i = 0; i < 11; i++) login.push((await client(i % 2 ? A : B, lip).call("POST", "/admin/api/login", { json: { email: "x@y.z", password: "nope-nope-nope" } })).status);
  assert.equal(login.filter((s) => s === 401).length, 10);
  assert.equal(login[10], 429);
});

test("media: server upload, direct-to-Blob upload, signature check, redirect, in-use delete", { skip }, async () => {
  const a = await signIn(A);
  // 1. Through the server (multipart), as on Docker; stored in Blob here.
  const fd = new FormData();
  fd.append("files", new Blob([PNG], { type: "image/png" }), "Hero Image.png");
  fd.append("files", new Blob([Buffer.from("<html>not an image")], { type: "image/png" }), "evil.png");
  const up = await a.call("POST", "/admin/api/media", { body: fd });
  assert.equal(up.status, 200);
  assert.equal(up.data.files.length, 1); assert.deepEqual(up.data.rejected, ["evil.png"]);
  const f1 = up.data.files[0];
  assert.match(f1.name, /^hero-image-[0-9a-f]{6}\.png$/);
  assert.ok(f1.url.startsWith(blob.url), "served from Blob, not the function filesystem");
  assert.ok(blob.files.has(`uploads/${f1.name}`));
  const svg = new FormData();
  svg.append("files", new Blob(["<svg/>"]), "x.svg");
  assert.equal((await a.call("POST", "/admin/api/media", { body: svg })).status, 400);

  // 2. Direct browser upload with a one-file token (what the admin does on Vercel).
  const { put } = await import("@vercel/blob/client");
  const big = Buffer.concat([PNG, Buffer.alloc(6 * 1024 * 1024)]); // > 4.5 MB function body limit
  const t = (await a.call("POST", "/admin/api/media/token", { json: { name: "Big Photo.png", size: big.length } })).data;
  assert.equal(t.direct, true); assert.equal(t.contentType, "image/png");
  await put(t.pathname, big, { access: "public", token: t.token, contentType: t.contentType });
  await assert.rejects(put("uploads/other-name.png", PNG, { access: "public", token: t.token, contentType: "image/png" }), /pathname/i, "token bound to its pathname");
  const ver = await a.call("POST", "/admin/api/media/verify", { json: { name: t.name } });
  assert.equal(ver.status, 200); assert.equal(ver.data.size, big.length);
  assert.equal((await a.call("POST", "/admin/api/media/token", { json: { name: "x.html", size: 10 } })).status, 400);
  assert.equal((await a.call("POST", "/admin/api/media/token", { json: { name: "x.png", size: 16 * 1024 * 1024 } })).status, 400);
  // A fake "PNG" uploaded directly is caught by verify and removed.
  const t2 = (await a.call("POST", "/admin/api/media/token", { json: { name: "fake.png", size: 20 } })).data;
  await put(t2.pathname, Buffer.from("<html>fake image..."), { access: "public", token: t2.token, contentType: "image/png" });
  const bad = await a.call("POST", "/admin/api/media/verify", { json: { name: t2.name } });
  assert.equal(bad.status, 400); assert.equal(bad.data.rejected, true);
  assert.ok(!blob.files.has(t2.pathname), "rejected file deleted");
  assert.equal((await a.call("POST", "/admin/api/media/verify", { json: { name: "../../etc.png" } })).status, 400);

  // 3. Listing (from another instance), legacy /uploads redirect.
  const media = (await a.call("GET", "/admin/api/media", { on: B })).data.files;
  assert.ok(media.some((f) => f.name === f1.name && !f.builtIn));
  assert.ok(media.some((f) => f.name === t.name));
  assert.ok(media.some((f) => f.builtIn && f.url === "/assets/img/logo.png"));
  const redir = await client(B, freshIp()).call("GET", `/uploads/${f1.name}`);
  assert.equal(redir.status, 302); assert.equal(redir.headers.get("location"), f1.url);
  assert.equal((await client(B, freshIp()).call("GET", "/uploads/missing-000000.png")).status, 404);

  // 4. In-use protection, then forced delete.
  const s = (await a.call("GET", "/admin/api/content/settings")).data.data;
  s.general.logo = f1.url;
  await a.call("PUT", "/admin/api/content/settings", { json: { data: s } });
  assert.match((await client(A, freshIp()).call("GET", "/")).data, new RegExp(f1.url.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")), "uploaded image shown on the site");
  const del = await a.call("DELETE", `/admin/api/media/${f1.name}`);
  assert.equal(del.status, 409); assert.ok(del.data.usedIn.length);
  assert.equal((await a.call("DELETE", `/admin/api/media/${f1.name}?force=1`, { on: B })).status, 200);
  assert.ok(!blob.files.has(`uploads/${f1.name}`));
  assert.equal((await a.call("DELETE", `/admin/api/media/${f1.name}`)).status, 404);
  assert.equal((await a.call("DELETE", `/admin/api/media/${t.name}`)).status, 200);
});

test("concurrent writes from both instances stay consistent", { skip }, async () => {
  const a = await signIn(A);
  const b = client(B, freshIp()); Object.assign(b.jar, a.jar);
  const base = (await a.call("GET", "/admin/api/content/about")).data.data;
  const saves = Array.from({ length: 16 }, (_, i) => {
    const d = structuredClone(base); d.__concurrency = i;
    return (i % 2 ? a : b).call("PUT", "/admin/api/content/about", { json: { data: d } });
  });
  const res = await Promise.all(saves);
  assert.ok(res.every((r) => r.status === 200));
  const revs = (await a.call("GET", "/admin/api/content/about/revisions")).data.revisions;
  assert.equal(revs.length, 16, "every save kept exactly one revision (first save's revision is the seed)");
  const msgs = await Promise.all(Array.from({ length: 12 }, (_, i) =>
    client(i % 2 ? A : B, freshIp()).call("POST", "/api/contact", { json: { name: `C${i}`, email: "c@example.com", subject: "c", message: `concurrent ${i}` }, admin: false })));
  assert.ok(msgs.every((r) => r.status === 200));
  const inbox = (await a.call("GET", "/admin/api/messages")).data.messages;
  assert.equal(inbox.filter((m) => m.message.startsWith("concurrent ")).length, 12);
  await a.call("PUT", "/admin/api/content/about", { json: { data: base } });
});

test("version history is capped at 50 per section", { skip }, async () => {
  const a = await signIn(B);
  const base = (await a.call("GET", "/admin/api/content/methodology")).data.data;
  for (let i = 0; i < 53; i++) {
    const d = structuredClone(base); d.__n = i;
    await a.call("PUT", "/admin/api/content/methodology", { json: { data: d } });
  }
  assert.equal((await a.call("GET", "/admin/api/content/methodology/revisions")).data.revisions.length, 50);
});

test("account: email and password change; other sessions revoked", { skip }, async () => {
  const a = await signIn(A);
  const b = await signIn(B);
  assert.equal((await a.call("POST", "/admin/api/account/password", { json: { current: "wrong", next: "x".repeat(12) } })).status, 400);
  assert.equal((await a.call("POST", "/admin/api/account/password", { json: { current: ADMIN.password, next: "short" } })).status, 400);
  assert.equal((await a.call("POST", "/admin/api/account/password", { json: { current: ADMIN.password, next: "new-password-456" } })).status, 200);
  assert.equal((await b.call("GET", "/admin/api/me")).status, 401, "other device signed out");
  assert.equal((await a.call("GET", "/admin/api/me", { on: B })).status, 200, "this device stays signed in");
  assert.equal((await a.call("POST", "/admin/api/account/email", { json: { email: "new@example.com", password: "new-password-456" } })).status, 200);
  const c = client(B, freshIp());
  assert.equal((await c.call("POST", "/admin/api/login", { json: { email: "NEW@example.com", password: "new-password-456" } })).status, 200);
  // put things back for other tests
  await a.call("POST", "/admin/api/account/email", { json: { email: ADMIN.email, password: "new-password-456" } });
  await a.call("POST", "/admin/api/account/password", { json: { current: "new-password-456", next: ADMIN.password } });
});

test("nothing was written to the local filesystem", { skip }, () => {
  assert.equal(fs.existsSync(DATA_DIR), false);
});
