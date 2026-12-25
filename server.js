// The whole app in one Node process: serves public/ and the /api handlers.
// Settings come from environment variables — see .env.example.
const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = parseInt(process.env.PORT || "3000", 10);
const HOST = process.env.HOST || "127.0.0.1"; // a web server in front does HTTPS
const PUBLIC = path.join(__dirname, "public");

if (!(process.env.ADMIN_PASSWORD || "").trim()) {
  console.error("ADMIN_PASSWORD is not set. Set it (see .env.example) and start again.");
  process.exit(1);
}

const API = {
  "/api/login": require("./api/login"),
  "/api/state": require("./api/state"),
  "/api/upload": require("./api/upload"),
  "/api/photo": require("./api/photo"),
};

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
};

// Every file that may be served, listed once at start: a URL can only ever match
// one of these, so no path can reach outside public/.
const files = new Map();
(function scan(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) scan(full);
    else if (TYPES[path.extname(e.name)]) files.set("/" + path.relative(PUBLIC, full).split(path.sep).join("/"), full);
  }
})(PUBLIC);
files.set("/", path.join(PUBLIC, "index.html"));

function serveFile(req, res, urlPath) {
  const file = files.get(urlPath);
  if (!file) { res.status(404).json({ error: "not-found" }); return; }
  fs.stat(file, (err, st) => {
    if (err) { res.status(404).json({ error: "not-found" }); return; }
    const etag = '"' + st.size.toString(36) + "-" + Math.round(st.mtimeMs).toString(36) + '"';
    res.setHeader("Content-Type", TYPES[path.extname(file)]);
    res.setHeader("ETag", etag);
    // Fonts and icons rarely change; everything else is re-checked so updates show at once.
    res.setHeader("Cache-Control", /^\/(fonts|icons)\//.test(urlPath) ? "public, max-age=604800" : "no-cache");
    if (req.headers["if-none-match"] === etag) { res.status(304).end(); return; }
    res.setHeader("Content-Length", st.size);
    if (req.method === "HEAD") { res.end(); return; }
    fs.createReadStream(file).on("error", () => res.destroy()).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  // the two response helpers the /api handlers use
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (obj) => {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify(obj));
    return res;
  };
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "same-origin");

  // One address only: records and sign-in are kept per address on each phone.
  const host = req.headers.host || "";
  if (/^www\./i.test(host) && (req.method === "GET" || req.method === "HEAD")) {
    res.writeHead(301, { Location: "https://" + host.slice(4) + req.url });
    res.end();
    return;
  }

  const urlPath = req.url.split("?")[0];
  try {
    if (urlPath.startsWith("/api/")) {
      const handler = API[urlPath];
      if (!handler) { res.status(404).json({ error: "not-found" }); return; }
      if (!(urlPath === "/api/photo" && req.url.includes("n="))) res.setHeader("Cache-Control", "no-store");
      await handler(req, res);
      return;
    }
    if (req.method !== "GET" && req.method !== "HEAD") { res.status(405).json({ error: "Method not allowed" }); return; }
    serveFile(req, res, urlPath);
  } catch (e) {
    console.error(req.method, urlPath, e);
    if (!res.headersSent) res.status(500).json({ error: "server" });
    else res.destroy();
  }
});

server.listen(PORT, HOST, () => console.log(`SARKAR JWELLERY WORKS running on http://${HOST}:${PORT}`));
process.on("SIGTERM", () => { server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 5000).unref(); });
