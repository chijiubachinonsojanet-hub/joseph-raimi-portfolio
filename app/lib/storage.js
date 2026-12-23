// Media storage for uploads.
//  - Vercel Blob when BLOB_READ_WRITE_TOKEN is set (required on Vercel: its filesystem is read-only
//    and not shared between function instances).
//  - Otherwise a local folder (DATA_DIR/uploads): only for Docker/Railway-style hosts with a
//    persistent volume. It is refused on Vercel.
// Nothing is created on disk at import time.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { put, head, del, list, BlobNotFoundError } from "@vercel/blob";
import { generateClientTokenFromReadWriteToken } from "@vercel/blob/client";

export const ALLOWED = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".pdf": "application/pdf" };
const MAGIC = {
  ".png": [0x89, 0x50, 0x4e, 0x47], ".jpg": [0xff, 0xd8, 0xff], ".jpeg": [0xff, 0xd8, 0xff],
  ".gif": [0x47, 0x49, 0x46], ".pdf": [0x25, 0x50, 0x44, 0x46], ".webp": [0x52, 0x49, 0x46, 0x46],
};
export const MAX_FILE_BYTES = 15 * 1024 * 1024;
const PREFIX = "uploads/";

/* File checks (unchanged rules): allowed extension and matching file signature. */
export const extOf = (name) => path.extname(String(name || "")).toLowerCase();
export const isAllowed = (name) => !!ALLOWED[extOf(name)];
export function signatureOk(name, buf) {
  const sig = MAGIC[extOf(name)];
  if (!sig || !buf || buf.length < sig.length) return false;
  if (!sig.every((b, i) => buf[i] === b)) return false;
  // WEBP: "RIFF" .... "WEBP"
  if (extOf(name) === ".webp") return buf.length >= 12 && buf.toString("latin1", 8, 12) === "WEBP";
  return true;
}
const slugFile = (name) => path.basename(name, path.extname(name)).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "file";
/* Stored name: slug + random suffix, normalised extension. */
export function storedName(original) {
  const ext = extOf(original);
  return `${slugFile(original)}-${crypto.randomBytes(3).toString("hex")}${ext === ".jpeg" ? ".jpg" : ext}`;
}
/* Names we generate and accept back from clients: no paths, only safe characters. */
export const validName = (n) => typeof n === "string" && /^[a-z0-9][a-z0-9-]{0,80}\.(png|jpg|jpeg|webp|gif|pdf)$/.test(n);

/* ---------- Backend selection ---------- */
export const blobToken = (env = process.env) => env.BLOB_READ_WRITE_TOKEN || "";
export const usingBlob = (env = process.env) => !!blobToken(env);
export const onVercel = (env = process.env) => !!env.VERCEL;

export const UPLOAD_DIR = path.join(path.resolve(process.env.DATA_DIR || "./data"), "uploads");

function local() {
  if (onVercel()) {
    const e = new Error("File storage is not configured. Connect a Vercel Blob store (BLOB_READ_WRITE_TOKEN).");
    e.status = 503;
    throw e;
  }
  return UPLOAD_DIR;
}

/* ---------- Operations ---------- */
export async function saveFile(name, buffer) {
  if (usingBlob()) {
    const r = await put(PREFIX + name, buffer, {
      access: "public", contentType: ALLOWED[extOf(name)], addRandomSuffix: false, token: blobToken(),
    });
    return { name, url: r.url, size: buffer.length };
  }
  const dir = local();
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), buffer, { flag: "wx" });
  return { name, url: `/uploads/${name}`, size: buffer.length };
}

export async function listFiles() {
  if (usingBlob()) {
    const out = [];
    let cursor;
    do {
      const r = await list({ prefix: PREFIX, cursor, limit: 1000, token: blobToken() });
      for (const b of r.blobs) {
        const name = b.pathname.slice(PREFIX.length);
        if (!name || name.includes("/") || !isAllowed(name)) continue;
        out.push({ name, url: b.url, size: b.size, modified: new Date(b.uploadedAt), builtIn: false });
      }
      cursor = r.hasMore ? r.cursor : undefined;
    } while (cursor);
    return out;
  }
  if (onVercel()) return [];
  if (!fs.existsSync(UPLOAD_DIR)) return [];
  return fs.readdirSync(UPLOAD_DIR)
    .filter((f) => !f.startsWith(".") && isAllowed(f))
    .map((f) => { const st = fs.statSync(path.join(UPLOAD_DIR, f)); return { name: f, url: `/uploads/${f}`, size: st.size, modified: st.mtime, builtIn: false }; });
}

/* Returns { name, url, size } or null. */
export async function findFile(name) {
  if (usingBlob()) {
    try {
      const b = await head(PREFIX + name, { token: blobToken() });
      return { name, url: b.url, size: b.size, contentType: b.contentType };
    } catch (e) {
      if (e instanceof BlobNotFoundError) return null;
      throw e;
    }
  }
  if (onVercel()) return null;
  const file = path.join(UPLOAD_DIR, path.basename(name));
  if (!fs.existsSync(file)) return null;
  return { name, url: `/uploads/${name}`, size: fs.statSync(file).size };
}

export async function deleteFile(file) {
  if (usingBlob()) return del(file.url, { token: blobToken() });
  fs.unlinkSync(path.join(local(), path.basename(file.name)));
}

/* First bytes of a stored file, for the signature check after a direct browser upload. */
export async function readHead(file, n = 16) {
  const r = await fetch(file.url, { headers: { Range: `bytes=0-${n - 1}` }, cache: "no-store" });
  if (!r.ok) throw new Error(`Could not read uploaded file (${r.status}).`);
  return Buffer.from(await r.arrayBuffer()).subarray(0, n);
}

/* Short-lived token letting the signed-in admin's browser upload ONE file straight to Blob
   (Vercel Functions reject request bodies over 4.5 MB, so large files can't pass through us).
   The token is bound to the exact pathname, content type and size limit. */
export async function clientUploadToken(name) {
  return generateClientTokenFromReadWriteToken({
    token: blobToken(),
    pathname: PREFIX + name,
    allowedContentTypes: [ALLOWED[extOf(name)]],
    maximumSizeInBytes: MAX_FILE_BYTES,
    validUntil: Date.now() + 10 * 60e3,
    addRandomSuffix: false,
    allowOverwrite: false,
  });
}
