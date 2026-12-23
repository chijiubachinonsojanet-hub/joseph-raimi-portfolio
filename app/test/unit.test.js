import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { poolConfig } from "../lib/db.js";
import { signatureOk, storedName, validName, isAllowed } from "../lib/storage.js";
import { hashPassword, verifyPassword } from "../lib/auth.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

test("file signatures: real headers pass, spoofed extensions fail", () => {
  assert.ok(signatureOk("a.png", Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a])));
  assert.ok(signatureOk("a.jpeg", Buffer.from([0xff, 0xd8, 0xff, 0xe0])));
  assert.ok(signatureOk("a.pdf", Buffer.from("%PDF-1.7")));
  assert.ok(signatureOk("a.gif", Buffer.from("GIF89a")));
  assert.ok(signatureOk("a.webp", Buffer.from("RIFF\0\0\0\0WEBPVP8 ")));
  assert.ok(!signatureOk("a.webp", Buffer.from("RIFF\0\0\0\0WAVEfmt ")), "RIFF that isn't WEBP");
  assert.ok(!signatureOk("a.png", Buffer.from("<html><script>")));
  assert.ok(!signatureOk("a.svg", Buffer.from("<svg")));
  assert.ok(!isAllowed("x.svg") && !isAllowed("x.html") && isAllowed("X.JPG"));
});

test("stored names are safe and accepted back; paths are not", () => {
  const n = storedName("My Photo (1).JPEG");
  assert.match(n, /^my-photo-1-[0-9a-f]{6}\.jpg$/);
  assert.ok(validName(n));
  for (const bad of ["../x.png", "a/b.png", "x.svg", ".png", "x.png/", "X.png"]) assert.ok(!validName(bad), bad);
});

test("scrypt hashes keep the original format and verify", async () => {
  const h = await hashPassword("correct horse battery");
  assert.match(h, /^scrypt\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/);
  assert.ok(await verifyPassword("correct horse battery", h));
  assert.ok(!(await verifyPassword("wrong", h)));
  assert.ok(!(await verifyPassword("x", "garbage")));
});

test("database SSL: verified with a CA, encrypted by default, off only when asked", () => {
  const base = "postgres://u:p%40ss@db.example.com:6543/postgres";
  const def = poolConfig({ DATABASE_URL: `${base}?sslmode=require` });
  assert.deepEqual(def.ssl, { rejectUnauthorized: false });
  assert.ok(!def.connectionString.includes("sslmode"), "sslmode must not override the ssl option");
  assert.ok(def.connectionString.includes("p%40ss"), "password encoding kept");
  const ca = poolConfig({ DATABASE_URL: base, DATABASE_CA_CERT: "-----BEGIN CERTIFICATE-----\\nabc\\n-----END CERTIFICATE-----" });
  assert.equal(ca.ssl.rejectUnauthorized, true);
  assert.ok(ca.ssl.ca.includes("\nabc\n"));
  assert.equal(poolConfig({ DATABASE_URL: `${base}?sslmode=disable` }).ssl, false);
  assert.throws(() => poolConfig({}), /DATABASE_URL/);
});

test("runtime code never writes to the filesystem outside the local-storage fallback", () => {
  const files = ["app.js", "api/index.js", "lib/db.js", "lib/auth.js", "lib/content.js", "lib/storage.js", "lib/schema.js", "lib/icons.js"];
  for (const f of files) {
    const src = fs.readFileSync(path.join(ROOT, f), "utf8");
    assert.ok(!/node:sqlite|DatabaseSync/.test(src), `${f} must not use SQLite`);
    const writes = src.match(/\b(writeFileSync|mkdirSync|appendFileSync|createWriteStream|unlinkSync|renameSync)\b/g) || [];
    if (f === "lib/storage.js") assert.equal(writes.length, 3, "only saveFile (mkdir+write) and deleteFile (unlink) in local mode");
    else assert.deepEqual(writes, [], `${f} writes to disk`);
  }
});

test("vercel.json routes everything to the function and bundles the files it reads", () => {
  const v = JSON.parse(fs.readFileSync(path.join(ROOT, "vercel.json"), "utf8"));
  assert.deepEqual(v.rewrites, [{ source: "/(.*)", destination: "/api" }]);
  assert.equal(v.outputDirectory, "public");
  const inc = v.functions["api/index.js"].includeFiles;
  for (const d of ["views", "admin", "seed", "db", "public"]) assert.ok(inc.includes(d), d);
});
