// CreatorHub web server: serves the website (public/), the API (/api) and stored media (/api/storage).
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import crypto from "node:crypto";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import { handler } from "./api.js";
import { setQuery, verifyStorageUrl } from "./compat.js";
import { query, initSchema } from "./db.js";

setQuery(query);

const here = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.resolve(here, "..", "public");
const MAX_BODY = 8 * 1024 * 1024; // chunks are 3 MB; avatars and thumbnails are far smaller

const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".webp": "image/webp", ".gif": "image/gif", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".txt": "text/plain; charset=utf-8",
};
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-ch-safe, x-ch-slot, range",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

function sendJson(res, status, data) {
  const body = Buffer.from(JSON.stringify(data));
  res.writeHead(status, { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store", "Content-Length": body.length });
  res.end(body);
}

/* ---------------- API ---------------- */
function toRequest(req) {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (v !== undefined) headers.set(k, Array.isArray(v) ? v.join(", ") : v);
  const init = { method: req.method, headers };
  if (req.method !== "GET" && req.method !== "HEAD") { init.body = Readable.toWeb(req); init.duplex = "half"; }
  return new Request(url, init);
}

async function serveApi(req, res) {
  const declared = Number(req.headers["content-length"] || 0);
  if (declared > MAX_BODY) return sendJson(res, 413, { ok: false, error: "Request is too large." });
  let response;
  try { response = await handler(toRequest(req)); }
  catch (e) { console.error("API error:", e); return sendJson(res, 500, { ok: false, error: "Something went wrong on the server." }); }
  const headers = {};
  response.headers.forEach((v, k) => { headers[k] = v; });
  const body = Buffer.from(await response.arrayBuffer());
  headers["content-length"] = String(body.length);
  res.writeHead(response.status, headers);
  res.end(req.method === "HEAD" ? undefined : body);
}

/* ---------------- Stored media (with Range support so video can seek) ---------------- */
async function serveStorage(req, res, url) {
  const rest = url.pathname.slice("/api/storage/".length).split("/").map((s) => { try { return decodeURIComponent(s); } catch { return ""; } });
  const bucket = rest.shift() || "";
  const objectPath = rest.join("/");
  if (!bucket || !objectPath || !verifyStorageUrl(bucket, objectPath, url.searchParams.get("exp"), url.searchParams.get("sig"))) {
    return sendJson(res, 403, { ok: false, error: "This media link is invalid or has expired." });
  }
  const meta = await query("SELECT content_type, size FROM storage_objects WHERE bucket = $1 AND path = $2", [bucket, objectPath]);
  if (!meta.rows[0]) return sendJson(res, 404, { ok: false, error: "Media not found." });
  const total = Number(meta.rows[0].size);
  const base = { ...CORS, "Content-Type": meta.rows[0].content_type, "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=86400", "Cross-Origin-Resource-Policy": "cross-origin" };

  let start = 0, end = total - 1, status = 200;
  const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || ""));
  if (range && (range[1] || range[2])) {
    if (range[1] === "") { start = Math.max(0, total - Number(range[2])); }
    else { start = Number(range[1]); if (range[2]) end = Math.min(end, Number(range[2])); }
    if (start > end || start >= total) {
      res.writeHead(416, { ...base, "Content-Range": `bytes */${total}` });
      return res.end();
    }
    status = 206;
    end = Math.min(end, start + 1536 * 1024 - 1); // browsers ask for "bytes=0-": send a piece, not the whole video
  }
  const length = end - start + 1;
  const headers = { ...base, "Content-Length": length };
  if (status === 206) headers["Content-Range"] = `bytes ${start}-${end}/${total}`;
  if (req.method === "HEAD") { res.writeHead(status, headers); return res.end(); }
  const part = await query("SELECT substring(data from $3::int for $4::int) AS d FROM storage_objects WHERE bucket = $1 AND path = $2", [bucket, objectPath, start + 1, length]);
  const buf = part.rows[0]?.d;
  if (!buf) return sendJson(res, 404, { ok: false, error: "Media not found." });
  res.writeHead(status, headers);
  res.end(buf);
}

/* ---------------- Website files ---------------- */
const fileCache = new Map();
function loadStatic(file) {
  let hit = fileCache.get(file);
  if (hit) return hit;
  let stat;
  try { stat = fs.statSync(file); } catch { return null; }
  if (!stat.isFile()) return null;
  const buf = fs.readFileSync(file);
  const ext = path.extname(file).toLowerCase();
  const type = MIME[ext] || "application/octet-stream";
  const compressible = /^(text\/|application\/json|image\/svg)/.test(type);
  hit = {
    buf, type, etag: '"' + crypto.createHash("sha1").update(buf).digest("hex").slice(0, 20) + '"',
    gz: compressible && buf.length > 1024 ? zlib.gzipSync(buf, { level: 9 }) : null,
    cache: ext === ".html" || ext === ".js" || ext === ".css" ? "no-cache" : "public, max-age=86400",
  };
  fileCache.set(file, hit);
  return hit;
}
function serveStatic(req, res, url) {
  let rel;
  try { rel = decodeURIComponent(url.pathname); } catch { rel = "/"; }
  if (rel.endsWith("/")) rel += "index.html";
  const file = path.resolve(publicDir, "." + rel);
  if (file !== publicDir && !file.startsWith(publicDir + path.sep)) { res.writeHead(403); return res.end(); }
  const item = loadStatic(file);
  if (!item) { res.writeHead(404, { "Content-Type": "text/plain" }); return res.end("Not found"); }
  const headers = { "Content-Type": item.type, ETag: item.etag, "Cache-Control": item.cache, "X-Content-Type-Options": "nosniff" };
  if (req.headers["if-none-match"] === item.etag) { res.writeHead(304, headers); return res.end(); }
  const useGzip = item.gz && /\bgzip\b/.test(String(req.headers["accept-encoding"] || ""));
  const body = useGzip ? item.gz : item.buf;
  if (item.gz) headers["Vary"] = "Accept-Encoding";
  if (useGzip) headers["Content-Encoding"] = "gzip";
  headers["Content-Length"] = body.length;
  res.writeHead(200, headers);
  res.end(req.method === "HEAD" ? undefined : body);
}

/* ---------------- Server ---------------- */
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    if (req.method === "OPTIONS") { res.writeHead(204, CORS); return res.end(); }
    if (url.pathname === "/healthz") { res.writeHead(200, { "Content-Type": "text/plain" }); return res.end("ok"); }
    if (url.pathname.startsWith("/api/storage/")) return await serveStorage(req, res, url);
    if (url.pathname === "/api" || url.pathname.startsWith("/api/")) return await serveApi(req, res);
    if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405); return res.end(); }
    return serveStatic(req, res, url);
  } catch (e) {
    console.error("Request failed:", e);
    if (!res.headersSent) sendJson(res, 500, { ok: false, error: "Something went wrong on the server." });
    else res.end();
  }
});

async function main() {
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 16) throw new Error("Set JWT_SECRET to a long random string.");
  await initSchema();
  await query("ALTER TABLE storage_objects ALTER COLUMN data SET STORAGE EXTERNAL").catch((e) => console.error("storage mode:", e.message)); // fast partial reads for video
  const port = Number(process.env.PORT || 3000);
  server.listen(port, "0.0.0.0", () => console.log(`CreatorHub listening on port ${port}`));
}
// Only start when run directly (so tests can import this file).
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error("Failed to start:", e.message); process.exit(1); });
}
export { server };
