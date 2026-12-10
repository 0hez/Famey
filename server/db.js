// Postgres connection for Render (or any Postgres). Reads DATABASE_URL.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const { Pool, types } = pg;
const here = path.dirname(fileURLToPath(import.meta.url));

// Return timestamps as ISO strings, like the old API did.
types.setTypeParser(1184, (v) => new Date(v).toISOString()); // timestamptz
types.setTypeParser(1114, (v) => new Date(v + "Z").toISOString()); // timestamp

function sslFor(url) {
  const mode = String(process.env.DATABASE_SSL || "").toLowerCase();
  if (mode === "false" || mode === "off") return undefined;
  if (mode === "true" || mode === "on") return { rejectUnauthorized: false };
  // Render's external connection string needs SSL; the internal one does not.
  return /\.render\.com/i.test(url) ? { rejectUnauthorized: false } : undefined;
}

let pool = null;
export function getPool() {
  if (!pool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set.");
    pool = new Pool({ connectionString: url, ssl: sslFor(url), max: Number(process.env.PG_POOL_MAX || 10) });
    pool.on("error", (e) => console.error("Postgres pool error:", e.message));
  }
  return pool;
}

export const query = (sql, params = []) => getPool().query(sql, params);

export async function initSchema() {
  const sql = fs.readFileSync(path.join(here, "schema.sql"), "utf8");
  await query(sql);
}
