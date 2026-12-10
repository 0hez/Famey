// Fan bots for "Go viral": real accounts, their own slow activity, DMs, sharing and the staff reset.
import { query } from "./db.js";
import { createHash } from "node:crypto";

const FIRST = ["jay","mia","kai","zoe","leo","ava","nico","luna","eli","nova","max","ivy","theo","aria","milo","jade","ezra","skye","rio","nina","omar","lila","finn","maya","dante","cleo","axel","rosa","jace","noor"];
const WORDS = ["vibes","daily","world","fits","clips","hq","era","mode","wave","nation","club","tv"];
const NAMES = Array.from({ length: 60 }, (_, i) => `${FIRST[i % 30]}_${WORDS[(i * 7) % 12]}`);
const PICS = ["dog","cat","beach","city","car","mountains","sunset","puppy","kitten","ocean"];
const COMMENTS = ["🔥🔥","🔥🔥🔥","🔥","🔥🔥🔥🔥","that’s hard 🔥","too hard 🔥🔥","goes crazy 🔥","W 🔥","sheesh 🥶","cold 🥶","fye 🔥","you ate 👏","W post 🏆","😍😍","🙌🙌","💯💯","goat 🐐","clean ✨","crazy 🤯","🔥👑","yooo 👀🔥","unreal 😭🔥"];
const DMS = ["🔥🔥🔥","yo your page is hard 🔥","W posts 🏆","been watching since day one 👀","you really that guy 😤🔥","drop another one 🙏","sheesh 🥶","big fan ❤️","your last post 🔥🔥","star status ✨"];
const ADMINS = ["kervo","admin","developer","staff"];
const BIO_A = ["just vibing","coffee first","beach days","night owl","dog person","cat person","always outside","film photos","gym then food","chasing sunsets","music on loud","road trip ready","city lights","plant collector","weekend explorer"];
const BIO_B = ["✨","🌊","☕","📸","🌙","🎧","🌴","🔥","🛹","🌸","🏀","🎮"];
const BIO_C = ["","","living slow","no bad days","DMs open","est. somewhere sunny","one day at a time","trying new things"];
const bots = new Set();
let admin = null;

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const hash = (s) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
const roll = (key) => createHash("sha256").update(key).digest().readUInt32BE(0) / 4294967296; // same answer after every restart
const bio = (name) => {
  const i = Math.max(0, NAMES.indexOf(name));
  const extra = BIO_C[Math.floor(roll(name + "c") * BIO_C.length)];
  return `${BIO_A[i % BIO_A.length]} ${BIO_B[(i * 5 + Math.floor(i / 15)) % BIO_B.length]}${extra ? "\n" + extra : ""}`;
};
// Who each bot ends up following: 10 to 45 others. Some bots are more popular, so follower counts differ from following.
function followPlan() {
  const all = [...bots], plan = [];
  for (const a of all) {
    const count = Math.min(all.length - 1, 10 + Math.floor(roll(a + "n") * 36));
    all.filter((b) => b !== a)
      .map((b) => [b, -Math.log(1 - roll(a + ">" + b)) / (0.35 + 2 * roll(b + "pop"))])
      .sort((x, y) => x[1] - y[1]).slice(0, count)
      .forEach(([b]) => plan.push([a, b]));
  }
  return plan.sort((x, y) => roll(x.join()) - roll(y.join()));
}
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
    if (found) { // never take over a real person's name
      if (!found.profile?.isBot) continue;
      if (!found.profile.bio || found.profile.bio === "🤖 Fan bot") await admin.from("ch_users").update({ profile: { ...found.profile, bio: bio(name) } }).eq("id", found.id);
      bots.add(name);
      continue;
    }
    const { data: made, error } = await admin.auth.admin.createUser({ email: `${name}@accounts.creatorhub.invalid`, password: crypto.randomUUID() + crypto.randomUUID(), email_confirm: true, user_metadata: { username: name }, app_metadata: { provider: "creatorhub" } });
    if (error || !made?.user) continue;
    const { error: bad } = await admin.from("ch_users").insert({ id: made.user.id, auth_user_id: made.user.id, username: name, profile: { displayName: name, bio: bio(name), avatarUrl: photo(name), isBot: true } });
    if (bad) { await admin.auth.admin.deleteUser(made.user.id); continue; }
    const stamp = new Date(Date.now() - Math.random() * 14 * 864e5).toISOString();
    await admin.from("ch_posts").insert({ id: crypto.randomUUID(), author_username: name, post_data: { type: "image", mediaUrl: photo(name, 600, 750, 7), caption: pick(["✨","🌊","📸","vibes 😎","today ☀️"]), likedBy: [], likes: 0, comments: [], commentCount: 0 }, created_at: stamp, updated_at: stamp });
    bots.add(name);
  }
}

// save each bot's picture in the database, and make sure no two bots have the same one
let photosDone = false;
async function savePhotos() {
  if (photosDone) return;
  const r = await query("select id, username, profile from ch_users where username = any($1) order by username", [[...bots]]);
  const used = new Set(), need = [];
  for (const u of r.rows) {
    const data = u.profile.avatarData;
    if (data && !used.has(data)) used.add(data);
    else need.push(u); // no picture yet, or a copy of another bot's
  }
  for (const u of need.slice(0, 10)) {
    for (let attempt = 0; attempt < 6; attempt++) {
      const url = attempt < 4 ? photo(u.username, 150, 150, Math.floor(Math.random() * 90000)) : `https://picsum.photos/seed/${u.username}${Math.floor(Math.random() * 90000)}/150`;
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
        const type = (res.headers.get("content-type") || "").split(";")[0];
        if (!res.ok || !/^image\/(jpeg|png|webp)$/.test(type)) continue;
        const buf = Buffer.from(await res.arrayBuffer());
        const data = `data:${type};base64,${buf.toString("base64")}`;
        if (buf.length > 200000 || used.has(data)) continue; // too big, or another bot already has it
        const { avatarUrl, ...profile } = u.profile;
        await admin.from("ch_users").update({ profile: { ...profile, avatarData: data } }).eq("id", u.id);
        used.add(data);
        break;
      } catch (e) { console.error("bot photo:", e.message); }
    }
  }
  photosDone = need.length === 0 && r.rows.length === NAMES.length;
}

// bots go viral on each other, much slower than a real user
async function botsOnBots() {
  const all = [...bots];
  if (all.length < 2) return;
  // work toward the plan a bit at a time, and drop bot follows that aren't part of it
  const r0 = await query("select follower_username as a, followed_username as b from ch_follows where follower_username = any($1) and followed_username = any($1)", [all]);
  const plan = followPlan(), wanted = new Set(plan.map((p) => p.join(">"))), have = new Set(r0.rows.map((x) => x.a + ">" + x.b));
  for (const x of r0.rows) if (!wanted.has(x.a + ">" + x.b)) await query("delete from ch_follows where follower_username = $1 and followed_username = $2", [x.a, x.b]);
  for (const [a, b] of plan.filter((p) => !have.has(p.join(">"))).slice(0, 30)) await admin.from("ch_follows").insert({ follower_username: a, followed_username: b, follow_data: {} });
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
      await savePhotos();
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
