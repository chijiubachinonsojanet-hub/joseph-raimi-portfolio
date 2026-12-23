// TEST ONLY: serves the Vercel function handler (api/index.js) the way Vercel's Node runtime
// does: the exported (req, res) handler is called per request; it never calls listen() itself.
// Each instance is a separate process, so nothing can be shared through memory.
import http from "node:http";
import handler from "../../api/index.js";

const server = http.createServer((req, res) => handler(req, res));
server.listen(0, "127.0.0.1", () => process.send?.({ port: server.address().port }));
