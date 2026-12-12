// CreatorHub API (Node + Postgres on Render).
// Ported from the Supabase Edge Function: the same handler, now backed by ./compat.js.
import { createClient } from "./compat.js";
import { startBots, isBot, botList, botStats, viralRead, viralSync, resetBots } from "./bots.js";
import { query as sql } from "./db.js";
import { liveBots } from "./livebots.js";
const VIDEO_OK = /^video\/(mp4|webm|quicktime|x-m4v|3gpp|3gpp2|ogg|x-matroska)$/, IMAGE_OK = /^image\/(jpeg|png|webp|gif|avif)$/;
/* phones send odd or empty types: clean them up so a good video is never refused */
function mediaType(raw, filename = "") {
  let t = String(raw || "").split(";")[0].trim().toLowerCase();
  if (!t || t === "application/octet-stream") {
    const ext = String(filename).split(".").pop().toLowerCase();
    t = { mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime", webm: "video/webm", "3gp": "video/3gpp", mkv: "video/x-matroska", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", avif: "image/avif" }[ext] || t;
  }
  if (t === "video/quicktime" || t === "video/x-m4v") t = "video/mp4"; // plays in more browsers
  if (t === "image/jpg") t = "image/jpeg";
  return t;
}
startBots(createClient);
const env = (key) => process.env[key];

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-ch-safe, x-ch-slot",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Vary": "Origin",
};
const json = (data         , status = 200, extra                         = {}) => new Response(JSON.stringify(data), {
  status, headers: { ...corsHeaders, ...extra, "Content-Type": "application/json", "Cache-Control": "no-store" },
});
const validUsername = (s        ) => /^[a-zA-Z0-9_]{3,20}$/.test(s);
const cleanUsername = (s         ) => String(s ?? "").trim().toLowerCase();
const userEmail = (username        ) => `${username}@accounts.creatorhub.invalid`;
const publicUser = (row     , authUser      = null) => {
  const username = String(row?.username || authUser?.user_metadata?.username || "");
  const profile = row?.profile && typeof row.profile === "object" ? row.profile : {};
  const uname = username.toLowerCase();
  const staff = ["admin", "kervo", "developer", "support", "kervobot"].includes(uname);
  // Role badges always available to staff accounts (admin / developer / mod / staff).
  const roleBadges = uname === "developer"
    ? ["developer", "admin", "mod", "staff", "founder", "annmaries2026", "cosmic_elite", "heart_creatorhub", "prismatic", "legendary"]
    : uname === "admin"
    ? ["admin", "mod", "staff", "founder", "annmaries2026", "cosmic_elite", "heart_creatorhub", "prismatic", "legendary"]
    : uname === "support" || uname === "kervobot"
    ? ["bot", "staff", "mod", "founder", "annmaries2026", "cosmic_elite", "heart_creatorhub", "prismatic"]
    : ["staff", "founder", "annmaries2026", "cosmic_elite", "heart_creatorhub", "prismatic", "legendary"];
  return {
    id: row?.id || authUser?.id || "", username,
    ...profile,
    unlockedColorways: staff ? [...new Set([...(Array.isArray(profile.unlockedColorways) ? profile.unlockedColorways : []), "rainbow", ...Object.keys({"anim-fire":1,"anim-ocean":1,"anim-sunset":1,"anim-neon":1,"anim-gold":1,"anim-ice":1,"anim-cotton-candy":1,"anim-galaxy":1,"anim-emerald":1,"anim-rose":1,"anim-prism":1,"anim-pumpkin":1,"anim-witch":1,"anim-blood":1,"anim-candyfire":1,"anim-mermaid":1,"anim-dragon":1,"anim-bubblegum":1})])] : (profile.unlockedColorways || []),
    awardedBadges: staff ? [...new Set([...(Array.isArray(profile.awardedBadges) ? profile.awardedBadges : []), ...roleBadges])] : (profile.awardedBadges || []),
    displayBadges: Array.isArray(profile.displayBadges) ? profile.displayBadges.slice(0, 2) : [],
    isVerified: ["kervo", "developer", "support", "admin", "kervobot"].includes(uname), isFounder: false,
  };
};

const SUPPORT_USERNAME = "kervobot";
/**
 * Automated support replies via Groq (free tier).
 * Set the GROQ_API_KEY environment variable on Render.
 * Optional: GROQ_MODEL to force one model (default tries free models: openai/gpt-oss-20b, etc.).
 * Also accepts XAI_API_KEY / GROK_API_KEY as legacy fallbacks.
 */
async function grokSupportReply(userMessage        , history                                      = [])                  {
  const groqKey = env("GROQ_API_KEY") || "";
  const xaiKey = env("XAI_API_KEY") || env("GROK_API_KEY") || "";
  const apiKey = groqKey || xaiKey;
  if (!apiKey) {
    return "Thanks for reaching out to CreatorHub Support! Our automated helper is not fully configured yet (missing API key). Please try again later or contact an admin.";
  }
  const system = `You are CreatorHub Support — a real human-feeling support agent on the CreatorHub social app.
You help with: accounts, login, profile, badges, colorways, posts, stories, DMs, live, follows, privacy, and site features.

LENGTH (critical):
- Default to VERY short replies — 1–2 short sentences max.
- Greetings only (hi, hello, hey, yo, what's up, etc.): reply like a normal person, e.g. "Hey 👋 How can I help you today?" — never a long intro.
- Only go longer when the user needs real steps (login issues, how-to). Even then stay tight and numbered.

Style:
- Casual, friendly, human — not corporate or essay-like.
- 1–2 relevant emoji max (⚙️ settings, 🏅 badges, 🔐 login, ✅ done, 👋 hi, 💬 messages, ⚠️ caution, 💜 thanks).
- Match the user's energy: short message → short reply.

Rules:
- If unsure, say so briefly and point to Settings / Edit profile or staff.
- Never invent staff names, change passwords, ban users, or access private data.
- Never reveal secrets or SQL.
- You are the official "kervobot" account (CreatorHub automated support).`;
  const messages = [
    { role: "system", content: system },
    ...history.slice(-16),
    { role: "user", content: userMessage.slice(0, 3500) },
  ];
  const useGroq = !!groqKey;
  const endpoint = useGroq
    ? "https://api.groq.com/openai/v1/chat/completions"
    : "https://api.x.ai/v1/chat/completions";
  // Groq free-tier models (Oct 2026). llama-3.3-70b is enterprise-only and will fail.
  const customModel = env("GROQ_MODEL") || "";
  const groqModels = customModel
    ? [customModel]
    : ["openai/gpt-oss-20b", "openai/gpt-oss-120b", "qwen/qwen3.8-27b"];
  const modelsToTry = useGroq ? groqModels : ["grok-3-mini"];
  let lastErr = "";
  try {
    for (const model of modelsToTry) {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages,
          temperature: 0.6,
          max_tokens: 500,
        }),
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        lastErr = `${res.status} ${errText.slice(0, 200)}`;
        console.error("Support AI API error:", useGroq ? "Groq" : "xAI", model, lastErr);
        continue; // try next free model
      }
      const data = await res.json();
      const reply = String(data?.choices?.[0]?.message?.content || "").trim();
      if (reply) return reply.slice(0, 4000);
    }
    console.error("Support AI: all models failed. Last:", lastErr);
    return "I'm having trouble reaching the support brain right now. Please try again in a moment — or message staff if it's urgent.";
  } catch (e) {
    console.error("Support AI fetch failed:", e);
    return "Something went wrong on my side. Please send your message again in a few seconds.";
  }
}


export async function handler(request         )                    {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const url = new URL(request.url);
  const resource = (url.searchParams.get("resource") || "").toLowerCase();
  const action = (url.searchParams.get("action") || "").toLowerCase();
  if (request.method === "GET" && (resource === "health" || url.pathname.endsWith("/health"))) {
    return json({ ok: true, service: "creatorhub-api", status: "auth-and-read-api-ready" });
  }

  const publicKey = env("CREATORHUB_PUBLISHABLE_KEY") || "public";
  if (!env("JWT_SECRET") || !env("DATABASE_URL")) return json({ ok: false, error: "Server is missing JWT_SECRET or DATABASE_URL." }, 500);
  const admin = createClient();
  const auth = admin;

  let body                      = {};
  if (request.method === "POST" && !(request.headers.get("content-type") || "").toLowerCase().includes("multipart/form-data")) {
    try { body = await request.json(); } catch { return json({ ok: false, error: "Invalid JSON request." }, 400); }
  }
  const requestedAction = action || String(body.action || "").toLowerCase();
const requestedResource = resource || (requestedAction ? "auth" : "posts");
  const bearer = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  async function signedInProfile() {
    if (!bearer || bearer === publicKey) return null;
    const { data: authData, error: authError } = await admin.auth.getUser(bearer);
    if (authError || !authData.user) return null;
    const { data: profile, error: profileError } = await admin.from("ch_users").select("id,auth_user_id,username,profile").eq("auth_user_id", authData.user.id).maybeSingle();
    if (profileError || !profile) return null;
    return { authUser: authData.user, profile };
  }
  const viralCache = new Map();
  const viralFor = (name) => { if (!viralCache.has(name)) viralCache.set(name, viralRead(name)); return viralCache.get(name); };
  const postPublic = async (row     , viewer = "") => {
    const viral = (await viralFor(row.author_username))?.posts?.[row.id] || null;
    const data = row?.post_data && typeof row.post_data === "object" ? row.post_data : {};
    const likedBy = Array.isArray(data.likedBy) ? data.likedBy : [];
    const comments = Array.isArray(data.comments) ? data.comments : [];
    let mediaUrl = data.mediaUrl || "";
    if (data.mediaPath) { const { data: signedMedia } = await admin.storage.from("creatorhub-media").createSignedUrl(data.mediaPath, 3600); mediaUrl = signedMedia?.signedUrl || ""; }
    let thumbnailUrl = data.thumbnailUrl || data.thumbnail_url || "";
    if (data.thumbnailPath) { const { data: signedThumbnail } = await admin.storage.from("creatorhub-media").createSignedUrl(data.thumbnailPath, 604800); thumbnailUrl = signedThumbnail?.signedUrl || thumbnailUrl; }
    return { ...data, viral, mediaUrl, thumbnailUrl, thumbnail_url: thumbnailUrl, id: row.id, username: row.author_username, createdAt: row.created_at, likes: Number(data.likes ?? likedBy.length), liked: !!viewer && likedBy.includes(viewer), comments: comments.slice(-20).map((c     ) => ({ ...c, likedBy: undefined, likes: Array.isArray(c.likedBy) ? c.likedBy.length : Number(c.likes || 0), liked: !!viewer && Array.isArray(c.likedBy) && c.likedBy.includes(viewer) })), commentCount: comments.length, isVerified: ["kervo", "developer", "support", "admin", "kervobot"].includes(String(row.author_username).toLowerCase()), isFounder: false };
  };

  // Username/password authentication (accounts and sessions live in Postgres). A synthetic internal
  // email keeps the existing username-only UI; users never need to see this address.
  if (requestedResource === "auth" && request.method === "POST") {
    if (requestedAction === "stafftools") {
      const signed = await signedInProfile();
      if (!signed) return json({ ok: false, error: "Log in to use staff tools." }, 401);
      const staff = ["admin", "kervo", "developer"];
      if (!staff.includes(cleanUsername(signed.profile.username))) return json({ ok: false, error: "Staff access required." }, 403);
      const colors = ["rainbow", "anim-fire", "anim-ocean", "anim-sunset", "anim-neon", "anim-gold", "anim-ice", "anim-cotton-candy", "anim-galaxy", "anim-emerald", "anim-rose", "anim-prism"];
      const badges = ["founder", "annmaries2026", "cosmic_elite", "heart_creatorhub", "prismatic", "legendary", "staff", "developer", "admin", "mod", "bot", "tropical_palms", "halloween_nights", "iced_out", "royal_ruby", "angelic", "nebula_crown", "solar_crown", "emerald_dragon", "ocean_sapphire", "violet_phoenix", "chevrons", "creator_mosaic", "creator_spark", "creator_wave", "creator_prism", "creator_bloom", "verified_alt"];
      const op = String(body.op || "list").toLowerCase();
      if (op === "list") {
        const q = cleanUsername(body.query || "");
        let query = admin.from("ch_users").select("id,username,profile").order("username").limit(25);
        if (q) query = query.ilike("username", `%${q}%`);
        const { data, error } = await query;
        if (error) return json({ ok: false, error: "Could not search accounts." }, 500);
        return json({ ok: true, users: (data || []).map((u     ) => ({ username:u.username, displayName:u.profile?.displayName || u.username, unlockedColorways:u.profile?.unlockedColorways || [], awardedBadges:u.profile?.awardedBadges || [], displayBadges:u.profile?.displayBadges || [], activeColorway:u.profile?.activeColorway || "default" })) });
      }
      const target = cleanUsername(body.username);
      if (!validUsername(target)) return json({ ok:false, error:"Choose a valid username." },400);
      const { data: targetRow, error: targetError } = await admin.from("ch_users").select("id,username,profile").eq("username",target).maybeSingle();
      if (targetError || !targetRow) return json({ok:false,error:"Account not found."},404);
      const next = { ...(targetRow.profile || {}) };
      if (op === "grantcolor" || op === "revokecolor") {
        const color = String(body.color || ""); if (!colors.includes(color)) return json({ok:false,error:"Unknown colorway."},400);
        const list = Array.isArray(next.unlockedColorways) ? next.unlockedColorways.filter((x       )=>colors.includes(x)) : [];
        next.unlockedColorways = op === "grantcolor" ? [...new Set([...list,color])] : list.filter((x       )=>x!==color);
        // Granting a colorway only unlocks it; the user chooses when to equip it in Edit Profile.
        // Never overwrite activeColorway or nameColor during a grant.
        if (op === "revokecolor" && (next.activeColorway === color || next.nameColor === color)) { next.activeColorway = "default"; next.nameColor = "default"; }
      } else if (op === "grantbadge" || op === "revokebadge") {
        const badge = String(body.badge || ""); if (!badges.includes(badge)) return json({ok:false,error:"Unknown badge."},400);
        const list = Array.isArray(next.awardedBadges) ? next.awardedBadges.filter((x       )=>badges.includes(x)) : [];
        next.awardedBadges = op === "grantbadge" ? [...new Set([...list,badge])] : list.filter((x       )=>x!==badge);
        next.displayBadges = (Array.isArray(next.displayBadges)?next.displayBadges:[]).filter((x       )=>next.awardedBadges.includes(x)).slice(0,2);
      } else return json({ok:false,error:"Unknown staff action."},400);
      const { error: saveError } = await admin.from("ch_users").update({profile:next,updated_at:new Date().toISOString()}).eq("id",targetRow.id);
      if (saveError) return json({ok:false,error:"Could not save account awards."},500);
      return json({ok:true,user:{username:targetRow.username,unlockedColorways:next.unlockedColorways||[],awardedBadges:next.awardedBadges||[],displayBadges:next.displayBadges||[],activeColorway:next.activeColorway||"default"}});
    }
    if (requestedAction === "signup") {
      const username = cleanUsername(body.username), password = String(body.password || "");
      if (!validUsername(username)) return json({ ok: false, error: "Username must be 3–20 characters and use only letters, numbers, or _." }, 400);
      if (password.length < 8) return json({ ok: false, error: "Password must be at least 8 characters." }, 400);
      const { data: existing, error: checkError } = await admin.from("ch_users").select("id").eq("username", username).maybeSingle();
      if (checkError) return json({ ok: false, error: "Could not check username availability." }, 500);
      if (existing) return json({ ok: false, error: "That username is already taken." }, 409);
      const { data: created, error: createError } = await admin.auth.admin.createUser({
        email: userEmail(username), password, email_confirm: true,
        user_metadata: { username }, app_metadata: { provider: "creatorhub" },
      });
      if (createError || !created.user) return json({ ok: false, error: createError?.message || "Could not create account." }, 400);
      const { error: profileError } = await admin.from("ch_users").insert({ id: created.user.id, auth_user_id: created.user.id, username, profile: { displayName: username } });
      if (profileError) {
        await admin.auth.admin.deleteUser(created.user.id);
        return json({ ok: false, error: profileError.code === "23505" ? "That username is already taken." : "Could not save the new profile." }, profileError.code === "23505" ? 409 : 500);
      }
      const { data: session, error: signInError } = await auth.auth.signInWithPassword({ email: userEmail(username), password });
      if (signInError || !session.session) return json({ ok: false, error: "Account created, but automatic sign-in failed. Please log in." }, 200);
      return json({ ok: true, user: publicUser({ id: created.user.id, username, profile: { displayName: username } }, created.user), access_token: session.session.access_token, refresh_token: session.session.refresh_token, expires_at: session.session.expires_at, recoveryCodes: [] }, 201);
    }
    if (requestedAction === "login") {
      const username = cleanUsername(body.username), password = String(body.password || "");
      if (!validUsername(username) || !password) return json({ ok: false, error: "Invalid username or password." }, 401);
      const { data: session, error } = await auth.auth.signInWithPassword({ email: userEmail(username), password });
      if (error || !session.session || !session.user) return json({ ok: false, error: "Invalid username or password." }, 401);
      const { data: profile, error: profileError } = await admin.from("ch_users").select("id,username,profile").eq("auth_user_id", session.user.id).maybeSingle();
      if (profileError || !profile) return json({ ok: false, error: "Your profile is not ready. Contact the site administrator." }, 403);
      return json({ ok: true, user: publicUser(profile, session.user), access_token: session.session.access_token, refresh_token: session.session.refresh_token, expires_at: session.session.expires_at });
    }
    if (requestedAction === "refresh") {
      const refreshToken = String(body.refresh_token || "").trim();
      if (!refreshToken) return json({ ok: false, error: "No refresh token was supplied." }, 400);
      const { data: refreshed, error: refreshError } = await auth.auth.refreshSession({ refresh_token: refreshToken });
      if (refreshError || !refreshed.session || !refreshed.user) {
        return json({ ok: false, error: "Your saved session expired. Please log in again." }, 401);
      }
      // Older CreatorHub profiles may have a missing auth_user_id; fall back to the original id.
      let { data: profile, error: profileError } = await admin.from("ch_users")
        .select("id,username,profile").eq("auth_user_id", refreshed.user.id).maybeSingle();
      if (!profile && !profileError) {
        const fallback = await admin.from("ch_users").select("id,username,profile")
          .eq("id", refreshed.user.id).maybeSingle();
        profile = fallback.data;
        profileError = fallback.error;
      }
      if (profileError || !profile) return json({ ok: false, error: "Could not load your profile." }, 500);
      return json({ ok: true, user: publicUser(profile, refreshed.user),
        access_token: refreshed.session.access_token,
        refresh_token: refreshed.session.refresh_token,
        expires_at: refreshed.session.expires_at });
    }
    if (requestedAction === "me") {
      const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
      if (!token) return json({ ok: true, authenticated: false });
      const { data: authData, error } = await admin.auth.getUser(token);
      if (error || !authData.user) return json({ ok: true, authenticated: false });
      const { data: profile, error: profileError } = await admin.from("ch_users").select("id,username,profile").eq("auth_user_id", authData.user.id).maybeSingle();
      if (profileError) return json({ ok: false, error: "Could not load profile." }, 500);
      if (!profile) return json({ ok: true, authenticated: false });
      return json({ ok: true, authenticated: true, user: publicUser(profile, authData.user) });
    }
    if (requestedAction === "logout") {
      const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
      if (token) await auth.auth.admin.signOut(token).catch(() => undefined);
      return json({ ok: true });
    }
    if (requestedAction === "acceptrequest" || requestedAction === "denyrequest") {
      const signed = await signedInProfile();
      if (!signed) return json({ ok: false, error: "Log in to manage follow requests." }, 401);
      const requester = cleanUsername(body.username);
      if (!validUsername(requester) || requester === signed.profile.username) return json({ ok: false, error: "Invalid follow request." }, 400);
      const { data: pending, error } = await admin.from("ch_follows").select("follower_username,follow_data").eq("follower_username", requester).eq("followed_username", signed.profile.username).maybeSingle();
      if (error || !pending || pending.follow_data?.status !== "pending") return json({ ok: false, error: "Follow request not found." }, 404);
      // Remove the original follow-request notification from the recipient's Activity
      // list on either decision, so it cannot keep showing Confirm/Delete after action.
      if (requestedAction === "denyrequest") {
        const { error: delError } = await admin.from("ch_follows").delete().eq("follower_username", requester).eq("followed_username", signed.profile.username);
        if (delError) return json({ ok: false, error: "Could not remove request." }, 500);
        const { data: requestNotices } = await admin.from("ch_notifications").select("id,notification_data").eq("recipient_username", signed.profile.username);
        const staleRequestIds = (requestNotices || []).filter((n     ) => n.notification_data?.type === "follow_request" && cleanUsername(n.notification_data?.from).toLowerCase() === requester.toLowerCase()).map((n     ) => n.id);
        if (staleRequestIds.length) await admin.from("ch_notifications").delete().in("id", staleRequestIds).then(() => undefined).catch(() => undefined);
        return json({ ok: true, denied: true });
      }
      const { error: acceptError } = await admin.from("ch_follows").update({ follow_data: {} }).eq("follower_username", requester).eq("followed_username", signed.profile.username);
      if (acceptError) return json({ ok: false, error: "Could not accept request." }, 500);
      const { data: requestNotices } = await admin.from("ch_notifications").select("id,notification_data").eq("recipient_username", signed.profile.username);
        const staleRequestIds = (requestNotices || []).filter((n     ) => n.notification_data?.type === "follow_request" && cleanUsername(n.notification_data?.from).toLowerCase() === requester.toLowerCase()).map((n     ) => n.id);
        if (staleRequestIds.length) await admin.from("ch_notifications").delete().in("id", staleRequestIds).then(() => undefined).catch(() => undefined);
      // The person who accepted now sees the requester's avatar and a normal
      // "started following you" Activity item instead of the request controls.
      await admin.from("ch_notifications").insert({ id: crypto.randomUUID(), recipient_username: signed.profile.username, notification_data: { type: "follow", from: requester } }).then(() => undefined).catch(() => undefined);
      // Let the requester know their request was accepted as well.
      await admin.from("ch_notifications").insert({ id: crypto.randomUUID(), recipient_username: requester, notification_data: { type: "follow_accepted", from: signed.profile.username } }).then(() => undefined).catch(() => undefined);
      return json({ ok: true, accepted: true });
    }
    if (requestedAction === "follow" || requestedAction === "updateprofile") {
      const signed = await signedInProfile();
      if (!signed) return json({ ok: false, error: "Log in to do that." }, 401);
      const username = signed.profile.username;
      if (requestedAction === "follow") {
        const target = cleanUsername(body.username || body.targetUsername || body.user);
        if (!validUsername(target) || target === username) return json({ ok: false, error: "Choose another valid username to follow." }, 400);
        const { data: targetProfile, error: targetError } = await admin.from("ch_users").select("username,profile").eq("username", target).maybeSingle();
        if (targetError) return json({ ok: false, error: "Could not check that account." }, 500);
        if (!targetProfile) return json({ ok: false, error: "Account not found." }, 404);
        const { data: existingFollow, error: checkError } = await admin.from("ch_follows").select("follower_username,follow_data").eq("follower_username", username).eq("followed_username", targetProfile.username).maybeSingle();
        if (checkError) return json({ ok: false, error: "Could not update follow." }, 500);
        if (existingFollow) {
          const { error } = await admin.from("ch_follows").delete().eq("follower_username", username).eq("followed_username", targetProfile.username);
          if (error) return json({ ok: false, error: "Could not unfollow account." }, 500);
          return json({ ok: true, following: false, pending: false });
        }
        const pending = !!targetProfile.profile?.isPrivate;
        const { error } = await admin.from("ch_follows").insert({ follower_username: username, followed_username: targetProfile.username, follow_data: pending ? { status: "pending" } : {} });
        if (error) return json({ ok: false, error: "Could not follow account." }, 500);
        await admin.from("ch_notifications").insert({ id: crypto.randomUUID(), recipient_username: targetProfile.username, notification_data: { type: pending ? "follow_request" : "follow", from: username } }).then(() => undefined).catch(() => undefined);
        return json({ ok: true, following: !pending, pending });
      }
      if (body.username && cleanUsername(body.username) !== username) return json({ ok: false, error: "Username changes are not migrated yet. Your username was not changed." }, 501);
      const newPassword = String(body.password || "");
      if (newPassword) {
        if (newPassword.length < 8) return json({ ok: false, error: "New password must be at least 8 characters." }, 400);
        const currentPassword = String(body.currentPassword || "");
        if (!currentPassword) return json({ ok: false, error: "Enter your current password to change it." }, 400);
        const { error: verifyError } = await auth.auth.signInWithPassword({ email: userEmail(username), password: currentPassword });
        if (verifyError) return json({ ok: false, error: "Current password is incorrect." }, 401);
        const { error: passwordError } = await admin.auth.admin.updateUserById(signed.authUser.id, { password: newPassword });
        if (passwordError) return json({ ok: false, error: "Could not update password." }, 500);
      }
      const allowed = ["displayName", "bio", "bioFont", "bioColor", "bioBold", "isPrivate", "avatarUrl", "avatarData", "nameColor"];
      const { data: current, error: loadError } = await admin.from("ch_users").select("profile").eq("auth_user_id", signed.authUser.id).single();
      if (loadError || !current) return json({ ok: false, error: "Could not load your profile." }, 500);
      const next = { ...(current.profile || {}) };
      // Allow any letter casing for display name (everyone)
      if (body.displayName !== undefined) {
        const dn = String(body.displayName || "").trim().slice(0, 32);
        (next                           ).displayName = dn || username;
      } else if (body.username && String(body.username).trim()) {
        const typed = String(body.username).trim().slice(0, 20);
        if (cleanUsername(typed) === username) (next                           ).displayName = typed;
      }
      // Badge equips are persisted in the same profile JSON as awards. Never allow users to equip badges they do not own.
      if (Object.prototype.hasOwnProperty.call(body, "displayBadges")) {
        const knownBadges = ["founder", "annmaries2026", "cosmic_elite", "heart_creatorhub", "prismatic", "legendary", "staff", "developer", "admin", "mod", "bot", "tropical_palms", "halloween_nights", "iced_out", "royal_ruby", "angelic", "nebula_crown", "solar_crown", "emerald_dragon", "ocean_sapphire", "violet_phoenix", "chevrons", "creator_mosaic", "creator_spark", "creator_wave", "creator_prism", "creator_bloom", "verified_alt"];
        const awarded = Array.isArray(next.awardedBadges) ? next.awardedBadges.filter((x        ) => knownBadges.includes(x)) : [];
        const usernameLower = cleanUsername(signed.profile.username);
        // Admin / developer / kervo / support can equip any known badge (including role badges).
        const staffBadges = ["admin", "kervo", "developer", "support"].includes(usernameLower) ? knownBadges : [];
        const owned = new Set([...awarded, ...staffBadges]);
        next.displayBadges = Array.isArray(body.displayBadges) ? [...new Set(body.displayBadges.filter((x         )              => typeof x === "string" && knownBadges.includes(x) && owned.has(x)))].slice(0, 2) : [];
      }
      for (const key of allowed) if (Object.prototype.hasOwnProperty.call(body, key)) {
        const value = body[key];
        if (key === "nameColor" && typeof value === "string") {
          const animated = value === "rainbow" || value.startsWith("anim-");
          const usernameLower = cleanUsername(signed.profile.username);
          const staff = ["admin", "kervo", "developer"].includes(usernameLower);
          const unlocked = Array.isArray(next.unlockedColorways) && next.unlockedColorways.includes(value);
          if (animated && !staff && !unlocked) return json({ ok: false, error: "Animated name colors must be unlocked by staff first." }, 403);
        }
        if (typeof value === "string") next[key] = value.slice(0, key === "bio" ? 500 : key === "avatarData" ? 500000 : 2000);
        else if (typeof value === "boolean" && ["bioBold", "isPrivate"].includes(key)) next[key] = value;
      }
      const { error } = await admin.from("ch_users").update({ profile: next, updated_at: new Date().toISOString() }).eq("auth_user_id", signed.authUser.id);
      return error ? json({ ok: false, error: "Could not save your profile." }, 500) : json({ ok: true, user: publicUser({ id: signed.profile.id, username, profile: next }, signed.authUser), ...next });
    }
    if (requestedAction === "notifications" || requestedAction === "readnotifications") {
      const signed = await signedInProfile();
      if (!signed) return json({ ok: false, error: "Log in to view notifications." }, 401);
      const username = signed.profile.username;
      if (requestedAction === "readnotifications") {
        const { error } = await admin.from("ch_notifications").update({ read_at: new Date().toISOString() }).eq("recipient_username", username).is("read_at", null);
        return error ? json({ ok: false, error: "Could not mark notifications read." }, 500) : json({ ok: true });
      }
      const { data, error } = await admin.from("ch_notifications").select("id,notification_data,created_at,read_at").eq("recipient_username", username).order("created_at", { ascending: false }).limit(100);
      if (error) return json({ ok: false, error: "Could not load notifications." }, 500);
      const notifications = (data || []).map((n     ) => ({ ...(n.notification_data || {}), id: n.id, createdAt: n.created_at, read: !!n.read_at }));
      return json({ notifications, unread: notifications.filter((n     ) => !n.read).length, v: notifications.length, dmUnread: 0, dmLatest: null });
    }
    if (requestedAction === "config") return json({ ok: true, founder: "kervo", verifiedUsernames: ["kervo", "developer", "support", "admin", "kervobot"] });
    return json({ ok: false, error: "This account action has not been migrated yet.", migration: { action: requestedAction } }, 501);
  }

  if (requestedResource === "messages") {
    const signed = await signedInProfile();
    if (!signed) return json({ ok: false, error: "Log in to use messages." }, 401);
    const username = signed.profile.username;
    const mediaBucket = admin.storage.from("creatorhub-media");
    async function connectedTo(other        ) {
      if (!validUsername(other) || other === username) return false;
      // Official support bot (kervobot, legacy support) is always messageable.
      if (other === SUPPORT_USERNAME || username === SUPPORT_USERNAME || isBot(other)) return true;
      const [{ data: a }, { data: b }] = await Promise.all([
        admin.from("ch_follows").select("follower_username,follow_data").eq("follower_username", username).eq("followed_username", other).maybeSingle(),
        admin.from("ch_follows").select("follower_username,follow_data").eq("follower_username", other).eq("followed_username", username).maybeSingle(),
      ]);
      return (!!a && a.follow_data?.status !== "pending") || (!!b && b.follow_data?.status !== "pending");
    }
    // Media reads are authenticated and limited to messages in the viewer's own threads.
    if (request.method === "GET" && url.searchParams.get("action") === "media") {
      const key = String(url.searchParams.get("key") || "").slice(0, 160);
      if (!key) return json({ ok: false, error: "Media key required." }, 400);
      const { data: asset, error: assetError } = await admin.from("ch_media_assets").select("id,object_path,metadata").eq("id", key).maybeSingle();
      if (assetError || !asset) return json({ ok: false, error: "Media not found." }, 404);
      const conversationId = String(asset.metadata?.conversationId || "");
      const { data: conversation } = await admin.from("ch_conversations").select("participants").eq("id", conversationId).maybeSingle();
      if (!(conversation?.participants || []).includes(username)) return json({ ok: false, error: "You cannot view this media." }, 403);
      const { data: signedUrl, error } = await mediaBucket.createSignedUrl(asset.object_path, 300);
      if (error || !signedUrl?.signedUrl) return json({ ok: false, error: "Could not open media." }, 500);
      return Response.redirect(signedUrl.signedUrl, 302);
    }
    // Chunked upload path used by the existing CreatorHub message composer.
    if (request.method === "POST" && (request.headers.get("content-type") || "").includes("multipart/form-data")) {
      let form          ;
      try { form = await request.formData(); } catch { return json({ ok: false, error: "Invalid media upload." }, 400); }
      const to = cleanUsername(form.get("to"));
      const uploadId = String(form.get("uploadId") || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 100);
      const index = Number(form.get("index"));
      const contentType = String(form.get("contentType") || "application/octet-stream");
      const filename = String(form.get("filename") || "media").replace(/[\/\\]/g, "_").slice(0, 120);
      const chunk = form.get("chunk");
      if (!uploadId || !to || !Number.isInteger(index) || index < 0 || index > 39 || !(chunk instanceof File)) return json({ ok: false, error: "Invalid upload chunk." }, 400);
      if (!(await connectedTo(to))) return json({ ok: false, error: "You can only message accounts connected to you." }, 403);
      if (!/^image\/(jpeg|png|webp|gif|avif)$|^video\/(mp4|webm|quicktime|x-m4v|3gpp)$/.test(contentType) || chunk.size > 3 * 1024 * 1024) return json({ ok: false, error: "Unsupported media type or chunk size." }, 413);
      const objectPath = `tmp-message/${username}/${uploadId}/${index}`;
      const { error: uploadError } = await mediaBucket.upload(objectPath, chunk, { contentType, upsert: true });
      if (uploadError) return json({ ok: false, error: "Could not save media chunk." }, 500);
      const chunkId = `msgchunk_${username}_${uploadId}_${index}`;
      const { error: metaError } = await admin.from("ch_media_assets").upsert({ id: chunkId, owner_username: username, object_path: objectPath, media_type: contentType, metadata: { uploadId, index, to, contentType, filename, chunk: true } }, { onConflict: "id" });
      if (metaError) { await mediaBucket.remove([objectPath]).catch(() => undefined); return json({ ok: false, error: "Could not save upload metadata." }, 500); }
      return json({ ok: true, index });
    }
    const other = cleanUsername(url.searchParams.get("with") || body.to || body.from || "");
    const conversationId = (a        , b        ) => [a, b].sort().join("__");
    // Cross-device DM typing status. Rows expire automatically after 6 seconds.
    if (request.method === "GET" && String(url.searchParams.get("action") || "").toLowerCase() === "typing") {
      if (!validUsername(other) || other === username) return json({ typing: false });
      const { data, error } = await admin.from("ch_typing_status").select("is_typing,updated_at").eq("sender_username", other).eq("recipient_username", username).maybeSingle();
      if (error) return json({ ok: false, error: "Typing status is not configured. Run the included SQL setup first." }, 500);
      const fresh = !!data?.is_typing && Date.now() - new Date(data.updated_at).getTime() < 6000;
      return json({ typing: fresh });
    }
    if (request.method === "POST" && String(body.action || "").toLowerCase() === "typing") {
      const to = cleanUsername(body.to);
      if (!validUsername(to) || to === username) return json({ ok: false, error: "Invalid typing recipient." }, 400);
      const { error } = await admin.from("ch_typing_status").upsert({ sender_username: username, recipient_username: to, is_typing: !!body.typing, updated_at: new Date().toISOString() }, { onConflict: "sender_username,recipient_username" });
      if (error) return json({ ok: false, error: "Typing status is not configured. Run the included SQL setup first." }, 500);
      return json({ ok: true });
    }
    if (request.method === "GET") {
      const msgAction = String(url.searchParams.get("action") || "");
      if (msgAction.toLowerCase() === "inbox") {
        // Avoid relying on PostgREST's JSON/array `contains` behavior for participants.
        // Filter the returned participant lists in JavaScript so both supported column
        // representations behave consistently, and return the database error for diagnosis.
        const { data: allConversations, error: conversationError } = await admin
          .from("ch_conversations")
          .select("id,participants,updated_at")
          .order("updated_at", { ascending: false })
          .limit(500);
        if (conversationError) {
          console.error("CreatorHub inbox conversation query failed:", conversationError.message, conversationError.code);
          return json({ ok: false, error: "Could not load inbox conversations.", detail: conversationError.message, code: conversationError.code || null }, 500);
        }
        const conversations = (allConversations || []).filter((c     ) => {
          const participants = Array.isArray(c.participants) ? c.participants : [];
          return participants.includes(username);
        }).slice(0, 100);
        const threads = await Promise.all(conversations.map(async (c     ) => {
          const participants = Array.isArray(c.participants) ? c.participants : [];
          const peer = participants.find((n        ) => n !== username) || username;
          const { data: recentMessages, error: messageError } = await admin
            .from("ch_messages")
            .select("id,sender_username,message_data,created_at")
            .eq("conversation_id", c.id)
            .order("created_at", { ascending: false })
            .limit(200);
          if (messageError) {
            console.error("CreatorHub inbox message query failed:", messageError.message, messageError.code);
            throw new Error(`Could not load recent messages: ${messageError.message}`);
          }
          const latest = recentMessages?.[0] || null;
          const unread = (recentMessages || []).filter((m     ) =>
            m.sender_username !== username && !m.message_data?.seenAt &&
            (m.message_data?.to === username || participants.includes(username))
          ).length;
          const { data: profile, error: profileError } = await admin
            .from("ch_users").select("username,profile").eq("username", peer).maybeSingle();
          if (profileError) console.warn("CreatorHub inbox profile lookup failed:", profileError.message);
          const m = latest ? { ...(latest.message_data || {}), id: latest.id, from: latest.sender_username, createdAt: latest.created_at } : null;
          return {
            id: c.id,
            updatedAt: c.updated_at,
            last: m ? { from: m.from, type: m.type, text: m.type === "text" ? String(m.text || "").slice(0, 90) : (m.type === "image" ? "Sent a photo" : m.type === "video" ? "Sent a video" : "Message"), createdAt: m.createdAt } : null,
            unread,
            other: profile ? { ...(profile.profile || {}), username: profile.username, displayName: profile.profile?.displayName || profile.username, isVerified: ["kervo", "developer", "support", "admin", "kervobot"].includes(profile.username.toLowerCase()) } : { username: peer }
          };
        }));
        threads.sort((a     , b     ) => new Date(b.last?.createdAt || b.updatedAt || 0).getTime() - new Date(a.last?.createdAt || a.updatedAt || 0).getTime());
        return json({ threads });
      }
      if (msgAction === "thread") {
        if (!other || !(await connectedTo(other))) return json({ ok: false, error: "You can only message accounts connected to you." }, 403);
        const id = conversationId(username, other);
        const { data: conversation, error: convError } = await admin.from("ch_conversations").select("id,participants,updated_at").eq("id", id).maybeSingle();
        if (convError) return json({ ok: false, error: "Could not load conversation." }, 500);
        const { data: rows, error } = await admin.from("ch_messages").select("id,sender_username,message_data,created_at").eq("conversation_id", id).order("created_at", { ascending: true }).limit(500);
        if (error) return json({ ok: false, error: "Could not load messages." }, 500);
        const unseen = (rows || []).filter((r     ) => r.sender_username !== username && !r.message_data?.seenAt);
        if (unseen.length) {
          const seenAt = new Date().toISOString();
          await Promise.all(unseen.map((r     ) => admin.from("ch_messages").update({ message_data: { ...(r.message_data || {}), seenAt } }).eq("id", r.id)));
          for (const r of unseen) r.message_data = { ...(r.message_data || {}), seenAt };
        }
        const { data: peer } = await admin.from("ch_users").select("username,profile").eq("username", other).maybeSingle();
        const messages = await Promise.all((rows || []).map(async (r     ) => {
          const message = { ...(r.message_data || {}), id: r.id, from: r.sender_username, createdAt: r.created_at, deliveredAt: r.message_data?.deliveredAt || r.created_at };
          if (message.mediaKey) {
            const { data: asset } = await admin.from("ch_media_assets").select("object_path").eq("id", message.mediaKey).maybeSingle();
            if (asset?.object_path) { const { data: signedMedia } = await mediaBucket.createSignedUrl(asset.object_path, 3600); (message       ).mediaUrl = signedMedia?.signedUrl || ""; }
          }
          return message;
        }));
        return json({ thread: { id, participants: [username, other], messages, updatedAt: conversation?.updated_at || new Date().toISOString(), other: peer ? { ...(peer.profile || {}), username: peer.username, displayName: peer.profile?.displayName || peer.username, isVerified: ["kervo", "developer", "support", "admin", "kervobot"].includes(peer.username.toLowerCase()) } : { username: other } } });
      }
      return json({ ok: false, error: "This messaging read action has not been migrated yet." }, 501);
    }
    if (request.method === "POST") {
      if (body.action === "finalizeMedia") {
        const uploadId = String(body.uploadId || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 100);
        if (!uploadId) return json({ ok: false, error: "Missing upload ID." }, 400);
        const { data: chunks, error: chunkError } = await admin.from("ch_media_assets").select("id,object_path,media_type,metadata").eq("owner_username", username).eq("metadata->>uploadId", uploadId).order("created_at", { ascending: true });
        if (chunkError || !chunks?.length) return json({ ok: false, error: "Upload chunks not found." }, 404);
        const ordered = [...chunks].sort((a     , b     ) => Number(a.metadata?.index) - Number(b.metadata?.index));
        const to = cleanUsername(ordered[0].metadata?.to);
        if (!to || ordered.some((c     , i        ) => Number(c.metadata?.index) !== i) || !(await connectedTo(to))) return json({ ok: false, error: "Upload is incomplete or the recipient is unavailable." }, 400);
        if (ordered.length > 40) return json({ ok: false, error: "Media is too large." }, 413);
        const parts               = []; let total = 0;
        for (const c of ordered) {
          const { data: blob, error } = await mediaBucket.download(c.object_path);
          if (error || !blob) return json({ ok: false, error: "Could not assemble media upload." }, 500);
          const bytes = new Uint8Array(await blob.arrayBuffer()); total += bytes.byteLength;
          if (total > 100 * 1024 * 1024) return json({ ok: false, error: "Media must be smaller than 100 MB." }, 413);
          parts.push(bytes);
        }
        const contentType = String(ordered[0].metadata?.contentType || ordered[0].media_type || "application/octet-stream");
        const filename = String(ordered[0].metadata?.filename || "media");
        const mediaBlob = new Blob(parts, { type: contentType });
        const mediaKey = crypto.randomUUID();
        const objectPath = `messages/${[username, to].sort().join("_")}/${mediaKey}`;
        const { error: storeError } = await mediaBucket.upload(objectPath, mediaBlob, { contentType, upsert: false });
        if (storeError) return json({ ok: false, error: "Could not store completed media." }, 500);
        const conversationId = [username, to].sort().join("__"), stamp = new Date().toISOString();
        const { error: convError } = await admin.from("ch_conversations").upsert({ id: conversationId, participants: [username, to].sort(), updated_at: stamp, conversation_data: {} }, { onConflict: "id" });
        if (convError) { await mediaBucket.remove([objectPath]).catch(() => undefined); return json({ ok: false, error: "Could not open conversation." }, 500); }
        const { error: assetError } = await admin.from("ch_media_assets").insert({ id: mediaKey, owner_username: username, object_path: objectPath, media_type: contentType, metadata: { conversationId, to, filename, messageMedia: true } });
        if (assetError) { await mediaBucket.remove([objectPath]).catch(() => undefined); return json({ ok: false, error: "Could not save media metadata." }, 500); }
        const { data: signedMedia } = await mediaBucket.createSignedUrl(objectPath, 3600);
        const message = { id: crypto.randomUUID(), from: username, type: contentType.startsWith("video/") ? "video" : "image", mediaKey, mediaUrl: signedMedia?.signedUrl || "", filename, createdAt: stamp, deliveredAt: stamp };
        const { error: msgError } = await admin.from("ch_messages").insert({ id: message.id, conversation_id: conversationId, sender_username: username, message_data: { ...message, to }, created_at: stamp });
        if (msgError) { await mediaBucket.remove([objectPath]).catch(() => undefined); await admin.from("ch_media_assets").delete().eq("id", mediaKey); return json({ ok: false, error: "Could not save media message." }, 500); }
        await mediaBucket.remove(ordered.map((c     ) => c.object_path)).catch(() => undefined);
        await admin.from("ch_media_assets").delete().in("id", ordered.map((c     ) => c.id));
        await admin.from("ch_notifications").insert({ id: crypto.randomUUID(), recipient_username: to, notification_data: { type: "message", from: username, text: contentType.startsWith("video/") ? "Sent a video" : "Sent a photo" } }).then(() => undefined).catch(() => undefined);
        let supportReply      = null;
        if (to === SUPPORT_USERNAME && username !== SUPPORT_USERNAME) {
          try {
            await admin.from("ch_typing_status").upsert({
              sender_username: SUPPORT_USERNAME, recipient_username: username, is_typing: true, updated_at: new Date().toISOString(),
            }, { onConflict: "sender_username,recipient_username" }).then(() => undefined).catch(() => undefined);
            await new Promise((r) => setTimeout(r, 800));
            const replyText = await grokSupportReply(
              contentType.startsWith("video/")
                ? "The user sent a video attachment (no text). Acknowledge it with a relevant emoji and ask how you can help with CreatorHub."
                : "The user sent a photo attachment (no text). Acknowledge it with a relevant emoji and ask how you can help with CreatorHub."
            );
            const botStamp = new Date().toISOString();
            supportReply = { id: crypto.randomUUID(), from: SUPPORT_USERNAME, type: "text", text: replyText, createdAt: botStamp, deliveredAt: botStamp, bot: true };
            await admin.from("ch_messages").insert({
              id: supportReply.id,
              conversation_id: conversationId,
              sender_username: SUPPORT_USERNAME,
              message_data: { type: "text", text: replyText, to: username, deliveredAt: botStamp, bot: true },
              created_at: botStamp,
            });
            await admin.from("ch_notifications").insert({
              id: crypto.randomUUID(),
              recipient_username: username,
              notification_data: { type: "message", from: SUPPORT_USERNAME, text: replyText.slice(0, 90) },
            }).then(() => undefined).catch(() => undefined);
            await admin.from("ch_typing_status").upsert({
              sender_username: SUPPORT_USERNAME, recipient_username: username, is_typing: false, updated_at: new Date().toISOString(),
            }, { onConflict: "sender_username,recipient_username" }).then(() => undefined).catch(() => undefined);
          } catch (_) {
            await admin.from("ch_typing_status").upsert({
              sender_username: SUPPORT_USERNAME, recipient_username: username, is_typing: false, updated_at: new Date().toISOString(),
            }, { onConflict: "sender_username,recipient_username" }).then(() => undefined).catch(() => undefined);
          }
        }
        return json({ ok: true, message, ...(supportReply ? { supportReply } : {}) }, 201);
      }
      if (body.action !== "send") return json({ ok: false, error: "This message action is not migrated yet." , migration: { action: body.action || "unknown" } }, 501);
      if (!other || !(await connectedTo(other))) return json({ ok: false, error: "You can only message accounts connected to you." }, 403);
      const messageText = String(body.text || "").trim();
      if (!messageText || messageText.length > 4000) return json({ ok: false, error: "Messages must be 1–4000 characters." }, 400);
      const id = conversationId(username, other), stamp = new Date().toISOString();
      const { error: convError } = await admin.from("ch_conversations").upsert({ id, participants: [username, other].sort(), updated_at: stamp, conversation_data: {} }, { onConflict: "id" });
      if (convError) return json({ ok: false, error: "Could not open conversation." }, 500);
      const message = { id: crypto.randomUUID(), from: username, type: "text", text: messageText, createdAt: stamp, deliveredAt: stamp };
      const { error } = await admin.from("ch_messages").insert({ id: message.id, conversation_id: id, sender_username: username, message_data: { type: "text", text: messageText, to: other, deliveredAt: stamp }, created_at: stamp });
      if (error) return json({ ok: false, error: "Could not send message." }, 500);
      await admin.from("ch_notifications").insert({ id: crypto.randomUUID(), recipient_username: other, notification_data: { type: "message", from: username, text: messageText.slice(0, 90) } }).then(() => undefined).catch(() => undefined);

      // Automated CreatorHub Support bot (Grok): reply when a user DMs the official kervobot support account.
      let supportReply      = null;
      if (other === SUPPORT_USERNAME && username !== SUPPORT_USERNAME) {
        try {
          // Show typing indicator on the client while the bot thinks.
          await admin.from("ch_typing_status").upsert({
            sender_username: SUPPORT_USERNAME,
            recipient_username: username,
            is_typing: true,
            updated_at: new Date().toISOString(),
          }, { onConflict: "sender_username,recipient_username" }).then(() => undefined).catch(() => undefined);
          // Natural pause (~0.8s) so the reply does not feel instant.
          await new Promise((r) => setTimeout(r, 800));
          const { data: histRows } = await admin.from("ch_messages")
            .select("sender_username,message_data,created_at")
            .eq("conversation_id", id)
            .order("created_at", { ascending: true })
            .limit(24);
          const history = (histRows || [])
            .filter((r     ) => r.message_data?.type === "text" && r.message_data?.text)
            .slice(0, -1)
            .map((r     ) => ({
              role: String(r.sender_username).toLowerCase() === SUPPORT_USERNAME ? "assistant" : "user",
              content: String(r.message_data.text).slice(0, 2000),
            }));
          const replyText = await grokSupportReply(messageText, history);
          const botStamp = new Date().toISOString();
          supportReply = {
            id: crypto.randomUUID(),
            from: SUPPORT_USERNAME,
            type: "text",
            text: replyText,
            createdAt: botStamp,
            deliveredAt: botStamp,
            bot: true,
          };
          await admin.from("ch_messages").insert({
            id: supportReply.id,
            conversation_id: id,
            sender_username: SUPPORT_USERNAME,
            message_data: { type: "text", text: replyText, to: username, deliveredAt: botStamp, bot: true },
            created_at: botStamp,
          });
          await admin.from("ch_conversations").update({ updated_at: botStamp }).eq("id", id).then(() => undefined).catch(() => undefined);
          await admin.from("ch_notifications").insert({
            id: crypto.randomUUID(),
            recipient_username: username,
            notification_data: { type: "message", from: SUPPORT_USERNAME, text: replyText.slice(0, 90) },
          }).then(() => undefined).catch(() => undefined);
          await admin.from("ch_typing_status").upsert({
            sender_username: SUPPORT_USERNAME,
            recipient_username: username,
            is_typing: false,
            updated_at: new Date().toISOString(),
          }, { onConflict: "sender_username,recipient_username" }).then(() => undefined).catch(() => undefined);
        } catch (botErr) {
          console.error("Support bot reply failed:", botErr);
          await admin.from("ch_typing_status").upsert({
            sender_username: SUPPORT_USERNAME,
            recipient_username: username,
            is_typing: false,
            updated_at: new Date().toISOString(),
          }, { onConflict: "sender_username,recipient_username" }).then(() => undefined).catch(() => undefined);
        }
      }
      return json({ ok: true, message, ...(supportReply ? { supportReply } : {}) });
    }
  }

  // Live rooms use PostgreSQL JSONB for room state and WebRTC signaling. Media
  // archive chunks remain a separate Storage task and are intentionally rejected.
  if (requestedResource === "live") {
    const signed = await signedInProfile();
    if (!signed) return json({ ok: false, error: "Log in to use Live." }, 401);
    const username = signed.profile.username;
    const now = () => new Date().toISOString();
    const roomId = String(body.roomId || url.searchParams.get("roomId") || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80);
    // real viewers and events, plus the fan bots while the host has "Go viral" on
    const liveExtras = async (row     , data     , present          ) => {
      const real = (data.events || []).slice(-100);
      const viral = data.active ? await viralRead(row.host_username) : null;
      if (!viral?.on) return { events: real, viewers: present, viewerCount: present.length, botViewers: [], hearts: [] };
      const fake = liveBots(row.id, data.createdAt || row.updated_at, botList(60).filter((n        ) => n !== row.host_username && !present.includes(n)));
      const events = [...real, ...fake.events].sort((a     , b     ) => String(a.createdAt).localeCompare(String(b.createdAt)));
      return { events, viewers: present, viewerCount: present.length + fake.extraViewers, botViewers: fake.viewers, hearts: fake.hearts };
    };
    const roomPublic = async (row     , viewer = username) => {
      const data = row?.room_data || {};
      const hostProfile = await admin.from("ch_users").select("profile").eq("username", row.host_username).maybeSingle();
      const present = Array.isArray(data.present) ? data.present : [];
      return { id: row.id, host: row.host_username, username: row.host_username, title: data.title || `${row.host_username}'s live`, active: !!data.active, createdAt: data.createdAt || row.updated_at, lastSeen: data.lastSeen || row.updated_at, ...(await liveExtras(row, data, present)), avatarUrl: hostProfile.data?.profile?.avatarUrl || hostProfile.data?.profile?.avatarData || "", isVerified: ["kervo", "developer", "support", "admin", "kervobot"].includes(String(row.host_username).toLowerCase()), isFounder: false };
    };
    if (request.method === "GET") {
      const liveAction = String(url.searchParams.get("action") || "room");
      if (liveAction === "list") {
        const { data, error } = await admin.from("ch_live_rooms").select("id,host_username,room_data,updated_at").eq("room_data->>active", "true").order("updated_at", { ascending: false }).limit(30);
        if (error) return json({ ok: false, error: "Could not load live rooms." }, 500);
        const rooms = await Promise.all((data || []).filter((r     ) => Date.now() - Date.parse(r.room_data?.lastSeen || r.updated_at) < 45000).map((r     ) => roomPublic(r)));
        return json({ rooms });
      }
      if (!roomId) return json({ ok: false, error: "Room ID required." }, 400);
      const { data: row, error } = await admin.from("ch_live_rooms").select("id,host_username,room_data,updated_at").eq("id", roomId).maybeSingle();
      if (error || !row) return json({ ok: false, error: "Live is no longer available." }, 404);
      const data = row.room_data || {};
      if (liveAction === "signals") {
        const present = Array.isArray(data.present) ? data.present : [];
        if (row.host_username !== username && !present.includes(username)) return json({ signals: [] });
        const since = Number(url.searchParams.get("since") || 0);
        return json({ signals: (Array.isArray(data.signals) ? data.signals : []).filter((x     ) => x.to === username && Number(x.createdAt) > since).slice(-200) });
      }
      if (!data.active) return json({ ok: false, error: "Live is no longer available." }, 404);
      const present = Array.isArray(data.present) ? data.present : [];
      if (row.host_username !== username && !present.includes(username)) return json({ ok: false, error: "Join this live first." }, 403);
      return json({ room: await roomPublic(row) });
    }
    if (request.method !== "POST") return json({ ok: false, error: "POST required." }, 405);
    if ((request.headers.get("content-type") || "").includes("multipart/form-data")) {
      const form = await request.formData();
      const room = String(form.get("roomId") || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 40), chunk = form.get("chunk"), index = Math.max(0, Number(form.get("index")) || 0);
      if (!room || !chunk || typeof chunk.arrayBuffer !== "function" || chunk.size > 3 * 1024 * 1024) return json({ ok: false, error: "Invalid replay chunk." }, 400);
      const { data: own } = await admin.from("ch_live_rooms").select("host_username").eq("id", room).maybeSingle();
      if (!own || own.host_username !== username) return json({ ok: false, error: "Only the host can save a replay." }, 403);
      const used = Number((await sql("select coalesce(sum(size),0)::bigint as n from storage_objects where bucket = 'creatorhub-media' and starts_with(path, $1)", [`live/${room}/`])).rows[0].n);
      if (used > 120 * 1024 * 1024) return json({ ok: true, full: true }); // replays stop growing at 120 MB
      const { error } = await admin.storage.from("creatorhub-media").upload(`live/${room}/${String(index).padStart(8, "0")}`, await chunk.arrayBuffer(), { contentType: "video/webm", upsert: true });
      return error ? json({ ok: false, error: "Could not save replay chunk." }, 500) : json({ ok: true, index });
    }
    const liveAction = String(body.action || "");
    if (liveAction === "create") {
      const { data: existing } = await admin.from("ch_live_rooms").select("id,host_username,room_data,updated_at").eq("host_username", username).eq("room_data->>active", "true").limit(1).maybeSingle();
      if (existing && Date.now() - Date.parse(existing.room_data?.lastSeen || existing.updated_at) < 45000) return json({ room: await roomPublic(existing) });
      const id = crypto.randomUUID().replaceAll("-", "").slice(0, 12), stamp = now();
      const roomData = { title: String(body.title || `${username}'s live`).trim().slice(0, 80) || `${username}'s live`, active: true, createdAt: stamp, lastSeen: stamp, present: [], events: [{ id: crypto.randomUUID(), type: "system", username, text: `${username} started a live`, createdAt: stamp }], signals: [] };
      const { data: created, error } = await admin.from("ch_live_rooms").insert({ id, host_username: username, room_data: roomData, updated_at: stamp }).select("id,host_username,room_data,updated_at").single();
      if (error || !created) return json({ ok: false, error: "Could not start live." }, 500);
      return json({ room: await roomPublic(created) }, 201);
    }
    if (!roomId) return json({ ok: false, error: "Room ID required." }, 400);
    const { data: row, error: loadError } = await admin.from("ch_live_rooms").select("id,host_username,room_data,updated_at").eq("id", roomId).maybeSingle();
    if (loadError || !row) return json({ ok: false, error: "Live not found." }, 404);
    const data = { ...(row.room_data || {}) }, present = Array.isArray(data.present) ? [...data.present] : [], events = Array.isArray(data.events) ? [...data.events] : [], signals = Array.isArray(data.signals) ? [...data.signals] : [];
    if (liveAction === "join") {
      if (!data.active || Date.now() - Date.parse(data.lastSeen || row.updated_at) > 45000 && row.host_username !== username) return json({ ok: false, error: "Live has ended." }, 410);
      if (row.host_username !== username && !present.includes(username)) { present.push(username); events.push({ id: crypto.randomUUID(), type: "join", username, text: `${username} joined`, createdAt: now(), isVerified: ["kervo", "developer", "support", "admin", "kervobot"].includes(username) }); }
      data.present = present.slice(-300); data.events = events.slice(-300); data.lastSeen = now();
      const { data: updated, error } = await admin.from("ch_live_rooms").update({ room_data: data, updated_at: now() }).eq("id", roomId).select("id,host_username,room_data,updated_at").single();
      return error ? json({ ok: false, error: "Could not join live." }, 500) : json({ room: await roomPublic(updated), role: row.host_username === username ? "host" : "viewer" });
    }
    if (liveAction === "leave" || liveAction === "end") {
      if (row.host_username === username) { data.active = false; data.events = [...events, { id: crypto.randomUUID(), type: "system", username, text: "Live ended", createdAt: now() }].slice(-300); }
      else data.present = present.filter((n        ) => n !== username);
      const { error } = await admin.from("ch_live_rooms").update({ room_data: data, updated_at: now() }).eq("id", roomId);
      return error ? json({ ok: false, error: "Could not end live." }, 500) : json({ ok: true });
    }
    if (liveAction === "archiveFinalize") {
      if (row.host_username !== username) return json({ ok: false, error: "Only the host can save a replay." }, 403);
      if (data.archivedPostId) return json({ ok: true, postId: data.archivedPostId });
      const pieces = (await sql("select path, size from storage_objects where bucket = 'creatorhub-media' and starts_with(path, $1) order by path", [`live/${roomId}/`])).rows;
      if (!pieces.length || pieces.reduce((n, p) => n + Number(p.size), 0) < 20000) return json({ ok: false, error: "Nothing to save." }, 404);
      const id = crypto.randomUUID(), mediaPath = `posts/${username}/${id}.webm`, stamp = new Date().toISOString();
      try {
        await sql("insert into storage_objects (bucket, path, content_type, size, data) select 'creatorhub-media', $1::text, 'video/webm', sum(size), string_agg(data, ''::bytea order by path) from storage_objects where bucket = 'creatorhub-media' and starts_with(path, $2::text)", [mediaPath, `live/${roomId}/`]);
      } catch (e) { console.error("replay:", e.message); return json({ ok: false, error: "Could not save the replay." }, 500); }
      await sql("delete from storage_objects where bucket = 'creatorhub-media' and starts_with(path, $1)", [`live/${roomId}/`]).catch(() => undefined);
      const { error: postError } = await admin.from("ch_posts").insert({ id, author_username: username, post_data: { type: "video", caption: `🔴 Live replay · ${data.title || "live"}`.slice(0, 200), mediaPath, likes: 0, likedBy: [], comments: [], isLiveReplay: true }, created_at: stamp, updated_at: stamp });
      if (postError) { await sql("delete from storage_objects where bucket = 'creatorhub-media' and path = $1", [mediaPath]).catch(() => undefined); return json({ ok: false, error: "Could not save the replay." }, 500); }
      data.archivedPostId = id;
      await admin.from("ch_live_rooms").update({ room_data: data, updated_at: now() }).eq("id", roomId);
      return json({ ok: true, postId: id });
    }
    if (!data.active) return json({ ok: false, error: "Live has ended." }, 410);
    if (row.host_username !== username && !present.includes(username)) return json({ ok: false, error: "Join this live first." }, 403);
    if (liveAction === "event") {
      if (body.type === "heart") return json({ ok: true, id: crypto.randomUUID() });
      const text = String(body.text || "").trim().slice(0, 500);
      if (!text) return json({ ok: false, error: "Write a comment first." }, 400);
      data.events = [...events, { id: crypto.randomUUID(), type: "comment", username, text, createdAt: now(), isVerified: ["kervo", "developer", "support", "admin", "kervobot"].includes(username) }].slice(-300);
      const { data: updated, error } = await admin.from("ch_live_rooms").update({ room_data: data, updated_at: now() }).eq("id", roomId).select("id,host_username,room_data,updated_at").single();
      return error ? json({ ok: false, error: "Could not post live comment." }, 500) : json({ ok: true, event: data.events[data.events.length - 1], room: await roomPublic(updated) });
    }
    if (liveAction === "signal") {
      const to = cleanUsername(body.to), signalType = String(body.signalType || "").slice(0, 20);
      if (!to || to === username || !signalType || !body.data) return json({ ok: false, error: "Invalid signaling message." }, 400);
      if (to !== row.host_username && !present.includes(to)) return json({ ok: false, error: "Participant not found." }, 404);
      data.signals = [...signals.filter((x     ) => Date.now() - Number(x.createdAt) < 60000), { id: crypto.randomUUID(), from: username, to, signalType, sid: String(body.sid || "").slice(0, 40), data: body.data, createdAt: Date.now() }].slice(-500);
      const { error } = await admin.from("ch_live_rooms").update({ room_data: data, updated_at: now() }).eq("id", roomId);
      return error ? json({ ok: false, error: "Could not send live signal." }, 500) : json({ ok: true });
    }
    return json({ ok: false, error: "This live action has not been migrated yet." }, 501);
  }

  if (requestedResource === "posts" && request.method === "GET") {
    const avatarName = cleanUsername(url.searchParams.get("avatar"));
    if (avatarName) {
      const { data: avatarUser } = await admin.from("ch_users").select("profile").eq("username", avatarName).maybeSingle();
      const avatar = String(avatarUser?.profile?.avatarData || avatarUser?.profile?.avatarUrl || "");
      const match = avatar.match(/^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/=]+)$/);
      if (match) return new Response(Uint8Array.from(atob(match[2]), c => c.charCodeAt(0)), { headers: { ...corsHeaders, "Content-Type": match[1], "Cache-Control": "private, max-age=300" } });
      if (/^https:\/\//i.test(avatar)) return Response.redirect(avatar, 302);
      return new Response("Not found", { status: 404, headers: corsHeaders });
    }
    const profilesQuery = url.searchParams.get("profiles");
    if (profilesQuery) {
      const names = [...new Set(profilesQuery.split(",").map(cleanUsername).filter(Boolean))].slice(0, 40);
      const { data: profileRows, error } = names.length ? await admin.from("ch_users").select("username,profile").in("username", names) : { data: []         , error: null };
      if (error) return json({ ok: false, error: "Could not load profiles." }, 500);
      const profiles                      = {};
      for (const u of profileRows || []) profiles[String(u.username).toLowerCase()] = { nameColor: u.profile?.nameColor || "default", avatarUrl: u.profile?.avatarUrl || u.profile?.avatarData || "", displayBadges: Array.isArray(u.profile?.displayBadges) ? u.profile.displayBadges.slice(0,2) : [] };
      return json({ profiles });
    }
    const limit = Math.max(1, Math.min(50, Number(url.searchParams.get("limit") || 24)));
    const viewerSession = await signedInProfile();
    const viewer = viewerSession?.profile?.username || "";
    const { data: viewerFollowRows } = viewer ? await admin.from("ch_follows").select("followed_username,follow_data").eq("follower_username", viewer).limit(5000) : { data: []          };
    const followedNames = new Set((viewerFollowRows || []).filter((f     ) => f.follow_data?.status !== "pending").map((f     ) => String(f.followed_username).toLowerCase()));
    const feedAuthors = viewer ? [...new Set([viewer.toLowerCase(), ...followedNames])] : [];
    if (url.searchParams.has("stories")) {
      const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const { data: stories, error } = await admin.from("ch_stories").select("id,username,story_data,created_at").gte("created_at", since).order("created_at", { ascending: true }).limit(500);
      if (error) return json({ ok: false, error: "Could not load stories. Run the latest migration SQL." }, 500);
      const names = [...new Set((stories || []).map((st     ) => st.username))];
      const { data: owners } = names.length ? await admin.from("ch_users").select("username,profile").in("username", names) : { data: []          };
      const ownerMap = new Map((owners || []).map((u     ) => [u.username, u]));
      const visibleStories = await Promise.all((stories || []).filter((st     ) => !!viewer && (String(st.username).toLowerCase() === viewer.toLowerCase() || followedNames.has(String(st.username).toLowerCase()))).map(async (st     ) => {
        const owner      = ownerMap.get(st.username);
        if (owner?.profile?.isPrivate && st.username !== viewer) {
          const { data: followed } = await admin.from("ch_follows").select("follower_username").eq("follower_username", viewer).eq("followed_username", st.username).maybeSingle();
          if (!followed) return null;
        }
        const { data: signedStory } = await admin.storage.from("creatorhub-media").createSignedUrl(st.story_data?.mediaPath || "", 3600);
        return { id: st.id, username: st.username, ...st.story_data, createdAt: st.created_at, mediaUrl: signedStory?.signedUrl || "", avatarUrl: owner?.profile?.avatarUrl || owner?.profile?.avatarData || "", displayBadges: Array.isArray(owner?.profile?.displayBadges) ? owner.profile.displayBadges.slice(0, 2) : [], nameColor: owner?.profile?.nameColor || "default", isVerified: !!owner?.profile?.isVerified || ["kervo", "developer", "support", "admin", "kervobot"].includes(st.username.toLowerCase()), isFounder: false, views: undefined, viewCount: 0, isSaved: false };
      }));
      return json({ stories: visibleStories.filter(Boolean) });
    }
    if (url.searchParams.has("saved")) {
      if (!viewerSession) return json({ ok: false, error: "Log in to view saved items." }, 401);
      const savedItems = Array.isArray(viewerSession.profile.profile?.savedItems) ? viewerSession.profile.profile.savedItems : [];
      const items = await Promise.all(savedItems.slice(0, 200).map(async (entry     ) => {
        if (entry.kind === "story") {
          const { data: story } = await admin.from("ch_stories").select("id,username,story_data,created_at").eq("id", entry.id).maybeSingle();
          if (!story || Date.now() - new Date(story.created_at).getTime() >= 24 * 60 * 60 * 1000) return null;
          const { data: media } = await admin.storage.from("creatorhub-media").createSignedUrl(story.story_data?.mediaPath || "", 3600);
          return { id: story.id, username: story.username, ...story.story_data, createdAt: story.created_at, mediaUrl: media?.signedUrl || "", isSaved: true, savedKind: "story" };
        }
        const { data: post } = await admin.from("ch_posts").select("id,author_username,post_data,created_at").eq("id", entry.id).maybeSingle();
        return post ? { ...(await postPublic(post, viewer)), isSaved: true, savedKind: "post" } : null;
      }));
      return json({ items: items.filter(Boolean) });
    }
    const postId = url.searchParams.get("post");
    if (postId) {
      const { data, error } = await admin.from("ch_posts").select("id,author_username,post_data,created_at").eq("id", postId).maybeSingle();
      if (error) return json({ ok: false, error: "Could not load this post." }, 500);
      if (!data) return json({ ok: false, error: "Post not found." }, 404);
      const { data: authorProfile } = await admin.from("ch_users").select("profile").eq("username", data.author_username).maybeSingle();
      if (authorProfile?.profile?.isPrivate && data.author_username !== viewer) {
        const { data: followsAuthor } = await admin.from("ch_follows").select("follower_username").eq("follower_username", viewer).eq("followed_username", data.author_username).maybeSingle();
        if (!followsAuthor) return json({ ok: false, error: "This account is private." }, 403);
      }
      return json({ ok: true, post: await postPublic(data, viewer) });
    }
    const profileName = cleanUsername(url.searchParams.get("user"));
    if (profileName) {
      const { data: profile, error: profileError } = await admin.from("ch_users").select("id,username,profile,created_at").eq("username", profileName).maybeSingle();
      if (profileError) return json({ ok: false, error: "Could not load profile." }, 500);
      if (!profile) return json({ ok: false, error: "User not found." }, 404);
      const meta = profile.profile && typeof profile.profile === "object" ? profile.profile : {};
      const [{ data: followerRows }, { data: followingRows }] = await Promise.all([
        admin.from("ch_follows").select("follower_username,follow_data").eq("followed_username", profile.username).limit(5000),
        admin.from("ch_follows").select("followed_username,follow_data").eq("follower_username", profile.username).limit(5000),
      ]);
      const followers = (followerRows || []).filter((x     ) => x.follow_data?.status !== "pending").map((x     ) => x.follower_username);
      const following = (followingRows || []).filter((x     ) => x.follow_data?.status !== "pending").map((x     ) => x.followed_username);
      const visible = !meta.isPrivate || profile.username === viewer || followers.includes(viewer);
      const { data: rows, error } = await admin.from("ch_posts").select("id,author_username,post_data,created_at").eq("author_username", profile.username).order("created_at", { ascending: false }).limit(limit);
      if (error) return json({ ok: false, error: "Could not load profile posts." }, 500);
      const stats = botStats(profile.username), viralFol = (await viralFor(profile.username))?.fol || 0;
      return json({ ...meta, viralFollowers: viralFol + (stats ? Math.max(0, stats.followers - followers.length) : 0), viralFollowing: stats ? Math.max(0, stats.following - following.length) : 0, username: profile.username, displayName: meta.displayName || profile.username, isVerified: ["kervo", "developer", "support", "admin", "kervobot"].includes(profile.username.toLowerCase()), isFounder: false, posts: visible ? (await Promise.all((rows || []).map((row     ) => postPublic(row, viewer)))).map((p     ) => ({ ...p, displayBadges: Array.isArray(meta.displayBadges) ? meta.displayBadges.slice(0,2) : [], nameColor: meta.nameColor || "default" })) : [], nextCursor: "", followers: visible ? [...new Set([...followers, ...botList(viralFol)])] : [], following: visible ? following : [], followerCount: followers.length, followingCount: following.length, postCount: rows?.length || 0, isFollowing: !!viewer && followers.includes(viewer), requestPending: !!viewer && (followerRows || []).some((x     ) => x.follower_username === viewer && x.follow_data?.status === "pending"), incomingRequest: profile.username === viewer && (followerRows || []).some((x     ) => x.follow_data?.status === "pending") });
    }
    const search = cleanUsername(url.searchParams.get("search"));
    if (search) {
      const { data, error } = await admin.from("ch_users").select("username,profile").ilike("username", `%${search}%`).limit(30);
      if (error) return json({ ok: false, error: "Could not search accounts." }, 500);
      const users = (data || []).map((u     ) => ({ ...(u.profile || {}), username: u.username, displayName: u.profile?.displayName || u.username, isVerified: ["kervo", "developer", "support", "admin", "kervobot"].includes(u.username.toLowerCase()), isPrivate: !!u.profile?.isPrivate, followers: [], postCount: 0 }));
      return json({ users });
    }
    const followingOnly = url.searchParams.get("following") === "1";
    const { data, error } = followingOnly
      ? (feedAuthors.length ? await admin.from("ch_posts").select("id,author_username,post_data,created_at").in("author_username", feedAuthors).order("created_at", { ascending: false }).limit(limit) : { data: []         , error: null })
      : await admin.from("ch_posts").select("id,author_username,post_data,created_at").order("created_at", { ascending: false }).limit(limit);
    if (error) return json({ ok: false, error: "Could not load posts." }, 500);
    const authorNames = [...new Set((data || []).map((row     ) => row.author_username))];
    const { data: authorProfiles } = authorNames.length ? await admin.from("ch_users").select("username,profile").in("username", authorNames) : { data: []          };
    const authorMap = new Map((authorProfiles || []).map((u     ) => [String(u.username).toLowerCase(), u.profile || {}]));
    let rowsToShow = data || [];
    if (!followingOnly) {
      rowsToShow = rowsToShow.filter((row     ) => {
        const profile      = authorMap.get(String(row.author_username).toLowerCase()) || {};
        return !profile.isPrivate || String(row.author_username).toLowerCase() === viewer.toLowerCase() || followedNames.has(String(row.author_username).toLowerCase());
      });
    }
    const posts = await Promise.all(rowsToShow.map(async (row     ) => { const p = await postPublic(row, viewer); const profile      = authorMap.get(String(row.author_username).toLowerCase()) || {}; return { ...p, displayBadges: Array.isArray(profile.displayBadges) ? profile.displayBadges.slice(0,2) : [], nameColor: profile.nameColor || "default" }; }));
    return json({ ok: true, posts, nextCursor: "" });
  }
  if (requestedResource === "posts" && request.method === "POST") {
    const signed = await signedInProfile();
    if (!signed) return json({ ok: false, error: "Log in to do that." }, 401);
    const username = signed.profile.username;
    const mediaBucket = admin.storage.from("creatorhub-media");
    if ((request.headers.get("content-type") || "").toLowerCase().includes("multipart/form-data")) {
      const form = await request.formData();
      const chunk = form.get("chunk");
      const uploadId = String(form.get("uploadId") || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80);
      const index = Math.max(0, Number(form.get("index")) || 0);
      const contentType = mediaType(form.get("contentType") || (chunk && typeof chunk === "object" ? chunk.type : ""), String(form.get("filename") || ""));
      if (!uploadId || !chunk || typeof (chunk       ).arrayBuffer !== "function") return json({ ok: false, error: "Invalid media upload chunk." }, 400);
      if (!(IMAGE_OK.test(contentType) || VIDEO_OK.test(contentType))) return json({ ok: false, error: "That file type isn't supported. Use a photo, or an MP4, MOV or WebM video." }, 415);
      if ((chunk       ).size > 3 * 1024 * 1024 || index > 39) return json({ ok: false, error: "That file is too big. The limit is 100 MB." }, 413);
      const path = `uploads/${username}/${uploadId}/${String(index).padStart(8, "0")}`;
      const { error } = await mediaBucket.upload(path, await (chunk       ).arrayBuffer(), { contentType, upsert: true });
      if (error) return json({ ok: false, error: "Could not save upload chunk. Check that the creatorhub-media bucket exists." }, 500);
      return json({ ok: true, index });
    }
    if (requestedAction === "viralsync") return json(await viralSync(username, body));
    if (requestedAction === "viralreset") return (await resetBots(username)) ? json({ ok: true }) : json({ ok: false, error: "Staff access required." }, 403);
    const postId = String(body.postId || "").slice(0, 100);
    if (requestedAction === "viewpost") {
      await sql("update ch_posts set post_data = jsonb_set(post_data, '{views}', to_jsonb(coalesce((post_data->>'views')::int, 0) + 1)) where id::text = $1 and post_data->>'type' = 'video'", [postId]);
      return json({ ok: true });
    }
    if (requestedAction === "finalizeupload" || requestedAction === "finalizestory") {
      const uploadId = String(body.uploadId || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80);
      if (!uploadId) return json({ ok: false, error: "Missing upload ID." }, 400);
      const prefix = `uploads/${username}/${uploadId}`;
      const pieces = (await sql("select path, size from storage_objects where bucket = 'creatorhub-media' and starts_with(path, $1) order by path", [prefix + "/"])).rows;
      if (!pieces.length) return json({ ok: false, error: "Upload chunks were not found. Please try uploading again." }, 404);
      if (pieces.length > 40) return json({ ok: false, error: "That file is too big. The limit is 100 MB." }, 413);
      if (pieces.some((p, i) => p.path !== `${prefix}/${String(i).padStart(8, "0")}`)) return json({ ok: false, error: "Some of the upload didn't arrive. Please try again." }, 409);
      if (pieces.reduce((n, p) => n + Number(p.size), 0) > 100 * 1024 * 1024) return json({ ok: false, error: "That file is too big. The limit is 100 MB." }, 413);
      const firstType = (await sql("select content_type from storage_objects where bucket = 'creatorhub-media' and path = $1", [pieces[0].path])).rows[0]?.content_type;
      const contentType = mediaType(body.contentType || firstType, "");
      if (!(IMAGE_OK.test(contentType) || VIDEO_OK.test(contentType))) return json({ ok: false, error: "That file type isn't supported. Use a photo, or an MP4, MOV or WebM video." }, 415);
      const ext = contentType.includes("webm") ? "webm" : contentType.includes("mp4") ? "mp4" : contentType.includes("3gpp") ? "3gp" : contentType.includes("ogg") ? "ogv" : contentType.includes("matroska") ? "mkv" : contentType.includes("png") ? "png" : contentType.includes("webp") ? "webp" : contentType.includes("gif") ? "gif" : contentType.includes("avif") ? "avif" : "jpg";
      const id = crypto.randomUUID(), isStory = requestedAction === "finalizestory";
      const mediaPath = `${isStory ? "stories" : "posts"}/${username}/${id}.${ext}`;
      try {
        await sql("insert into storage_objects (bucket, path, content_type, size, data) select 'creatorhub-media', $1::text, $2::text, sum(size), string_agg(data, ''::bytea order by path) from storage_objects where bucket = 'creatorhub-media' and starts_with(path, $3::text)", [mediaPath, contentType, prefix + "/"]);
      } catch (e) { console.error("finalize:", e.message); return json({ ok: false, error: "Could not save final media. Check the Storage bucket settings." }, 500); }
      await sql("delete from storage_objects where bucket = 'creatorhub-media' and starts_with(path, $1)", [prefix + "/"]).catch(() => undefined);
      const createdAt = new Date().toISOString();
      let thumbnailPath = "";
      if (!isStory && contentType.startsWith("video/") && typeof body.thumbnailDataUrl === "string") {
        const match = body.thumbnailDataUrl.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
        if (match && match[2].length < 700000) {
          try { const binary = atob(match[2]); const bytes = new Uint8Array(binary.length); for (let i=0;i<binary.length;i++) bytes[i]=binary.charCodeAt(i);
            thumbnailPath = `thumbnails/${username}/${id}.${match[1] === "jpeg" ? "jpg" : match[1]}`;
            const { error: thumbnailError } = await mediaBucket.upload(thumbnailPath, bytes, { contentType:`image/${match[1]}`, cacheControl:"31536000", upsert:true });
            if (thumbnailError) thumbnailPath = "";
          } catch (_) { thumbnailPath = ""; }
        }
      }
      const postData = isStory ? { type: contentType.startsWith("video/") ? "video" : "image", caption: String(body.text || "").slice(0, 500), mediaPath, likes: 0, likedBy: [], comments: [], isStory: true } : { type: contentType.startsWith("video/") ? "video" : "image", caption: String(body.caption || "").trim().slice(0, 2200), mediaPath, ...(thumbnailPath ? { thumbnailPath } : {}), likes: 0, likedBy: [], comments: [] };
      let row     ;
      if (isStory) {
        const storyData = { type: postData.type, text: postData.caption, mediaPath };
        const { data: storyRow, error: insertError } = await admin.from("ch_stories").insert({ id, username, story_data: storyData, created_at: createdAt }).select("id,username,story_data,created_at").single();
        if (insertError) { await mediaBucket.remove([mediaPath]).catch(() => undefined); return json({ ok: false, error: "Media uploaded but the story could not be saved. Run the latest migration SQL." }, 500); }
        row = storyRow;
      } else {
        const { data: postRow, error: insertError } = await admin.from("ch_posts").insert({ id, author_username: username, post_data: postData, created_at: createdAt, updated_at: createdAt }).select("id,author_username,post_data,created_at").single();
        if (insertError) { await mediaBucket.remove([mediaPath]).catch(() => undefined); return json({ ok: false, error: "Media uploaded but the post could not be saved." }, 500); }
        row = postRow;
      }
      await admin.from("ch_media_assets").insert({ id, owner_username: username, object_path: mediaPath, media_type: contentType, metadata: { isStory } }).then(() => undefined).catch(() => undefined);
      if (isStory) {
        const { data: signedStory } = await mediaBucket.createSignedUrl(mediaPath, 3600);
        return json({ ok: true, story: { id, username, ...row.story_data, createdAt, mediaUrl: signedStory?.signedUrl || "", avatarUrl: "", isVerified: ["kervo", "developer", "support", "admin", "kervobot"].includes(username.toLowerCase()), isFounder: false } }, 201);
      }
      return json({ ok: true, post: await postPublic(row, username) }, 201);
    }
    if (requestedAction === "savethumbnail") {
      const signed = await signedInProfile();
      if (!signed) return json({ ok: false, error: "Log in to save video thumbnails." }, 401);
      const postId = String(body.postId || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 100);
      const dataUrl = String(body.thumbnailDataUrl || "");
      const match = dataUrl.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
      if (!postId || !match || match[2].length > 700000) return json({ ok: false, error: "A valid thumbnail and post ID are required." }, 400);
      const { data: row, error: rowError } = await admin.from("ch_posts").select("id,author_username,post_data,created_at").eq("id", postId).maybeSingle();
      if (rowError || !row) return json({ ok: false, error: "Video post not found." }, 404);
      if (cleanUsername(row.author_username) !== cleanUsername(signed.profile.username)) return json({ ok: false, error: "You can only save thumbnails for your own posts." }, 403);
      const postData = row.post_data && typeof row.post_data === "object" ? { ...row.post_data } : {};
      if (postData.type !== "video") return json({ ok: false, error: "This post is not a video." }, 400);
      if (postData.thumbnailPath) {
        const { data: existing } = await admin.storage.from("creatorhub-media").createSignedUrl(postData.thumbnailPath, 604800);
        if (existing?.signedUrl) return json({ ok: true, thumbnailUrl: existing.signedUrl, alreadySaved: true });
      }
      try {
        const binary = atob(match[2]);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        const ext = match[1] === "jpeg" ? "jpg" : match[1];
        const thumbnailPath = `thumbnails/${cleanUsername(row.author_username)}/${postId}.${ext}`;
        const { error: uploadError } = await admin.storage.from("creatorhub-media").upload(thumbnailPath, bytes, { contentType: `image/${match[1]}`, cacheControl: "31536000", upsert: true });
        if (uploadError) return json({ ok: false, error: "Could not save thumbnail to Storage." }, 500);
        postData.thumbnailPath = thumbnailPath;
        const { data: updated, error: updateError } = await admin.from("ch_posts").update({ post_data: postData, updated_at: new Date().toISOString() }).eq("id", postId).eq("author_username", row.author_username).select("id,author_username,post_data,created_at").single();
        if (updateError || !updated) { await admin.storage.from("creatorhub-media").remove([thumbnailPath]).catch(() => undefined); return json({ ok: false, error: "Thumbnail uploaded but the post record could not be updated." }, 500); }
        return json({ ok: true, thumbnailUrl: (await postPublic(updated, signed.profile.username)).thumbnailUrl, thumbnailPath });
      } catch (_) { return json({ ok: false, error: "Thumbnail could not be decoded or stored." }, 500); }
    }

    if (requestedAction === "saveitem") {
      const itemId = String(body.itemId || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80);
      const kind = body.kind === "story" ? "story" : "post";
      if (!itemId) return json({ ok: false, error: "Missing item." }, 400);
      const table = kind === "story" ? "ch_stories" : "ch_posts";
      const { data: item } = await admin.from(table).select("id").eq("id", itemId).maybeSingle();
      if (!item) return json({ ok: false, error: "This item is no longer available." }, 404);
      const { data: profileRow, error } = await admin.from("ch_users").select("profile").eq("auth_user_id", signed.authUser.id).single();
      if (error || !profileRow) return json({ ok: false, error: "Could not update saved items." }, 500);
      const profile = { ...(profileRow.profile || {}) }, saved = Array.isArray(profile.savedItems) ? [...profile.savedItems] : [];
      const at = saved.findIndex((x     ) => x.id === itemId && x.kind === kind);
      let isSaved = false;
      if (at >= 0) saved.splice(at, 1); else { saved.unshift({ id: itemId, kind, savedAt: new Date().toISOString() }); isSaved = true; }
      profile.savedItems = saved.slice(0, 500);
      const { error: updateError } = await admin.from("ch_users").update({ profile, updated_at: new Date().toISOString() }).eq("auth_user_id", signed.authUser.id);
      return updateError ? json({ ok: false, error: "Could not update saved items." }, 500) : json({ ok: true, saved: isSaved, savedItems: profile.savedItems });
    }
    if (requestedAction === "viewstory") {
      const storyId = String(body.id || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80);
      const { data: story } = await admin.from("ch_stories").select("id,username,story_data,created_at").eq("id", storyId).maybeSingle();
      if (!story || Date.now() - new Date(story.created_at).getTime() >= 24 * 60 * 60 * 1000) return json({ ok: true });
      if (story.username !== username) {
        const views = Array.isArray(story.story_data?.views) ? story.story_data.views : [];
        if (!views.some((v     ) => v.username === username)) {
          const next = { ...(story.story_data || {}), views: [...views, { username, at: new Date().toISOString() }].slice(-2000) };
          await admin.from("ch_stories").update({ story_data: next }).eq("id", storyId);
        }
      }
      return json({ ok: true });
    }
    if (requestedAction === "storyviewers") {
      const storyId = String(body.id || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80);
      const { data: story } = await admin.from("ch_stories").select("id,username,story_data").eq("id", storyId).maybeSingle();
      if (!story) return json({ ok: false, error: "Story not found." }, 404);
      if (story.username !== username) return json({ ok: false, error: "Only the story owner can see viewers." }, 403);
      const views = Array.isArray(story.story_data?.views) ? story.story_data.views : [];
      return json({ ok: true, count: views.length, viewers: views.slice(-300).reverse().map((v     ) => ({ username: v.username, at: v.at })) });
    }
    if (requestedAction === "deletepost") {
      const { data: row, error } = await admin.from("ch_posts").select("id,author_username,post_data").eq("id", postId).maybeSingle();
      if (error) return json({ ok: false, error: "Could not load post." }, 500);
      if (!row) return json({ ok: false, error: "Post not found." }, 404);
      if (row.author_username !== username) return json({ ok: false, error: "You can only delete your own posts." }, 403);
      const { error: delError } = await admin.from("ch_posts").delete().eq("id", postId);
      return delError ? json({ ok: false, error: "Could not delete post." }, 500) : json({ ok: true });
    }
    if (requestedAction === "like") {
      const { data: row, error } = await admin.from("ch_posts").select("id,author_username,post_data,created_at").eq("id", postId).maybeSingle();
      if (error || !row) return json({ ok: false, error: error ? "Could not load post." : "Post not found." }, error ? 500 : 404);
      const { data: ownerProfile } = await admin.from("ch_users").select("profile").eq("username", row.author_username).maybeSingle();
      if (ownerProfile?.profile?.isPrivate && row.author_username !== username) {
        const { data: follow } = await admin.from("ch_follows").select("follower_username").eq("follower_username", username).eq("followed_username", row.author_username).maybeSingle();
        if (!follow) return json({ ok: false, error: "This account is private." }, 403);
      }
      const data = { ...(row.post_data || {}) }, likedBy = Array.isArray(data.likedBy) ? [...data.likedBy] : [];
      const idx = likedBy.indexOf(username); if (idx >= 0) likedBy.splice(idx, 1); else likedBy.push(username);
      data.likedBy = likedBy; data.likes = likedBy.length;
      const { error: saveError } = await admin.from("ch_posts").update({ post_data: data, updated_at: new Date().toISOString() }).eq("id", postId);
      if (saveError) return json({ ok: false, error: "Could not update like." }, 500);
      if (row.author_username !== username) {
        // One like notification per user+post: create on like, remove on unlike (no duplicates).
        const { data: existingLikes } = await admin.from("ch_notifications").select("id,notification_data").eq("recipient_username", row.author_username).limit(200);
        const likeIds = (existingLikes || []).filter((n     ) =>
          n.notification_data?.type === "like" &&
          cleanUsername(n.notification_data?.from) === cleanUsername(username) &&
          String(n.notification_data?.postId || "") === String(postId)
        ).map((n     ) => n.id);
        if (idx >= 0) {
          // unliked → remove that like notification
          if (likeIds.length) await admin.from("ch_notifications").delete().in("id", likeIds).then(() => undefined).catch(() => undefined);
        } else if (!likeIds.length) {
          await admin.from("ch_notifications").insert({ id: crypto.randomUUID(), recipient_username: row.author_username, notification_data: { type: "like", from: username, postId } }).then(() => undefined).catch(() => undefined);
        }
      }
      return json({ ok: true, likes: data.likes, liked: idx < 0 });
    }
    if (requestedAction === "follow") {
      const target = cleanUsername(body.username || body.targetUsername || body.user);
      if (!validUsername(target) || target === username) return json({ ok: false, error: "Choose another valid username to follow." }, 400);
      const { data: targetProfile, error: targetError } = await admin.from("ch_users").select("username").eq("username", target).maybeSingle();
      if (targetError) return json({ ok: false, error: "Could not check that account." }, 500);
      if (!targetProfile) return json({ ok: false, error: "Account not found." }, 404);
      const { data: existingFollow, error: followCheckError } = await admin.from("ch_follows").select("follower_username").eq("follower_username", username).eq("followed_username", targetProfile.username).maybeSingle();
      if (followCheckError) return json({ ok: false, error: "Could not update follow." }, 500);
      let following = false;
      if (existingFollow) {
        const { error } = await admin.from("ch_follows").delete().eq("follower_username", username).eq("followed_username", targetProfile.username);
        if (error) return json({ ok: false, error: "Could not unfollow account." }, 500);
      } else {
        const { error } = await admin.from("ch_follows").insert({ follower_username: username, followed_username: targetProfile.username, follow_data: {} });
        if (error) return json({ ok: false, error: "Could not follow account." }, 500);
        following = true;
      }
      return json({ ok: true, following, isFollowing: following });
    }
    if (requestedAction === "updateprofile") {
      const allowed = ["displayName", "bio", "bioFont", "bioColor", "bioBold", "isPrivate", "avatarUrl", "avatarData", "nameColor"];
      const { data: current, error: loadError } = await admin.from("ch_users").select("profile").eq("auth_user_id", signed.authUser.id).single();
      if (loadError || !current) return json({ ok: false, error: "Could not load your profile." }, 500);
      const next = { ...(current.profile || {}) };
      // Allow any letter casing for display name (everyone)
      if (body.displayName !== undefined) {
        const dn = String(body.displayName || "").trim().slice(0, 32);
        (next                           ).displayName = dn || username;
      } else if (body.username && String(body.username).trim()) {
        const typed = String(body.username).trim().slice(0, 20);
        if (cleanUsername(typed) === username) (next                           ).displayName = typed;
      }
      // Badge equips are persisted in the same profile JSON as awards. Never allow users to equip badges they do not own.
      if (Object.prototype.hasOwnProperty.call(body, "displayBadges")) {
        const knownBadges = ["founder", "annmaries2026", "cosmic_elite", "heart_creatorhub", "prismatic", "legendary", "staff", "developer", "admin", "mod", "bot", "tropical_palms", "halloween_nights", "iced_out", "royal_ruby", "angelic", "nebula_crown", "solar_crown", "emerald_dragon", "ocean_sapphire", "violet_phoenix", "chevrons", "creator_mosaic", "creator_spark", "creator_wave", "creator_prism", "creator_bloom", "verified_alt"];
        const awarded = Array.isArray(next.awardedBadges) ? next.awardedBadges.filter((x        ) => knownBadges.includes(x)) : [];
        const usernameLower = cleanUsername(signed.profile.username);
        // Admin / developer / kervo / support can equip any known badge (including role badges).
        const staffBadges = ["admin", "kervo", "developer", "support"].includes(usernameLower) ? knownBadges : [];
        const owned = new Set([...awarded, ...staffBadges]);
        next.displayBadges = Array.isArray(body.displayBadges) ? [...new Set(body.displayBadges.filter((x         )              => typeof x === "string" && knownBadges.includes(x) && owned.has(x)))].slice(0, 2) : [];
      }
      for (const key of allowed) if (Object.prototype.hasOwnProperty.call(body, key)) {
        const value = body[key];
        if (key === "nameColor" && typeof value === "string") {
          const animated = value === "rainbow" || value.startsWith("anim-");
          const usernameLower = cleanUsername(signed.profile.username);
          const staff = ["admin", "kervo", "developer"].includes(usernameLower);
          const unlocked = Array.isArray(next.unlockedColorways) && next.unlockedColorways.includes(value);
          if (animated && !staff && !unlocked) return json({ ok: false, error: "Animated name colors must be unlocked by staff first." }, 403);
        }
        if (typeof value === "string") next[key] = value.slice(0, key === "bio" ? 500 : key === "avatarData" ? 500000 : 2000);
        else if (typeof value === "boolean" && ["bioBold", "isPrivate"].includes(key)) next[key] = value;
      }
      const { error } = await admin.from("ch_users").update({ profile: next, updated_at: new Date().toISOString() }).eq("auth_user_id", signed.authUser.id);
      return error ? json({ ok: false, error: "Could not save your profile." }, 500) : json({ ok: true, user: publicUser({ id: signed.profile.id, username, profile: next }, signed.authUser), ...next });
    }
    if (requestedAction === "comment") {
      const text = String(body.text || "").trim();
      if (!text || text.length > 500) return json({ ok: false, error: "Comments must be 1–500 characters." }, 400);
      const { data: row, error } = await admin.from("ch_posts").select("id,author_username,post_data").eq("id", postId).maybeSingle();
      if (error || !row) return json({ ok: false, error: error ? "Could not load post." : "Post not found." }, error ? 500 : 404);
      const { data: ownerProfile } = await admin.from("ch_users").select("profile").eq("username", row.author_username).maybeSingle();
      if (ownerProfile?.profile?.isPrivate && row.author_username !== username) {
        const { data: follow } = await admin.from("ch_follows").select("follower_username").eq("follower_username", username).eq("followed_username", row.author_username).maybeSingle();
        if (!follow) return json({ ok: false, error: "This account is private." }, 403);
      }
      const data = { ...(row.post_data || {}) }, comments = Array.isArray(data.comments) ? [...data.comments] : [];
      const comment = { id: crypto.randomUUID(), username, text, createdAt: new Date().toISOString(), likedBy: [] };
      comments.push(comment); data.comments = comments; data.commentCount = comments.length;
      const { error: saveError } = await admin.from("ch_posts").update({ post_data: data, updated_at: new Date().toISOString() }).eq("id", postId);
      if (saveError) return json({ ok: false, error: "Could not save comment." }, 500);
      const { data: postOwner } = await admin.from("ch_posts").select("author_username").eq("id", postId).maybeSingle();
      if (postOwner?.author_username && postOwner.author_username !== username) await admin.from("ch_notifications").insert({ id: crypto.randomUUID(), recipient_username: postOwner.author_username, notification_data: { type: "comment", from: username, postId, text } }).then(() => undefined).catch(() => undefined);
      return json({ ok: true, comment, commentCount: comments.length });
    }
    return json({ ok: false, error: "This post action has not been migrated yet.", migration: { action: requestedAction } }, 501);
  }
  return json({ ok: false, error: "This CreatorHub feature has not been migrated yet.", migration: { resource: requestedResource || "unknown", action: requestedAction || "unknown" } }, 501);
}
