// Shared app state in Postgres, so every phone sees the same records.
// The whole state is one JSONB blob in one row (id = 'jewelcraft').
//
//   GET  /api/state            -> { data: <state | null> }
//   PUT  /api/state {data}     -> { ok: true }
//
// Needs the X-Admin-Password header. Without DATABASE_URL it answers 503 and the
// app keeps working from the phone's own storage.
const { getPool, readJson, requireLogin, dbError } = require("../lib/common");

const TABLE_SQL =
  "CREATE TABLE IF NOT EXISTS app_state (id TEXT PRIMARY KEY, data JSONB, updated_at TIMESTAMPTZ DEFAULT now())";
const ROW_ID = "jewelcraft";

module.exports = async (req, res) => {
  if (!process.env.DATABASE_URL) {
    res.status(503).json({ error: "not-configured", message: "DATABASE_URL not set — cloud sync disabled." });
    return;
  }
  try {
    if (!(await requireLogin(req, res))) return;
    const p = getPool();
    await p.query(TABLE_SQL);

    if (req.method === "GET") {
      const { rows } = await p.query("SELECT data FROM app_state WHERE id = $1", [ROW_ID]);
      res.status(200).json({ data: rows.length ? rows[0].data : null });
      return;
    }
    if (req.method === "PUT") {
      let body;
      try { body = await readJson(req); } catch { res.status(400).json({ error: "Invalid JSON" }); return; }
      const data = body && body.data;
      if (!data || typeof data !== "object") { res.status(400).json({ error: "Missing data" }); return; }
      if (data.settings) delete data.settings.admin; // the login never belongs in the shared records
      await p.query(
        "INSERT INTO app_state (id, data, updated_at) VALUES ($1, $2::jsonb, now()) " +
          "ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()",
        [ROW_ID, JSON.stringify(data)]
      );
      res.status(200).json({ ok: true });
      return;
    }
    res.status(405).json({ error: "Method not allowed" });
  } catch (e) {
    dbError(res, e);
  }
};
