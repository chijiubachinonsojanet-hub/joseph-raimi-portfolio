// TEST ONLY: a minimal in-memory stand-in for the Vercel Blob HTTP API, so the real
// @vercel/blob SDK (pointed here with VERCEL_BLOB_API_URL) can be exercised offline.
// Implements put, head, list, delete and file download (with Range), and enforces the
// constraints carried by client tokens (pathname, content type, size, expiry, overwrite).
import http from "node:http";
import { getPayloadFromClientToken } from "@vercel/blob/client";

export async function startFakeBlob() {
  const files = new Map(); // pathname -> { bytes, contentType, uploadedAt }
  let base = "";
  const meta = (pathname, f) => ({
    url: `${base}/files/${pathname}`, downloadUrl: `${base}/files/${pathname}?download=1`, pathname,
    size: f.bytes.length, contentType: f.contentType, contentDisposition: "inline", cacheControl: "public",
    uploadedAt: f.uploadedAt.toISOString(), etag: `"${f.bytes.length}"`,
  });
  const fail = (res, status, code, message) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify({ error: { code, message } })); };
  const json = (res, body) => { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
  const body = (req) => new Promise((ok) => { const c = []; req.on("data", (d) => c.push(d)); req.on("end", () => ok(Buffer.concat(c))); });
  const toPath = (u) => (u.startsWith(base) ? u.slice(`${base}/files/`.length) : u);

  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url, base);
    const auth = (req.headers.authorization || "").replace(/^Bearer /, "");
    // CORS, as the real API allows browser uploads with client tokens.
    res.setHeader("access-control-allow-origin", "*");
    if (req.method === "OPTIONS") { res.setHeader("access-control-allow-headers", "*"); res.setHeader("access-control-allow-methods", "*"); res.writeHead(204); return res.end(); }

    if (u.pathname.startsWith("/files/")) {
      const f = files.get(decodeURIComponent(u.pathname.slice(7)));
      if (!f) { res.writeHead(404); return res.end(); }
      const m = /bytes=(\d+)-(\d+)/.exec(req.headers.range || "");
      const bytes = m ? f.bytes.subarray(Number(m[1]), Number(m[2]) + 1) : f.bytes;
      res.writeHead(m ? 206 : 200, { "content-type": f.contentType, "content-length": bytes.length, "x-content-type-options": "nosniff" });
      return res.end(req.method === "HEAD" ? undefined : bytes);
    }
    if (!auth.startsWith("vercel_blob_rw_") && !auth.startsWith("vercel_blob_client_")) return fail(res, 403, "forbidden", "Access denied");

    if (req.method === "PUT") {
      const pathname = u.searchParams.get("pathname");
      const bytes = await body(req);
      const contentType = req.headers["x-content-type"] || "application/octet-stream";
      let overwrite = req.headers["x-allow-overwrite"] === "1";
      if (auth.startsWith("vercel_blob_client_")) {
        const p = getPayloadFromClientToken(auth);
        if (p.validUntil < Date.now()) return fail(res, 400, "bad_request", "Token expired");
        if (p.pathname !== pathname) return fail(res, 400, "bad_request", `"pathname" does not match the token payload`);
        if (p.allowedContentTypes && !p.allowedContentTypes.includes(contentType)) return fail(res, 400, "bad_request", `contentType ${contentType} is not allowed`);
        if (p.maximumSizeInBytes && bytes.length > p.maximumSizeInBytes) return fail(res, 400, "bad_request", `the file length cannot be greater than ${p.maximumSizeInBytes}`);
        overwrite = !!p.allowOverwrite;
      }
      if (files.has(pathname) && !overwrite) return fail(res, 400, "bad_request", "This blob already exists");
      const f = { bytes, contentType, uploadedAt: new Date() };
      files.set(pathname, f);
      return json(res, meta(pathname, f));
    }
    if (req.method === "GET" && u.searchParams.has("url")) {
      const pathname = toPath(u.searchParams.get("url"));
      const f = files.get(pathname);
      return f ? json(res, meta(pathname, f)) : fail(res, 404, "not_found", "The requested blob does not exist");
    }
    if (req.method === "GET") {
      const prefix = u.searchParams.get("prefix") || "";
      const blobs = [...files].filter(([p]) => p.startsWith(prefix)).map(([p, f]) => meta(p, f));
      return json(res, { blobs, hasMore: false });
    }
    if (req.method === "POST" && u.pathname === "/delete") {
      const { urls } = JSON.parse((await body(req)).toString());
      for (const x of urls) files.delete(toPath(x));
      return json(res, {});
    }
    fail(res, 404, "not_found", "Unknown route");
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  base = `http://127.0.0.1:${server.address().port}`;
  return { url: base, files, token: "vercel_blob_rw_teststore_secretsecret", close: () => new Promise((ok) => server.close(ok)) };
}
