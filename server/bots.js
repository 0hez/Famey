// Fan bots for "Go viral": real accounts, their own slow activity, DMs, sharing and the staff reset.
import { query } from "./db.js";

const FIRST = ["jay","mia","kai","zoe","leo","ava","nico","luna","eli","nova","max","ivy","theo","aria","milo","jade","ezra","skye","rio","nina","omar","lila","finn","maya","dante","cleo","axel","rosa","jace","noor"];
const WORDS = ["vibes","daily","world","fits","clips","hq","era","mode","wave","nation","club","tv"];
const NAMES = Array.from({ length: 60 }, (_, i) => `${FIRST[i % 30]}_${WORDS[(i * 7) % 12]}`);
const PICS = ["dog","cat","beach","city","car","mountains","sunset","puppy","kitten","ocean"];
const COMMENTS = ["🔥🔥","🔥🔥🔥","🔥","🔥🔥🔥🔥","that’s hard 🔥","too hard 🔥🔥","goes crazy 🔥","W 🔥","sheesh 🥶","cold 🥶","fye 🔥","you ate 👏","W post 🏆","😍😍","🙌🙌","💯💯","goat 🐐","clean ✨","crazy 🤯","🔥👑","yooo 👀🔥","unreal 😭🔥"];
const DMS = ["🔥🔥🔥","yo your page is hard 🔥","W posts 🏆","been watching since day one 👀","you really that guy 😤🔥","drop another one 🙏","sheesh 🥶","big fan ❤️","your last post 🔥🔥","star status ✨"];
const ADMINS = ["kervo","admin","developer","staff"];
const bots = new Set();
let admin = null;

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const hash = (s) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
const photo = (name, w = 150, h = 150, salt = 0) => `https://loremflickr.com/${w}/${h}/${PICS[(hash(name) + salt) % PICS.length]}?lock=${(hash(name) + salt) % 100000}`;
export const isBot = (name) => bots.has(name);
export const botList = (count) => [...bots].slice(0, Math.max(0, count));

let table = null;
const ready = () => table || (table = query("create table if not exists ch_viral (username text primary key, data jsonb not null, updated_at timestamptz not null default now())").catch((e) => { table = null; throw e; }));
export async function viralRead(username) {
  try { await ready(); const r = await query("select data from ch_viral where username = $1", [username]); return r.rows[0]?.data || null; }
  catch (e) { console.error("viral read:", e.message); return null; }
}
const resetAt = async () => (await viralRead("#reset"))?.at || 0;
const save = (username, data) => query("insert into ch_viral (username, data) values ($1, $2) on conflict (username) do update set data = excluded.data, updated_at = now()", [username, JSON.stringify(data)]);

function clean(body) {
  const num = (v) => Math.min(1e9, Math.max(0, Math.floor(Number(v) || 0)));
  const posts = {};
  for (const [id, t] of Object.entries(body.tally || {}).slice(-60)) {
    posts[String(id).slice(0, 100)] = { l: num(t?.l), n: num(t?.n), c: (Array.isArray(t?.c) ? t.c : []).slice(-20)
      .filter((c) => /^bot-[0-9-]+$/.test(c?.id) && bots.has(c?.username))
      .map((c) => ({ id: c.id, username: c.username, text: String(c.text || "").slice(0, 80), createdAt: String(c.createdAt || "").slice(0, 30) })) };
  }
  return { on: !!body.on, fol: num(body.fol), posts };
}
export async function viralSync(username, body) {
  await ready();
  const at = await resetAt();
  if (body.reset === "new" || Number(body.reset || 0) === at) await save(username, clean(body));
  return { ok: true, resetAt: at, bots: [...bots] };
}

async function ensureBots() {
  for (const name of NAMES) {
    if (bots.has(name)) continue;
    const { data: found } = await admin.from("ch_users").select("id,profile").eq("username", name).maybeSingle();
    if (found) { if (found.profile?.isBot) bots.add(name); continue; } // never take over a real person's name
    const { data: made, error } = await admin.auth.admin.createUser({ email: `${name}@accounts.creatorhub.invalid`, password: crypto.randomUUID() + crypto.randomUUID(), email_confirm: true, user_metadata: { username: name }, app_metadata: { provider: "creatorhub" } });
    if (error || !made?.user) continue;
    const { error: bad } = await admin.from("ch_users").insert({ id: made.user.id, auth_user_id: made.user.id, username: name, profile: { displayName: name, bio: "🤖 Fan bot", avatarUrl: photo(name), isBot: true } });
    if (bad) { await admin.auth.admin.deleteUser(made.user.id); continue; }
    const stamp = new Date(Date.now() - Math.random() * 14 * 864e5).toISOString();
    await admin.from("ch_posts").insert({ id: crypto.randomUUID(), author_username: name, post_data: { type: "image", mediaUrl: photo(name, 600, 750, 7), caption: pick(["✨","🌊","📸","vibes 😎","today ☀️"]), likedBy: [], likes: 0, comments: [], commentCount: 0 }, created_at: stamp, updated_at: stamp });
    bots.add(name);
  }
}

// bots go viral on each other, much slower than a real user
async function botsOnBots() {
  const all = [...bots];
  if (all.length < 2) return;
  for (let i = 0; i < 6; i++) {
    const a = pick(all), b = pick(all);
    if (a === b) continue;
    const { data: has } = await admin.from("ch_follows").select("follower_username").eq("follower_username", a).eq("followed_username", b).maybeSingle();
    if (!has) await admin.from("ch_follows").insert({ follower_username: a, followed_username: b, follow_data: {} });
  }
  const r = await query("select id, post_data from ch_posts where author_username = any($1) order by random() limit 1", [all]);
  const post = r.rows[0];
  if (!post) return;
  const data = post.post_data, who = pick(all);
  data.likedBy = [...new Set([...(data.likedBy || []), who])];
  data.likes = data.likedBy.length;
  if (Math.random() < 0.3) data.comments = [...(data.comments || []), { id: crypto.randomUUID(), username: pick(all), text: pick(COMMENTS), createdAt: new Date().toISOString() }].slice(-60);
  data.commentCount = (data.comments || []).length;
  await query("update ch_posts set post_data = $2 where id = $1", [post.id, JSON.stringify(data)]);
}

async function sendDM(to) {
  const from = pick([...bots]);
  if (!from || bots.has(to)) return;
  const r = await query("select count(*)::int as n from ch_messages where message_data->>'to' = $1 and message_data->>'bot' = 'true' and message_data->>'seenAt' is null and sender_username = any($2)", [to, [...bots]]);
  if (r.rows[0].n >= 10) return; // don't bury the inbox
  const id = [from, to].sort().join("__"), stamp = new Date().toISOString(), text = pick(DMS);
  await admin.from("ch_conversations").upsert({ id, participants: [from, to].sort(), updated_at: stamp, conversation_data: {} }, { onConflict: "id" });
  await admin.from("ch_messages").insert({ id: crypto.randomUUID(), conversation_id: id, sender_username: from, message_data: { type: "text", text, to, deliveredAt: stamp, bot: true }, created_at: stamp });
  await admin.from("ch_notifications").insert({ id: crypto.randomUUID(), recipient_username: to, notification_data: { type: "message", from, text } });
}

export async function resetBots(username) {
  if (!ADMINS.includes(username)) return false;
  await ready();
  await save("#reset", { at: Date.now() });
  await query("delete from ch_viral where username <> '#reset'");
  const all = [...bots];
  const conv = await query("select distinct conversation_id as id from ch_messages where sender_username = any($1)", [all]);
  const ids = conv.rows.map((x) => x.id);
  await query("delete from ch_messages where conversation_id = any($1)", [ids]);
  await query("delete from ch_conversations where id = any($1)", [ids]);
  await query("delete from ch_notifications where notification_data->>'from' = any($1)", [all]);
  await query("delete from ch_follows where follower_username = any($1)", [all]);
  const posts = await query("select id, author_username, post_data from ch_posts");
  for (const p of posts.rows) {
    const d = p.post_data || {}, own = bots.has(p.author_username);
    const likedBy = (d.likedBy || []).filter((n) => !bots.has(n)), comments = (d.comments || []).filter((c) => !bots.has(c.username));
    if (!own && likedBy.length === (d.likedBy || []).length && comments.length === (d.comments || []).length) continue;
    await query("update ch_posts set post_data = $2 where id = $1", [p.id, JSON.stringify({ ...d, likedBy, likes: likedBy.length, comments, commentCount: comments.length })]);
  }
  return true;
}

let started = false;
export function startBots(createClient) {
  if (started) return;
  started = true;
  admin = createClient();
  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      await ready();
      if (bots.size < NAMES.length) await ensureBots();
      const live = await query("select username from ch_viral where data->>'on' = 'true' and updated_at > now() - interval '2 minutes'");
      if (live.rows.length) {
        await botsOnBots();
        for (const u of live.rows) if (Math.random() < 0.35) await sendDM(u.username);
      }
    } catch (e) { console.error("bots:", e.message); }
    busy = false;
  };
  setTimeout(tick, 10000);
  setInterval(tick, 30000);
}
