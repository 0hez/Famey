// Copies your CreatorHub data from Supabase into the new Postgres database.
//
//   Users and password hashes  (so people log in with the same password)
//   Profiles, posts, stories, follows, notifications, DMs
//   Photos and videos from the "creatorhub-media" Storage bucket
//
// It is safe to run again: rows and files that already exist are skipped.
//
// Required environment variables:
//   SUPABASE_DB_URL            Supabase > Connect > "Session pooler" connection string (Postgres URI)
//   SUPABASE_URL               https://YOUR-PROJECT.supabase.co
//   SUPABASE_SERVICE_ROLE_KEY  Supabase > Settings > API keys (service role / secret key)
//   DATABASE_URL               the NEW database (Render > your database > External Database URL)
//
// Options:  --skip-media   copy only the database rows      --only-media   copy only the files
import pg from "pg";
import { query, initSchema } from "../server/db.js";

const { Client } = pg;
const args = new Set(process.argv.slice(2));
const need = (name) => { const v = process.env[name]; if (!v) { console.error(`Missing ${name}. See the top of this file.`); process.exit(1); } return v; };

const SPEC = {
  ch_users: { json: ["profile"], cols: ["id", "auth_user_id", "username", "profile", "created_at", "updated_at"] },
  ch_posts: { json: ["post_data"], cols: ["id", "author_username", "post_data", "created_at", "updated_at"] },
  ch_stories: { json: ["story_data"], cols: ["id", "username", "story_data", "created_at"] },
  ch_follows: { json: ["follow_data"], cols: ["follower_username", "followed_username", "follow_data", "created_at"] },
  ch_notifications: { json: ["notification_data"], cols: ["id", "recipient_username", "notification_data", "created_at", "read_at"] },
  ch_conversations: { json: ["participants", "conversation_data"], cols: ["id", "participants", "conversation_data", "created_at", "updated_at"] },
  ch_messages: { json: ["message_data"], cols: ["id", "conversation_id", "sender_username", "message_data", "created_at"] },
  ch_media_assets: { json: ["metadata"], cols: ["id", "owner_username", "object_path", "media_type", "metadata", "created_at"] },
};
const BUCKET = "creatorhub-media";
const skipPath = (p) => /^(tmp-message|uploads)\//.test(String(p || ""));

async function insertRows(table, cols, jsonCols, rows) {
  for (let i = 0; i < rows.length; i += 100) {
    const batch = rows.slice(i, i + 100);
    const params = [];
    const tuples = batch.map((row) => "(" + cols.map((c) => {
      let v = row[c];
      if (v === undefined) v = null;
      if (jsonCols.includes(c) && v !== null) { params.push(JSON.stringify(v)); return `$${params.length}::jsonb`; }
      params.push(v);
      return `$${params.length}`;
    }).join(", ") + ")").join(", ");
    await query(`INSERT INTO ${table} (${cols.map((c) => `"${c}"`).join(", ")}) VALUES ${tuples} ON CONFLICT DO NOTHING`, params);
  }
}

async function copyUsers(src) {
  const r = await src.query(`SELECT id::text AS id, lower(email) AS email, encrypted_password, raw_user_meta_data AS user_metadata, raw_app_meta_data AS app_metadata, created_at
                             FROM auth.users WHERE encrypted_password IS NOT NULL AND encrypted_password <> ''`);
  await insertRows("auth_users", ["id", "email", "encrypted_password", "user_metadata", "app_metadata", "created_at"], ["user_metadata", "app_metadata"], r.rows);
  console.log(`auth users: ${r.rows.length} read`);
}

async function copyTable(src, table) {
  const spec = SPEC[table];
  const r = await src.query(`SELECT * FROM public.${table}`);
  let rows = r.rows;
  if (table === "ch_media_assets") rows = rows.filter((x) => !skipPath(x.object_path));
  if (!rows.length) { console.log(`${table}: 0 rows`); return; }
  const cols = spec.cols.filter((c) => c in rows[0]);
  await insertRows(table, cols, spec.json, rows);
  console.log(`${table}: ${rows.length} read`);
}

async function copyMedia(src) {
  const base = need("SUPABASE_URL").replace(/\/$/, "");
  const key = need("SUPABASE_SERVICE_ROLE_KEY");
  const r = await src.query(`SELECT name, coalesce(metadata->>'mimetype', 'application/octet-stream') AS mime FROM storage.objects WHERE bucket_id = $1 ORDER BY name`, [BUCKET]);
  const files = r.rows.filter((f) => !skipPath(f.name));
  console.log(`media files: ${files.length} to check`);
  let done = 0, copied = 0, failed = 0, next = 0;
  async function one(f) {
    const have = await query("SELECT 1 FROM storage_objects WHERE bucket = $1 AND path = $2", [BUCKET, f.name]);
    if (have.rows.length) return;
    const url = `${base}/storage/v1/object/${BUCKET}/${f.name.split("/").map(encodeURIComponent).join("/")}`;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const res = await fetch(url, { headers: { Authorization: `Bearer ${key}`, apikey: key } });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const buf = Buffer.from(await res.arrayBuffer());
        const type = res.headers.get("content-type") || f.mime;
        await query("INSERT INTO storage_objects (bucket, path, content_type, size, data) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING", [BUCKET, f.name, type, buf.length, buf]);
        copied++;
        return;
      } catch (e) {
        if (attempt === 3) { failed++; console.error(`  could not copy ${f.name}: ${e.message}`); }
        else await new Promise((ok) => setTimeout(ok, 500 * attempt));
      }
    }
  }
  async function worker() {
    while (next < files.length) {
      const f = files[next++];
      await one(f);
      if (++done % 25 === 0) console.log(`  ${done}/${files.length} checked`);
    }
  }
  await Promise.all([worker(), worker(), worker(), worker()]);
  console.log(`media: ${copied} copied, ${files.length - copied - failed} already there, ${failed} failed`);
}

async function main() {
  need("DATABASE_URL");
  const src = new Client({
    connectionString: need("SUPABASE_DB_URL"),
    ssl: String(process.env.SUPABASE_DB_SSL || "").toLowerCase() === "false" ? undefined : { rejectUnauthorized: false },
  });
  await src.connect();
  await initSchema();
  try {
    if (!args.has("--only-media")) {
      await copyUsers(src);
      for (const table of Object.keys(SPEC)) await copyTable(src, table);
    }
    if (!args.has("--skip-media")) await copyMedia(src);
  } finally { await src.end(); }

  const counts = await query(`SELECT 'users' AS what, count(*) FROM ch_users UNION ALL SELECT 'logins', count(*) FROM auth_users UNION ALL SELECT 'posts', count(*) FROM ch_posts
                              UNION ALL SELECT 'stories', count(*) FROM ch_stories UNION ALL SELECT 'messages', count(*) FROM ch_messages UNION ALL SELECT 'files', count(*) FROM storage_objects`);
  console.log("\nNew database now holds:");
  for (const row of counts.rows) console.log(`  ${row.what}: ${row.count}`);
  process.exit(0);
}
main().catch((e) => { console.error("Migration failed:", e.message); process.exit(1); });
