// Applies the SQL files in db/migrations to DATABASE_URL (idempotent).
//   npm run db:migrate
import { migrate, closePool } from "../lib/db.js";

try {
  const applied = await migrate();
  console.log(applied.length ? `Done: ${applied.length} migration(s) applied.` : "Database schema is up to date.");
} catch (e) {
  console.error("Migration failed:", e.message);
  process.exitCode = 1;
} finally {
  await closePool();
}
