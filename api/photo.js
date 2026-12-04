// Vercel serverless function: photo proxy — serves stored images from the app's
// own origin over HTTPS. This is what makes photos show reliably: the app runs on
// https://, so a direct http:// FTP-host image URL is blocked by the browser as
// mixed content (and many FTP hosts have no valid SSL at all). Going through this
// proxy avoids both problems.
//
// Lookup order for GET /api/photo?n=<filename>:
//   1. Postgres `photos` table (DATABASE_URL) — the default storage since photos
//      moved into the database (no FTP server needed).
//   2. FTP upload folder (only when FTP env vars are set) — keeps photos that were
//      uploaded to FTP earlier still visible.
//
//   GET /api/photo                -> JSON storage status for the Settings card:
//                                    { configured, connected, mode: 'db'|'ftp', folder?, error? }
//
// "n" is strictly sanitized, so only files the app itself uploaded can be fetched.
// Requires the same env vars as /api/upload: DATABASE_URL (preferred) or
// FTP_HOST/FTP_USER/FTP_PASS (optional: FTP_PORT, FTP_UPLOAD_FOLDER).

const ftp = require("basic-ftp");
const stream = require("stream");
const { Pool } = require("pg");

const MIME = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif" };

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

function sanitizeName(n) {
  if (typeof n !== "string" || !n.length || n.length > 100) return null;
  // no path separators, no leading dot, no traversal — only plain file names
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(n)) return null;
  return n;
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

function ftpConfig() {
  const host = process.env.FTP_HOST;
  const user = process.env.FTP_USER;
  const pass = process.env.FTP_PASS;
  if (!host || !user || !pass) return null;
  return {
    host,
    user,
    password: pass,
    port: parseInt(process.env.FTP_PORT || "21", 10),
    folder: (process.env.FTP_UPLOAD_FOLDER || "jewelcraft").replace(/^\/+/, ""),
  };
}

// Returns {buf, mime} for the stored photo, or null when not in the database.
async function fetchFromDb(name) {
  const p = getPool();
  const { rows } = await p.query("SELECT data, mime FROM photos WHERE name = $1", [name]);
  if (!rows.length) return null;
  const buf = Buffer.from(rows[0].data, "base64");
  return { buf, mime: rows[0].mime || "image/jpeg" };
}

// Returns the image Buffer, or null when the file is not on the FTP server.
async function fetchFromFtp(name, cfg) {
  const client = new ftp.Client(15000);
  try {
    await client.access({ host: cfg.host, port: cfg.port, user: cfg.user, password: cfg.password, secure: false });
    await client.ensureDir(cfg.folder);
    const chunks = [];
    const ws = new stream.Writable({ write(chunk, enc, cb) { chunks.push(chunk); cb(); } });
    await client.downloadTo(ws, name);
    return Buffer.concat(chunks);
  } catch (e) {
    const msg = (e && e.message) || "";
    if (/^550/.test(msg) || /no such|not found/i.test(msg)) return null; // file missing
    throw e; // connection-level failure
  } finally {
    client.close();
  }
}

function serveImage(res, buf, mime) {
  res.setHeader("Content-Type", mime);
  // Filenames are unique per upload — safe to cache forever.
  res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
  res.status(200).end(buf);
}

module.exports = async (req, res) => {
  if (req.method !== "GET") {
    res.status(405).json({ error: "Method not allowed — use GET" });
    return;
  }

  let n = null;
  try {
    const u = new URL(req.url, "http://localhost");
    n = u.searchParams.get("n");
  } catch (_) { /* fall through: n stays null -> status probe */ }

  const hasDb = !!process.env.DATABASE_URL;
  const cfg = hasDb ? null : ftpConfig(); // FTP is only a fallback when DB is off

  // Status probe (Settings -> Photo Storage): no filename given.
  if (!n) {
    if (hasDb) {
      try {
        await getPool().query("SELECT 1");
        res.status(200).json({ configured: true, connected: true, mode: "db" });
      } catch (e) {
        const msg = (e && e.message) || "unknown";
        res.status(200).json({ configured: true, connected: false, mode: "db", error: msg + dbHint(msg) });
      }
      return;
    }
    if (cfg) {
      const client = new ftp.Client(15000);
      try {
        await client.access({ host: cfg.host, port: cfg.port, user: cfg.user, password: cfg.password, secure: false });
        await client.ensureDir(cfg.folder);
        res.status(200).json({ configured: true, connected: true, mode: "ftp", folder: cfg.folder });
      } catch (e) {
        res.status(200).json({ configured: true, connected: false, mode: "ftp", folder: cfg.folder, error: (e && e.message) || "unknown" });
      } finally {
        client.close();
      }
      return;
    }
    res.status(200).json({ configured: false, connected: false, message: "No photo storage — set DATABASE_URL (or FTP env vars) in Vercel." });
    return;
  }

  // Image request.
  const name = sanitizeName(n);
  if (!name) {
    res.status(400).json({ error: "Invalid filename" });
    return;
  }
  const ext = (name.split(".").pop() || "").toLowerCase();
  const mimeFromExt = MIME[ext] || "application/octet-stream";

  if (!hasDb && !cfg) {
    res.status(503).json({ error: "not-configured", message: "No photo storage — set DATABASE_URL (or FTP env vars) in Vercel." });
    return;
  }

  if (hasDb) {
    let row = null;
    try {
      row = await fetchFromDb(name);
    } catch (e) {
      // DB unreachable: fall through to FTP if configured, else report the DB error
      const fcfg = ftpConfig();
      if (fcfg) {
        try {
          const buf = await fetchFromFtp(name, fcfg);
          if (buf) { serveImage(res, buf, mimeFromExt); return; }
        } catch (_) { /* fall through */ }
      }
      res.status(500).json({ error: "db", message: ((e && e.message) || "unknown") + dbHint(e && e.message) });
      return;
    }
    if (row && row.buf && row.buf.length) {
      if (row.buf.length > 4 * 1024 * 1024) { res.status(500).json({ error: "Image too large to serve (>4MB)" }); return; }
      serveImage(res, row.buf, row.mime);
      return;
    }
    // not in the DB — legacy photo on FTP? (only if FTP is also configured)
    const fcfg = ftpConfig();
    if (fcfg) {
      try {
        const buf = await fetchFromFtp(name, fcfg);
        if (buf) { serveImage(res, buf, mimeFromExt); return; }
        res.status(404).json({ error: "not-found", name });
      } catch (e) {
        res.status(500).json({ error: "ftp", message: (e && e.message) || "unknown" });
      }
      return;
    }
    res.status(404).json({ error: "not-found", name });
    return;
  }

  // FTP-only mode (no DATABASE_URL)
  try {
    const buf = await fetchFromFtp(name, cfg);
    if (!buf || !buf.length) { res.status(404).json({ error: "not-found", name }); return; }
    if (buf.length > 4 * 1024 * 1024) { res.status(500).json({ error: "Image too large to serve (>4MB)" }); return; }
    serveImage(res, buf, mimeFromExt);
  } catch (e) {
    res.status(500).json({ error: "ftp", message: (e && e.message) || "unknown" });
  }
};
