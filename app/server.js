// Long-running server for Docker, Railway or any Node host.
// (On Vercel, api/index.js is used instead and nothing here runs.)
import app, { init } from "./app.js";
import { migrate } from "./lib/db.js";

const PORT = Number(process.env.PORT) || 3000;

// Containers own their database lifecycle: apply pending migrations, then seed and start.
// Set SKIP_MIGRATIONS=true if migrations are run separately.
if (process.env.SKIP_MIGRATIONS !== "true") await migrate();
await init();

app.listen(PORT, () => console.log(`Portfolio running on http://localhost:${PORT}  (admin: /admin)`));
