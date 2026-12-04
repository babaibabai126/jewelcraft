// Vercel serverless function: photo proxy — serves images stored on the FTP
// server from the app's own origin over HTTPS. This is what makes photos show
// reliably: the app runs on https://, so a direct http:// FTP-host image URL is
// blocked by the browser as mixed content (and many FTP hosts have no valid SSL
// at all). Going through this proxy avoids both problems.
//
//   GET /api/photo?n=<filename>   -> the image bytes (Cache-Control: immutable)
//   GET /api/photo                -> JSON storage status for the Settings card:
//                                    { configured, connected, folder, error? }
//
// Files live in FTP_UPLOAD_FOLDER (default "jewelcraft"). Filenames are
// unguessable (jc_<timestamp>_<random>) and "n" is strictly sanitized, so only
// photos uploaded by the app can be fetched.
//
// Requires the same env vars as /api/upload: FTP_HOST, FTP_USER, FTP_PASS
// (optional: FTP_PORT, FTP_UPLOAD_FOLDER). If they are missing, image requests
// return 503 and the status probe reports configured:false.

const ftp = require("basic-ftp");
const stream = require("stream");

const MIME = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif" };

function sanitizeName(n) {
  if (typeof n !== "string" || !n.length || n.length > 100) return null;
  // no path separators, no leading dot, no traversal — only plain file names
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(n)) return null;
  return n;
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

  const cfg = ftpConfig();

  // Status probe (Settings -> Photo Storage): no filename given.
  if (!n) {
    if (!cfg) {
      res.status(200).json({ configured: false, connected: false, message: "FTP env vars not set (FTP_HOST, FTP_USER, FTP_PASS)" });
      return;
    }
    const client = new ftp.Client(15000);
    try {
      await client.access({ host: cfg.host, port: cfg.port, user: cfg.user, password: cfg.password, secure: false });
      await client.ensureDir(cfg.folder);
      res.status(200).json({ configured: true, connected: true, folder: cfg.folder });
    } catch (e) {
      res.status(200).json({ configured: true, connected: false, folder: cfg.folder, error: (e && e.message) || "unknown" });
    } finally {
      client.close();
    }
    return;
  }

  // Image request.
  const name = sanitizeName(n);
  if (!name) {
    res.status(400).json({ error: "Invalid filename" });
    return;
  }
  if (!cfg) {
    res.status(503).json({ error: "not-configured", message: "FTP env vars not set (FTP_HOST, FTP_USER, FTP_PASS)" });
    return;
  }

  const client = new ftp.Client(15000);
  try {
    await client.access({ host: cfg.host, port: cfg.port, user: cfg.user, password: cfg.password, secure: false });
    await client.ensureDir(cfg.folder);
    const chunks = [];
    const ws = new stream.Writable({
      write(chunk, enc, cb) { chunks.push(chunk); cb(); },
    });
    await client.downloadTo(ws, name);
    const buf = Buffer.concat(chunks);
    if (!buf.length) {
      res.status(404).json({ error: "not-found", name });
      return;
    }
    if (buf.length > 4 * 1024 * 1024) {
      res.status(500).json({ error: "Image too large to serve (>4MB)" });
      return;
    }
    const ext = (name.split(".").pop() || "").toLowerCase();
    res.setHeader("Content-Type", MIME[ext] || "application/octet-stream");
    // Filenames are unique per upload — safe to cache forever.
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    res.status(200).end(buf);
  } catch (e) {
    const msg = (e && e.message) || "unknown";
    // 550 = file not found; other messages usually mean the connection failed.
    const notFound = /^550/.test(msg) || /no such|not found/i.test(msg);
    if (notFound) res.status(404).json({ error: "not-found", name });
    else res.status(500).json({ error: "ftp", message: msg });
  } finally {
    client.close();
  }
};
