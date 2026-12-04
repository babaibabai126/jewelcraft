// Vercel serverless function: receives a compressed image (JSON {filename, dataUrl})
// and stores it, then returns the URL the app displays.
//
// Storage priority:
//   1. Postgres (DATABASE_URL) — a `photos` table (name, mime, data base64). No FTP
//      server needed: photos live in the same database as the app state.
//   2. FTP (FTP_HOST / FTP_USER / FTP_PASS) — only used when DATABASE_URL is not set.
//
// In both cases the returned URL is the same-origin /api/photo proxy, so photos
// always load over HTTPS — no mixed-content blocking, and no dependency on the
// FTP host serving HTTP(S) itself.
//
// Auth: POST requires the X-Admin-Password header (same as /api/state).
// If neither storage is configured, returns 503 and the frontend falls back to
// attaching the photo as a local data: URL (it still travels with cloud sync).

const ftp = require("basic-ftp");
const stream = require("stream");
const { Pool } = require("pg");

const PHOTOS_TABLE_SQL =
  "CREATE TABLE IF NOT EXISTS photos (name TEXT PRIMARY KEY, mime TEXT, data TEXT, bytes INT, updated_at TIMESTAMPTZ DEFAULT now())";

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

function authorized(req) {
  const pw = req.headers["x-admin-password"] || "";
  const expected = process.env.ADMIN_PASSWORD || "admin123";
  return pw === expected;
}

// Supabase direct host (db.<ref>.supabase.co) is IPv6-only — unreachable from
// Vercel's IPv4-only serverless. Append the exact fix to the error message.
// Same for the two classic pooler-auth mistakes: plain "postgres" username
// (hand-edited host) and a literal [YOUR-PASSWORD] placeholder.
function dbHint(msg) {
  const url = process.env.DATABASE_URL || "";
  const m = msg || "";
  if (/ENOTFOUND|EAI_AGAIN|ECONNREFUSED/.test(m) && /db\.[a-z0-9-]+\.supabase\.co/i.test(url)) {
    return " — DATABASE_URL uses the IPv6-only direct host, which Vercel cannot reach. In Supabase → Connect, copy the POOLER connection string (aws-0-<region>.pooler.supabase.com) and set it as DATABASE_URL, then Redeploy.";
  }
  if (/password authentication failed/i.test(m)) {
    const um = /user "([^"]*)"/.exec(m);
    const user = um ? um[1] : "";
    if (/\[YOUR-PASSWORD\]/i.test(url)) {
      return " — DATABASE_URL still contains the [YOUR-PASSWORD] placeholder. Replace it with your real Supabase database password, save, and Redeploy.";
    }
    if (/pooler\.supabase\.com/i.test(url) && user === "postgres") {
      return " — the Supabase POOLER username must be postgres.<project-ref>, not plain postgres. Copy the COMPLETE Transaction pooler string from Supabase → Connect (the postgres.<ref> username is already filled in), paste it as DATABASE_URL, then Redeploy. If the password is also rejected, reset it in Supabase → Settings → Database → Reset database password.";
    }
    return " — the database password in DATABASE_URL was rejected. Reset it in Supabase → Settings → Database → Reset database password, put the new password into the connection string, save as DATABASE_URL and Redeploy.";
  }
  return "";
}

async function readBody(req) {
  let body = "";
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 5 * 1024 * 1024) throw new Error("Payload too large");
  }
  return body;
}

async function storeInDb(buf, mime, name) {
  const p = getPool();
  await p.query(PHOTOS_TABLE_SQL);
  await p.query(
    "INSERT INTO photos (name, mime, data, bytes, updated_at) VALUES ($1, $2, $3, $4, now()) " +
      "ON CONFLICT (name) DO UPDATE SET mime = EXCLUDED.mime, data = EXCLUDED.data, bytes = EXCLUDED.bytes, updated_at = now()",
    [name, mime, buf.toString("base64"), buf.length]
  );
}

async function storeOnFtp(buf, name) {
  const host = process.env.FTP_HOST;
  const user = process.env.FTP_USER;
  const pass = process.env.FTP_PASS;
  if (!host || !user || !pass) return null;
  const port = parseInt(process.env.FTP_PORT || "21", 10);
  const folder = (process.env.FTP_UPLOAD_FOLDER || "jewelcraft").replace(/^\/+/, "");
  const client = new ftp.Client(30000);
  try {
    await client.access({ host, port, user, password: pass, secure: false });
    // create the folder if it doesn't exist (does not reuse /nandan-roadlines)
    await client.ensureDir(folder);
    await client.uploadFrom(stream.Readable.from(buf), name);
    return folder;
  } finally {
    client.close();
  }
}

module.exports = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Admin-Password");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  if (req.method === "OPTIONS") { res.status(204).end(); return; }

  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed — use POST" });
    return;
  }
  if (!authorized(req)) {
    res.status(401).json({ error: "unauthorized" });
    return;
  }

  let payload;
  try {
    payload = JSON.parse(await readBody(req));
  } catch (e) {
    res.status(400).json({ error: "Invalid JSON body" });
    return;
  }

  const dataUrl = payload && (payload.dataUrl || payload.data);
  if (!dataUrl || typeof dataUrl !== "string") {
    res.status(400).json({ error: "Missing dataUrl" });
    return;
  }

  const m = dataUrl.match(/^data:([^;]+);base64,(.*)$/);
  if (!m) {
    res.status(400).json({ error: "dataUrl must be base64-encoded" });
    return;
  }
  const mime = m[1];
  const buf = Buffer.from(m[2], "base64");
  if (!buf.length) {
    res.status(400).json({ error: "Empty image data" });
    return;
  }

  // sanitize + ensure extension
  const ext = mime.indexOf("png") >= 0 ? "png" : mime.indexOf("webp") >= 0 ? "webp" : "jpg";
  let name = (payload.filename || "jc_" + Date.now()).replace(/[^a-zA-Z0-9._-]/g, "_");
  if (name.length > 80) name = name.slice(-80);
  if (!name.endsWith("." + ext)) name = name + "." + ext;

  // Same-origin HTTPS proxy URL — see api/photo.js. Never a direct http:// FTP-host
  // URL (the browser blocks those as mixed content on an HTTPS site).
  const url = "/api/photo?n=" + encodeURIComponent(name);

  if (process.env.DATABASE_URL) {
    try {
      await storeInDb(buf, mime, name);
      res.status(200).json({ url, storage: "db", name, bytes: buf.length });
    } catch (e) {
      const msg = (e && e.message) || "unknown";
      res.status(500).json({ error: "Photo database store failed: " + msg + dbHint(msg) });
    }
    return;
  }

  // FTP fallback (only when DATABASE_URL is absent)
  let folder;
  try {
    folder = await storeOnFtp(buf, name);
  } catch (e) {
    res.status(500).json({ error: "FTP upload failed: " + ((e && e.message) || "unknown error") });
    return;
  }
  if (folder === null) {
    res.status(503).json({
      error: "not-configured",
      message: "No photo storage configured — set DATABASE_URL (recommended) or FTP_HOST/FTP_USER/FTP_PASS in Vercel env vars.",
    });
    return;
  }
  res.status(200).json({ url, storage: "ftp", folder, name, bytes: buf.length });
};
