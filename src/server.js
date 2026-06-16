import express from "express";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { db, initSchema } from "./db.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const app = express();

app.use(express.json({ limit: "5mb" }));
app.use(express.static(join(__dirname, "..", "public")));

// Wrap async handlers so rejected promises become 500s instead of hanging.
const wrap = (fn) => (req, res) =>
  Promise.resolve(fn(req, res)).catch((err) => {
    console.error(err);
    res.status(500).json({ error: err.message });
  });

/* ---------------------------- Notebooks ---------------------------- */

app.get(
  "/api/notebooks",
  wrap(async (_req, res) => {
    const { rows } = await db.execute(`
      SELECT nb.id, nb.name, nb.created_at,
             (SELECT COUNT(*) FROM notes n WHERE n.notebook_id = nb.id) AS note_count
      FROM notebooks nb
      ORDER BY nb.created_at ASC
    `);
    res.json(rows);
  })
);

app.post(
  "/api/notebooks",
  wrap(async (req, res) => {
    const name = (req.body.name || "").trim();
    if (!name) return res.status(400).json({ error: "name is required" });
    const result = await db.execute({
      sql: "INSERT INTO notebooks (name) VALUES (?) RETURNING id, name, created_at",
      args: [name],
    });
    res.status(201).json({ ...result.rows[0], note_count: 0 });
  })
);

app.patch(
  "/api/notebooks/:id",
  wrap(async (req, res) => {
    const name = (req.body.name || "").trim();
    if (!name) return res.status(400).json({ error: "name is required" });
    await db.execute({
      sql: "UPDATE notebooks SET name = ? WHERE id = ?",
      args: [name, req.params.id],
    });
    res.json({ ok: true });
  })
);

app.delete(
  "/api/notebooks/:id",
  wrap(async (req, res) => {
    // Notes' notebook_id is set to NULL via FK; remove them so they don't orphan.
    await db.execute({
      sql: "DELETE FROM notes WHERE notebook_id = ?",
      args: [req.params.id],
    });
    await db.execute({
      sql: "DELETE FROM notebooks WHERE id = ?",
      args: [req.params.id],
    });
    res.json({ ok: true });
  })
);

/* ------------------------------ Notes ------------------------------ */

app.get(
  "/api/notes",
  wrap(async (req, res) => {
    const { notebook, q } = req.query;
    const where = [];
    const args = [];
    if (notebook) {
      where.push("notebook_id = ?");
      args.push(notebook);
    }
    if (q) {
      where.push("(title LIKE ? OR content LIKE ?)");
      args.push(`%${q}%`, `%${q}%`);
    }
    const sql = `
      SELECT id, notebook_id, title, content, is_pinned, created_at, updated_at
      FROM notes
      ${where.length ? "WHERE " + where.join(" AND ") : ""}
      ORDER BY is_pinned DESC, updated_at DESC
    `;
    const { rows } = await db.execute({ sql, args });
    res.json(rows);
  })
);

app.get(
  "/api/notes/:id",
  wrap(async (req, res) => {
    const { rows } = await db.execute({
      sql: "SELECT * FROM notes WHERE id = ?",
      args: [req.params.id],
    });
    if (!rows.length) return res.status(404).json({ error: "note not found" });
    res.json(rows[0]);
  })
);

app.post(
  "/api/notes",
  wrap(async (req, res) => {
    const { notebook_id = null, title = "", content = "" } = req.body;
    const result = await db.execute({
      sql: `INSERT INTO notes (notebook_id, title, content)
            VALUES (?, ?, ?) RETURNING *`,
      args: [notebook_id, title, content],
    });
    res.status(201).json(result.rows[0]);
  })
);

app.patch(
  "/api/notes/:id",
  wrap(async (req, res) => {
    const fields = [];
    const args = [];
    for (const key of ["notebook_id", "title", "content", "is_pinned"]) {
      if (key in req.body) {
        fields.push(`${key} = ?`);
        args.push(req.body[key]);
      }
    }
    if (!fields.length) return res.status(400).json({ error: "nothing to update" });
    fields.push("updated_at = datetime('now')");
    args.push(req.params.id);
    const result = await db.execute({
      sql: `UPDATE notes SET ${fields.join(", ")} WHERE id = ? RETURNING *`,
      args,
    });
    if (!result.rows.length) return res.status(404).json({ error: "note not found" });
    res.json(result.rows[0]);
  })
);

app.delete(
  "/api/notes/:id",
  wrap(async (req, res) => {
    await db.execute({
      sql: "DELETE FROM notes WHERE id = ?",
      args: [req.params.id],
    });
    res.json({ ok: true });
  })
);

/* ------------------------------ Boot ------------------------------- */

const PORT = process.env.PORT || 3000;

initSchema()
  .then(() => {
    app.listen(PORT, () => console.log(`Semina notes running on :${PORT}`));
  })
  .catch((err) => {
    console.error("Failed to initialise database:", err);
    process.exit(1);
  });
