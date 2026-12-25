// Receives a compressed image (JSON {filename, dataUrl})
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
const { getPool, readJson, requireLogin, dbError } = require("../lib/common");

const PHOTOS_TABLE_SQL =
  "CREATE TABLE IF NOT EXISTS photos (name TEXT PRIMARY KEY, mime TEXT, data TEXT, bytes INT, updated_at TIMESTAMPTZ DEFAULT now())";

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
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed — use POST" });
    return;
  }
  try {
    if (!(await requireLogin(req, res))) return;
  } catch (e) {
    dbError(res, e);
    return;
  }

  let payload;
  try {
    payload = await readJson(req);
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
      dbError(res, e);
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
      message: "No photo storage configured — set DATABASE_URL (recommended) or FTP_HOST/FTP_USER/FTP_PASS.",
    });
    return;
  }
  res.status(200).json({ url, storage: "ftp", folder, name, bytes: buf.length });
};
