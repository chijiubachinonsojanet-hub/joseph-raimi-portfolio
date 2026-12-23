// Vercel Node.js Function: every request that isn't a static file in public/ is rewritten here
// (see vercel.json). An Express app is a plain (req, res) handler, so it is exported as-is;
// it never calls listen(). State (content, sessions, messages, rate limits) lives in Postgres
// and uploads in Vercel Blob, so nothing is written to the function's read-only filesystem.
import app from "../app.js";

export default app;
