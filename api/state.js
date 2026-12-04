// Vercel serverless function: shared cross-device app state in Neon Postgres.
// Stores the whole app state as one JSONB blob in one row (id='jewelcraft').
//
//   GET  /api/state            -> { data: <stateJSON|null> }
//   PUT  /api/state {data}     -> { ok: true }
//
// Auth: the "X-Admin-Password" header must equal process.env.ADMIN_PASSWORD
// (default "admin123") — the same password users log in with.
//
// If DATABASE_URL is not set, returns 503 "not-configured" so the frontend
// silently falls back to local-only (localStorage) mode and the app keeps working.

const { neon } = require("@neondatabase/serverless");

const TABLE_SQL =
  "CREATE TABLE IF NOT EXISTS app_state (id TEXT PRIMARY KEY, data JSONB, updated_at TIMESTAMPTZ DEFAULT now())";
const ROW_ID = "jewelcraft";

function readBody(req) {
  return new Promise((resolve, reject) => {
    let b = "";
    req.on("data", (c) => {
      b += c;
      if (b.length > 5 * 1024 * 1024) { reject(new Error("Payload too large")); req.destroy(); }
    });
    req.on("end", () => resolve(b));
    req.on("error", reject);
  });
}

function authorized(req) {
  const pw = req.headers["x-admin-password"] || "";
  const expected = process.env.ADMIN_PASSWORD || "admin123";
  return pw === expected;
}

module.exports = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Admin-Password");
  res.setHeader("Access-Control-Allow-Methods", "GET, PUT, OPTIONS");
  if (req.method === "OPTIONS") { res.status(204).end(); return; }

  if (!process.env.DATABASE_URL) {
    res.status(503).json({ error: "not-configured", message: "DATABASE_URL not set — cloud sync disabled." });
    return;
  }
  if (!authorized(req)) { res.status(401).json({ error: "unauthorized" }); return; }

  let sql;
  try {
    sql = neon(process.env.DATABASE_URL);
    await sql(TABLE_SQL);

    if (req.method === "GET") {
      const rows = await sql`SELECT data FROM app_state WHERE id = ${ROW_ID}`;
      res.status(200).json({ data: rows.length ? rows[0].data : null });
      return;
    }
    if (req.method === "PUT") {
      let body;
      try { body = JSON.parse(await readBody(req)); } catch { res.status(400).json({ error: "Invalid JSON" }); return; }
      const data = body && body.data;
      if (data === undefined || data === null) { res.status(400).json({ error: "Missing data" }); return; }
      const json = JSON.stringify(data);
      await sql`
        INSERT INTO app_state (id, data, updated_at)
        VALUES (${ROW_ID}, ${json}::jsonb, now())
        ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()
      `;
      res.status(200).json({ ok: true });
      return;
    }
    res.status(405).json({ error: "Method not allowed" });
  } catch (e) {
    res.status(500).json({ error: "db", message: (e && e.message) || "unknown" });
  }
};
