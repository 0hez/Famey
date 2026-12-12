// Fan bots in lives: joins, chat, emoji reactions and viewer count.
// Everything is calculated from the room id and the clock, so every screen sees the same thing and nothing is
// written into the live room (writing there would collide with real comments and the video connection messages).
import { createHash } from "node:crypto";

const hash = (s) => createHash("sha1").update(s).digest().readUInt32BE(0);
const rand = (s) => hash(s) / 4294967296; // same answer every time for the same text
const pick = (list, s) => list[Math.floor(rand(s) * list.length)];

const CHAT = [
  "yooo 🔥", "heyyy 👋", "this live is crazy", "w live", "WWWW", "lmaooo 😂", "you look good today fr", "wsg everybody",
  "where y'all watching from?", "drop the album 💿", "say hi to me pls 🙏", "first time catching a live!", "the vibes 😮‍💨",
  "nah this is too good", "im so early", "im so late what did i miss", "do a shoutout", "what song is this?", "❤️❤️❤️",
  "🔥🔥🔥", "😍😍", "👏👏👏", "💯", "tuff 🔥", "don't end the live yet 😭", "been waiting all day for this", "notifications on fr",
  "w host", "chat is moving fast 💀", "who else eating rn", "this my comfort live", "sheeesh 🥶", "go crazy",
];
// little back-and-forths between bots: 2nd and 3rd lines answer the ones before
const TALKS = [
  ["where y'all watching from?", "ATL checking in 🙌", "no way me too 😭"],
  ["who's been here since the start?", "me 🙋 day one", "y'all real ones fr"],
  ["is it just me or is this the best live yet", "not just you 🔥", "facts 💯"],
  ["somebody tell me what i missed", "nothing you're good lol", "bet thank you 😂"],
  ["when's the album dropping tho", "bro everybody asking 💀", "cause we NEED it"],
  ["i keep tapping hearts my thumb hurts", "lmaooo same ❤️", "don't stop now 😂"],
  ["this camera quality 👀", "right?? so clean", "setup must be nice"],
  ["chat what are we saying", "w live", "massive w 🔥"],
  ["y'all eating anything?", "pizza rn 🍕", "send some over 😭"],
];
const EMOJI = ["❤️", "❤️", "❤️", "🔥", "🔥", "😍", "👏", "😂", "💯", "🥳"];

const SLOT = 1800; // one chance to chat every 1.8s
const BLOCK = 6;   // conversations are planned 6 chances at a time

export function liveBots(roomId, startedAt, names, now = Date.now()) {
  const start = Date.parse(startedAt);
  if (!Number.isFinite(start) || !names.length) return { viewers: [], events: [], hearts: [], extraViewers: 0 };
  const age = Math.max(0, now - start);

  // each bot joins once, one after another, and stays
  const order = [...names].sort((a, b) => hash(roomId + a) - hash(roomId + b));
  const joins = order.map((username, i) => ({ username, at: start + 2000 + i * 2600 + Math.floor(rand(roomId + username + "j") * 1500) }));
  const joinedBy = (t) => joins.filter((j) => j.at <= t).map((j) => j.username);
  const viewers = joinedBy(now);

  const events = joins.filter((j) => j.at <= now && now - j.at < 20000)
    .map((j) => ({ id: `bj-${roomId}-${j.username}`, type: "join", username: j.username, text: `${j.username} joined`, createdAt: new Date(j.at).toISOString() }));

  const last = Math.floor(age / SLOT);
  for (let k = Math.max(0, last - 17); k <= last; k++) {
    const at = start + k * SLOT + 500;
    if (at > now) continue;
    const block = Math.floor(k / BLOCK), step = k % BLOCK, key = `${roomId}:${block}`;
    const here = joinedBy(start + block * BLOCK * SLOT + 500);
    let username, text;
    const turn = [0, 1, 3].indexOf(step);
    if (here.length >= 3 && rand(key + "talk") < 0.45 && turn >= 0) {
      const lines = pick(TALKS, key + "which");
      const a = Math.floor(rand(key + "a") * here.length), b = (a + 1 + Math.floor(rand(key + "b") * (here.length - 1))) % here.length;
      const speakers = [here[a], here[b], here[a]];
      username = speakers[turn];
      text = turn === 0 ? lines[0] : `@${speakers[turn - 1]} ${lines[turn]}`;
    } else {
      const present = joinedBy(at);
      if (!present.length || rand(`${roomId}#${k}`) > 0.72) continue;
      username = pick(present, `${roomId}#${k}u`);
      text = pick(CHAT, `${roomId}#${k}t`);
    }
    events.push({ id: `bc-${roomId}-${k}`, type: "comment", username, text, createdAt: new Date(at).toISOString() });
  }

  const hearts = [];
  const beat = Math.floor(age / 450);
  for (let k = Math.max(0, beat - 8); k <= beat; k++) {
    if (!viewers.length || rand(`${roomId}h${k}`) > 0.65) continue;
    hearts.push({ id: `bh-${roomId}-${k}`, username: pick(viewers, `${roomId}hu${k}`), count: 1 + Math.floor(rand(`${roomId}hc${k}`) * 3), emoji: pick(EMOJI, `${roomId}he${k}`) });
  }

  // viewer number climbs for the first 40s, then drifts between about 2K and 3.6K
  const phase = rand(roomId + "p") * 6.28;
  const wave = 2750 + 700 * Math.sin(age / 41000 + phase) + 150 * Math.sin(age / 7000 + phase * 2);
  const extraViewers = Math.round(wave * Math.min(1, Math.sqrt(age / 40000)));

  return { viewers, events, hearts, extraViewers };
}
