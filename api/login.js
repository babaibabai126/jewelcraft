// Sign-in, checked on the server so the same login works on every phone.
//
//   POST /api/login {username, password}     -> { ok: true } | 401 | 429
//   PUT  /api/login {username, password}     -> changes the login (needs X-Admin-Password: current one)
//
// PUT needs a database; without one the login is ADMIN_USERNAME / ADMIN_PASSWORD only.
const { readJson, checkLogin, requireLogin, denied, saveLogin, dbError } = require("../lib/common");

module.exports = async (req, res) => {
  if (req.method !== "POST" && req.method !== "PUT") { res.status(405).json({ error: "Method not allowed" }); return; }

  let body;
  try { body = await readJson(req, 10 * 1024); } catch { res.status(400).json({ error: "Invalid JSON" }); return; }
  const username = String((body && body.username) || "").trim();
  const password = String((body && body.password) || "");

  try {
    if (req.method === "POST") {
      const code = await checkLogin(req, username, password);
      if (code === 200) res.status(200).json({ ok: true });
      else denied(res, code);
      return;
    }
    if (!(await requireLogin(req, res))) return;
    if (!process.env.DATABASE_URL) { res.status(503).json({ error: "not-configured" }); return; }
    if (!username) { res.status(400).json({ error: "Username required" }); return; }
    if (password.length < 6) { res.status(400).json({ error: "Password must be at least 6 characters" }); return; }
    await saveLogin(username, password);
    res.status(200).json({ ok: true });
  } catch (e) {
    dbError(res, e);
  }
};
