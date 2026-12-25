// Shared by every /api handler: the Postgres pool, request body reading and login checks.
const crypto = require("crypto");
const { Pool } = require("pg");

let pool;
function getPool() {
  if (!pool) {
    const opts = {
      connectionString: process.env.DATABASE_URL,
      max: 5,
      idleTimeoutMillis: 20000,
      connectionTimeoutMillis: 8000,
    };
    if (process.env.DATABASE_SSL !== "false") opts.ssl = { rejectUnauthorized: false };
    pool = new Pool(opts);
    pool.on("error", (err) => { console.error("pg pool error:", err.message); });
  }
  return pool;
}

// Chunks are joined as bytes, not strings: a Bengali letter or ₹ split across two
// network chunks would otherwise be saved as "�".
async function readJson(req, maxBytes = 5 * 1024 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) throw new Error("Payload too large");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

// Turns the two confusing Supabase connection errors into the actual fix.
function dbHint(msg) {
  const url = process.env.DATABASE_URL || "";
  const m = msg || "";
  if (/ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ENETUNREACH/.test(m) && /db\.[a-z0-9-]+\.supabase\.co/i.test(url)) {
    return " — DATABASE_URL uses Supabase's IPv6-only direct host. Use the pooler connection string (Supabase → Connect) instead, then restart the app.";
  }
  if (/password authentication failed/i.test(m)) {
    return " — the username or password in DATABASE_URL was rejected. On Supabase's pooler the username must be postgres.<project-ref>.";
  }
  return "";
}

/* ---------- login ---------- */
// The login lives in the `app_auth` table once it has been changed from Settings;
// until then it is ADMIN_USERNAME / ADMIN_PASSWORD from the environment.
const AUTH_SQL =
  "CREATE TABLE IF NOT EXISTS app_auth (id TEXT PRIMARY KEY, username TEXT, pass_hash TEXT, updated_at TIMESTAMPTZ DEFAULT now())";
const AUTH_ID = "admin";
// A space or line break pasted along with the value in a hosting panel is not part of the login.
const envLogin = () => ({
  user: (process.env.ADMIN_USERNAME || "").trim() || "admin",
  password: (process.env.ADMIN_PASSWORD || "").trim() || "admin123",
});

const sha = (s) => crypto.createHash("sha256").update(String(s)).digest();
const sameText = (a, b) => crypto.timingSafeEqual(sha(a), sha(b));

function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  return salt.toString("hex") + ":" + crypto.scryptSync(password, salt, 32).toString("hex");
}

// scrypt is slow on purpose; remember the last password that passed so the
// phones' background sync doesn't pay for it on every request.
let verified = null; // { hash, sha }
function matchesHash(password, hash) {
  const digest = sha(password).toString("hex");
  if (verified && verified.hash === hash && verified.sha === digest) return true;
  const [salt, key] = hash.split(":");
  const got = crypto.scryptSync(password, Buffer.from(salt, "hex"), 32);
  const ok = crypto.timingSafeEqual(got, Buffer.from(key, "hex"));
  if (ok) verified = { hash, sha: digest };
  return ok;
}

async function savedLogin() {
  if (!process.env.DATABASE_URL) return null;
  await getPool().query(AUTH_SQL);
  const { rows } = await getPool().query("SELECT username, pass_hash FROM app_auth WHERE id = $1", [AUTH_ID]);
  return rows[0] || null;
}

async function saveLogin(username, password) {
  await getPool().query(AUTH_SQL);
  await getPool().query(
    "INSERT INTO app_auth (id, username, pass_hash, updated_at) VALUES ($1, $2, $3, now()) " +
      "ON CONFLICT (id) DO UPDATE SET username = EXCLUDED.username, pass_hash = EXCLUDED.pass_hash, updated_at = now()",
    [AUTH_ID, username, hashPassword(password)]
  );
}

// Password guessing guard: after 10 *different* wrong passwords from one address, that
// address waits 15 minutes. Repeats of the same wrong password don't count, so a phone
// still holding an old password can't lock out the rest of the shop's Wi-Fi.
const MAX_WRONG = 10;
const WAIT_MS = 15 * 60 * 1000;
const wrong = new Map(); // ip -> { tried:Set, until }

function clientIp(req) {
  return req.headers["x-real-ip"] || (req.socket && req.socket.remoteAddress) || "?";
}

// -> 200 when the login is right, 401 when wrong, 429 when this address must wait.
// Pass username = null to check only the password.
async function checkLogin(req, username, password) {
  const ip = clientIp(req);
  const now = Date.now();
  let rec = wrong.get(ip);
  if (rec && rec.until < now) { wrong.delete(ip); rec = null; }
  if (rec && rec.tried.size >= MAX_WRONG) return 429;

  const saved = await savedLogin();
  const user = saved ? saved.username : envLogin().user;
  const passOk = saved
    ? matchesHash(password, saved.pass_hash)
    : sameText(password.trim(), envLogin().password);
  const userOk = username === null || username.trim().toLowerCase() === user.toLowerCase();
  if (passOk && userOk) return 200;

  if (password) {
    if (!rec) {
      if (wrong.size > 5000) wrong.clear();
      rec = { tried: new Set(), until: 0 };
      wrong.set(ip, rec);
    }
    rec.tried.add(sha((username || "") + "\n" + password).toString("hex"));
    rec.until = now + WAIT_MS;
  }
  return 401;
}

// Guards a handler with the X-Admin-Password header. Answers the request itself
// (and returns false) when the password is not accepted.
async function requireLogin(req, res) {
  // the app sends non-Latin passwords as "utf8:<percent-encoded>", since headers are Latin-only
  let password = String(req.headers["x-admin-password"] || "");
  if (password.startsWith("utf8:")) {
    try { password = decodeURIComponent(password.slice(5)); } catch (_) { /* leave as sent */ }
  }
  const code = await checkLogin(req, null, password);
  if (code === 200) return true;
  denied(res, code);
  return false;
}

function denied(res, code) {
  if (code === 429) res.status(429).json({ error: "too-many-attempts", message: "Too many wrong passwords. Try again in 15 minutes." });
  else res.status(401).json({ error: "unauthorized" });
}

function dbError(res, e) {
  const msg = (e && e.message) || "unknown";
  res.status(500).json({ error: "db", message: msg + dbHint(msg) });
}

module.exports = { getPool, readJson, dbHint, dbError, checkLogin, requireLogin, denied, saveLogin };
