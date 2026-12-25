// See copy-old-data.sh. Reads the old database, writes DATABASE_URL.
const { Client } = require("pg");

(async () => {
  const oldUrl = process.argv[2];
  if (!/^postgres(ql)?:\/\//.test(oldUrl || "")) {
    throw new Error("Give the old DATABASE_URL in quotes. It is in Vercel → Project → Settings → Environment Variables.");
  }
  const local = /@(localhost|127\.0\.0\.1)[:/]/.test(oldUrl);
  const from = new Client({ connectionString: oldUrl, ssl: local ? false : { rejectUnauthorized: false } });
  const to = new Client({ connectionString: process.env.DATABASE_URL, ssl: false });
  await from.connect();
  await to.connect();
  try {
    const { rows } = await from.query("SELECT data FROM app_state WHERE id = 'jewelcraft'");
    if (!rows.length) throw new Error("The old database has no records in it.");
    const data = rows[0].data;
    if (data.settings) delete data.settings.admin;

    await to.query("CREATE TABLE IF NOT EXISTS app_state (id TEXT PRIMARY KEY, data JSONB, updated_at TIMESTAMPTZ DEFAULT now())");
    await to.query("CREATE TABLE IF NOT EXISTS photos (name TEXT PRIMARY KEY, mime TEXT, data TEXT, bytes INT, updated_at TIMESTAMPTZ DEFAULT now())");
    const now = await to.query("SELECT data FROM app_state WHERE id = 'jewelcraft'");
    const has = now.rows[0] && now.rows[0].data;
    if (has && ((has.orders || []).length || (has.customers || []).length)) {
      throw new Error("This server already has records. Nothing was copied, so they are not overwritten.");
    }

    // one photo at a time, so a small VPS doesn't run out of memory
    const hasPhotos = (await from.query("SELECT to_regclass('photos') AS t")).rows[0].t;
    const names = hasPhotos ? (await from.query("SELECT name FROM photos")).rows : [];
    for (const { name } of names) {
      const p = (await from.query("SELECT mime, data, bytes FROM photos WHERE name = $1", [name])).rows[0];
      await to.query("INSERT INTO photos (name, mime, data, bytes) VALUES ($1, $2, $3, $4) ON CONFLICT (name) DO NOTHING", [name, p.mime, p.data, p.bytes]);
    }
    await to.query(
      "INSERT INTO app_state (id, data) VALUES ('jewelcraft', $1::jsonb) ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()",
      [JSON.stringify(data)]
    );
    console.log(`Copied ${(data.customers || []).length} customers, ${(data.orders || []).length} orders and ${names.length} photos.`);
  } finally {
    await from.end();
    await to.end();
  }
})().catch((e) => { console.error("Not copied: " + e.message); process.exit(1); });
