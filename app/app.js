// The web application (pages, contact form API, admin API) as an Express app that does NOT listen.
//  - Vercel: api/index.js exports it as the request handler of a single Node.js function.
//  - Docker / Railway / any Node host: server.js runs migrations and calls app.listen().
import express from "express";
import multer from "multer";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  getContentMeta, listRevisions, getRevision, setContent, getContent,
  addMessage, listMessages, messageCounts, setMessageRead, deleteMessage,
} from "./lib/db.js";
import { sections, getSection } from "./lib/schema.js";
import { seedContent, contentFor, normalise, esc, fmt, md, lines, href, isExternal } from "./lib/content.js";
import { icons, socialIcons } from "./lib/icons.js";
import {
  cookies, ensureAdmin, requireAuth, rateLimit, currentUser, createSession, destroySession,
  verifyPassword, hashPassword, revokeOtherSessions, MIN_PASSWORD,
  countUsers, findUserByEmail, getPassHash, setPassword, setEmail,
} from "./lib/auth.js";
import {
  ALLOWED, MAX_FILE_BYTES, UPLOAD_DIR, isAllowed, signatureOk, storedName, validName, extOf,
  usingBlob, onVercel, saveFile, listFiles, findFile, deleteFile, readHead, clientUploadToken,
} from "./lib/storage.js";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, "public");

/* HTTPS-only cookies: on by default on Vercel (always HTTPS); COOKIE_SECURE=true|false overrides. */
const COOKIE_SECURE = process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === "true" : onVercel();

/* ---------- One-time setup per instance (seed content, first admin) ---------- */
let initPromise = null;
export function init() {
  if (!initPromise) {
    initPromise = (async () => { await seedContent(); await ensureAdmin(); })().catch((e) => {
      initPromise = null; // retry on the next request
      if (e.code === "42P01" || e.code === "3F000") {
        console.error("[db] Tables are missing. Run the database migration first: npm run db:migrate");
      }
      throw e;
    });
  }
  return initPromise;
}

const app = express();
app.disable("x-powered-by");
app.set("view engine", "ejs");
app.set("views", path.join(ROOT, "views"));
// Vercel sets X-Forwarded-For itself (clients can't spoof it there), so trust one hop by default.
if (process.env.TRUST_PROXY) app.set("trust proxy", Number(process.env.TRUST_PROXY) || 1);
else if (onVercel()) app.set("trust proxy", 1);

/* ---------- Security headers ---------- */
const csp = (admin) => [
  "default-src 'self'",
  "img-src 'self' data: https:",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "script-src 'self'",
  // The admin's browser uploads files directly to Vercel Blob's API.
  `connect-src 'self'${admin && usingBlob() ? " https://vercel.com https://*.blob.vercel-storage.com" : ""}`,
  "frame-src 'self'",
  "frame-ancestors 'self'",
  "form-action 'self'",
  "base-uri 'self'",
  "object-src 'none'",
].join("; ");
app.use((req, res, next) => {
  res.set({
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "SAMEORIGIN",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    "Content-Security-Policy": csp(req.path.startsWith("/admin")),
  });
  if (COOKIE_SECURE) res.set("Strict-Transport-Security", "max-age=31536000");
  next();
});
app.use(cookies);

/* ---------- Static files ----------
   On Vercel, public/ is served by the CDN before requests reach this function;
   these handlers serve the same files on Docker and other Node hosts. */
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
app.use("/admin/static", express.static(path.join(ROOT, "admin"), { maxAge: 0 }));

// Uploads are restricted to PNG/JPG/WEBP/GIF/PDF (checked by extension and file signature).
if (usingBlob()) {
  // Files live in Vercel Blob. Old /uploads/<name> addresses redirect to the Blob URL.
  app.get("/uploads/:name", async (req, res, next) => {
    if (!validName(req.params.name)) return next();
    const f = await findFile(req.params.name);
    if (!f) return next();
    res.set("Cache-Control", "public, max-age=3600");
    res.redirect(302, f.url);
  });
} else if (!onVercel()) {
  app.use("/uploads", express.static(UPLOAD_DIR, { maxAge: "7d" }));
}

/* Everything below needs the database. */
app.use(async (req, res, next) => { await init(); next(); });

/* ---------- Public pages ---------- */
const helpers = { esc, fmt, md, lines, href, isExternal, icons, socialIcons };

async function render(req, res, view, locals = {}, status = 200) {
  const c = await contentFor(req);
  res.status(status).render(view, {
    c, s: c.settings, h: helpers, year: new Date().getFullYear(),
    currentPath: req.path.replace(/\/+$/, "") || "/", assetVersion, seo: {}, ...locals,
  });
}
const published = (c, key) => (c[key]?.items || []).filter((x) => x.published);

app.get("/", async (req, res) => {
  const c = await contentFor(req);
  await render(req, res, "home", { seo: c.home.seo || {}, projects: published(c, "projects") });
});
app.get("/work", async (req, res) => {
  const c = await contentFor(req);
  await render(req, res, "work", { seo: c.workPage.seo || {}, projects: published(c, "projects") });
});
app.get("/work/:slug", async (req, res, next) => {
  const c = await contentFor(req);
  const p = published(c, "projects").find((x) => x.slug === req.params.slug && x.caseStudy?.enabled);
  if (!p) return next();
  await render(req, res, "project", { p, seo: { title: p.seo?.title || `${p.title} | ${c.settings.general.siteName}`, description: p.seo?.description || p.summary } });
});
app.get("/about", async (req, res) => render(req, res, "about", { seo: (await contentFor(req)).about.seo || {} }));
app.get("/methodology", async (req, res) => render(req, res, "methodology", { seo: (await contentFor(req)).methodology.seo || {} }));
app.get("/blog", async (req, res) => {
  const c = await contentFor(req);
  await render(req, res, "blog", { seo: c.blogPage.seo || {}, posts: published(c, "posts") });
});
app.get("/blog/:slug", async (req, res, next) => {
  const c = await contentFor(req);
  const all = c.posts?.items || [];
  let p = all.find((x) => x.slug === req.params.slug && x.published);
  let isPreview = false;
  if (!p && "preview" in req.query && (await currentUser(req))) {
    p = all.find((x) => x.slug === req.params.slug);
    isPreview = !!p;
  }
  if (!p) return next();
  const plain = String(p.title || "").replace(/\*/g, "");
  if (isPreview) res.set("Cache-Control", "no-store");
  await render(req, res, "post", {
    p, isPreview, noindex: isPreview,
    seo: { title: p.seo?.title || `${plain} | ${c.settings.general.siteName}`, description: p.seo?.description || p.excerpt },
  });
});
app.get("/contact", async (req, res) => {
  const page = (await contentFor(req)).contactPage.contact || {};
  await render(req, res, "contact", { page, seo: page.seo || {} });
});
app.get("/work-with-me", async (req, res) => {
  const page = (await contentFor(req)).contactPage.workWithMe || {};
  await render(req, res, "contact", { page, seo: page.seo || {} });
});

/* Old static-site addresses keep working. */
const legacy = {
  "/index.html": "/", "/work.html": "/work", "/about.html": "/about", "/methodology.html": "/methodology",
  "/contact.html": "/contact", "/work-with-me.html": "/work-with-me", "/blog.html": "/blog", "/blog-post.html": "/blog",
  "/project-patient-privacy.html": "/work/protecting-patient-privacy",
};
for (const [from, to] of Object.entries(legacy)) app.get(from, (req, res) => res.redirect(301, to));

/* ---------- Contact form ---------- */
const contactLimiter = rateLimit({ bucket: "contact", windowMs: 10 * 60e3, max: 5, message: "Too many messages. Please try again in a few minutes." });
app.post("/api/contact", express.json({ limit: "20kb" }), contactLimiter, async (req, res) => {
  const b = req.body || {};
  if (b.website) return res.json({ ok: true }); // honeypot: pretend success to bots
  const clean = (v, max) => String(v ?? "").trim().slice(0, max);
  const msg = {
    name: clean(b.name, 120), email: clean(b.email, 200), company: clean(b.company, 160),
    subject: clean(b.subject, 200), message: clean(b.message, 5000), page: clean(b.page, 100),
  };
  if (!msg.name || !msg.message || !msg.subject) return res.status(400).json({ error: "Please fill in your name, subject and message." });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(msg.email)) return res.status(400).json({ error: "Please enter a valid email address." });
  await addMessage(msg);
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
const loginLimiter = rateLimit({ bucket: "login", windowMs: 15 * 60e3, max: 10, message: "Too many sign-in attempts. Please wait 15 minutes." });
const DUMMY_HASH = hashPassword(crypto.randomBytes(16).toString("hex")); // a promise; awaited below
api.post("/login", loginLimiter, async (req, res) => {
  const { email, password } = req.body || {};
  const user = await findUserByEmail(String(email || "").trim());
  // Verify against a dummy hash when the user doesn't exist, to keep timing similar.
  const ok = (await verifyPassword(String(password || ""), user?.pass_hash || (await DUMMY_HASH))) && !!user;
  if (!ok) return res.status(401).json({ error: "Incorrect email or password." });
  await createSession(res, user.id, COOKIE_SECURE);
  res.json({ email: user.email });
});

api.post("/logout", async (req, res) => { await destroySession(req, res, COOKIE_SECURE); res.json({ ok: true }); });
api.get("/me", async (req, res) => {
  const u = await currentUser(req);
  if (!u) return res.status(401).json({ error: "Not signed in.", setupNeeded: (await countUsers()) === 0 });
  res.json({ email: u.email });
});

api.use(requireAuth);

/* --- Schema & dashboard --- */
api.get("/schema", (req, res) => res.json({ sections }));

api.get("/dashboard", async (req, res) => {
  const [c, counts, recentMessages, meta, media] = await Promise.all([
    contentFor(req), messageCounts(), listMessages(5), getContentMeta(), listFiles().catch(() => []),
  ]);
  const proj = c.projects?.items || [];
  const posts = c.posts?.items || [];
  res.json({
    messages: counts,
    projects: { total: proj.length, published: proj.filter((p) => p.published).length },
    posts: { total: posts.length, published: posts.filter((p) => p.published).length },
    media: media.length,
    recentMessages: recentMessages.map(({ id, name, subject, is_read, created_at }) => ({ id, name, subject, is_read, created_at })),
    edits: meta.filter((m) => m.updated_by !== "seed").sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 6),
  });
});

/* --- Content --- */
api.get("/content/:key", async (req, res) => {
  if (!getSection(req.params.key)) return res.status(404).json({ error: "Unknown section." });
  const [c, metaAll] = await Promise.all([contentFor(req), getContentMeta()]);
  const meta = metaAll.find((m) => m.key === req.params.key);
  res.json({ data: c[req.params.key], updated_at: meta?.updated_at, updated_by: meta?.updated_by });
});
api.put("/content/:key", async (req, res) => {
  const key = req.params.key;
  if (!getSection(key)) return res.status(404).json({ error: "Unknown section." });
  const data = req.body?.data;
  if (!data || typeof data !== "object" || Array.isArray(data)) return res.status(400).json({ error: "Invalid content." });
  const changed = await setContent(key, normalise(key, data), req.user.email);
  res.json({ ok: true, changed, data: await getContent(key) });
});
api.get("/content/:key/revisions", async (req, res) => res.json({ revisions: await listRevisions(req.params.key) }));
api.get("/revisions/:id", async (req, res) => {
  const r = await getRevision(Number(req.params.id));
  if (!r) return res.status(404).json({ error: "Revision not found." });
  res.json(r);
});
api.post("/revisions/:id/restore", async (req, res) => {
  const r = await getRevision(Number(req.params.id));
  if (!r) return res.status(404).json({ error: "Revision not found." });
  await setContent(r.key, r.data, req.user.email);
  res.json({ ok: true, data: r.data });
});

/* --- Backup --- */
api.get("/export", async (req, res) => {
  const out = { exported_at: new Date().toISOString(), content: await contentFor(req) };
  res.set("Content-Disposition", `attachment; filename="portfolio-content-${new Date().toISOString().slice(0, 10)}.json"`);
  res.json(out);
});

/* --- Messages --- */
api.get("/messages", async (req, res) => res.json({ messages: await listMessages() }));
api.patch("/messages/:id", async (req, res) => {
  await setMessageRead(Number(req.params.id), req.body?.is_read);
  res.json({ ok: true });
});
api.delete("/messages/:id", async (req, res) => {
  await deleteMessage(Number(req.params.id));
  res.json({ ok: true });
});

/* --- Media --- */
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_BYTES, files: 10 },
  fileFilter: (req, file, cb) => cb(null, isAllowed(file.originalname)),
});

function listBuiltIn() {
  const out = [];
  const dir = path.join(PUBLIC, "assets");
  const walk = (d, rel) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.name.startsWith(".")) continue;
      const full = path.join(d, e.name);
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(full, r);
      else if (isAllowed(e.name)) {
        const st = fs.statSync(full);
        out.push({ name: e.name, url: `/assets/${r}`, size: st.size, modified: st.mtime, builtIn: true });
      }
    }
  };
  if (fs.existsSync(dir)) walk(dir, "");
  return out;
}

api.get("/media", async (req, res) => {
  const uploads = (await listFiles()).sort((a, b) => b.modified - a.modified);
  res.json({ files: [...uploads, ...listBuiltIn()] });
});

/* Upload through the server (Docker/local storage, or small files). Vercel limits request bodies
   to 4.5 MB, so on Vercel the admin uploads straight to Blob instead (see /media/token). */
api.post("/media", upload.array("files", 10), async (req, res) => {
  const saved = [];
  const rejected = [];
  for (const f of req.files || []) {
    if (!signatureOk(f.originalname, f.buffer)) { rejected.push(f.originalname); continue; }
    saved.push(await saveFile(storedName(f.originalname), f.buffer));
  }
  if (!saved.length) return res.status(400).json({ error: "No valid files. Allowed: PNG, JPG, WEBP, GIF, PDF (max 15 MB each).", rejected });
  res.json({ files: saved, rejected });
});

/* Direct-to-Blob upload, step 1: a one-file, short-lived upload token. */
api.post("/media/token", async (req, res) => {
  if (!usingBlob()) return res.json({ direct: false });
  const { name, size } = req.body || {};
  if (!isAllowed(name)) return res.status(400).json({ error: "Allowed: PNG, JPG, WEBP, GIF, PDF." });
  if (!(Number(size) > 0 && Number(size) <= MAX_FILE_BYTES)) return res.status(400).json({ error: "Files can be up to 15 MB each." });
  const stored = storedName(String(name));
  res.json({ direct: true, pathname: `uploads/${stored}`, name: stored, contentType: ALLOWED[extOf(stored)], token: await clientUploadToken(stored) });
});

/* Step 2: check the uploaded file's signature; remove it if it isn't what it claims to be. */
api.post("/media/verify", async (req, res) => {
  const name = req.body?.name;
  if (!usingBlob() || !validName(name)) return res.status(400).json({ error: "Invalid file." });
  const f = await findFile(name);
  if (!f) return res.status(404).json({ error: "File not found." });
  if (f.size > MAX_FILE_BYTES || !signatureOk(name, await readHead(f))) {
    await deleteFile(f);
    return res.status(400).json({ error: "Not a valid file. Allowed: PNG, JPG, WEBP, GIF, PDF (max 15 MB each).", rejected: true });
  }
  res.json({ name: f.name, url: f.url, size: f.size });
});

api.delete("/media/:name", async (req, res) => {
  const name = path.basename(req.params.name);
  const file = validName(name) || !usingBlob() ? await findFile(name) : null;
  if (!file) return res.status(404).json({ error: "File not found." });
  const c = await contentFor(req);
  const refs = [file.url, `/uploads/${name}`];
  const usedIn = sections.filter((s) => { const j = JSON.stringify(c[s.key] || {}); return refs.some((u) => j.includes(u)); }).map((s) => s.label);
  if (usedIn.length && req.query.force !== "1") {
    return res.status(409).json({ error: `This file is used in: ${usedIn.join(", ")}.`, usedIn });
  }
  await deleteFile(file);
  res.json({ ok: true });
});

/* --- Account --- */
api.post("/account/password", async (req, res) => {
  const { current, next } = req.body || {};
  const hash = await getPassHash(req.user.id);
  if (!(await verifyPassword(String(current || ""), hash))) return res.status(400).json({ error: "Your current password is incorrect." });
  if (String(next || "").length < MIN_PASSWORD) return res.status(400).json({ error: `Use at least ${MIN_PASSWORD} characters.` });
  await setPassword(req.user.id, String(next));
  await revokeOtherSessions(req.user.id, req);
  res.json({ ok: true });
});
api.post("/account/email", async (req, res) => {
  const email = String(req.body?.email || "").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: "Enter a valid email address." });
  const hash = await getPassHash(req.user.id);
  if (!(await verifyPassword(String(req.body?.password || ""), hash))) return res.status(400).json({ error: "Your password is incorrect." });
  if (!(await setEmail(req.user.id, email))) return res.status(400).json({ error: "That email is already in use." });
  res.json({ ok: true, email });
});

app.use("/admin/api", api);
app.use("/admin/api", (req, res) => res.status(404).json({ error: "Not found." }));

/* ---------- 404 & errors ---------- */
app.use((req, res) => render(req, res, "404", { seo: { title: "Page not found" }, noindex: true }, 404));
app.use((err, req, res, _next) => {
  console.error(err);
  if (req.path.startsWith("/admin/api") || req.path.startsWith("/api")) {
    const status = err.status || err.statusCode || (err instanceof multer.MulterError ? 400 : 500);
    const message = err instanceof multer.MulterError ? err.message
      : status === 413 ? "That upload is too large."
      : status < 500 && err.expose ? err.message
      : err.status === 503 ? err.message
      : "Something went wrong on the server.";
    return res.status(status).json({ error: message });
  }
  res.status(500).send("Something went wrong.");
});

export default app;
