// A small stand-in for the parts of the Supabase client that the CreatorHub API uses:
//   from(table)        -> query builder over Postgres
//   auth               -> username/password accounts with sessions
//   storage.from(...)  -> file storage kept in the database
// It lets api.js stay almost identical to the original Supabase Edge Function.
import crypto from "node:crypto";
import bcrypt from "bcryptjs";

let _query = null;
export function setQuery(fn) { _query = fn; }
const q = (sql, params = []) => _query(sql, params);

/* ------------------------------------------------------------------ */
/* Query builder                                                       */
/* ------------------------------------------------------------------ */
const TABLES = new Set([
  "ch_users", "ch_posts", "ch_stories", "ch_follows", "ch_notifications",
  "ch_conversations", "ch_messages", "ch_media_assets", "ch_typing_status", "ch_live_rooms",
]);
const IDENT = /^[a-z_][a-z0-9_]*$/;
const ident = (name) => {
  const n = String(name).trim();
  if (!IDENT.test(n)) throw new Error("Bad identifier: " + n);
  return `"${n}"`;
};
// "col" or "col->>key" (JSON text lookup)
function colRef(col) {
  const m = /^([a-z_][a-z0-9_]*)(?:->>([A-Za-z0-9_]+))?$/.exec(String(col));
  if (!m) throw new Error("Bad column: " + col);
  return m[2] ? `"${m[1]}"->>'${m[2]}'` : `"${m[1]}"`;
}
const selectList = (cols) => {
  const c = String(cols ?? "*").trim();
  return c === "*" ? "*" : c.split(",").map(ident).join(", ");
};
// Objects and arrays are JSON columns; send them as JSON text.
const param = (v) => {
  if (v === undefined) return null;
  if (v !== null && typeof v === "object" && !(v instanceof Date) && !Buffer.isBuffer(v) && !(v instanceof Uint8Array)) return JSON.stringify(v);
  return v;
};
const cleanRow = (row) => Object.fromEntries(Object.entries(row).filter(([, v]) => v !== undefined));
const dbError = (e) => ({ message: e?.message || "Database error", code: e?.code || null, details: e?.detail || null });

class Builder {
  constructor(table) {
    this.table = table; this.op = "select"; this.cols = "*"; this.returning = null;
    this.filters = []; this.orders = []; this.max = null; this.mode = "many";
    this.payload = null; this.conflict = null;
  }
  select(cols = "*") { if (this.op === "select") this.cols = cols; else this.returning = cols; return this; }
  insert(rows) { this.op = "insert"; this.payload = rows; return this; }
  upsert(rows, opts = {}) { this.op = "upsert"; this.payload = rows; this.conflict = opts.onConflict || "id"; return this; }
  update(values) { this.op = "update"; this.payload = values; return this; }
  delete() { this.op = "delete"; return this; }
  eq(col, v) { const c = colRef(col); this.filters.push((P) => `${c} = ${P(v)}`); return this; }
  ilike(col, pattern) { const c = colRef(col); this.filters.push((P) => `${c} ILIKE ${P(pattern)}`); return this; }
  gte(col, v) { const c = colRef(col); this.filters.push((P) => `${c} >= ${P(v)}`); return this; }
  is(col, v) { const c = colRef(col); this.filters.push(() => (v === null ? `${c} IS NULL` : `${c} IS ${v ? "TRUE" : "FALSE"}`)); return this; }
  in(col, list) {
    const c = colRef(col);
    this.filters.push((P) => (Array.isArray(list) && list.length ? `${c} = ANY(${P(list.map(String), true)}::text[])` : "FALSE"));
    return this;
  }
  contains(col, obj) { const c = colRef(col); this.filters.push((P) => `${c} @> ${P(obj)}::jsonb`); return this; }
  order(col, opts = {}) { this.orders.push(`${colRef(col)} ${opts.ascending === false ? "DESC" : "ASC"}`); return this; }
  limit(n) { this.max = Math.max(0, Math.floor(Number(n) || 0)); return this; }
  maybeSingle() { this.mode = "maybe"; return this; }
  single() { this.mode = "single"; return this; }

  then(onOk, onErr) { return this.run().then(onOk, onErr); }
  catch(onErr) { return this.run().catch(onErr); }
  finally(fn) { return this.run().finally(fn); }

  async run() {
    try {
      if (!TABLES.has(this.table)) throw new Error("Unknown table: " + this.table);
      const t = ident(this.table);
      const params = [];
      const P = (v, raw = false) => { params.push(raw ? v : param(v)); return "$" + params.length; };
      const where = () => (this.filters.length ? " WHERE " + this.filters.map((f) => f(P)).join(" AND ") : "");
      const ret = this.returning ? " RETURNING " + selectList(this.returning) : "";
      let sql;
      if (this.op === "select") {
        sql = `SELECT ${selectList(this.cols)} FROM ${t}${where()}`;
        if (this.orders.length) sql += " ORDER BY " + this.orders.join(", ");
        if (this.max !== null) sql += ` LIMIT ${this.max}`;
      } else if (this.op === "insert" || this.op === "upsert") {
        const rows = (Array.isArray(this.payload) ? this.payload : [this.payload]).map(cleanRow);
        if (!rows.length) return { data: this.returning ? [] : null, error: null };
        const keys = [...new Set(rows.flatMap((r) => Object.keys(r)))];
        const values = rows.map((r) => "(" + keys.map((k) => (k in r ? P(r[k]) : "DEFAULT")).join(", ") + ")").join(", ");
        sql = `INSERT INTO ${t} (${keys.map(ident).join(", ")}) VALUES ${values}`;
        if (this.op === "upsert") {
          const conflictCols = this.conflict.split(",").map((s) => s.trim());
          const updates = keys.filter((k) => !conflictCols.includes(k)).map((k) => `${ident(k)} = EXCLUDED.${ident(k)}`);
          sql += ` ON CONFLICT (${conflictCols.map(ident).join(", ")}) ` + (updates.length ? `DO UPDATE SET ${updates.join(", ")}` : "DO NOTHING");
        }
        sql += ret;
      } else if (this.op === "update") {
        const row = cleanRow(this.payload || {});
        const keys = Object.keys(row);
        if (!keys.length) throw new Error("Nothing to update");
        if (!this.filters.length) throw new Error("Refusing to update without a filter");
        const sets = keys.map((k) => `${ident(k)} = ${P(row[k])}`).join(", ");
        sql = `UPDATE ${t} SET ${sets}${where()}${ret}`;
      } else if (this.op === "delete") {
        if (!this.filters.length) throw new Error("Refusing to delete without a filter");
        sql = `DELETE FROM ${t}${where()}${ret}`;
      } else throw new Error("Unsupported operation");

      const result = await q(sql, params);
      const rows = result.rows || [];
      if (this.op !== "select" && !this.returning) return { data: null, error: null };
      if (this.mode === "many") return { data: rows, error: null };
      if (this.mode === "maybe") {
        if (rows.length > 1) return { data: null, error: { message: "Multiple rows returned for a single-row query", code: "PGRST116" } };
        return { data: rows[0] || null, error: null };
      }
      if (rows.length !== 1) return { data: null, error: { message: "Expected exactly one row", code: "PGRST116" } };
      return { data: rows[0], error: null };
    } catch (e) {
      return { data: null, error: dbError(e) };
    }
  }
}

/* ------------------------------------------------------------------ */
/* Auth: bcrypt passwords, HS256 access tokens, revocable sessions      */
/* ------------------------------------------------------------------ */
const ACCESS_TTL = 3600;                 // seconds
const SESSION_MAX_IDLE_DAYS = 90;
const secret = () => {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 16) throw new Error("JWT_SECRET must be set (16+ characters).");
  return s;
};
const b64u = (v) => Buffer.from(v).toString("base64url");
const sha256 = (v) => crypto.createHash("sha256").update(v).digest("hex");

function signJwt(payload) {
  const head = b64u(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = b64u(JSON.stringify(payload));
  const sig = crypto.createHmac("sha256", secret()).update(`${head}.${body}`).digest("base64url");
  return `${head}.${body}.${sig}`;
}
function verifyJwt(token, { ignoreExp = false } = {}) {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) return null;
  let expected;
  try { expected = crypto.createHmac("sha256", secret()).update(`${parts[0]}.${parts[1]}`).digest(); } catch { return null; }
  let given;
  try { given = Buffer.from(parts[2], "base64url"); } catch { return null; }
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    if (!ignoreExp && !(Number(payload.exp) > Math.floor(Date.now() / 1000))) return null;
    return payload;
  } catch { return null; }
}

const userShape = (r) => ({ id: r.id, email: r.email, user_metadata: r.user_metadata || {}, app_metadata: r.app_metadata || {} });
const authErr = (message, status = 400) => ({ message, status });

// Slow down password guessing: 10 failed attempts per email in 15 minutes.
const failures = new Map();
function tooManyFailures(email) {
  const now = Date.now();
  const list = (failures.get(email) || []).filter((t) => now - t < 15 * 60 * 1000);
  failures.set(email, list);
  return list.length >= 10;
}
const noteFailure = (email) => { const l = failures.get(email) || []; l.push(Date.now()); failures.set(email, l); };
setInterval(() => { const now = Date.now(); for (const [k, v] of failures) if (!v.some((t) => now - t < 15 * 60 * 1000)) failures.delete(k); }, 10 * 60 * 1000).unref?.();

async function startSession(userRow) {
  const sid = crypto.randomUUID();
  const refresh = crypto.randomBytes(32).toString("base64url");
  await q("INSERT INTO auth_sessions (id, user_id, refresh_hash) VALUES ($1, $2, $3)", [sid, userRow.id, sha256(refresh)]);
  return makeSession(userRow, sid, refresh);
}
function makeSession(userRow, sid, refresh) {
  const iat = Math.floor(Date.now() / 1000), exp = iat + ACCESS_TTL;
  const access = signJwt({ sub: userRow.id, sid, aud: "authenticated", role: "authenticated", iat, exp });
  return { access_token: access, refresh_token: refresh, expires_at: exp, expires_in: ACCESS_TTL, token_type: "bearer" };
}

const authApi = {
  async getUser(token) {
    const p = verifyJwt(token);
    if (!p?.sub || !p?.sid) return { data: { user: null }, error: authErr("Invalid token", 401) };
    try {
      const r = await q(
        "SELECT u.id, u.email, u.user_metadata, u.app_metadata FROM auth_users u JOIN auth_sessions s ON s.user_id = u.id WHERE u.id = $1 AND s.id = $2",
        [p.sub, p.sid],
      );
      if (!r.rows[0]) return { data: { user: null }, error: authErr("Session not found", 401) };
      return { data: { user: userShape(r.rows[0]) }, error: null };
    } catch (e) { return { data: { user: null }, error: authErr(e.message, 500) }; }
  },
  async signInWithPassword({ email, password }) {
    const mail = String(email || "").toLowerCase();
    const fail = (msg = "Invalid login credentials") => ({ data: { user: null, session: null }, error: authErr(msg, 400) });
    try {
      if (tooManyFailures(mail)) return fail("Too many failed attempts. Try again in a few minutes.");
      const r = await q("SELECT id, email, encrypted_password, user_metadata, app_metadata FROM auth_users WHERE email = $1", [mail]);
      const row = r.rows[0];
      const ok = row ? await bcrypt.compare(String(password || ""), row.encrypted_password) : false;
      if (!ok) { noteFailure(mail); return fail(); }
      failures.delete(mail);
      const session = await startSession(row);
      return { data: { user: userShape(row), session }, error: null };
    } catch (e) { return fail(e.message); }
  },
  async refreshSession({ refresh_token }) {
    const fail = (msg = "Invalid refresh token") => ({ data: { user: null, session: null }, error: authErr(msg, 401) });
    try {
      const r = await q(
        "SELECT s.id AS sid, s.last_used_at, u.id, u.email, u.user_metadata, u.app_metadata FROM auth_sessions s JOIN auth_users u ON u.id = s.user_id WHERE s.refresh_hash = $1",
        [sha256(String(refresh_token || ""))],
      );
      const row = r.rows[0];
      if (!row) return fail();
      if (Date.now() - new Date(row.last_used_at).getTime() > SESSION_MAX_IDLE_DAYS * 86400000) {
        await q("DELETE FROM auth_sessions WHERE id = $1", [row.sid]);
        return fail("Session expired");
      }
      await q("UPDATE auth_sessions SET last_used_at = now() WHERE id = $1", [row.sid]);
      // The refresh token stays the same, so several tabs refreshing at once never log each other out.
      return { data: { user: userShape(row), session: makeSession(row, row.sid, refresh_token) }, error: null };
    } catch (e) { return fail(e.message); }
  },
  admin: {
    async createUser({ email, password, user_metadata = {}, app_metadata = {} }) {
      try {
        const mail = String(email || "").toLowerCase();
        const exists = await q("SELECT 1 FROM auth_users WHERE email = $1", [mail]);
        if (exists.rows.length) return { data: { user: null }, error: authErr("A user with this email address has already been registered", 422) };
        const id = crypto.randomUUID();
        const hash = await bcrypt.hash(String(password || ""), 10);
        await q("INSERT INTO auth_users (id, email, encrypted_password, user_metadata, app_metadata) VALUES ($1, $2, $3, $4::jsonb, $5::jsonb)",
          [id, mail, hash, JSON.stringify(user_metadata), JSON.stringify(app_metadata)]);
        return { data: { user: { id, email: mail, user_metadata, app_metadata } }, error: null };
      } catch (e) { return { data: { user: null }, error: authErr(e.message, 500) }; }
    },
    async deleteUser(id) {
      try { await q("DELETE FROM auth_users WHERE id = $1", [id]); return { data: null, error: null }; }
      catch (e) { return { data: null, error: authErr(e.message, 500) }; }
    },
    async updateUserById(id, attrs = {}) {
      try {
        if (attrs.password) {
          const hash = await bcrypt.hash(String(attrs.password), 10);
          await q("UPDATE auth_users SET encrypted_password = $2 WHERE id = $1", [id, hash]);
        }
        return { data: { user: { id } }, error: null };
      } catch (e) { return { data: null, error: authErr(e.message, 500) }; }
    },
    async signOut(token) {
      const p = verifyJwt(token, { ignoreExp: true });
      if (p?.sid) await q("DELETE FROM auth_sessions WHERE id = $1", [p.sid]);
      return { error: null };
    },
  },
};

/* ------------------------------------------------------------------ */
/* Storage: files live in the storage_objects table                    */
/* ------------------------------------------------------------------ */
export const publicBaseUrl = () =>
  String(process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/$/, "");

const storageKey = () => crypto.createHmac("sha256", secret()).update("storage-urls").digest();
const storageSig = (bucket, path, exp) =>
  crypto.createHmac("sha256", storageKey()).update(`${bucket}\n${path}\n${exp}`).digest("base64url").slice(0, 32);

export function verifyStorageUrl(bucket, path, exp, sig) {
  const e = Number(exp);
  if (!Number.isFinite(e) || e < Math.floor(Date.now() / 1000)) return false;
  const want = Buffer.from(storageSig(bucket, path, e)), got = Buffer.from(String(sig || ""));
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}

async function toBuffer(body) {
  if (Buffer.isBuffer(body)) return body;
  if (body instanceof Uint8Array) return Buffer.from(body.buffer, body.byteOffset, body.byteLength);
  if (body instanceof ArrayBuffer) return Buffer.from(body);
  if (body && typeof body.arrayBuffer === "function") return Buffer.from(await body.arrayBuffer());
  return Buffer.from(String(body ?? ""));
}

function bucketApi(bucket) {
  return {
    async upload(path, body, opts = {}) {
      try {
        const data = await toBuffer(body);
        const type = opts.contentType || body?.type || "application/octet-stream";
        const head = "INSERT INTO storage_objects (bucket, path, content_type, size, data) VALUES ($1, $2, $3, $4, $5)";
        if (opts.upsert) {
          await q(head + " ON CONFLICT (bucket, path) DO UPDATE SET content_type = EXCLUDED.content_type, size = EXCLUDED.size, data = EXCLUDED.data, created_at = now()",
            [bucket, path, type, data.length, data]);
        } else await q(head, [bucket, path, type, data.length, data]);
        return { data: { path }, error: null };
      } catch (e) {
        return { data: null, error: { message: e.code === "23505" ? "The resource already exists" : e.message, statusCode: e.code === "23505" ? "409" : "500" } };
      }
    },
    async download(path) {
      try {
        const r = await q("SELECT content_type, data FROM storage_objects WHERE bucket = $1 AND path = $2", [bucket, path]);
        if (!r.rows[0]) return { data: null, error: { message: "Object not found" } };
        return { data: new Blob([r.rows[0].data], { type: r.rows[0].content_type }), error: null };
      } catch (e) { return { data: null, error: { message: e.message } }; }
    },
    async remove(paths) {
      try {
        const list = (Array.isArray(paths) ? paths : [paths]).map(String);
        if (list.length) await q("DELETE FROM storage_objects WHERE bucket = $1 AND path = ANY($2::text[])", [bucket, list]);
        return { data: list.map((name) => ({ name })), error: null };
      } catch (e) { return { data: null, error: { message: e.message } }; }
    },
    async list(prefix = "", opts = {}) {
      try {
        const base = String(prefix).replace(/\/+$/, "");
        const limit = Math.min(1000, Math.max(1, Number(opts.limit) || 100));
        const r = await q(
          "SELECT DISTINCT split_part(substr(path, length($2::text) + 2), '/', 1) AS name FROM storage_objects WHERE bucket = $1 AND starts_with(path, $2::text || '/') ORDER BY name ASC LIMIT $3::int",
          [bucket, base, limit],
        );
        return { data: r.rows.map((x) => ({ name: x.name })), error: null };
      } catch (e) { return { data: null, error: { message: e.message } }; }
    },
    async createSignedUrl(path, expiresIn = 3600) {
      if (!path) return { data: null, error: { message: "Object not found" } };
      // Round the expiry to the hour so the same file keeps the same URL for a while and browsers can cache it.
      const step = expiresIn >= 3600 ? 3600 : 60;
      const exp = Math.floor(Date.now() / 1000 / step) * step + expiresIn + step;
      const encoded = String(path).split("/").map(encodeURIComponent).join("/");
      const url = `${publicBaseUrl()}/api/storage/${encodeURIComponent(bucket)}/${encoded}?exp=${exp}&sig=${storageSig(bucket, path, exp)}`;
      return { data: { signedUrl: url }, error: null };
    },
  };
}

/* ------------------------------------------------------------------ */
export function createClient() {
  return {
    from: (table) => new Builder(table),
    auth: authApi,
    storage: { from: bucketApi },
  };
}
