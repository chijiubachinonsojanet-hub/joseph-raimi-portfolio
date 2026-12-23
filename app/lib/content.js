import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Marked } from "marked";
import { getAllContent, insertContentIfMissing } from "./db.js";
import { sectionKeys } from "./schema.js";

const here = path.dirname(fileURLToPath(import.meta.url));
export const seed = JSON.parse(fs.readFileSync(path.join(here, "..", "seed", "content.json"), "utf8"));

/* Load seed content for any section not yet in the database. */
export async function seedContent() {
  for (const key of sectionKeys) {
    if (seed[key]) await insertContentIfMissing(key, seed[key], "seed");
  }
}

/* All sections, read fresh from the database (one query).
   There is deliberately no cross-request cache: on serverless hosts each instance has its own
   memory, so a cache cleared by a save on one instance would stay stale on the others.
   Use contentFor(req) to load once per request. */
export async function loadAll() {
  const rows = await getAllContent();
  const out = {};
  for (const key of sectionKeys) out[key] = rows[key] ?? seed[key] ?? {};
  return out;
}
export function contentFor(req) {
  if (!req._content) req._content = loadAll();
  return req._content;
}

/* ---------- Normalising saved content ---------- */
export function slugify(s) {
  return String(s || "")
    .toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .replace(/[*_]/g, "").replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "item";
}

/* Give every project/post a unique slug. */
export function normalise(key, data) {
  if ((key === "projects" || key === "posts") && Array.isArray(data?.items)) {
    const seen = new Set();
    for (const item of data.items) {
      let base = slugify(item.slug || item.title);
      let slug = base, n = 2;
      while (seen.has(slug)) slug = `${base}-${n++}`;
      seen.add(slug);
      item.slug = slug;
    }
  }
  return data;
}

/* ---------- Template helpers ---------- */
const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ESC[c]);

/* Inline formatting for headings: *em*, **strong**, line breaks. */
export function fmt(s) {
  return esc(s)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(.+?)\*/g, "<em>$1</em>")
    .replace(/\n/g, "<br>");
}

/* Markdown for long text. Raw HTML is escaped, so content can't inject markup or scripts. */
const marked = new Marked({
  gfm: true,
  breaks: false,
  renderer: {
    html: ({ text }) => esc(text),
    link({ href, title, tokens }) {
      const text = this.parser.parseInline(tokens);
      const safe = /^(https?:|mailto:|tel:|\/|#)/i.test(href || "") ? href : "#";
      const ext = /^https?:/i.test(safe);
      return `<a href="${esc(safe)}"${title ? ` title="${esc(title)}"` : ""}${ext ? ' target="_blank" rel="noopener"' : ""}>${text}</a>`;
    },
    image({ href, text }) {
      const safe = /^(https?:|\/)/i.test(href || "") ? href : "";
      return safe ? `<img src="${esc(safe)}" alt="${esc(text)}" loading="lazy">` : "";
    },
  },
});
export const md = (s) => (s ? marked.parse(String(s)) : "");

export const lines = (s) => String(s || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

/* Only allow safe link targets in hrefs written by the admin. */
export const href = (u) => {
  const s = String(u || "").trim();
  return /^(https?:|mailto:|tel:|\/|#)/i.test(s) ? s : s ? `/${s.replace(/^\.?\/*/, "")}` : "#";
};

export const isExternal = (u) => /^https?:/i.test(String(u || ""));
