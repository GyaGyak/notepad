import { createClient } from "@libsql/client";
import "dotenv/config";

const url = process.env.TURSO_URL;
const authToken = process.env.TURSO_TOKEN;

if (!url) {
  throw new Error("TURSO_URL is not set. Add it to .env (local) or the Render dashboard.");
}

export const db = createClient({
  url,
  authToken,
});

// Create tables on boot. Idempotent — safe to run every start.
export async function initSchema() {
  await db.batch(
    [
      `CREATE TABLE IF NOT EXISTS notebooks (
         id         INTEGER PRIMARY KEY AUTOINCREMENT,
         name       TEXT NOT NULL,
         created_at TEXT NOT NULL DEFAULT (datetime('now'))
       )`,
      `CREATE TABLE IF NOT EXISTS notes (
         id          INTEGER PRIMARY KEY AUTOINCREMENT,
         notebook_id INTEGER REFERENCES notebooks(id) ON DELETE SET NULL,
         title       TEXT NOT NULL DEFAULT '',
         content     TEXT NOT NULL DEFAULT '',
         is_pinned   INTEGER NOT NULL DEFAULT 0,
         created_at  TEXT NOT NULL DEFAULT (datetime('now')),
         updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
       )`,
      `CREATE INDEX IF NOT EXISTS idx_notes_notebook ON notes(notebook_id)`,
      `CREATE INDEX IF NOT EXISTS idx_notes_updated ON notes(updated_at DESC)`,
    ],
    "write"
  );

  // Seed a default notebook so the UI is never empty on first run.
  const { rows } = await db.execute("SELECT COUNT(*) AS c FROM notebooks");
  if (Number(rows[0].c) === 0) {
    await db.execute({
      sql: "INSERT INTO notebooks (name) VALUES (?)",
      args: ["내 노트"],
    });
  }
}
