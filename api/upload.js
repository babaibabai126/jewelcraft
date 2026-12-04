// Vercel serverless function: receives a compressed image (JSON {filename, dataUrl})
// and uploads it to the FTP server inside a NEW folder ("jewelcraft" by default),
// then returns the public URL. Credentials come from environment variables ONLY —
// nothing is hardcoded, so this file is safe to commit.
//
// Required env vars (set in Vercel → Project → Settings → Environment Variables):
//   FTP_HOST, FTP_USER, FTP_PASS, FTP_PORT
//   FTP_UPLOAD_FOLDER  (default "jewelcraft" — created automatically, NOT /nandan-roadlines)
//
// The returned URL is the same-origin /api/photo proxy (NOT a direct FTP-host URL),
// so photos always load over HTTPS — no mixed-content blocking, and no dependency
// on the FTP host serving HTTP(S) itself.

const ftp = require("basic-ftp");
const stream = require("stream");

async function readBody(req) {
  let body = "";
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 5 * 1024 * 1024) throw new Error("Payload too large");
  }
  return body;
}

module.exports = async (req, res) => {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed — use POST" });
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

  const host = process.env.FTP_HOST;
  const user = process.env.FTP_USER;
  const pass = process.env.FTP_PASS;
  const port = parseInt(process.env.FTP_PORT || "21", 10);
  const folder = (process.env.FTP_UPLOAD_FOLDER || "jewelcraft").replace(/^\/+/, "");

  if (!host || !user || !pass) {
    res.status(500).json({
      error: "FTP credentials are not configured on the server. Set FTP_HOST, FTP_USER, FTP_PASS (and optionally FTP_PORT, FTP_UPLOAD_FOLDER) in Vercel env vars.",
    });
    return;
  }

  const client = new ftp.Client(30000);
  client.ftp.verbose = false;
  try {
    await client.access({ host, port, user, password: pass, secure: false });
    // create the NEW folder if it doesn't exist (does not reuse /nandan-roadlines)
    await client.ensureDir(folder);
    await client.uploadFrom(stream.Readable.from(buf), name);
    // Same-origin HTTPS proxy URL — see api/photo.js. Never a direct http:// FTP-host
    // URL (the browser blocks those as mixed content on an HTTPS site).
    const url = "/api/photo?n=" + encodeURIComponent(name);
    res.status(200).json({ url, folder, name, bytes: buf.length });
  } catch (e) {
    res.status(500).json({ error: "FTP upload failed: " + ((e && e.message) || "unknown error") });
  } finally {
    client.close();
  }
};
