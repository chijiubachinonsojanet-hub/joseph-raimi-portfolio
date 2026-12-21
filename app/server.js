import express from "express";
import multer from "multer";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { db, UPLOAD_DIR, getContentMeta, listRevisions, getRevision, setContent, getContent } from "./lib/db.js";
import { sections, getSection } from "./lib/schema.js";
import { seedContent, loadAll, invalidate, normalise, esc, fmt, md, lines, href, isExternal } from "./lib/content.js";
import { icons, socialIcons } from "./lib/icons.js";
import {
  cookies, ensureAdmin, requireAuth, rateLimit, currentUser, createSession, destroySession,
  verifyPassword, hashPassword, revokeOtherSessions, MIN_PASSWORD,
} from "./lib/auth.js";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, "public");
const PORT = Number(process.env.PORT) || 3000;
const COOKIE_SECURE = process.env.COOKIE_SECURE === "true";

seedContent();
ensureAdmin();

const app = express();
app.disable("x-powered-by");
app.set("view engine", "ejs");
app.set("views", path.join(ROOT, "views"));
if (process.env.TRUST_PROXY) app.set("trust proxy", Number(process.env.TRUST_PROXY) || 1);

/* ---------- Security headers ---------- */
app.use((req, res, next) => {
  res.set({
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "SAMEORIGIN",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    "Content-Security-Policy": [
      "default-src 'self'",
      "img-src 'self' data: https:",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com",
      "script-src 'self'",
      "connect-src 'self'",
      "frame-src 'self'",
      "frame-ancestors 'self'",
      "form-action 'self'",
      "base-uri 'self'",
      "object-src 'none'",
    ].join("; "),
  });
  next();
});
app.use(cookies);

/* ---------- Static files ---------- */
const assetVersion = (() => {
  const h = crypto.createHash("md5");
  for (const f of ["css/style.css", "js/main.js"]) {
    try { h.update(fs.readFileSync(path.join(PUBLIC, f))); } catch { /* ignore */ }
  }
  return h.digest("hex").slice(0, 8);
})();
app.use("/css", express.static(path.join(PUBLIC, "css"), { maxAge: "30d" }));
app.use("/js", express.static(path.join(PUBLIC, "js"), { maxAge: "30d" }));
app.use("/assets", express.static(path.join(PUBLIC, "assets"), { maxAge: "30d" }));
// Uploads are restricted to PNG/JPG/WEBP/GIF/PDF (checked by extension and file signature),
// and served with nosniff, so they can't be interpreted as HTML or script.
app.use("/uploads", express.static(UPLOAD_DIR, { maxAge: "7d" }));
app.use("/admin/static", express.static(path.join(ROOT, "admin"), { maxAge: 0 }));

/* ---------- Public pages ---------- */
const helpers = { esc, fmt, md, lines, href, isExternal, icons, socialIcons };

function render(req, res, view, locals = {}, status = 200) {
  const c = loadAll();
  res.status(status).render(view, {
    c, s: c.settings, h: helpers, year: new Date().getFullYear(),
    currentPath: req.path.replace(/\/+$/, "") || "/", assetVersion, seo: {}, ...locals,
  });
}
const published = (key) => (loadAll()[key]?.items || []).filter((x) => x.published);

app.get("/", (req, res) => render(req, res, "home", { seo: loadAll().home.seo || {}, projects: published("projects") }));
app.get("/work", (req, res) => render(req, res, "work", { seo: loadAll().workPage.seo || {}, projects: published("projects") }));
app.get("/work/:slug", (req, res, next) => {
  const p = published("projects").find((x) => x.slug === req.params.slug && x.caseStudy?.enabled);
  if (!p) return next();
  render(req, res, "project", { p, seo: { title: p.seo?.title || `${p.title} | ${loadAll().settings.general.siteName}`, description: p.seo?.description || p.summary } });
});
app.get("/about", (req, res) => render(req, res, "about", { seo: loadAll().about.seo || {} }));
app.get("/methodology", (req, res) => render(req, res, "methodology", { seo: loadAll().methodology.seo || {} }));
app.get("/blog", (req, res) => render(req, res, "blog", { seo: loadAll().blogPage.seo || {}, posts: published("posts") }));
app.get("/blog/:slug", (req, res, next) => {
  const all = loadAll().posts?.items || [];
  let p = all.find((x) => x.slug === req.params.slug && x.published);
  let isPreview = false;
  if (!p && "preview" in req.query && currentUser(req)) {
    p = all.find((x) => x.slug === req.params.slug);
    isPreview = !!p;
  }
  if (!p) return next();
  const plain = String(p.title || "").replace(/\*/g, "");
  render(req, res, "post", {
    p, isPreview, noindex: isPreview,
    seo: { title: p.seo?.title || `${plain} | ${loadAll().settings.general.siteName}`, description: p.seo?.description || p.excerpt },
  });
});
app.get("/contact", (req, res) => {
  const page = loadAll().contactPage.contact || {};
  render(req, res, "contact", { page, seo: page.seo || {} });
});
app.get("/work-with-me", (req, res) => {
  const page = loadAll().contactPage.workWithMe || {};
  render(req, res, "contact", { page, seo: page.seo || {} });
});

/* Old static-site addresses keep working. */
const legacy = {
  "/index.html": "/", "/work.html": "/work", "/about.html": "/about", "/methodology.html": "/methodology",
  "/contact.html": "/contact", "/work-with-me.html": "/work-with-me", "/blog.html": "/blog", "/blog-post.html": "/blog",
  "/project-patient-privacy.html": "/work/protecting-patient-privacy",
};
for (const [from, to] of Object.entries(legacy)) app.get(from, (req, res) => res.redirect(301, to));

/* ---------- Contact form ---------- */
const contactLimiter = rateLimit({ windowMs: 10 * 60e3, max: 5, message: "Too many messages. Please try again in a few minutes." });
app.post("/api/contact", express.json({ limit: "20kb" }), contactLimiter, (req, res) => {
  const b = req.body || {};
  if (b.website) return res.json({ ok: true }); // honeypot: pretend success to bots
  const clean = (v, max) => String(v ?? "").trim().slice(0, max);
  const msg = {
    name: clean(b.name, 120), email: clean(b.email, 200), company: clean(b.company, 160),
    subject: clean(b.subject, 200), message: clean(b.message, 5000), page: clean(b.page, 100),
  };
  if (!msg.name || !msg.message || !msg.subject) return res.status(400).json({ error: "Please fill in your name, subject and message." });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(msg.email)) return res.status(400).json({ error: "Please enter a valid email address." });
  db.prepare("INSERT INTO messages (name, email, company, subject, message, page) VALUES (?, ?, ?, ?, ?, ?)")
    .run(msg.name, msg.email, msg.company, msg.subject, msg.message, msg.page);
  res.json({ ok: true });
});

/* ================= ADMIN ================= */
const adminPage = path.join(ROOT, "admin", "index.html");
app.get(["/admin", "/admin/"], (req, res) => {
  res.set("Cache-Control", "no-store");
  res.sendFile(adminPage);
});

const api = express.Router();
api.use(express.json({ limit: "4mb" }));
api.use((req, res, next) => { res.set("Cache-Control", "no-store"); next(); });

/* --- Auth --- */
const loginLimiter = rateLimit({ windowMs: 15 * 60e3, max: 10, message: "Too many sign-in attempts. Please wait 15 minutes." });
api.post("/login", loginLimiter, (req, res) => {
  const { email, password } = req.body || {};
  const user = db.prepare("SELECT id, email, pass_hash FROM users WHERE email = ?").get(String(email || "").trim());
  // Verify against a dummy hash when the user doesn't exist, to keep timing similar.
  const ok = verifyPassword(String(password || ""), user?.pass_hash || DUMMY_HASH) && !!user;
  if (!ok) return res.status(401).json({ error: "Incorrect email or password." });
  createSession(res, user.id, COOKIE_SECURE);
  res.json({ email: user.email });
});
const DUMMY_HASH = hashPassword(crypto.randomBytes(16).toString("hex"));

api.post("/logout", (req, res) => { destroySession(req, res); res.json({ ok: true }); });
api.get("/me", (req, res) => {
  const u = currentUser(req);
  const hasUsers = db.prepare("SELECT COUNT(*) AS n FROM users").get().n > 0;
  if (!u) return res.status(401).json({ error: "Not signed in.", setupNeeded: !hasUsers });
  res.json({ email: u.email });
});

api.use(requireAuth);

/* --- Schema & dashboard --- */
api.get("/schema", (req, res) => res.json({ sections }));

api.get("/dashboard", (req, res) => {
  const c = loadAll();
  const count = (sql) => db.prepare(sql).get().n;
  const proj = c.projects?.items || [];
  const posts = c.posts?.items || [];
  res.json({
    messages: { total: count("SELECT COUNT(*) AS n FROM messages"), unread: count("SELECT COUNT(*) AS n FROM messages WHERE is_read = 0") },
    projects: { total: proj.length, published: proj.filter((p) => p.published).length },
    posts: { total: posts.length, published: posts.filter((p) => p.published).length },
    media: fs.readdirSync(UPLOAD_DIR).filter((f) => !f.startsWith(".")).length,
    recentMessages: db.prepare("SELECT id, name, subject, is_read, created_at FROM messages ORDER BY id DESC LIMIT 5").all(),
    edits: getContentMeta().filter((m) => m.updated_by !== "seed").sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 6),
  });
});

/* --- Content --- */
api.get("/content/:key", (req, res) => {
  if (!getSection(req.params.key)) return res.status(404).json({ error: "Unknown section." });
  const meta = getContentMeta().find((m) => m.key === req.params.key);
  res.json({ data: loadAll()[req.params.key], updated_at: meta?.updated_at, updated_by: meta?.updated_by });
});
api.put("/content/:key", (req, res) => {
  const key = req.params.key;
  if (!getSection(key)) return res.status(404).json({ error: "Unknown section." });
  const data = req.body?.data;
  if (!data || typeof data !== "object" || Array.isArray(data)) return res.status(400).json({ error: "Invalid content." });
  const changed = setContent(key, normalise(key, data), req.user.email);
  invalidate();
  res.json({ ok: true, changed, data: getContent(key) });
});
api.get("/content/:key/revisions", (req, res) => res.json({ revisions: listRevisions(req.params.key) }));
api.get("/revisions/:id", (req, res) => {
  const r = getRevision(Number(req.params.id));
  if (!r) return res.status(404).json({ error: "Revision not found." });
  res.json(r);
});
api.post("/revisions/:id/restore", (req, res) => {
  const r = getRevision(Number(req.params.id));
  if (!r) return res.status(404).json({ error: "Revision not found." });
  setContent(r.key, r.data, req.user.email);
  invalidate();
  res.json({ ok: true, data: r.data });
});

/* --- Backup --- */
api.get("/export", (req, res) => {
  const out = { exported_at: new Date().toISOString(), content: loadAll() };
  res.set("Content-Disposition", `attachment; filename="portfolio-content-${new Date().toISOString().slice(0, 10)}.json"`);
  res.json(out);
});

/* --- Messages --- */
api.get("/messages", (req, res) => res.json({ messages: db.prepare("SELECT * FROM messages ORDER BY id DESC").all() }));
api.patch("/messages/:id", (req, res) => {
  db.prepare("UPDATE messages SET is_read = ? WHERE id = ?").run(req.body?.is_read ? 1 : 0, Number(req.params.id));
  res.json({ ok: true });
});
api.delete("/messages/:id", (req, res) => {
  db.prepare("DELETE FROM messages WHERE id = ?").run(Number(req.params.id));
  res.json({ ok: true });
});

/* --- Media --- */
const ALLOWED = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".pdf": "application/pdf" };
const MAGIC = [
  [".png", [0x89, 0x50, 0x4e, 0x47]], [".jpg", [0xff, 0xd8, 0xff]], [".jpeg", [0xff, 0xd8, 0xff]],
  [".gif", [0x47, 0x49, 0x46]], [".pdf", [0x25, 0x50, 0x44, 0x46]], [".webp", [0x52, 0x49, 0x46, 0x46]],
];
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024, files: 10 },
  fileFilter: (req, file, cb) => cb(null, !!ALLOWED[path.extname(file.originalname).toLowerCase()]),
});
const slugFile = (name) => path.basename(name, path.extname(name)).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "file";

function listDir(dir, urlBase, builtIn) {
  const out = [];
  const walk = (d, rel) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.name.startsWith(".")) continue;
      const full = path.join(d, e.name);
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(full, r);
      else if (ALLOWED[path.extname(e.name).toLowerCase()]) {
        const st = fs.statSync(full);
        out.push({ name: e.name, url: `${urlBase}/${r}`, size: st.size, modified: st.mtime, builtIn });
      }
    }
  };
  if (fs.existsSync(dir)) walk(dir, "");
  return out;
}

api.get("/media", (req, res) => {
  const uploads = listDir(UPLOAD_DIR, "/uploads", false).sort((a, b) => b.modified - a.modified);
  const builtIn = listDir(path.join(PUBLIC, "assets"), "/assets", true);
  res.json({ files: [...uploads, ...builtIn] });
});
api.post("/media", upload.array("files", 10), (req, res) => {
  const saved = [];
  const rejected = [];
  for (const f of req.files || []) {
    const ext = path.extname(f.originalname).toLowerCase();
    const sig = MAGIC.find(([e]) => e === ext)?.[1] || [];
    if (!sig.every((b, i) => f.buffer[i] === b)) { rejected.push(f.originalname); continue; }
    const name = `${slugFile(f.originalname)}-${crypto.randomBytes(3).toString("hex")}${ext === ".jpeg" ? ".jpg" : ext}`;
    fs.writeFileSync(path.join(UPLOAD_DIR, name), f.buffer);
    saved.push({ name, url: `/uploads/${name}`, size: f.size });
  }
  if (!saved.length) return res.status(400).json({ error: "No valid files. Allowed: PNG, JPG, WEBP, GIF, PDF (max 15 MB each)." });
  res.json({ files: saved, rejected });
});
api.delete("/media/:name", (req, res) => {
  const name = path.basename(req.params.name);
  const file = path.join(UPLOAD_DIR, name);
  if (!fs.existsSync(file)) return res.status(404).json({ error: "File not found." });
  const url = `/uploads/${name}`;
  const usedIn = sections.filter((s) => JSON.stringify(loadAll()[s.key] || {}).includes(url)).map((s) => s.label);
  if (usedIn.length && req.query.force !== "1") {
    return res.status(409).json({ error: `This file is used in: ${usedIn.join(", ")}.`, usedIn });
  }
  fs.unlinkSync(file);
  res.json({ ok: true });
});

/* --- Account --- */
api.post("/account/password", (req, res) => {
  const { current, next } = req.body || {};
  const row = db.prepare("SELECT pass_hash FROM users WHERE id = ?").get(req.user.id);
  if (!verifyPassword(String(current || ""), row.pass_hash)) return res.status(400).json({ error: "Your current password is incorrect." });
  if (String(next || "").length < MIN_PASSWORD) return res.status(400).json({ error: `Use at least ${MIN_PASSWORD} characters.` });
  db.prepare("UPDATE users SET pass_hash = ? WHERE id = ?").run(hashPassword(String(next)), req.user.id);
  revokeOtherSessions(req.user.id, req);
  res.json({ ok: true });
});
api.post("/account/email", (req, res) => {
  const email = String(req.body?.email || "").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: "Enter a valid email address." });
  const row = db.prepare("SELECT pass_hash FROM users WHERE id = ?").get(req.user.id);
  if (!verifyPassword(String(req.body?.password || ""), row.pass_hash)) return res.status(400).json({ error: "Your password is incorrect." });
  try { db.prepare("UPDATE users SET email = ? WHERE id = ?").run(email, req.user.id); }
  catch { return res.status(400).json({ error: "That email is already in use." }); }
  res.json({ ok: true, email });
});

app.use("/admin/api", api);
app.use("/admin/api", (req, res) => res.status(404).json({ error: "Not found." }));

/* ---------- 404 & errors ---------- */
app.use((req, res) => render(req, res, "404", { seo: { title: "Page not found" }, noindex: true }, 404));
app.use((err, req, res, _next) => {
  console.error(err);
  if (req.path.startsWith("/admin/api") || req.path.startsWith("/api")) {
    const status = err.status || (err instanceof multer.MulterError ? 400 : 500);
    return res.status(status).json({ error: err instanceof multer.MulterError ? err.message : "Something went wrong on the server." });
  }
  res.status(500).send("Something went wrong.");
});

app.listen(PORT, () => console.log(`Portfolio running on http://localhost:${PORT}  (admin: /admin)`));
