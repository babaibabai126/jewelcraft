// Vercel serverless function: shared cross-device app state in Postgres
// (works with Supabase, Neon, or any standard Postgres).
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
//
// Tip: use the pooled connection string (port 6543, pgBouncer) when your provider
// shows one — it is more reliable in serverless. The direct string (port 5432)
// works too. Set DATABASE_SSL=false to disable SSL if your provider needs it off.

const { Pool } = require("pg");

const TABLE_SQL =
  "CREATE TABLE IF NOT EXISTS app_state (id TEXT PRIMARY KEY, data JSONB, updated_at TIMESTAMPTZ DEFAULT now())";
const ROW_ID = "jewelcraft";

let pool;
function getPool() {
  if (!pool) {
    const opts = {
      connectionString: process.env.DATABASE_URL,
      max: 3,
      idleTimeoutMillis: 20000,
      connectionTimeoutMillis: 8000,
    };
    if (process.env.DATABASE_SSL !== "false") opts.ssl = { rejectUnauthorized: false };
    pool = new Pool(opts);
    pool.on("error", (err) => { console.error("pg pool error:", err.message); });
  }
  return pool;
}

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

// The Supabase DIRECT host (db.<ref>.supabase.co) is IPv6-only since 2024, and Vercel
// serverless functions only have IPv4 egress -> every query fails with
// getaddrinfo ENOTFOUND even though everything "looks" configured. Turn that
// cryptic error into the exact fix (switch DATABASE_URL to the pooler string).
// Same for the two classic pooler-auth mistakes: plain "postgres" username
// (hand-edited host) and a literal [YOUR-PASSWORD] placeholder.
function dbHint(msg) {
  const url = process.env.DATABASE_URL || "";
  const m = msg || "";
  if (/ENOTFOUND|EAI_AGAIN|ECONNREFUSED/.test(m) && /db\.[a-z0-9-]+\.supabase\.co/i.test(url)) {
    return " — DATABASE_URL uses the IPv6-only direct host (db.<ref>.supabase.co), which Vercel cannot reach. " +
      "In Supabase → Connect, copy the POOLER connection string (postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:6543/postgres) " +
      "and set it as DATABASE_URL in Vercel, then Redeploy.";
  }
  if (/password authentication failed/i.test(m)) {
    const um = /user "([^"]*)"/.exec(m);
    const user = um ? um[1] : "";
    if (/\[YOUR-PASSWORD\]/i.test(url)) {
      return " — DATABASE_URL still contains the [YOUR-PASSWORD] placeholder. Replace it with your real Supabase database password, save, and Redeploy.";
    }
    if (/pooler\.supabase\.com/i.test(url) && user === "postgres") {
      return " — the Supabase POOLER username must be postgres.<project-ref>, not plain postgres. " +
        "In Supabase → Connect → Connection string → Transaction pooler, copy the COMPLETE string (the postgres.<ref> username is already filled in), " +
        "paste it as DATABASE_URL in Vercel, then Redeploy. If the password is also rejected, reset it in Supabase → Settings → Database → Reset database password.";
    }
    return " — the database password in DATABASE_URL was rejected. Reset it in Supabase → Settings → Database → Reset database password, " +
      "put the new password into the connection string, save as DATABASE_URL in Vercel and Redeploy.";
  }
  return "";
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

  const p = getPool();
  try {
    await p.query(TABLE_SQL);

    if (req.method === "GET") {
      const { rows } = await p.query("SELECT data FROM app_state WHERE id = $1", [ROW_ID]);
      res.status(200).json({ data: rows.length ? rows[0].data : null });
      return;
    }
    if (req.method === "PUT") {
      let body;
      try { body = JSON.parse(await readBody(req)); } catch { res.status(400).json({ error: "Invalid JSON" }); return; }
      const data = body && body.data;
      if (data === undefined || data === null) { res.status(400).json({ error: "Missing data" }); return; }
      const json = JSON.stringify(data);
      await p.query(
        "INSERT INTO app_state (id, data, updated_at) VALUES ($1, $2::jsonb, now()) " +
        "ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()",
        [ROW_ID, json]
      );
      res.status(200).json({ ok: true });
      return;
    }
    res.status(405).json({ error: "Method not allowed" });
  } catch (e) {
    const msg = (e && e.message) || "unknown";
    res.status(500).json({ error: "db", message: msg + dbHint(msg) });
  }
};
