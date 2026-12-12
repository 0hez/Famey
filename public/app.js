/* =====================================================================
   CreatorHub v25 — client
   ===================================================================== */

/* ---- Network layer: retries with backoff, never crashes on server/network failure ---- */
(()=>{
  const nativeFetch=window.fetch.bind(window),sleep=ms=>new Promise(r=>setTimeout(r,ms));
  const apiBase=String(window.CREATORHUB_CONFIG?.apiBase||"").trim().replace(/\/$/, "");
  const publishableKey=String(window.CREATORHUB_CONFIG?.publishableKey||"").trim();
  const tokenKey="creatorhub_supabase_access_token_v1";
  function mappedApiUrl(path){
    const raw=String(path||"");
    if(!apiBase||!raw.includes("/.netlify/functions/"))return raw;
    try{
      const source=new URL(raw,location.href);
      const match=source.pathname.match(/\/.netlify\/functions\/(auth|posts|live|messages)(?:\/|$)/i);
      if(!match)return raw;
      const target=new URL(apiBase);
      target.searchParams.set("resource",match[1].toLowerCase());
      source.searchParams.forEach((v,k)=>{if(k!=="resource")target.searchParams.append(k,v)});
      return target.toString();
    }catch{return raw}
  }
  window.creatorHubApiUrl=mappedApiUrl;
  const jsonError=(message,status,extra={})=>new Response(JSON.stringify({error:message,retryable:true,...extra}),{status,headers:{"Content-Type":"application/json"}});
  window.fetch=async(input,init={})=>{
    const originalUrl=typeof input==="string"?input:(input&&input.url)||"";
    if(!originalUrl.includes("/.netlify/functions/"))return nativeFetch(input,init);
    const url=mappedApiUrl(originalUrl);
    if(input instanceof Request) input=new Request(url,input); else input=url;
    const method=String(init.method||(input instanceof Request?input.method:"GET")).toUpperCase();
    const headers=new Headers(init.headers||(input instanceof Request?input.headers:undefined));
    if(publishableKey){headers.set("apikey",publishableKey);if(!headers.has("authorization"))headers.set("authorization","Bearer "+publishableKey)}
    try{const accessToken=localStorage.getItem(tokenKey);if(accessToken)headers.set("authorization","Bearer "+accessToken)}catch{}
    const safe=headers.get("x-ch-safe")==="1";headers.delete("x-ch-safe");
    const retryable=method==="GET"||method==="HEAD"||safe||init.body instanceof FormData;
    const tries=retryable?(init.body instanceof FormData?2:4):1;let last=null;
    for(let i=0;i<tries;i++){
      try{
        const res=await nativeFetch(input,{...init,headers});
        if(res.status===429||res.status>=500){
          last=res;
          if(i<tries-1){
            const after=Number(res.headers.get("retry-after"))||0;
            await sleep(Math.max(after*1000,400*2**i)+Math.random()*400);continue;
          }
          if(!(res.headers.get("content-type")||"").includes("json"))return jsonError("CreatorHub is busy right now. Please try again in a moment.",503,{busy:true});
        }
        return res;
      }catch(e){
        if(i<tries-1){await sleep(400*2**i+Math.random()*400);continue}
        return jsonError(navigator.onLine===false?"You're offline. Check your connection.":"Couldn't reach CreatorHub. Please try again.",503,{network:true});
      }
    }
    return last;
  };
  window.addEventListener("unhandledrejection",e=>{e.preventDefault();console.warn("Handled error:",e.reason)});
  window.addEventListener("error",e=>{console.warn("Handled error:",e.message)});
})();

/* ---- State ---- */
let authMode="login",currentUser=null,feedPosts=[],messagePollTimer=null,currentThreadUser="",currentView="feed";
let inboxRefreshTimer=null, typingSendTimer=null, typingPollTimer=null, lastTypingSent=0;
let liveStream=null,liveRoom=null,liveRole=null,livePeer=null,liveHostPeers=new Map(),livePendingIce=new Map(),livePollTimer=null,liveSignalTimer=null,liveSeenEvents=new Set(),liveStarting=false,liveJoining=false,liveRecorder=null,liveArchivePromises=[],liveRecorderStopPromise=null;
let liveStopped=false,livePollBusy=false,liveSignalBusy=false,liveConnTimer=null,liveSid="",liveViewerAttempt=0,liveHostSids=new Map(),liveHostPeerBorn=new Map(),rtcConfigCache=null,liveGen=0,liveRetryPending=false,liveRejoining=false,liveJoinShown=new Map(),liveWakeLock=null,liveResyncAt=new Map(),liveViewerSeen=new Map(),liveHealth=null,liveLastTime=-1,liveStaleTicks=0,liveSeenSignals=new Set(),liveSignalSince=0,liveTurnHinted=false;
let notificationTimer=null,notificationSeenIds=new Set(),notificationPrimed=false,notificationVersion=null,notificationFails=0,liveReaction="heart",liveHeartPending=0,liveHeartTimer=null,liveNowTimer=null;
const RTC_CONFIG={iceServers:[{urls:"stun:stun.l.google.com:19302"},{urls:"stun:stun1.l.google.com:19302"},{urls:"stun:stun.cloudflare.com:3478"}]};
const FALLBACK_TURN=[{urls:["turn:openrelay.metered.ca:80","turn:openrelay.metered.ca:80?transport=tcp","turn:openrelay.metered.ca:443","turns:openrelay.metered.ca:443?transport=tcp"],username:"openrelayproject",credential:"openrelayproject"}];
const VERIFIED=new Set(["kervo","developer","tester","admin","support","kervobot"]);
const founder=u=>String(u||"").toLowerCase()==="kervo";
const STAFF_NAMES=new Set(["admin","kervo","developer","support"]);
function isStaffUser(u){const x=u&&typeof u==="object"?u:{};const name=String(typeof u==="string"?u:(x.username||x.host||"")).toLowerCase();const role=String(x.role||x.accountRole||x.userRole||"").toLowerCase();return STAFF_NAMES.has(name)||x.isStaff===true||x.isAdmin===true||["staff","moderator","admin","owner","developer"].includes(role)}
const $=id=>document.getElementById(id);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

/* ---- Icons ---- */
const ICONS={
  home:'<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6.5H9V21H4a1 1 0 0 1-1-1z"/>',
  search:'<circle cx="11" cy="11" r="7"/><path d="m20 20-3.6-3.6"/>',
  explore:'<circle cx="12" cy="12" r="9"/><path d="m15.6 8.4-2.1 5.1-5.1 2.1 2.1-5.1z"/>',
  reels:'<rect x="3" y="3" width="18" height="18" rx="5"/><path d="M3 8.5h18M8.5 3l3 5.5M14.5 3l3 5.5"/><path d="m10.2 12 4.6 2.6-4.6 2.6z"/>',
  send:'<path d="M21.5 3 10.8 13.7"/><path d="M21.5 3 15 21l-4.2-7.3L3.5 9.5z"/>',
  heart:'<path d="M12 20.3s-7.4-4.5-9.2-9C1.4 7.6 3.6 4 7.2 4c2 0 3.6 1.1 4.8 2.8C13.2 5.1 14.8 4 16.8 4c3.6 0 5.8 3.6 4.4 7.3-1.8 4.5-9.2 9-9.2 9z"/>',
  plus:'<rect x="3" y="3" width="18" height="18" rx="5.5"/><path d="M12 8v8M8 12h8"/>',
  live:'<circle cx="12" cy="12" r="2.6"/><path d="M7.4 7.4a6.5 6.5 0 0 0 0 9.2M16.6 7.4a6.5 6.5 0 0 1 0 9.2M4.6 4.6a10.5 10.5 0 0 0 0 14.8M19.4 4.6a10.5 10.5 0 0 1 0 14.8"/>',
  user:'<circle cx="12" cy="8" r="4"/><path d="M4 21c1.4-4 4.4-6 8-6s6.6 2 8 6"/>',
  comment:'<path d="M20.6 16.2A9 9 0 1 0 17 19.9l4 1.1z"/>',
  bookmark:'<path d="M19 21l-7-5.2L5 21V4.5A1.5 1.5 0 0 1 6.5 3h11A1.5 1.5 0 0 1 19 4.5z"/>',
  download:'<path d="M12 3.5v11.5M7 10.5l5 5 5-5M4.5 20.5h15"/>',
  more:'<circle cx="5.5" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="18.5" cy="12" r="1.4" fill="currentColor"/>',
  grid:'<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18M15 3v18M3 9h18M3 15h18"/>',
  phone:'<path d="M21 16.5v3a1.5 1.5 0 0 1-1.6 1.5A17 17 0 0 1 3 4.6 1.5 1.5 0 0 1 4.5 3h3a1.5 1.5 0 0 1 1.5 1.3c.1 1 .4 2 .7 2.9a1.5 1.5 0 0 1-.3 1.6L8 10.2a13 13 0 0 0 5.8 5.8l1.4-1.4a1.5 1.5 0 0 1 1.6-.3c.9.3 1.9.6 2.9.7a1.5 1.5 0 0 1 1.3 1.5z"/>',
  video:'<rect x="2.5" y="6" width="13" height="12" rx="2.5"/><path d="m15.5 10.5 6-3.5v10l-6-3.5z"/>',
  back:'<path d="M15 5l-7 7 7 7"/>',
  close:'<path d="M6 6l12 12M18 6 6 18"/>',
  menu:'<path d="M4 7h16M4 12h16M4 17h16"/>',
  lock:'<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
  image:'<rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="9" cy="9" r="1.8"/><path d="m21 15-5-5-9 9"/>',
  camera:'<path d="M4 8h3l2-2.5h6L17 8h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.6"/>',
  mic:'<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>',
  logout:'<path d="M15 4h3.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H15M10 16.5 14.5 12 10 7.5M14.5 12H4"/>',
  sparkle:'<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
  volume:'<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
  eye:'<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  mute:'<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="m16 9.5 5 5M21 9.5l-5 5"/>',
  chevron:'<path d="m6 9 6 6 6-6"/>',
  check:'<path d="m5 12.5 4.5 4.5L19 7.5"/>'
};
const icon=(name,cls="")=>`<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]||""}</svg>`;
const iconFill=(name,cls="")=>`<svg class="ic ${cls}" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true">${ICONS[name]||""}</svg>`;
function hydrateIcons(root=document){root.querySelectorAll("i[data-icon]").forEach(el=>{el.outerHTML=icon(el.dataset.icon)})}

/* ---- Rendering helpers ---- */
function esc(s){return String(s??"").replace(/[&<>'"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;","'":"&#39;",'"':"&quot;"}[c]))}
const nameOf=u=>{if(typeof u==="string")return u;if(!u||typeof u!=="object")return"";return (u.displayName&&String(u.displayName).trim())||u.username||""};
/* Every account shows its profile picture everywhere. Any object that carries an avatarUrl teaches this directory;
   a plain username (comments, likes lists, followers, live chat…) is resolved from it, and otherwise from the avatar endpoint. */
const avatarDir=new Map(),AV_BOOT="stable";
try{for(const [k,v] of Object.entries(JSON.parse(localStorage.getItem("ch_avatar_cache_v1")||"{}")))if(v&&typeof v==="string")avatarDir.set(k,v)}catch{}
function rememberAvatar(name,src){if(!name||!src)return;const key=String(name).toLowerCase();const s=String(src).trim();if(!s||s==="undefined"||s==="null")return;const prev=avatarDir.get(key);/* Never let an empty/transient API value wipe a good cached PFP. */if(prev&&(s.includes("avatar=")||s.length<8)&&prev.length>20)return;avatarDir.set(key,s);try{if(!s.startsWith("data:")&&s.length<2000){const cache=JSON.parse(localStorage.getItem("ch_avatar_cache_v1")||"{}");cache[key]=s;const keys=Object.keys(cache);while(keys.length>500)delete cache[keys.shift()];localStorage.setItem("ch_avatar_cache_v1",JSON.stringify(cache))}}catch{}}
function avatarSrcFor(u){const name=nameOf(u);if(!name)return"";const key=name.toLowerCase();const cached=avatarDir.get(key);let src=typeof u==="object"&&u?(u.avatarData||u.avatarUrl||""):"";if(src){if(String(src).includes("/.netlify/functions/"))src=window.creatorHubApiUrl(src);rememberAvatar(name,src);return avatarDir.get(key)||src}
  if(typeof currentUser==="object"&&currentUser&&String(currentUser.username).toLowerCase()===key&&(currentUser.avatarUrl||currentUser.avatarData)){const mine=currentUser.avatarData||currentUser.avatarUrl;if(mine){rememberAvatar(name,mine);return mine}}
  /* Prefer stable local cache over live endpoint so rapid API churn never blanks PFPs. */
  if(cached)return cached;
  return window.creatorHubApiUrl(`/.netlify/functions/posts?avatar=${encodeURIComponent(name)}&v=${AV_BOOT}`)}
function avatarFallbackHTML(cls,hue){return `<div class="${esc(cls)} avatarLetter avatarSilhouette" style="--h:${Number(hue)||0}" aria-label="Profile picture unavailable"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="8" r="4" fill="currentColor"/><path d="M4 21c0-5 3-8 8-8s8 3 8 8" fill="currentColor"/></svg></div>`}
function avatarHTML(u,cls="avatar"){const name=nameOf(u);const src=avatarSrcFor(u);const hue=[...name].reduce((a,c)=>a+c.charCodeAt(0),0)%360;const letter=esc((name||"").charAt(0).toUpperCase());return src?`<img class="${cls} avatarPhoto" src="${esc(src)}" alt="" loading="lazy" decoding="async" data-avatar-name="${esc(name)}" data-avatar-cls="${esc(cls)}" data-avatar-hue="${hue}" onerror="avatarImageFailed(this)">`:`${avatarFallbackHTML(cls,hue)}`}
function avatarImageFailed(img){if(!img)return;const name=img.dataset.avatarName||"",cached=avatarDir.get(name.toLowerCase());if(!img.dataset.retried){img.dataset.retried="1";const fresh=window.creatorHubApiUrl(`/.netlify/functions/posts?avatar=${encodeURIComponent(name)}&v=${AV_BOOT}`);if(cached&&cached!==img.getAttribute("src")){const probe=new Image();probe.onload=()=>{if(img.isConnected){img.src=cached;img.classList.remove("avatarLoadError")}};probe.onerror=()=>{if(fresh&&fresh!==img.src)img.src=fresh};probe.src=cached;return}if(fresh&&fresh!==img.src){img.src=fresh;return}}img.classList.add("avatarLoadError");const fallback=document.createElement("span");fallback.innerHTML=avatarFallbackHTML(img.dataset.avatarCls||"avatar",img.dataset.avatarHue);const node=fallback.firstElementChild;if(node&&img.isConnected)img.replaceWith(node)}
// Keep successfully loaded profile photos stable while the app rerenders/navigates.
document.addEventListener("load",e=>{const img=e.target;if(img&&img.matches&&img.matches("img.avatarPhoto")){img.classList.remove("avatarLoadError");const n=img.dataset.avatarName;if(n)rememberAvatar(n,img.currentSrc||img.src)}},true);
function isVerifiedUser(u){const name=nameOf(u).toLowerCase();return VERIFIED.has(name)||(typeof u==="object"&&!!u?.isVerified)}
function verifiedBadge(u,size=""){return isVerifiedUser(u)?`<svg class="vBadge ${size}" viewBox="0 0 40 40" role="img" aria-label="Verified"><title>Verified</title><path fill="url(#chGold)" d="M20 2.6 25.1 0l3.2 4.9 5.8.3.4 5.8L39.4 14l-2.6 5.2 2.6 5.2-4.9 3.2-.3 5.8-5.8.4-3.2 4.9L20 37.1l-5.2 2.6-3.2-4.9-5.8-.4-.3-5.8L.6 24.4 3.2 19.2.6 14l4.9-3.2.3-5.8 5.8-.3L14.8 0z"/><path d="m11.8 20.3 5.3 5.3 11.2-11.2" fill="none" stroke="#3a2400" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`:""}
function founderBadge(_u){return ""}
/* ---- Name colours: presets, 5 animated styles (synced to the wall clock) and any custom colour ---- */
const NAME_ANIMS={ "anim-aurora":{label:"Aurora",period:8000},"anim-ember":{label:"Ember",period:6000},"anim-nebula":{label:"Nebula",period:9000},"anim-glacier":{label:"Glacier",period:2800},"anim-toxic":{label:"Toxic",period:2400},
  "anim-sunset":{label:"Sunset ↓",period:5000},"anim-ocean":{label:"Ocean ↑",period:4500},"anim-candy":{label:"Candy ↘",period:5500},"anim-lava":{label:"Lava ←",period:6000},"anim-gold":{label:"Gold →",period:4000},
  "anim-volt":{label:"Volt →",period:2400},"anim-plasma":{label:"Plasma ↓",period:3000},"anim-inferno":{label:"Inferno ↑",period:2800},"anim-cyber":{label:"Cyber ↗",period:3600},"anim-prism":{label:"Prism ←",period:3200},
  /* 10 rare, fast ones — Halloween / neon. The "Jump" ones snap between colours at random-feeling moments. */
  "anim-pumpkin":{label:"Pumpkin",period:2600},"anim-witch":{label:"Witch",period:2400},"anim-blood":{label:"Blood Moon",period:2800},
  "anim-candyfire":{label:"Candy Fire",period:7200},
  "anim-mermaid":{label:"Mermaid ↗",period:2600},"anim-dragon":{label:"Dragon →",period:2400},"anim-galaxy":{label:"Galaxy ↓",period:2800},"anim-bubblegum":{label:"Bubblegum ↘",period:2400} };
const LEGACY_NAME_COLORS={blue:"#5cb8ff",pink:"#ff79c0",green:"#4cf0a8",purple:"#c39bff",orange:"#ffaa5c"};
const HEX6=/^#[0-9a-f]{6}$/i;
const nameDir=new Map();            // username -> {c: nameColor, t: fetchedAt, badges: []}
let nameQueue=new Set(),nameTimer=null,nameInflight=new Set();
function rememberNameColor(name,color,badges){if(name){const k=String(name).toLowerCase(),old=nameDir.get(k)||{};nameDir.set(k,{...old,c:color||old.c||"default",badges:Array.isArray(badges)?badges:(old.badges||[]),t:Date.now()})}}
/** Keep dark custom colours readable on the dark UI by lifting their lightness. */
function readableHex(hex){const n=parseInt(hex.slice(1),16),r=(n>>16&255)/255,g=(n>>8&255)/255,b=(n&255)/255,mx=Math.max(r,g,b),mn=Math.min(r,g,b);let h=0,sat=0,l=(mx+mn)/2;if(mx!==mn){const d=mx-mn;sat=l>.5?d/(2-mx-mn):d/(mx+mn);h=mx===r?(g-b)/d+(g<b?6:0):mx===g?(b-r)/d+2:(r-g)/d+4;h*=60}
  if(l>=.45)return hex;l=.58;const c=(1-Math.abs(2*l-1))*sat,x=c*(1-Math.abs((h/60)%2-1)),m=l-c/2;let[rr,gg,bb]=h<60?[c,x,0]:h<120?[x,c,0]:h<180?[0,c,x]:h<240?[0,x,c]:h<300?[x,0,c]:[c,0,x];const to=v=>Math.round((v+m)*255).toString(16).padStart(2,"0");return"#"+to(rr)+to(gg)+to(bb)}
function nameParts(color){
  if(!color||color==="default"||color==="plain")return{cls:"nameColor-default",style:""};
  if(color==="rainbow")return{cls:"rainbowName",style:`animation-delay:-${((Date.now()%3800)/1000).toFixed(3)}s`};
  const an=NAME_ANIMS[color];if(an)return{cls:"animName "+color,style:`animation-delay:-${((Date.now()%an.period)/1000).toFixed(3)}s`};
  if(HEX6.test(color))return{cls:"customName",style:`color:${readableHex(color.toLowerCase())}`};
  if(LEGACY_NAME_COLORS[color])return{cls:"nameColor-"+color,style:""};
  return{cls:"nameColor-default",style:""}}
function queueNameLookup(name){const k=name.toLowerCase();if(!k||nameInflight.has(k))return;nameQueue.add(k);clearTimeout(nameTimer);nameTimer=setTimeout(flushNameLookups,90)}
async function flushNameLookups(){const names=[...nameQueue].slice(0,40);names.forEach(n=>nameQueue.delete(n));if(nameQueue.size){nameTimer=setTimeout(flushNameLookups,60)}if(!names.length)return;names.forEach(n=>nameInflight.add(n));
  try{const d=await getJSON("/.netlify/functions/posts?profiles="+encodeURIComponent(names.join(",")));const got=d.profiles||{};
    for(const n of names){const p=got[n];if(p){const color=p.nameColor||"default";rememberNameColor(n,color,p.displayBadges||[]);if(p.avatarUrl)rememberAvatar(n,p.avatarUrl)}else rememberNameColor(n,"default",[])}
    repaintNames(names);
    for(const n of names){document.querySelectorAll('.userTag').forEach(tag=>{const nameEl=tag.querySelector('[data-nc]');if(!nameEl||nameEl.dataset.nc.toLowerCase()!==n)return;tag.querySelectorAll('.chAwardBadge').forEach(el=>el.remove());tag.insertAdjacentHTML('afterbegin',customBadgesHTML(n));});}
    if(window.storyGroups)renderStoryStrip(window.storyGroups);
  }catch(e){}finally{names.forEach(n=>nameInflight.delete(n))}}
function repaintNames(names){const set=names?new Set(names):null;document.querySelectorAll("[data-nc]").forEach(el=>{const k=el.dataset.nc.toLowerCase();if(set&&!set.has(k))return;const e=nameDir.get(k);if(!e)return;const ck=founder(k)&&(!e.c||e.c==="default")?"rainbow":e.c;if(el.dataset.ncc===ck)return;const p=nameParts(ck);el.dataset.ncc=ck;el.className=p.cls;el.style.cssText=p.style})}
function nameHTML(u){const name=nameOf(u),key=name.toLowerCase();const text=esc(name);
  let color=typeof u==="object"&&u&&u.nameColor!==undefined&&u.nameColor!==null&&u.nameColor!==""?u.nameColor:undefined;
  if(color!==undefined)rememberNameColor(key,color);
  if(typeof currentUser==="object"&&currentUser&&currentUser.username===name&&currentUser.nameColor)color=currentUser.nameColor;
  const e=nameDir.get(key);
  if(color===undefined&&e)color=e.c;
  if(!e||Date.now()-e.t>60000)queueNameLookup(name);   // unknown or stale: fetch, then repaint every instance on screen
  if(!color||color==="default")color=(founder(name)&&isStaffUser(typeof u==="object"?u:name))?"rainbow":"default";
  const p=nameParts(color);return `<span class="${p.cls}" ${p.style?`style="${p.style}" `:""}data-nc="${esc(name)}" data-ncc="${esc(color)}">${text}</span>`}
/** Username + gold verified check — used everywhere a name appears. */
function customBadgesHTML(u){const name=typeof u==="string"?u:(u?.username||u?.host||"");const o=typeof u==="object"&&u?u:{};const cached=nameDir.get(String(name).toLowerCase());const baseList=(Array.isArray(o.displayBadges)&&o.displayBadges.length?o.displayBadges:(cached?.badges||o.displayBadges||[]));const uname=String(name).toLowerCase();let list=[...baseList];if(uname==="admin"&&!list.includes("admin"))list=["admin",...list];if(uname==="developer"&&!list.includes("developer"))list=["developer",...list];if(uname==="kervobot"&&!list.includes("bot"))list=["bot",...list];list=list.filter(k=>!(["halloween_nights","royal_ruby","legendary"].includes(String(typeof k==="string"?k:(k?.id||k?.key||k?.name||"")).toLowerCase())));const map={founder:["1st","Founder","founder"],annmaries2026:["26","2026","year26"],cosmic_elite:["✦","Cosmic Elite","unicorn"],heart_creatorhub:["♥","Heart of CreatorHub","heart"],prismatic:["✧","Prismatic","prism"],staff:["⛏","Staff","staff"],admin:["⚙","Admin","admin"],mod:["🔨","Mod","mod"],bot:["🤖","Bot","bot"],developer:["⌘","Developer","dev"],verified_alt:["✓","Verified Creator","verifiedAlt"],creator_mosaic:["◆","Hub Pulse","mosaic"],creator_spark:["✦","Stage Light","spark"],creator_wave:["◎","Stream Flow","wave"],creator_prism:["❖","Creator Seal","prismNew"],creator_bloom:["◆","Stream Star","bloom"],tropical_palms:["🌴","Tropical Palms","palms"],iced_out:["❄","Iced Out","iced"],nebula_crown:["✦","Nebula Crown","cosmic"],solar_crown:["☀","Solar Crown","gold"],emerald_dragon:["◆","Emerald Dragon","dev"],ocean_sapphire:["◈","Ocean Sapphire","prism"],violet_phoenix:["✧","Violet Phoenix","heart"]};if(name&&(!cached||Date.now()-cached.t>60000)&&(!Array.isArray(o.displayBadges)||!o.displayBadges.length))queueNameLookup(name);const limited=list.slice(0,isStaffUser(o)||isStaffUser(name)?2:1);return limited.map(k=>{const b=map[k];if(!b)return "";if(k==="admin")return `<span class="chAwardBadge chBadge-admin badgeArt-admin" aria-label="Admin" data-badge-name="Admin"><span class="adminGearEmoji" aria-hidden="true">⚙️</span></span>`;if(k==="mod")return `<span class="chAwardBadge chBadge-mod badgeArt-mod" aria-label="Mod" data-badge-name="Mod"><span class="modHammerMark" aria-hidden="true"><svg viewBox="0 0 24 24" width="15" height="15"><path d="M14.5 3.2l6.3 6.3-2.1 2.1-1.8-1.8-2.4 2.4 5.2 5.2-1.5 1.5-5.2-5.2-2.5 2.5 1.8 1.8-2.1 2.1L3.9 13.8l2.1-2.1 1.8 1.8 2.5-2.5-1.8-1.8 2.1-2.1 1.8 1.8 2.4-2.4-1.8-1.8z" fill="#8a93a0"/><path d="M11.2 12.5l1.6 1.6-6.2 6.2c-.4.4-1 .4-1.4 0l-.4-.4c-.4-.4-.4-1 0-1.4l6.4-6z" fill="#1a1a1a"/><path d="M14.8 3.5l5.7 5.7-1.5 1.5-5.7-5.7z" fill="#c5cdd6"/></svg></span></span>`;
if(k==="bot")return `<span class="chAwardBadge chBadge-bot badgeArt-bot" aria-label="Bot" data-badge-name="Bot"><span class="botBadgeMark" aria-hidden="true"><svg viewBox="0 0 24 24" width="14" height="14"><rect x="5" y="8" width="14" height="11" rx="3" fill="url(#botG)"/><circle cx="9.2" cy="13" r="1.6" fill="#0b1220"/><circle cx="14.8" cy="13" r="1.6" fill="#0b1220"/><path d="M12 8V5.5" stroke="#c4b5fd" stroke-width="1.6" stroke-linecap="round"/><circle cx="12" cy="4.4" r="1.2" fill="#a78bfa"/><path d="M8 19.5v1.2M16 19.5v1.2" stroke="#a78bfa" stroke-width="1.4" stroke-linecap="round"/><defs><linearGradient id="botG" x1="5" y1="8" x2="19" y2="19"><stop stop-color="#c4b5fd"/><stop offset="1" stop-color="#6366f1"/></linearGradient></defs></svg></span></span>`;if(k==="developer")return `<span class="chAwardBadge chBadge-developer badgeArt-dev" aria-label="Developer" data-badge-name="Developer"><img class="badgeImageArt" src="badges/prismatic.png" alt="" aria-hidden="true" loading="lazy"></span>`;if(k==="staff")return `<span class="chAwardBadge chBadge-staff badgeArt-staff" aria-label="Staff" data-badge-name="Staff"><img class="badgeImageArt" src="badges/staff.png" alt="" aria-hidden="true" loading="lazy"></span>`;const glyph=k==="verified_alt"?`<span class="verifiedAltMark" aria-hidden="true">✓</span>`:`<img class="badgeImageArt" src="badges/${k}.png" alt="" aria-hidden="true" loading="lazy">`;return `<span class="chAwardBadge chBadge-${k} badgeArt-${b[2]}" aria-label="${b[1]}" data-badge-name="${b[1]}">${glyph}</span>`}).join("")}
function userTag(u,size=""){return `<span class="userTag">${customBadgesHTML(u)}${verifiedBadge(u,size)}${founderBadge(u)}${nameHTML(u)}</span>`}
function liveNameHTML(e){return userTag(e)}
const liveUser=r=>({username:r.host||r.username||"",isVerified:r.isVerified,isFounder:r.isFounder,nameColor:r.nameColor,avatarUrl:r.avatarUrl,displayBadges:r.displayBadges||[],awardedBadges:r.awardedBadges||[],unlockedColorways:r.unlockedColorways||[]});
function timeAgo(d){let s=Math.max(0,Math.floor((Date.now()-new Date(d).getTime())/1000));if(s<60)return s+"s";if(s<3600)return Math.floor(s/60)+"m";if(s<86400)return Math.floor(s/3600)+"h";if(s<604800)return Math.floor(s/86400)+"d";return new Date(d).toLocaleDateString()}
function compact(n){n=Number(n)||0;if(n>=1e6)return (n/1e6).toFixed(n>=1e7?0:1).replace(/\.0$/,"")+"M";if(n>=1e4)return (n/1e3).toFixed(n>=1e5?0:1).replace(/\.0$/,"")+"K";return n.toLocaleString()}
/** Captions & comments: escape, then link @mentions and #hashtags. */
function richText(s){return esc(s).replace(/(^|\s)@([a-z0-9_]{3,20})/gi,(m,p,u)=>`${p}<button class="mention" onclick="viewUser('${u.toLowerCase()}')">@${u}</button>`).replace(/(^|\s)#(\w{1,40})/g,(m,p,t)=>`${p}<span class="hashtag">#${t}</span>`)}
function toast(msg){const t=$("toast");t.textContent=msg;t.classList.add("show");clearTimeout(window.toastTimer);window.toastTimer=setTimeout(()=>t.classList.remove("show"),2200)}

/* ---- API helpers ---- */
const SAFE_AUTH=new Set(["me","config","notifications","readNotifications","ice"]);
async function readJSON(r){try{return await r.json()}catch{return {error:"Unexpected server response."}}}
async function api(action,extra={}){
  const headers={"Content-Type":"application/json"};if(SAFE_AUTH.has(action))headers["x-ch-safe"]="1";/* Login/add-account must save the returned session to the requested slot, not whichever account was active before login. */const _sl=Number(extra?.slot)||activeSlot();if(_sl)headers["x-ch-slot"]=String(_sl);
  const r=await fetch("/.netlify/functions/auth",{method:"POST",headers,body:JSON.stringify({action,...extra}),cache:"no-store"});
  const d=await readJSON(r);if(!r.ok){if(r.status===401)sessionMaybeExpired();const e=new Error(d.error||"Something went wrong.");e.status=r.status;throw e}
  if(d.access_token){try{localStorage.setItem("creatorhub_supabase_access_token_v1",d.access_token)}catch{}}
  if(d.refresh_token){try{localStorage.setItem("creatorhub_supabase_refresh_token_v1",d.refresh_token)}catch{}}
  if(d.access_token||d.refresh_token)saveSlotSession(_sl,d.access_token||localStorage.getItem("creatorhub_supabase_access_token_v1"),d.refresh_token||localStorage.getItem("creatorhub_supabase_refresh_token_v1"));
  return d}
async function getJSON(url){const r=await fetch(url,{cache:"no-store"});const d=await readJSON(r);if(!r.ok){if(r.status===401)sessionMaybeExpired();const e=new Error(d.error||"Something went wrong.");e.status=r.status;throw e}return d}
async function postJSON(url,body){const r=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});const d=await readJSON(r);if(!r.ok){if(r.status===401)sessionMaybeExpired();const e=new Error(d.error||"Something went wrong.");e.status=r.status;throw e}return d}
const postsApi=body=>postJSON("/.netlify/functions/posts",body);

/* ---- Session: stay logged in through server hiccups ---- */
// The last known account is kept locally. Only an explicit "you're not logged in" answer from the server
// logs you out — a busy server, a timeout or a network blip never does.
const USER_CACHE_KEY="ch_user_v25";
function rememberUser(u){try{if(u?.username&&(u.avatarUrl||u.avatarData))rememberAvatar(u.username,u.avatarData||u.avatarUrl);u?localStorage.setItem(USER_CACHE_KEY,JSON.stringify({username:u.username,avatarUrl:u.avatarUrl,nameColor:u.nameColor,isFounder:u.isFounder,isVerified:u.isVerified,bio:u.bio,isPrivate:u.isPrivate,followers:u.followers,following:u.following,followerCount:u.followerCount,displayBadges:Array.isArray(u.displayBadges)?u.displayBadges:[],awardedBadges:Array.isArray(u.awardedBadges)?u.awardedBadges:[],unlockedColorways:Array.isArray(u.unlockedColorways)?u.unlockedColorways:[]})):localStorage.removeItem(USER_CACHE_KEY)}catch{}}
function cachedUser(){try{return JSON.parse(localStorage.getItem(USER_CACHE_KEY)||"null")}catch{return null}}
let sessionCheckBusy=false,sessionRetryTimer=null;
async function refreshAuthSession(){
  let refreshToken="";try{refreshToken=localStorage.getItem("creatorhub_supabase_refresh_token_v1")||""}catch{}
  if(!refreshToken)return null;
  try{
    const r=await fetch("/.netlify/functions/auth",{method:"POST",headers:{"Content-Type":"application/json","x-ch-safe":"1"},body:JSON.stringify({action:"refresh",refresh_token:refreshToken}),cache:"no-store"});
    const d=await readJSON(r);
    if(!r.ok||!d.ok||!d.access_token||!d.refresh_token||!d.user)return null;
    try{localStorage.setItem("creatorhub_supabase_access_token_v1",d.access_token);localStorage.setItem("creatorhub_supabase_refresh_token_v1",d.refresh_token)}catch{}
    saveSlotSession(activeSlot(),d.access_token,d.refresh_token);
    return d;
  }catch{return null}
}
async function checkSession(silent=false,attempt=0,restoreFirst=false){
  if(sessionCheckBusy)return;sessionCheckBusy=true;
  try{
    // On a full page reload, restore the saved Supabase session first. This refreshes
    // the rotating refresh token before the first authenticated request is made.
    if(restoreFirst){
      let savedRefresh="";try{savedRefresh=localStorage.getItem("creatorhub_supabase_refresh_token_v1")||""}catch{}
      // A cached profile is optional; the refresh token is the source of truth.
      if(savedRefresh){
        const restored=await refreshAuthSession();
        if(restored){signedIn(restored.user,true);return}
      }
    }
    // Send the saved access token to the API's "me" action. Without this
    // Authorization header, the API correctly treats every check as anonymous.
    let accessToken="";try{accessToken=localStorage.getItem("creatorhub_supabase_access_token_v1")||""}catch{}
    const meHeaders={"Content-Type":"application/json","x-ch-safe":"1"};
    if(accessToken)meHeaders.Authorization="Bearer "+accessToken;
    const r=await fetch("/.netlify/functions/auth",{method:"POST",headers:meHeaders,body:JSON.stringify({action:"me"}),cache:"no-store"});
    const d=await readJSON(r);
    if(r.ok&&d.authenticated){signedIn(d.user,silent)}
    else if(r.ok&&d.authenticated===false){
      // Access tokens expire; refresh the saved Supabase session before treating this as a real logout.
      const refreshed=await refreshAuthSession();
      if(refreshed)signedIn(refreshed.user,silent);
      else {
        // A failed refresh request is not proof that the saved session is invalid.
        // Keep the cached login while the network/backend is temporarily unavailable,
        // and retry session restoration. Only clear the login when no refresh token remains.
        let hasRefreshToken=false;
        try{hasRefreshToken=!!localStorage.getItem("creatorhub_supabase_refresh_token_v1")}catch{}
        if(!hasRefreshToken&&(currentUser||cachedUser()))signedOut();
        else if(hasRefreshToken)throw new Error("Session refresh is temporarily unavailable");
      }
    }
    else throw new Error(d.error||"busy");
  }catch(e){
    // Not a definitive answer: keep the current/cached account and try again shortly.
    clearTimeout(sessionRetryTimer);sessionRetryTimer=setTimeout(()=>checkSession(true,attempt+1),Math.min(30000,2000*2**attempt));
  }finally{sessionCheckBusy=false}
}
function signedIn(user,silent){
  const first=!currentUser;currentUser={...(currentUser||{}),...user};rememberUser(currentUser);setAccount(currentUser);
  document.body.classList.add("loggedIn");document.body.classList.remove("loggedOut");
  syncActiveAccount(currentUser);
  if(first||!notificationTimer){startNotificationWatcher();startIncomingCallWatcher()}
  if(first&&!silent){loadSuggestions();if(currentView==="feed")loadStories()}
}
function signedOut(){currentUser=null;try{localStorage.removeItem("creatorhub_supabase_access_token_v1");localStorage.removeItem("creatorhub_supabase_refresh_token_v1")}catch{}rememberUser(null);clearTimeout(notificationTimer);notificationTimer=null;clearTimeout(incomingCallTimer);incomingCallTimer=null;document.body.classList.remove("loggedIn");document.body.classList.add("loggedOut");setAccount(null);renderRail()}
let expiryCheckAt=0;
function sessionMaybeExpired(){if(Date.now()-expiryCheckAt<15000)return;expiryCheckAt=Date.now();checkSession(true)}
async function logout(){
  const slot=activeSlot();
  // Revoke the selected account's session only; other locally saved account sessions remain untouched.
  try{await fetch("/.netlify/functions/auth",{method:"POST",headers:{"Content-Type":"application/json","x-ch-safe":"1"},body:JSON.stringify({action:"logout",slot}),cache:"no-store"})}catch{}
  clearSlotSession(slot);try{localStorage.removeItem("creatorhub_supabase_access_token_v1");localStorage.removeItem("creatorhub_supabase_refresh_token_v1")}catch{}
  const rest=loadAccounts().filter(a=>a.slot!==slot);saveAccounts(rest);setActiveSlot(0);rememberUser(null);
  if(rest.length){const next=rest[0];setActiveSlot(next.slot);activateSlotSession(next.slot);rememberUser({username:next.username,avatarUrl:next.avatarUrl||""});location.reload();return}
  location.reload()
}
/* ---- Account switcher (up to 5 accounts on this browser) ----
   Each account's session lives in its own HttpOnly cookie on the server side (ch_s1…ch_s5); the page only keeps a
   small list of {slot, username, avatar} to draw the menu, so passwords/session ids are never readable by page code. */
const ACCT_KEY="ch_accounts_v1",ACCT_SLOT_KEY="ch_active_slot",MAX_ACCOUNTS=5;
let authAdding=false,switching=false;
function loadAccounts(){try{const a=JSON.parse(localStorage.getItem(ACCT_KEY)||"[]");return Array.isArray(a)?a.filter(x=>x&&x.slot>=1&&x.slot<=MAX_ACCOUNTS&&x.username).slice(0,MAX_ACCOUNTS):[]}catch{return[]}}
function saveAccounts(a){try{localStorage.setItem(ACCT_KEY,JSON.stringify(a))}catch{}}
function activeSlot(){try{return Number(localStorage.getItem(ACCT_SLOT_KEY))||0}catch{return 0}}
function setActiveSlot(n){try{n?localStorage.setItem(ACCT_SLOT_KEY,String(n)):localStorage.removeItem(ACCT_SLOT_KEY)}catch{}}
const slotAccessKey=s=>`creatorhub_supabase_access_token_slot_${s}_v1`,slotRefreshKey=s=>`creatorhub_supabase_refresh_token_slot_${s}_v1`;
function saveSlotSession(slot,access,refresh){if(!slot)return;try{if(access)localStorage.setItem(slotAccessKey(slot),access);if(refresh)localStorage.setItem(slotRefreshKey(slot),refresh)}catch{}}
function activateSlotSession(slot){try{const a=localStorage.getItem(slotAccessKey(slot))||"",r=localStorage.getItem(slotRefreshKey(slot))||"";if(a)localStorage.setItem("creatorhub_supabase_access_token_v1",a);else localStorage.removeItem("creatorhub_supabase_access_token_v1");if(r)localStorage.setItem("creatorhub_supabase_refresh_token_v1",r);else localStorage.removeItem("creatorhub_supabase_refresh_token_v1");return !!(a||r)}catch{return false}}
function clearSlotSession(slot){try{localStorage.removeItem(slotAccessKey(slot));localStorage.removeItem(slotRefreshKey(slot))}catch{}}
function nextFreeSlot(){const used=new Set(loadAccounts().map(a=>a.slot));for(let i=1;i<=MAX_ACCOUNTS;i++)if(!used.has(i))return i;return 0}
function slotForLogin(username){const ex=loadAccounts().find(a=>a.username.toLowerCase()===String(username).toLowerCase());return ex?ex.slot:nextFreeSlot()}
function rememberAccount(u,slot){if(!u||!slot)return;const list=loadAccounts().filter(a=>a.slot!==slot&&a.username.toLowerCase()!==String(u.username).toLowerCase());const av=String(u.avatarUrl||"");list.push({slot,username:u.username,avatarUrl:av.length<400&&!av.startsWith("data:")?av:""});list.sort((a,b)=>a.slot-b.slot);saveAccounts(list)}
let adoptBusy=false,adoptTries=0;
async function syncActiveAccount(user){
  if(!user||!user.username||adoptBusy)return;const s=activeSlot(),list=loadAccounts();
  if(s&&list.some(a=>a.slot===s)){rememberAccount(user,s);return}
  const slot=slotForLogin(user.username);if(!slot||adoptTries>=3)return;adoptBusy=true;adoptTries++;
  try{await api("adoptSession",{slot});setActiveSlot(slot);rememberAccount(user,slot)}catch{}finally{adoptBusy=false}}
function accountRowHTML(a,active){return `<button class="acctRow ${active?"active":""}" onclick="${active?"closeSheet()":`switchAccount(${a.slot})`}">${avatarHTML({username:a.username,avatarUrl:a.avatarUrl},"miniAvatar")}<span class="acctName">${esc(a.username)}</span>${active?`<span class="acctCheck">${icon("check")}</span>`:""}</button>`}
function accountSheetHTML(){const list=loadAccounts(),cur=currentUser?.username?.toLowerCase();const rows=list.map(a=>accountRowHTML(a,a.username.toLowerCase()===cur)).join("");const canAdd=list.length<MAX_ACCOUNTS;
  return `<div class="sheetTitle">Switch account</div><div class="acctList">${rows}</div><div class="sheetList">${canAdd?`<button onclick="addAccount()">${icon("plus")} Add account <small class="muted">(${list.length}/${MAX_ACCOUNTS})</small></button>`:`<button disabled class="muted">Account limit reached (${MAX_ACCOUNTS}/${MAX_ACCOUNTS})</button>`}<button class="danger" onclick="closeSheet();logout()">Log out of ${esc(currentUser?.username||"this account")}</button><button onclick="closeSheet()">Cancel</button></div>`}
let switcherBusy=false;
async function openAccountSwitcher(){
  if(!currentUser){openAuth("login");return}
  if(switcherBusy)return;switcherBusy=true;
  openSheet(accountSheetHTML());syncActiveAccount(currentUser);
  // Account slots and their sessions are maintained in this browser; no unimplemented server action needed.
  setTimeout(()=>{switcherBusy=false},300)
}
function addAccount(){if(nextFreeSlot()===0){toast("You can add up to "+MAX_ACCOUNTS+" accounts");return}closeSheet();authAdding=true;openAuth("login");$("authSubtitle").textContent="Log in to another account. Your current one stays logged in."}
/* Reload-loop guard: never reload more than 3 times in 15s because of account changes. */
function safeReload(){try{const n=JSON.parse(sessionStorage.getItem("ch_rl")||"[]").filter(t=>Date.now()-t<20000);if(n.length>=3){toast("Slow down a moment, then refresh the page.");switching=false;return false}n.push(Date.now());sessionStorage.setItem("ch_rl",JSON.stringify(n))}catch{}location.reload();return true}
let lastSwitchAt=0,switchAttempts=[];
async function switchAccount(slot,destination=""){
  const now=Date.now();
  /* Rate-limit rapid multi-account switching so we never thrash tokens into a forced logout. */
  switchAttempts=switchAttempts.filter(t=>now-t<12000);
  if(switching||now-lastSwitchAt<1200||switchAttempts.length>=4){toast("Slow down a second — too many account switches.");return}
  switching=true;lastSwitchAt=now;switchAttempts.push(now);
  const previousSlot=activeSlot();
  const previousAccess=(()=>{try{return localStorage.getItem("creatorhub_supabase_access_token_v1")||""}catch{return ""}})();
  const previousRefresh=(()=>{try{return localStorage.getItem("creatorhub_supabase_refresh_token_v1")||""}catch{return ""}})();
  try{
    const account=loadAccounts().find(a=>a.slot===Number(slot));
    if(!account){toast("That account is not saved on this device.");return}
    /* Keep prior session tokens intact until the new slot is confirmed. Never wipe login on a failed switch. */
    const ok=activateSlotSession(Number(slot));
    if(!ok){
      /* Restore previous active tokens so the user stays logged in. */
      try{if(previousAccess)localStorage.setItem("creatorhub_supabase_access_token_v1",previousAccess);else localStorage.removeItem("creatorhub_supabase_access_token_v1");if(previousRefresh)localStorage.setItem("creatorhub_supabase_refresh_token_v1",previousRefresh);else localStorage.removeItem("creatorhub_supabase_refresh_token_v1")}catch{}
      toast("That account session isn't available right now. Stay on the current account.");
      return;
    }
    if(previousSlot&&previousSlot!==Number(slot)){try{localStorage.setItem("ch_previous_slot",String(previousSlot))}catch{}}
    setActiveSlot(Number(slot));
    const av=account.avatarUrl||avatarDir.get(String(account.username).toLowerCase())||"";
    rememberUser({username:account.username,avatarUrl:av});
    if(av)rememberAvatar(account.username,av);
    try{localStorage.setItem("ch_after_account_switch_destination",destination||"profile")}catch{}
    if(safeReload())return;
  }catch(e){
    /* On any failure, restore previous slot tokens — never log the user out from switching. */
    try{setActiveSlot(previousSlot||0);if(previousAccess)localStorage.setItem("creatorhub_supabase_access_token_v1",previousAccess);if(previousRefresh)localStorage.setItem("creatorhub_supabase_refresh_token_v1",previousRefresh)}catch{}
    toast("Couldn't switch accounts right now. Try again.")
  }finally{switching=false}
}
// Another tab switched accounts: reload this one so it never acts as the wrong person.
window.addEventListener("storage",e=>{if(e.key===ACCT_SLOT_KEY&&e.newValue!==e.oldValue)setTimeout(safeReload,200+Math.random()*600)});

/* ---- Keyboard-aware screen (DMs, comments, live) ----
   --vvh/--vvt always match what is really visible. When the keyboard closes (after Send/Post) every panel
   snaps back to full screen, instead of staying squeezed or shifted like before. */
/* iPhone/iPad get their own keyboard timing in CSS (html.ios). */
(()=>{const ua=navigator.userAgent||"";if(/iP(hone|ad|od)/.test(ua)||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1))document.documentElement.classList.add("ios")})();
const coarse=()=>!!(window.matchMedia&&matchMedia("(pointer:coarse)").matches);
/* Keeps the newest messages in view while the DM panel animates up/down with the keyboard (re-pins every frame for a moment). */
let dmPinRaf=0,lastVVH=0;
function pinDmBottom(ms=200){const end=performance.now()+Math.min(ms,400);cancelAnimationFrame(dmPinRaf);const step=()=>{const l=$("messageList");if(!l||currentView!=="messages")return;/* only pin if already near bottom */if(l.scrollHeight-l.scrollTop-l.clientHeight<160)l.scrollTop=l.scrollHeight;if(performance.now()<end)dmPinRaf=requestAnimationFrame(step)};dmPinRaf=requestAnimationFrame(step)}
/* Keyboard handling (iPhone + Android): the panel is always exactly the *visible* area (height = visualViewport.height,
   top = visualViewport.offsetTop) and is re-measured every frame while the keyboard animates, with no CSS transition on
   it, so the composer rides on top of the keyboard instead of jumping or hiding behind it. */
let vvRaf=0,vvLoopUntil=0,vvLastH=-1,vvLastT=-1;
function trackVV(ms=1200){vvLoopUntil=Math.max(vvLoopUntil,performance.now()+ms);if(vvRaf)return;
  const step=()=>{syncVV();vvRaf=performance.now()<vvLoopUntil?requestAnimationFrame(step):0};vvRaf=requestAnimationFrame(step)}
function syncVV(){const vv=window.visualViewport,h=Math.round(vv?vv.height:innerHeight),t=Math.round(vv?vv.offsetTop:0),r=document.documentElement.style;
  if(lastVVH&&Math.abs(h-lastVVH)>20&&currentView==="messages"&&$("messageList"))pinDmBottom();lastVVH=h;
  if(h!==vvLastH){vvLastH=h;r.setProperty("--vvh",h+"px")}if(t!==vvLastT){vvLastT=t;r.setProperty("--vvt",t+"px")}
  const m=document.getElementById("postDetailModal");if(m){m.style.setProperty("--cv-h",h+"px");m.style.setProperty("--cv-top",t+"px")}}
function settleViewport(){document.body.classList.remove("kbOpen");trackVV(800);
  [0,120,350].forEach(d=>setTimeout(()=>{if(document.body.classList.contains("kbOpen"))return;syncVV();
    if(currentView==="messages"||$("liveModal")?.classList.contains("show"))window.scrollTo({top:0,left:0,behavior:"instant"})},d))}
function dismissKeyboard(){const a=document.activeElement;if(a&&a.matches&&a.matches("input,textarea"))a.blur();settleViewport()}
let bodyLockY=0,bodyLockView="";
function lockBody(){if(document.body.classList.contains("cvOpen"))return;bodyLockY=window.scrollY;bodyLockView=currentView;document.body.style.top=-bodyLockY+"px";document.body.classList.add("cvOpen")}
function unlockBody(){if(!document.body.classList.contains("cvOpen"))return;document.body.classList.remove("cvOpen");document.body.style.top="";
  window.scrollTo({top:currentView===bodyLockView?bodyLockY:0,left:0,behavior:"instant"})}
(()=>{syncVV();const vv=window.visualViewport;if(vv){vv.addEventListener("resize",()=>{syncVV();trackVV(500)});vv.addEventListener("scroll",()=>{syncVV();trackVV(500)})}
  window.addEventListener("resize",syncVV);window.addEventListener("orientationchange",()=>setTimeout(syncVV,300));
  document.addEventListener("focusin",e=>{if(coarse()&&e.target.matches&&e.target.matches("input,textarea")){document.body.classList.add("kbOpen");trackVV(1400)}});
  document.addEventListener("focusout",()=>setTimeout(()=>{const a=document.activeElement;if(!(a&&a.matches&&a.matches("input,textarea")))settleViewport()},60))})();

/* Badge names: press-and-hold shows a small label that stays until something else on the site is clicked. */
(()=>{let holdTimer=0,tip=null,held=null;const clear=()=>{clearTimeout(holdTimer);holdTimer=0;if(tip){tip.remove();tip=null}if(held){held.classList.remove("badgeNameHeld");held=null}};const start=e=>{const b=e.target?.closest?.(".chAwardBadge");if(!b)return;/* Don't clear existing tip on another badge until hold completes or outside click. */clearTimeout(holdTimer);held=b;holdTimer=setTimeout(()=>{if(!held)return;clear();held=b;const label=b.getAttribute("aria-label")||b.getAttribute("title")||b.dataset.badgeName||"Badge";tip=document.createElement("span");tip.className="chBadgeHoldTip";tip.textContent=label;tip.setAttribute("role","status");b.appendChild(tip);b.classList.add("badgeNameHeld")},480)};document.addEventListener("pointerdown",e=>{const b=e.target?.closest?.(".chAwardBadge");if(b){start(e);return}/* Click anywhere else dismisses the lingering label. */if(tip)clear()},{passive:true});document.addEventListener("pointercancel",()=>{clearTimeout(holdTimer);holdTimer=0},{passive:true});document.addEventListener("contextmenu",e=>{if(e.target?.closest?.(".chAwardBadge"))e.preventDefault()});document.addEventListener("keydown",e=>{if(e.key==="Escape")clear()});})();

/* ---- Navigation ---- */
const VIEWS=["feed","discover","reels","notifications","messages","profile","userProfile"];
function show(id,opts={}){
  if(id==="explore")id="discover";
  // Any main tab acts as a close action for transient panels; never submit/save their forms here.
  if(id!==currentView){
    if($("editProfileModal")?.classList.contains("show"))closeEditProfile();
    if($("sheetModal")?.classList.contains("show"))closeSheet();
    if($("chStaffTools")?.classList.contains("show"))$("chStaffTools").classList.remove("show");
    if($("postDetailModal")?.classList.contains("show"))closePostDetail();
  }
  // Leaving the upload composer via any tab is always allowed.
  if(id!==currentView && $("postModal")?.classList.contains("show")) closePost();
  if(["notifications","messages","profile"].includes(id)&&!currentUser&&!cachedUser()){openAuth("login");return}
  if(currentView==="reels"&&id!=="reels")pauseReels();
  currentView=id;
  if(!opts.skipPersist){try{sessionStorage.setItem("ch_last_view_v1",id)}catch{}}
  VIEWS.forEach(v=>$(v)?.classList.toggle("hidden",v!==id));
  document.querySelectorAll("[data-view]").forEach(b=>b.classList.toggle("active",b.dataset.view===id||(id==="userProfile"&&false)));
  document.body.dataset.view=id;
  if(!opts.keepScroll)scrollTo({top:0,behavior:"instant"in window?"instant":"auto"});
  clearInterval(liveNowTimer);
  if(id==="feed"){if(!$("feedList")?.children?.length||$("feedList")?.querySelector(".spinner,.skeleton"))loadFeed();if(!$("stories")?.children?.length){loadLiveNow();loadStories();loadSuggestions()}liveNowTimer=setInterval(()=>{if(currentView==="feed"&&!document.hidden&&Date.now()-lastActive<300000)loadLiveNow()},25000)}
  if(id==="discover"){if(!$("exploreGrid")?.children?.length||$("exploreGrid")?.querySelector(".spinner"))loadExplore();if(opts.focusSearch)setTimeout(()=>$("searchInput")?.focus(),50)}
  if(id==="reels"&&!$("reelsList")?.querySelector(".reel"))loadReels();
  if(id==="profile"){const sameProfile=!!(currentUser&&profileData&&String(profileData.username||"").toLowerCase()===String(currentUser.username||"").toLowerCase());if(!sameProfile)loadMyProfile();else{const card=$("profileCard");if(card&&!card.innerHTML.trim())card.innerHTML=profileHeader(profileData,true);}}
  if(id==="notifications"){
    if(currentView!=="notifications"||!$("notificationList")?.dataset.renderKey){loadNotifications();setTimeout(markNotificationsRead,400)}
  }
  if(id==="messages"){
    /* Stay put if already in a thread; only load inbox when first opening Messages. Single tap never force-reloads. */
    if(currentView==="messages"&&currentThreadUser&&$("messageThread")&&!$("messageThread").classList.contains("hidden")){
      /* no-op */
    }else if(!$("messageInbox")?.dataset.loaded)loadInbox();
  }else{clearInterval(messagePollTimer);messagePollTimer=null;clearInterval(inboxRefreshTimer);inboxRefreshTimer=null;clearInterval(typingPollTimer);typingPollTimer=null;currentThreadUser=""}
}

function setAccount(user){
  const area=$("accountArea"),tab=$("tabProfile");
  if(!user){area.innerHTML=`<button class="btnGradient full" onclick="openAuth('login')">Log in</button><button class="btnGhost full" onclick="openAuth('signup')">Sign up</button>`;if(tab)tab.innerHTML=icon("user");return}
  area.innerHTML=`<button class="sideMe" onclick="show('profile')">${avatarHTML(user,"miniAvatar")}<span>${userTag(user)}</span></button><button class="sideLogout" onclick="openAccountSwitcher()" title="Switch account">${icon("user")}<span>Switch account</span></button><button class="sideLogout" onclick="logout()" title="Log out">${icon("logout")}<span>Log out</span></button>`;
  if(tab)tab.innerHTML=avatarHTML(user,"tabAvatar");
}

/* =====================================================================
   Feed, posts, explore, reels
   ===================================================================== */
/* ---- Upload scheduler: many creators / many posts at once can never flood the server ----
   uploadQueue: at most 2 posts/stories are uploading at the same time, the rest wait in line ("Waiting in line…").
   uploadGate : at most 4 file chunks are in flight in total across ALL uploads (posts, stories and DMs). */
const uploadGate=(()=>{let active=0;const MAX=4,waiting=[];return{async run(fn){while(active>=MAX)await new Promise(r=>waiting.push(r));active++;try{return await fn()}finally{active--;waiting.shift()?.()}}}})();
const uploadQueue=(()=>{let active=0;const MAX=2,waiting=[];return{async run(fn,onWait){if(active>=MAX&&onWait)onWait();while(active>=MAX)await new Promise(r=>waiting.push(r));active++;try{return await fn()}finally{active--;waiting.shift()?.()}}}})();
async function uploadChunks(file,kind="post",extra={}){const uploadId=crypto.randomUUID(),chunkSize=2.5*1024*1024,total=Math.max(1,Math.ceil(file.size/chunkSize)),done=new Set(),report=()=>extra.onProgress&&extra.onProgress(Math.round(done.size/total*100));let next=0;
  const worker=async()=>{while(next<total){const index=next++;const fd=new FormData();fd.append("chunk",file.slice(index*chunkSize,Math.min(file.size,(index+1)*chunkSize),file.type),file.name);fd.append("uploadId",uploadId);fd.append("index",String(index));fd.append("contentType",file.type);fd.append("filename",file.name);if(kind==="story")fd.append("kind","story");
    for(let attempt=0;attempt<6;attempt++){try{const r=await uploadGate.run(()=>fetch("/.netlify/functions/posts",{method:"POST",body:fd}));if(!r.ok){const d=await readJSON(r);if(r.status<500&&r.status!==429)throw Object.assign(new Error(d.error||"Upload failed"),{fatal:true});throw new Error(d.error||"Upload failed")}done.add(index);report();break}catch(e){if(e.fatal||attempt===5)throw e;await sleep(Math.min(8000,500*2**attempt)+Math.random()*300)}}}};
  await Promise.all(Array.from({length:Math.min(4,total)},worker));return uploadId}

/* ---- Feed: loads in small pages and keeps loading as you scroll (never hundreds of posts/videos at once) ---- */
let feedLoading=false,feedCursor="",feedMoreLoading=false,feedLoadedAt=0,feedSentinelObserver=null;
const FEED_PAGE=8;
/* Randomize creators, not just individual posts: avoid adjacent posts/reels from the same account
   whenever another creator is available in the loaded batch. */
function diversifyCreators(items, previousCreator=""){
  const pool=[...(items||[])],out=[];let prev=String(previousCreator||"").toLowerCase();
  while(pool.length){let choices=[];for(let i=0;i<pool.length;i++)if(String(pool[i]?.username||pool[i]?.host||"").toLowerCase()!==prev)choices.push(i);
    if(!choices.length){choices=pool.map((_,i)=>i)}
    const pick=choices[Math.floor(Math.random()*choices.length)];const [item]=pool.splice(pick,1);out.push(item);prev=String(item?.username||item?.host||"").toLowerCase();
  }return out;
}
async function loadFeed(force=false){if(feedLoading)return;if(!force&&feedPosts.length&&Date.now()-feedLoadedAt<20000)return;feedLoading=true;const list=$("feedList"),empty=$("feedEmpty");if(!feedPosts.length)list.innerHTML=skeletonPosts();
  try{const d=await getJSON(`/.netlify/functions/posts?limit=${FEED_PAGE}&following=1`);feedPosts=diversifyCreators(d.posts||[]);feedCursor=d.nextCursor||"";feedLoadedAt=Date.now();list.__h=null;renderPosts(feedPosts,list);empty.style.display=feedPosts.length?"none":"block";setupFeedSentinel()}
  catch(e){if(!feedPosts.length){list.innerHTML=`<div class="empty"><h3>Couldn't load posts</h3><p class="muted">${esc(e.message)}</p><button class="btnGradient" onclick="loadFeed(true)">Try again</button></div>`;empty.style.display="none"}else toast(e.message)}finally{feedLoading=false}}
function setupFeedSentinel(){const s=$("feedSentinel");if(!s)return;s.innerHTML=feedCursor?'<div class="spinner"></div>':"";
  if(!("IntersectionObserver"in window))return;
  if(!feedSentinelObserver){feedSentinelObserver=new IntersectionObserver(es=>{if(es.some(e=>e.isIntersecting))loadMoreFeed()},{rootMargin:"900px 0px"})}
  feedSentinelObserver.unobserve(s);feedSentinelObserver.observe(s)}
async function loadMoreFeed(){if(feedMoreLoading||feedLoading||!feedCursor||currentView!=="feed")return;feedMoreLoading=true;let failed=false;
  try{const d=await getJSON(`/.netlify/functions/posts?limit=${FEED_PAGE}&cursor=${encodeURIComponent(feedCursor)}&following=1`);const have=new Set(feedPosts.map(p=>p.id)),fresh=(d.posts||[]).filter(p=>!have.has(p.id));
    feedCursor=d.nextCursor||"";const lastCreator=feedPosts.length?feedPosts[feedPosts.length-1].username:"";const ordered=diversifyCreators(fresh,lastCreator);feedPosts=feedPosts.concat(ordered);rememberPosts(ordered);const list=$("feedList");list.insertAdjacentHTML("beforeend",ordered.map(postHTML).join(""));list.__h=null;observeFeedVideos(list)}
  catch(e){failed=true}finally{feedMoreLoading=false;const s=$("feedSentinel");if(s&&!feedCursor)s.innerHTML="";else if(feedCursor)setTimeout(setupFeedSentinel,failed?3000:150)}}
function skeletonPosts(){return Array.from({length:2},()=>`<article class="post skeleton"><div class="postHead"><div class="avatar shimmer"></div><div class="skLine shimmer"></div></div><div class="skMedia shimmer"></div></article>`).join("")}
const postIndex=new Map();
function rememberPosts(posts){for(const p of posts||[])if(p&&p.id!=null)postIndex.set(String(p.id),p)}
function likedLine(p){const n=p.likes||0;if(!n)return `<span class="likeLine muted">Be the first to like this</span>`;const who=(p.likedPreview||[])[0];if(who&&n>1)return `<span class="likeLine">Liked by <button class="inlineUser" onclick="viewUser('${esc(who)}')">${userTag(who)}</button> and <b>${compact(n-1)} other${n-1===1?"":"s"}</b></span>`;return `<span class="likeLine"><b>${compact(n)} like${n===1?"":"s"}</b></span>`}
/* ---- video views ---- */
const viewHash=s=>[...String(s)].reduce((h,c)=>(h*31+c.charCodeAt(0))>>>0,0);
function viewCount(p){if(!p)return 0;const likes=window.vbLikes?window.vbLikes(p):0;return (Number(p.views)||0)+(likes?Math.round(likes*(3+(viewHash(p.id)%40)/10)):0)}
function viewText(p){const n=viewCount(p);return `${compact(n)} view${n===1?"":"s"}`}
const viewedPosts=new Set();
document.addEventListener("playing",e=>{const v=e.target;if(!v||v.tagName!=="VIDEO"||v.classList.contains("explorePreview"))return;
  const id=v.closest("[data-id]")?.dataset.id;if(!id||!currentUser||viewedPosts.has(id))return;
  setTimeout(()=>{if(v.paused||!v.isConnected||viewedPosts.has(id))return;viewedPosts.add(id);const p=postIndex.get(id);
    postsApi({action:"viewPost",postId:id}).then(()=>{if(p)p.views=(Number(p.views)||0)+1}).catch(()=>viewedPosts.delete(id))},1500)},true);
setInterval(()=>{if(document.hidden)return;document.querySelectorAll("[data-views]").forEach(el=>{const p=postIndex.get(el.dataset.views);if(!p)return;const t=el.dataset.short?compact(viewCount(p)):viewText(p);if(el.textContent!==t)el.textContent=t})},1000);
function postHTML(p){
  const media=p.type==="video"?`<video class="postMedia video" data-src="${esc(window.creatorHubApiUrl(p.mediaUrl))}#t=0.001" playsinline preload="none" loop onclick="toggleFeedVideo(this)"></video><button class="muteBtn" onclick="toggleMute()" aria-label="Sound">${soundIcon()}</button>`:`<img class="postMedia" src="${esc(window.creatorHubApiUrl(p.mediaUrl))}" alt="Post by ${esc(p.username)}" loading="lazy" decoding="async">`;
  const comments=p.comments||[],cc=p.commentCount||comments.length;
  return `<article class="post" id="post-${esc(p.id)}" data-id="${esc(p.id)}">
  <div class="postHead"><button class="userLink" onclick="viewUser('${esc(p.username)}')"><span class="ringSmall">${avatarHTML({username:p.username,avatarUrl:p.avatarUrl})}</span><div class="postUser">${userTag(p)}<small>${p.isLiveReplay?'<span class="replayTag">LIVE REPLAY</span> · ':""}${timeAgo(p.createdAt)}</small></div></button><button class="iconBtn" onclick="postMenu('${esc(p.id)}','${esc(p.username)}')" aria-label="More">${icon("more")}</button></div>
  <div class="mediaWrap" ondblclick="doubleTapLike('${esc(p.id)}',this)">${media}<span class="bigHeart">${iconFill("heart")}</span></div>
  <div class="postBody">
   <div class="actions"><button class="iconBtn likeBtn ${p.liked?"liked":""}" aria-label="Like" onclick="likePost('${esc(p.id)}',this)">${p.liked?iconFill("heart"):icon("heart")}</button><button class="iconBtn" aria-label="Comment" onclick="openPostDetail('${esc(p.id)}')">${icon("comment")}</button><button class="iconBtn" aria-label="Share" onclick="sharePost('${esc(p.id)}')">${icon("send")}</button><span class="spacer"></span><button class="iconBtn" aria-label="Save to device" title="Save to device" onclick="downloadMedia('${esc(window.creatorHubApiUrl(p.mediaUrl))}','creatorhub-${esc(p.id)}')">${icon("download")}</button><button class="iconBtn saveBtn ${p.isSaved?"isSaved":""}" aria-label="Save" onclick="saveItem('${esc(p.id)}','post',this)">${p.isSaved?iconFill("bookmark"):icon("bookmark")}</button></div>
   <div class="likeRow">${likedLine(p)}</div>
   ${p.type==="video"?`<div class="viewLine" data-views="${esc(p.id)}">${viewText(p)}</div>`:""}
   ${p.caption?`<p class="caption"><button class="inlineUser" onclick="viewUser('${esc(p.username)}')">${userTag(p)}</button> ${richText(p.caption)}</p>`:""}
   <button class="viewComments ${cc>2?"":"hidden"}" onclick="openPostDetail('${esc(p.id)}')">View all ${compact(cc)} comments</button>
   <div class="commentsPreview">${comments.slice(-2).map(c=>`<div><button class="inlineUser" onclick="viewUser('${esc(c.username)}')">${userTag(c.username)}</button> ${richText(c.text)}</div>`).join("")}</div>
   <button class="commentOpen" onclick="openPostDetail('${esc(p.id)}',{focus:true})">Add a comment…</button>
  </div></article>`}
/** Only touch the page when something actually changed — no flicker on refresh. */
/* The animation-delay baked into animated names changes every millisecond, so it must not count as a "change": otherwise every
   20s refresh (Live now, etc.) rebuilt the DOM and restarted every name animation = the flicker. */
const NAME_DELAY_RE=/animation-delay:-[\d.]+s/g;
function setHTML(el,html){if(!el)return false;const sig=html.replace(NAME_DELAY_RE,"");if(el.__h===sig&&el.childElementCount)return false;el.__h=sig;releaseVideos(el);el.innerHTML=html;return true}
function renderPosts(posts,target){rememberPosts(posts);if(setHTML(target,posts.map(postHTML).join("")))observeFeedVideos(target)}
/* ---- Lazy videos: only videos near the screen hold a connection/decoder. Far-away ones are released. ----
   (Before: every video in the feed requested its file at once, which overloaded the server after ~5 videos.) */
let lazyVideoObserver=null,feedVideoObserver=null;
/* Hard cap on how many videos may hold a network connection + hardware decoder at once. Phones only have a few decoders;
   going past them (after a few videos / lots of re-watching) is what froze or crashed the page. */
const MAX_LOADED_VIDEOS=5;
function setVideoSrc(v){if(v.dataset.src&&!v.getAttribute("src")){
  if(!v.__ar&&v.classList.contains("postMedia")){v.__ar=1;v.addEventListener("loadedmetadata",()=>{if(v.videoWidth&&v.videoHeight)v.style.aspectRatio=String(Math.max(.8,v.videoWidth/v.videoHeight))})} // remembered, so unloading a video never makes the page jump
  try{v.crossOrigin="anonymous"}catch(_){}v.setAttribute("src",v.dataset.src);v.preload="metadata";enforceVideoCap(v)}}
function dropVideoSrc(v){if(v.classList.contains("explorePreview")){if(v.readyState>=2&&!v.poster){try{const c=document.createElement("canvas");c.width=v.videoWidth||320;c.height=v.videoHeight||180;c.getContext("2d").drawImage(v,0,0,c.width,c.height);v.poster=c.toDataURL("image/jpeg",.72)}catch{}}}if(v.dataset.src&&v.getAttribute("src")){try{v.pause()}catch{}v.removeAttribute("src");try{v.load()}catch{}forcedMuted.delete(v)}}
/* Frees the decoder + connection of every video inside a container that is about to be thrown away (innerHTML swap, removed card, closed modal). */
function releaseVideos(root){if(!root||!root.querySelectorAll)return;root.querySelectorAll("video").forEach(v=>{if(v.srcObject)return;try{v.pause()}catch{}if(v.getAttribute("src")){v.removeAttribute("src");try{v.load()}catch{}}forcedMuted.delete(v)})}
function enforceVideoCap(keep){const loaded=[...document.querySelectorAll("video[data-src][src]")];if(loaded.length<=MAX_LOADED_VIDEOS)return;const mid=innerHeight/2;
  const score=v=>{if(!v.getClientRects().length)return Infinity;const r=v.getBoundingClientRect();return Math.abs((r.top+r.bottom)/2-mid)};
  loaded.filter(v=>v!==keep&&(v.paused||v.ended)).sort((a,b)=>score(b)-score(a)).slice(0,loaded.length-MAX_LOADED_VIDEOS).forEach(dropVideoSrc)}
function observeLazyVideos(root=document){
 // Build a poster from a real decoded frame, retrying multiple seek points on iOS/Safari.
 // Locally display the poster for any video that can be decoded; persist it only for its owner.
 root.querySelectorAll(".videoTile").forEach(tile=>{
  const img=tile.querySelector(".videoTilePoster"),v=tile.querySelector("video.explorePreview");
  if(!v||v.__posterHandlers)return;v.__posterHandlers=1;
  const postId=String(tile.dataset.id||v.dataset.postId||"");v.dataset.postId=postId;
  let captureBusy=false, captureSucceeded=false, seekIndex=0, retryTimer=null, tries=0, saveBusy=false;
  const reveal=()=>{if(v.videoWidth&&v.videoHeight){tile.classList.add("previewReady");tile.classList.remove("thumbnailUnavailable");}};
  const persist=async data=>{
   // The API correctly limits permanent thumbnail writes to the post's owner.
   if(saveBusy||tile.dataset.thumbnailSaved||!postId||!currentUser?.username)return;
   saveBusy=true;
   try{const result=await postsApi({action:"savethumbnail",postId,thumbnailDataUrl:data});
    if(result?.ok!==false){tile.dataset.thumbnailSaved="1";const post=postIndex.get(postId);if(post&&result.thumbnailUrl){post.thumbnailUrl=result.thumbnailUrl;post.thumbnail_url=result.thumbnailUrl;}}
   }catch(_){}finally{saveBusy=false;}
  };
  const capture=()=>{
   reveal();if(captureBusy||captureSucceeded||!v.videoWidth||!v.videoHeight||v.readyState<2)return false;
   captureBusy=true;
   try{
    const c=document.createElement("canvas"),w=Math.min(v.videoWidth,720),h=Math.max(1,Math.round(w*v.videoHeight/v.videoWidth));c.width=w;c.height=h;
    const ctx=c.getContext("2d");if(!ctx)throw Error("canvas unavailable");ctx.drawImage(v,0,0,w,h);
    const data=c.toDataURL("image/jpeg",.84);if(!data||data.length<100)throw Error("empty frame");
    if(img){img.src=data;img.classList.add("hasPoster");}v.poster=data;tile.classList.add("previewReady");tile.classList.remove("thumbnailUnavailable");captureSucceeded=true;
    persist(data);return true;
   }catch(_){return false;}finally{captureBusy=false;}
  };
  const seekAndCapture=()=>{
   if(captureSucceeded||!Number.isFinite(v.duration)||v.duration<=0||v.readyState<1)return;
   const points=[.04,.12,.25,.42,.62,.82];
   if(seekIndex>=points.length){
    // One last frame attempt while briefly playing handles clips that don't seek cleanly.
    if(tries<2){tries++;try{const play=v.play();if(play?.then)play.then(()=>{setTimeout(()=>{capture();v.pause();if(!captureSucceeded)seekAndCapture();},450)}).catch(()=>{});}catch(_){}}
    return;
   }
   const target=Math.min(Math.max(.02,v.duration*points[seekIndex++]),Math.max(.02,v.duration-.03));
   if(Math.abs((v.currentTime||0)-target)<.025){if(!capture())setTimeout(seekAndCapture,120);return;}
   const onSeek=()=>{if(!capture())setTimeout(seekAndCapture,120);};v.addEventListener("seeked",onSeek,{once:true});
   try{v.currentTime=target;setTimeout(()=>{v.removeEventListener("seeked",onSeek);if(!captureSucceeded)seekAndCapture();},1400);}catch(_){v.removeEventListener("seeked",onSeek);setTimeout(seekAndCapture,180);}
  };
  v.addEventListener("loadedmetadata",()=>{seekIndex=0;seekAndCapture();});
  v.addEventListener("loadeddata",()=>{reveal();if(!capture())seekAndCapture();});
  v.addEventListener("canplay",()=>{reveal();if(!capture())seekAndCapture();});
  v.addEventListener("seeked",()=>{if(!capture())seekAndCapture();});
  v.addEventListener("playing",()=>{reveal();if(!capture())retryTimer=setTimeout(()=>{if(!captureSucceeded)seekAndCapture();},350);});
  v.addEventListener("error",()=>{tile.classList.add("thumbnailUnavailable");});
  if(img&&img.dataset.poster){img.addEventListener("load",()=>{img.classList.add("hasPoster");tile.classList.add("previewReady");captureSucceeded=true;},{once:true});img.addEventListener("error",()=>{img.classList.remove("hasPoster");img.removeAttribute("src");},{once:true});}
 });
 const vids=root.querySelectorAll("video.explorePreview[data-src]");
 if(!("IntersectionObserver"in window)){vids.forEach(v=>{setVideoSrc(v);v.muted=true;v.playsInline=true;v.play().then(()=>setTimeout(()=>{v.pause();},550)).catch(()=>{});});return;}
 lazyVideoObserver=lazyVideoObserver||new IntersectionObserver(entries=>entries.forEach(e=>{
  const v=e.target,t=v.closest(".videoTile"),img=t?.querySelector(".videoTilePoster");
  if(e.isIntersecting){
   setVideoSrc(v);v.muted=true;v.playsInline=true;v.preload="auto";
   const begin=()=>{if(v.__previewStarted)return;v.__previewStarted=true;let play;try{play=v.play()}catch(_){return;}
    if(play&&play.then)play.then(()=>setTimeout(()=>{if(!img?.classList.contains("hasPoster")){try{v.currentTime=Math.min(.35,Math.max(.03,(v.duration||1)*.04));}catch(_){}}setTimeout(()=>{v.pause();},450)},450)).catch(()=>{});
   };
   if(v.readyState>=2)begin();else v.addEventListener("loadeddata",begin,{once:true});
  }else{
   try{v.pause()}catch(_){}
   // Keep a source attached if no poster could be made, so the decoded preview isn't discarded by Safari.
   if(v.poster||img?.classList.contains("hasPoster"))dropVideoSrc(v);
  }
 }),{rootMargin:"300% 0px",threshold:[0,.01]});
 vids.forEach(v=>{if(!v.__lazy){v.__lazy=1;lazyVideoObserver.observe(v);}});
}
function observeFeedVideos(root){observeLazyVideos(root);if(!("IntersectionObserver"in window))return;feedVideoObserver=feedVideoObserver||new IntersectionObserver(entries=>{for(const e of entries){const v=e.target;if(e.isIntersecting&&e.intersectionRatio>.5&&!$("postDetailModal").classList.contains("show")&&!storyOpen()&&!document.hidden){setVideoSrc(v);playMedia(v)}else v.pause()}},{threshold:[0,.5,1]});root.querySelectorAll("video.postMedia[data-src]").forEach(v=>{if(!v.__play){v.__play=1;feedVideoObserver.observe(v)}})}
function toggleFeedVideo(v){setVideoSrc(v);if(v.paused)playMedia(v);else v.pause()}
/* A failed/aborted video request (server hiccup, flaky network) used to leave a black video forever. Retry it a few times, then give up quietly. */
document.addEventListener("error",e=>{const v=e.target;if(!(v instanceof HTMLVideoElement)||!v.dataset.src||!v.getAttribute("src"))return;const n=v.__retries||0;if(n>=3)return;v.__retries=n+1;dropVideoSrc(v);
  setTimeout(()=>{if(!v.isConnected)return;setVideoSrc(v);const r=v.getBoundingClientRect();if(r.height&&r.bottom>0&&r.top<innerHeight&&!document.hidden&&!storyOpen()&&!$("postDetailModal").classList.contains("show"))playMedia(v)},1200*(n+1))},true);
document.addEventListener("playing",e=>{if(e.target&&e.target.__retries)e.target.__retries=0},true);
/* ---- One global sound switch: videos start WITH sound; mute once = every video muted, unmute once = every video unmuted.
   The choice lasts for this visit only (a fresh load always starts with sound on). If the browser blocks sound before the first tap
   (autoplay policy) the video plays silently, the icon HONESTLY shows muted, and the next tap anywhere (or on the icon) turns sound on. ---- */
let soundMuted=false,userGestured=false;
try{localStorage.removeItem("ch_muted")}catch{}
const forcedMuted=new Set(); // videos the browser made us mute although the user wants sound
const SOUND_VIDEOS="video.postMedia:not(.localPreview),video.cvVideo,.reel video";
const effMuted=()=>soundMuted||[...forcedMuted].some(v=>v.isConnected&&!v.paused&&v.muted);
const soundIcon=()=>icon(effMuted()?"mute":"volume");
function refreshSoundUI(){const m=effMuted();document.querySelectorAll(".muteBtn,.reelMute").forEach(b=>{if(b.__m!==m){b.__m=m;b.innerHTML=icon(m?"mute":"volume")}})}
function playMedia(v){if(!v.getAttribute("src")&&v.dataset.src)setVideoSrc(v);v.volume=1;v.muted=soundMuted;forcedMuted.delete(v);const p=v.play();
  if(p&&p.catch)p.catch(err=>{if(err&&(err.name==="AbortError"||err.name==="NotSupportedError"))return;if(!v.muted){v.muted=true;forcedMuted.add(v);refreshSoundUI();const q=v.play();if(q&&q.catch)q.catch(()=>{})}})}
function applySound(){document.querySelectorAll(SOUND_VIDEOS).forEach(v=>{v.volume=1;v.muted=soundMuted});forcedMuted.clear();refreshSoundUI()}
function setSoundMuted(m){soundMuted=!!m;applySound()}
function toggleMute(){if(!soundMuted&&[...forcedMuted].some(v=>v.isConnected&&v.muted)){applySound();return} // icon showed "muted" only because the browser blocked sound: this tap just turns sound on
  setSoundMuted(!soundMuted)}
["pointerdown","keydown","touchend"].forEach(ev=>addEventListener(ev,e=>{userGestured=true;if(soundMuted||!forcedMuted.size)return;if(e.target&&e.target.closest&&e.target.closest(".muteBtn,.reelMute"))return;forcedMuted.forEach(v=>{if(v.isConnected)v.muted=false});forcedMuted.clear();refreshSoundUI()},{passive:true,capture:true}));
/* Self-heal: whatever happens to a video (reloaded, recycled, browser quirk) its real muted flag always follows the global switch, so the icon can never lie. */
document.addEventListener("loadstart",e=>{const v=e.target;if(v instanceof HTMLVideoElement&&v.matches(SOUND_VIDEOS)&&!forcedMuted.has(v)){v.muted=soundMuted;v.volume=1}},true);
document.addEventListener("playing",e=>{const v=e.target;if(userGestured&&v instanceof HTMLVideoElement&&v.matches(SOUND_VIDEOS)&&!forcedMuted.has(v)&&(v.muted!==soundMuted||v.volume===0)){v.volume=1;v.muted=soundMuted}},true);
document.addEventListener("volumechange",e=>{if(e.target instanceof HTMLVideoElement)refreshSoundUI()},true);
/* Leaving the tab/app pauses playing videos (no decoding in the background) and resumes them on return. */
let hiddenPlaying=[];
document.addEventListener("visibilitychange",()=>{if(document.hidden){hiddenPlaying=[...document.querySelectorAll(SOUND_VIDEOS)].filter(v=>!v.paused&&!v.srcObject);hiddenPlaying.forEach(v=>{try{v.pause()}catch{}})}else{const list=hiddenPlaying;hiddenPlaying=[];if(storyOpen())return;list.forEach(v=>{if(v.isConnected&&v.getClientRects().length)playMedia(v)})}});
function doubleTapLike(id,wrap){const heart=wrap.querySelector(".bigHeart");heart.classList.remove("pop");void heart.offsetWidth;heart.classList.add("pop");const btn=document.querySelector(`#post-${CSS.escape(id)} .likeBtn`)||document.querySelector(`#detail-like`);const p=postIndex.get(id);if(p&&!p.liked)likePost(id,btn)}
async function postMenu(id,username){
  const own=currentUser&&currentUser.username===username;
  openSheet(`<div class="sheetList">${own?`<button class="danger" onclick="closeSheet();deletePost('${esc(id)}')">Delete post</button>`:""}<button onclick="closeSheet();openPostDetail('${esc(id)}')">Go to post</button><button onclick="closeSheet();viewUser('${esc(username)}')">About this account</button><button onclick="closeSheet();sharePost('${esc(id)}')">Copy link</button><button onclick="closeSheet()">Cancel</button></div>`)}
async function deletePost(id){if(!confirm("Delete this post?"))return;try{await postsApi({action:"deletePost",postId:id});feedPosts=feedPosts.filter(p=>p.id!==id);document.querySelectorAll(`[data-id="${CSS.escape(id)}"]`).forEach(el=>el.remove());closePostDetail();toast("Post deleted");if(currentView==="profile")loadMyProfile()}catch(e){toast(e.message)}}
const likeBusy=new Set();
async function likePost(id,button){if(!currentUser){openAuth("login");return}if(likeBusy.has(id))return;likeBusy.add(id);const p=postIndex.get(id)||{};const was=!!p.liked;applyLike(id,!was,(p.likes||0)+(was?-1:1));
  try{const d=await postsApi({action:"like",postId:id});applyLike(id,d.liked,d.likes)}catch(e){applyLike(id,was,p.likes+(was?1:-1));toast(e.message)}finally{likeBusy.delete(id)}}
function applyLike(id,liked,likes){const p=postIndex.get(id);if(p){p.liked=liked;p.likes=Math.max(0,likes);if(liked&&currentUser&&!(p.likedPreview||[]).includes(currentUser.username))p.likedPreview=[currentUser.username,...(p.likedPreview||[])].slice(0,2)}
  document.querySelectorAll(`[data-id="${CSS.escape(id)}"]`).forEach(root=>{const b=root.querySelector(".likeBtn");if(b){b.classList.toggle("liked",liked);b.innerHTML=liked?iconFill("heart"):icon("heart");if(liked){b.classList.remove("bump");void b.offsetWidth;b.classList.add("bump")}}const row=root.querySelector(".likeRow");if(row&&p)row.innerHTML=likedLine(p);const mini=root.querySelector(".likeRowMini");if(mini&&p)mini.textContent=compact(p.likes||0)})}
async function sharePost(id){const url=location.origin+location.pathname+"#post-"+id;try{if(navigator.share&&/Mobi|Android|iPhone/i.test(navigator.userAgent)){await navigator.share({title:"CreatorHub",url});return}await navigator.clipboard.writeText(url);toast("Link copied")}catch(e){if(e?.name!=="AbortError")toast("Link: "+url)}}
async function saveItem(itemId,kind,button){if(!currentUser){openAuth("login");return}if(button)button.disabled=true;try{const d=await postsApi({action:"saveItem",itemId,kind});const p=postIndex.get(itemId);if(p&&kind==="post")p.isSaved=d.saved;document.querySelectorAll(`[data-id="${CSS.escape(itemId)}"] .saveBtn`).forEach(b=>{b.classList.toggle("isSaved",d.saved);b.innerHTML=d.saved?iconFill("bookmark"):icon("bookmark")});for(const g of (window.storyGroups||[]))for(const st of (g.items||[]))if(st.id===itemId&&kind==="story")st.isSaved=d.saved;toast(d.saved?"Saved to your collection":"Removed from saved")}catch(e){toast(e.message)}finally{if(button)button.disabled=false}}
function saveViaLink(href,name){const a=document.createElement("a");a.href=href;a.download=name||"creatorhub-media";a.rel="noopener";document.body.appendChild(a);a.click();a.remove()}
async function downloadMedia(url,filename="creatorhub-media"){
  if(!url){toast("Media unavailable");return}
  const direct=url+(url.includes("?")?"&":"?")+"download=1";
  const isIOS=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1);
  if(!isIOS||!navigator.share){saveViaLink(direct,filename);toast("Saving to your device…");return}
  toast("Preparing…");
  try{const response=await fetch(url,{credentials:"same-origin"});if(!response.ok)throw new Error("fetch failed");const blob=await response.blob(),ext=blob.type.includes("video")?"mp4":blob.type.includes("png")?"png":blob.type.includes("webp")?"webp":blob.type.includes("gif")?"gif":"jpg";const file=new File([blob],`${filename}.${ext}`,{type:blob.type||"application/octet-stream"});if(navigator.canShare?.({files:[file]})){await navigator.share({files:[file]});return}saveViaLink(URL.createObjectURL(blob),file.name)}
  catch(e){if(e&&e.name==="AbortError")return;saveViaLink(direct,filename);toast("Saved — check your Files/Downloads")}
}

/* ---- Post detail (Instagram-style modal with all comments) ---- */
/* ---- Comments view (Instagram-style): the photo/video shrinks to the top while the comment sheet rises ----
   One component for the home feed, Reels and profile/explore grids. Mobile: media on top + sheet below (the media
   shrinks further while you type so the keyboard never covers the box). Desktop: media left, comments right. */
const cv={id:null,resume:null,closeT:0,vv:null,pendingBy:new Map(),loading:false,replyTo:null};
const cvPending=id=>{let a=cv.pendingBy.get(id);if(!a){a=[];cv.pendingBy.set(id,a)}return a};
const plural=(n,w)=>`${compact(n)} ${w}${n===1?"":"s"}`;
function cmLikeInner(c){return `${c.liked?iconFill("heart"):icon("heart")}<span>${(c.likes||0)>0?compact(c.likes):""}</span>`}
function commentHTML(c,state="",isReply=false){const foot=state==="failed"?`<button class="retryComment" onclick="retryComment('${esc(c.id)}')">Couldn't send · Tap to retry</button>`:state==="sending"?"Sending…":"";
  const mention=c.replyToUser?`<span class="cmMention">@${esc(c.replyToUser)}</span> `:"";
  const actions=state?"":`<span class="cmActions"><button type="button" class="cmReplyBtn" onclick="startCommentReply('${esc(c.id)}','${esc(c.username)}')">Reply</button></span>`;
  const like=state?"":`<button type="button" class="cmLike ${c.liked?"on":""}" onclick="likeComment('${esc(c.id)}')" aria-label="Like comment">${cmLikeInner(c)}</button>`;
  return `<div class="detailComment ${isReply?"cmReplyRow":""} ${state}" data-cid="${esc(c.id||"")}">${avatarHTML(c.username,isReply?"commentAvatar cmSmallAvatar":"commentAvatar")}<div class="cmBody"><div class="cmMeta"><button class="inlineUser" onclick="closePostDetail();viewUser('${esc(c.username)}')">${userTag(c.username)}</button><small>${state?"":timeAgo(c.createdAt)}</small></div><span class="cmText">${mention}${richText(c.text)}</span>${actions}${foot?`<span class="cmFoot">${foot}</span>`:""}</div>${like}</div>`}
const cmOpen=new Set();
function cmThreadLabel(n,open){return open?"Hide replies":`View ${n} ${n===1?"reply":"replies"}`}
function toggleCmThread(root){const el=document.querySelector(`.cmThread[data-root="${CSS.escape(root)}"]`);if(!el)return;const open=!el.classList.contains("open");el.classList.toggle("open",open);open?cmOpen.add(root):cmOpen.delete(root);const l=el.querySelector(".cmThreadLabel");if(l)l.textContent=cmThreadLabel(Number(el.dataset.count)||0,open)}
function startCommentReply(id,username){
  if(!currentUser){openAuth("login");return}
  cv.replyTo={id,username};const bar=$("cvReplyBar"),t=$("cvReplyText");
  if(t)t.innerHTML=`Replying to <b>@${esc(username)}</b>`;if(bar)bar.classList.remove("hidden");$("detailInput")?.focus()}
function cancelCommentReply(){cv.replyTo=null;$("cvReplyBar")?.classList.add("hidden")}
function updateCommentLikeUI(cid,c){const b=document.querySelector(`.detailComment[data-cid="${CSS.escape(cid)}"] .cmLike`);if(!b)return;b.classList.toggle("on",!!c.liked);b.innerHTML=cmLikeInner(c)}
async function likeComment(cid){
  if(!currentUser){openAuth("login");return}
  const pid=cv.id,p=postIndex.get(pid);if(!p)return;const c=(p.comments||[]).find(x=>x.id===cid);if(!c||c._busy)return;
  const was=!!c.liked,n=c.likes||0;c.liked=!was;c.likes=Math.max(0,n+(was?-1:1));c._busy=true;updateCommentLikeUI(cid,c);
  try{const d=await postsApi({action:"likeComment",postId:pid,commentId:cid});c.liked=!!d.liked;c.likes=Number(d.likes)||0}
  catch(e){c.liked=was;c.likes=n;toast(e.message||"Couldn't like comment")}
  finally{c._busy=false;if(cv.id===pid)updateCommentLikeUI(cid,c)}}
function commentSource(id){const q=CSS.escape(id);return document.querySelector(`.reel[data-id="${q}"] video`)||document.querySelector(`#post-${q} video.postMedia`)}
function renderCommentList(stick){const list=$("detailComments"),p=postIndex.get(cv.id);if(!list||!p)return;
  const known=new Set((p.comments||[]).map(c=>c.id)),pend=cvPending(cv.id).filter(c=>!known.has(c.id));
  const nearEnd=list.scrollHeight-list.scrollTop-list.clientHeight<90;
  const caption=p.caption?`<div class="detailComment">${avatarHTML({username:p.username,avatarUrl:p.avatarUrl},"commentAvatar")}<div class="cmBody"><div class="cmMeta"><button class="inlineUser" onclick="closePostDetail();viewUser('${esc(p.username)}')">${userTag(p)}</button><small>${timeAgo(p.createdAt)}</small></div><span class="cmText">${richText(p.caption)}</span></div></div>`:"";
  const items=[...(p.comments||[]).map(c=>({c,state:""})),...pend.map(c=>({c,state:c.state}))],ids=new Set(items.map(x=>x.c.id)),replies=new Map();
  for(const it of items){const root=it.c.parentId;if(root&&ids.has(root)){if(!replies.has(root))replies.set(root,[]);replies.get(root).push(it)}}
  const rows=items.filter(it=>!(it.c.parentId&&ids.has(it.c.parentId))).map(it=>{const rs=replies.get(it.c.id)||[],open=cmOpen.has(it.c.id)||rs.some(r=>r.state);
    return `<div class="cmThread ${open?"open":""}" data-root="${esc(it.c.id)}" data-count="${rs.length}">${commentHTML(it.c,it.state)}${rs.length?`<button type="button" class="cmThreadToggle" onclick="toggleCmThread('${esc(it.c.id)}')"><span class="cmLine"></span><span class="cmThreadLabel">${cmThreadLabel(rs.length,open)}</span>${icon("chevron")}</button><div class="cmReplies">${rs.map(r=>commentHTML(r.c,r.state,true)).join("")}</div>`:""}</div>`}).join("");
  const spin=cv.loading?'<div class="cvLoading"><div class="spinner sm"></div></div>':"",empty=!rows&&!cv.loading?'<div class="cvEmpty"><b>No comments yet</b><span>Start the conversation.</span></div>':"";
  list.innerHTML=spin+rows+empty;
  if(stick||nearEnd)list.scrollTop=list.scrollHeight;
  const n=Math.max(p.commentCount||0,(p.comments||[]).length)+pend.length,t=$("cvTitle");if(t)t.textContent=n?plural(n,"comment"):"Comments"}
/** Keeps the feed card, reel counter and the preview lines in step with the real comment list. */
function syncCommentCounts(id){const p=postIndex.get(id);if(!p)return;const n=Math.max(p.commentCount||0,(p.comments||[]).length),q=CSS.escape(id);
  document.querySelectorAll(`[data-id="${q}"]`).forEach(root=>{const v=root.querySelector(".viewComments");if(v){v.textContent=`View all ${compact(n)} comments`;v.classList.toggle("hidden",n<=2)}
    const box=root.querySelector(".commentsPreview");if(box)box.innerHTML=(p.comments||[]).slice(-2).map(c=>`<div><button class="inlineUser" onclick="viewUser('${esc(c.username)}')">${userTag(c.username)}</button> ${richText(c.text)}</div>`).join("");
    const rc=root.querySelector("[data-cc]");if(rc)rc.textContent=compact(n)})}
function updatePostBtn(){const i=$("detailInput"),b=$("detailPost");if(i&&b)b.disabled=!i.value.trim()}
function syncViewport(){syncVV()}
const CV_EMOJI=["❤️","🙌","🔥","👏","😢","😍","😮","😂"];
function addEmoji(e){const i=$("detailInput");if(!i)return;i.value+=e;updatePostBtn();i.focus({preventScroll:true})}
/** Drag the comment sheet down (by the handle or title) to close it, like Instagram. */
function wireSheetDrag(sheet){let y0=0,dy=0,on=false;
  const start=e=>{if(!e.touches||e.touches.length!==1)return;y0=e.touches[0].clientY;dy=0;on=true;sheet.classList.add("dragging")};
  const move=e=>{if(!on)return;dy=Math.max(0,e.touches[0].clientY-y0);sheet.style.transform=`translateY(${dy}px)`;e.preventDefault()};
  const end=()=>{if(!on)return;on=false;sheet.classList.remove("dragging");sheet.style.transform="";if(dy>90)closePostDetail()};
  sheet.querySelectorAll(".cvGrab,.cvHead").forEach(h=>{h.addEventListener("touchstart",start,{passive:true});h.addEventListener("touchmove",move,{passive:false});h.addEventListener("touchend",end);h.addEventListener("touchcancel",end)})}
function openPostDetail(id,opts={}){
  const modal=$("postDetailModal"),box=$("postDetailBody");let p=postIndex.get(id);
  if(!p){getJSON("/.netlify/functions/posts?post="+encodeURIComponent(id)).then(d=>{rememberPosts([d.post]);openPostDetail(id,opts)}).catch(e=>toast(e.message));return}
  clearTimeout(cv.closeT);const src=commentSource(id);cv.resume=src&&!src.paused?src:null;
  document.querySelectorAll("#reelsList video,#feedList video").forEach(v=>v.pause());
  cv.id=id;cv.replyTo=null;cmOpen.clear();cv.loading=(p.commentCount||0)>(p.comments||[]).length;
  const isVideo=p.type==="video",pid=esc(p.id);
  box.dataset.id=p.id;
  box.innerHTML=`<div class="cvStage mediaWrap" id="cvStage" ondblclick="doubleTapLike('${pid}',this)">
      ${isVideo?`<video class="cvVideo" src="${esc(window.creatorHubApiUrl(p.mediaUrl))}" playsinline loop onclick="toggleFeedVideo(this)"></video><button class="muteBtn cvMute" onclick="toggleMute()" aria-label="Sound">${soundIcon()}</button>`:`<img class="cvImg" src="${esc(window.creatorHubApiUrl(p.mediaUrl))}" alt="" decoding="async">`}
      <button class="cvClose" onclick="closePostDetail()" aria-label="Close">${icon("back")}</button><span class="bigHeart">${iconFill("heart")}</span></div>
    <div class="cvSheet" id="cvSheet">
      <div class="cvGrab"></div>
      <div class="postHead cvWho"><button class="userLink" onclick="closePostDetail();viewUser('${esc(p.username)}')">${avatarHTML({username:p.username,avatarUrl:p.avatarUrl})}<div class="postUser">${userTag(p)}</div></button><button class="iconBtn" onclick="postMenu('${pid}','${esc(p.username)}')" aria-label="More">${icon("more")}</button></div>
      ${p.caption?`<div class="detailCaptionBlock"><div class="detailCaptionAuthor">${avatarHTML({username:p.username,avatarUrl:p.avatarUrl},"commentAvatar")}<b>${userTag(p.username)}</b><small>${timeAgo(p.createdAt)}</small></div><div class="detailCaptionText">${richText(p.caption)}</div></div>`:""}
      <div class="cvHead"><b id="cvTitle">Comments</b><button class="iconBtn cvHeadClose" onclick="closePostDetail()" aria-label="Close">${icon("close")}</button></div>
      <div id="detailComments" class="detailComments"></div>
      <div class="cvTools"><div class="actions"><button id="detail-like" class="iconBtn likeBtn ${p.liked?"liked":""}" onclick="likePost('${pid}',this)" aria-label="Like">${p.liked?iconFill("heart"):icon("heart")}</button><button class="iconBtn" onclick="$('detailInput').focus()" aria-label="Comment">${icon("comment")}</button><button class="iconBtn" onclick="sharePost('${pid}')" aria-label="Share">${icon("send")}</button><span class="spacer"></span><button class="iconBtn saveBtn ${p.isSaved?"isSaved":""}" onclick="saveItem('${pid}','post',this)" aria-label="Save">${p.isSaved?iconFill("bookmark"):icon("bookmark")}</button></div>
        <div class="likeRow">${likedLine(p)}</div><small class="detailTime">${isVideo?`<span data-views="${pid}">${viewText(p)}</span> · `:""}${timeAgo(p.createdAt)} ago</small></div>
      <div class="cvEmoji">${CV_EMOJI.map(e=>`<button type="button" onmousedown="event.preventDefault()" onpointerdown="event.preventDefault()" onclick="addEmoji('${e}')" aria-label="Emoji">${e}</button>`).join("")}</div>
      <div id="cvReplyBar" class="cvReplyBar hidden"><span id="cvReplyText"></span><button type="button" onmousedown="event.preventDefault()" onpointerdown="event.preventDefault()" onclick="cancelCommentReply()" aria-label="Cancel reply">${icon("close")}</button></div>
      <div class="commentComposer cvComposer">${avatarHTML(currentUser||"?","commentAvatar composeAvatar")}<input id="detailInput" placeholder="${currentUser?`Add a comment as ${esc(currentUser.username)}…`:"Add a comment…"}" maxlength="500" enterkeyhint="send" autocomplete="off" oninput="updatePostBtn()" onkeydown="if(event.key==='Enter'&&!event.isComposing){event.preventDefault();submitComment('${pid}')}"><button id="detailPost" disabled onmousedown="event.preventDefault()" onpointerdown="event.preventDefault()" onclick="submitComment('${pid}')">Post</button></div>
    </div>`;
  lockBody();modal.classList.add("show");document.body.classList.add("commentComposerOpen");modal.classList.remove("open","typing");
  renderCommentList(true);
  const input=$("detailInput");
  input.addEventListener("focus",()=>modal.classList.add("typing"));input.addEventListener("blur",()=>setTimeout(()=>{if(document.activeElement!==input){modal.classList.remove("typing");settleViewport()}},120));wireSheetDrag($("cvSheet"));
  if(opts.focus)input.focus({preventScroll:true});
  const v=box.querySelector("video.cvVideo");
  if(v){v.muted=soundMuted;const m=box.querySelector(".cvMute");if(m){m.__m=effMuted();m.innerHTML=soundIcon()}
    v.addEventListener("loadedmetadata",()=>{if(src&&src.currentTime>0.2){try{v.currentTime=src.currentTime}catch{}}},{once:true});
    playMedia(v)}
  syncVV();
  requestAnimationFrame(()=>requestAnimationFrame(()=>modal.classList.add("open")));
  modal.onclick=e=>{if(e.target===modal)closePostDetail()};
  getJSON("/.netlify/functions/posts?post="+encodeURIComponent(id)).then(d=>{if(cv.id!==id)return;const cur=postIndex.get(id)||{};const merged={...cur,...d.post};postIndex.set(id,merged);cv.loading=false;renderCommentList(false);syncCommentCounts(id);applyLike(id,merged.liked,merged.likes)})
    .catch(e=>{if(cv.id!==id)return;cv.loading=false;renderCommentList(false);if(e.status===404){toast("This post is no longer available");closePostDetail()}})
}
// Detail-view gestures stay inside the modal; a right swipe closes it without switching main tabs.
(function wirePostDetailSwipe(){let sx=0,sy=0,armed=false;document.addEventListener("touchstart",e=>{if(!e.touches?.length)return;const modal=$("postDetailModal");if(!modal?.classList.contains("show")||!e.target.closest("#postDetailBody"))return;const t=e.touches[0];sx=t.clientX;sy=t.clientY;armed=true},{passive:true,capture:true});document.addEventListener("touchend",e=>{if(!armed||!e.changedTouches?.length)return;const t=e.changedTouches[0],dx=t.clientX-sx,dy=t.clientY-sy;armed=false;if(dx>85&&Math.abs(dy)<70)closePostDetail()},{passive:true,capture:true});document.addEventListener("touchcancel",()=>{armed=false},{passive:true,capture:true})})();
function closePostDetail(){const m=$("postDetailModal");if(!m||!m.classList.contains("show"))return;document.body.classList.remove("commentComposerOpen");
  m.classList.remove("open","typing");dismissKeyboard();m.querySelectorAll("video").forEach(v=>v.pause());
  const resume=cv.resume;cv.resume=null;cv.id=null;clearTimeout(cv.closeT);
  cv.closeT=setTimeout(()=>{m.classList.remove("show");m.querySelectorAll("video").forEach(v=>{v.removeAttribute("src");v.load()});$("postDetailBody").innerHTML="";unlockBody();if(resume&&resume.isConnected)resume.play().catch(()=>{})},340)}
async function submitComment(id){if(!currentUser){openAuth("login");return}const input=$("detailInput");if(!input)return;const text=input.value.trim();if(!text)return;
  input.value="";updatePostBtn();
  const rt=cv.replyTo,c={id:"c"+crypto.randomUUID().replace(/-/g,"").slice(0,26),username:currentUser.username,text,createdAt:new Date().toISOString(),state:"sending"};
  if(rt){c.replyTo=rt.id;c.replyToUser=rt.username;const tgt=(postIndex.get(id)?.comments||[]).find(x=>x.id===rt.id)||cvPending(id).find(x=>x.id===rt.id);c.parentId=tgt?.parentId||rt.id;cmOpen.add(c.parentId);cancelCommentReply()}
  cvPending(id).push(c);renderCommentList(true);
  if(coarse()){$("postDetailModal")?.classList.remove("typing");dismissKeyboard();setTimeout(()=>{const l=$("detailComments");if(l)l.scrollTop=l.scrollHeight},380)}else input.focus({preventScroll:true});
  sendComment(id,c)}
async function sendComment(id,c){c.state="sending";if(cv.id===id)renderCommentList(false);
  try{const d=await withRetry(()=>postsApi({action:"comment",postId:id,text:c.text,clientId:c.id,replyTo:c.replyTo}),4);
    const p=postIndex.get(id);if(p){p.comments=[...(p.comments||[]).filter(x=>x.id!==d.comment.id),d.comment];p.commentCount=d.commentCount}
    const arr=cvPending(id),i=arr.indexOf(c);if(i>=0)arr.splice(i,1);syncCommentCounts(id);if(cv.id===id)renderCommentList(true)}
  catch(e){c.state="failed";if(cv.id===id)renderCommentList(true);toast(e.message||"Couldn't post comment")}}
function retryComment(cid){const c=cvPending(cv.id).find(x=>x.id===cid);if(c&&c.state==="failed")sendComment(cv.id,c)}
document.addEventListener("keydown",e=>{if(e.key==="Escape")closePostDetail()});

/* ---- Grids (profile, explore) ---- */
function tileHTML(p,big=false){
 const media=window.creatorHubApiUrl(p.mediaUrl||p.media_url||p.videoUrl||p.video_url||p.url||""), rawPoster=p.thumbnailUrl||p.thumbnail_url||p.thumbnail||p.previewUrl||p.preview_url||p.posterUrl||p.poster_url||p.coverUrl||p.cover_url||p.previewImage||p.preview_image||"", poster=rawPoster?window.creatorHubApiUrl(rawPoster):"";
 if(p.type==="video") return `<button class="tile ${big?"big":""} videoTile" data-id="${esc(p.id)}" onclick="openExploreVideo('${esc(p.id)}',this)"><span class="videoTileFallback" aria-hidden="true">${icon("reels")}<small>VIDEO</small></span><img class="videoTilePoster ${poster?"hasPoster":""}" ${poster?`src="${esc(poster)}"`:""} data-poster="${esc(poster)}" alt="Video preview" loading="lazy" decoding="async" onerror="this.classList.remove('hasPoster');this.removeAttribute('src')"><video class="explorePreview" data-src="${esc(media)}" muted playsinline preload="none" poster="${esc(poster)}" aria-hidden="true"></video><span class="tileType">${icon("reels")}</span><span class="tileViews">▶ <span data-views="${esc(p.id)}" data-short="1">${compact(viewCount(p))}</span></span><span class="tileHover"><b>${iconFill("heart")} ${compact(p.likes||0)}</b><b>${iconFill("comment")} ${compact(p.commentCount||0)}</b></span></button>`;
 return `<button class="tile ${big?"big":""}" data-id="${esc(p.id)}" onclick="openPostDetail('${esc(p.id)}')"><img src="${esc(media)}" loading="lazy" decoding="async" alt="" onerror="this.style.opacity='.0'"><span class="tileHover"><b>${iconFill("heart")} ${compact(p.likes||0)}</b><b>${iconFill("comment")} ${compact(p.commentCount||0)}</b></span></button>`
}

function renderPostsGrid(posts,target,emptyText="No posts yet"){rememberPosts(posts);requestAnimationFrame(()=>observeLazyVideos(target));releaseVideos(target);target.innerHTML=posts.length?`<div class="grid3">${posts.map(p=>tileHTML(p)).join("")}</div>`:`<div class="empty compact"><div class="emptyIcon">${icon("camera")}</div><h3>${esc(emptyText)}</h3></div>`}

let exploreCursor="",exploreLoading=false,exploreHasMore=true,exploreObserver=null,exploreSeen=new Set();
function wireExploreMore(box){if(!("IntersectionObserver" in window))return;let sentinel=box.querySelector("#exploreMoreSentinel");if(!sentinel){sentinel=document.createElement("div");sentinel.id="exploreMoreSentinel";sentinel.className="exploreMoreSentinel";sentinel.setAttribute("aria-hidden","true");box.appendChild(sentinel)}if(!exploreObserver)exploreObserver=new IntersectionObserver(es=>{if(es.some(e=>e.isIntersecting))loadExplore(true)},{rootMargin:"700px 0px"});exploreObserver.disconnect();exploreObserver.observe(sentinel)}
async function loadExplore(more=false){const box=$("exploreGrid");if(!box||$("searchInput").value.trim().length>=2||exploreLoading)return;if(!more){exploreCursor="";exploreHasMore=true;exploreSeen=new Set();exploreObserver?.disconnect();releaseVideos(box);box.innerHTML=""}if(!exploreHasMore)return;exploreLoading=true;try{const d=await getJSON(`/.netlify/functions/posts?limit=24${exploreCursor?"&cursor="+encodeURIComponent(exploreCursor):""}`);const posts=(d.posts||[]).filter(p=>!exploreSeen.has(String(p.id)));if(!more){for(let i=posts.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[posts[i],posts[j]]=[posts[j],posts[i]]}}posts.forEach(p=>exploreSeen.add(String(p.id)));rememberPosts(posts);exploreCursor=d.nextCursor||"";exploreHasMore=!!exploreCursor&&posts.length>0;if(!posts.length&&!more){box.innerHTML='<div class="empty compact"><h3>Nothing to explore yet</h3><p class="muted">Posts from creators will show up here.</p></div>';return}let grid=box.querySelector(":scope > .exploreGrid");if(!grid){grid=document.createElement("div");grid.className="exploreGrid";box.appendChild(grid)}grid.insertAdjacentHTML("beforeend",posts.map((p,i)=>tileHTML(p,(grid.children.length+i)%10===2||(grid.children.length+i)%10===5)).join(""));requestAnimationFrame(()=>observeLazyVideos(grid));wireExploreMore(box);if(!exploreHasMore){box.querySelector("#exploreMoreSentinel")?.remove()}}catch(e){if(!more)box.innerHTML=`<div class="empty compact"><h3>${esc(e.message)}</h3></div>`}finally{exploreLoading=false}}

async function searchPeople(){const q=$("searchInput").value.trim(),box=$("searchResults"),grid=$("exploreGrid");if(q.length<2){box.innerHTML="";grid.classList.remove("hidden");loadExplore();return}grid.classList.add("hidden");box.innerHTML='<div class="spinner"></div>';try{const d=await getJSON("/.netlify/functions/posts?search="+encodeURIComponent(q));box.innerHTML=(d.users||[]).map(u=>`<button class="person" onclick="viewUser('${esc(u.username)}')">${avatarHTML(u)}<div class="personInfo"><b>${userTag(u)}</b><small>${u.isPrivate?"Private · ":""}${compact(u.followers||0)} followers · ${u.postCount||0} posts</small></div></button>`).join("")||'<div class="empty compact"><h3>No accounts found</h3></div>'}catch(e){box.innerHTML=`<div class="empty compact"><h3>Search unavailable</h3><p class="muted">${esc(e.message)}</p></div>`}}


/* Explore video viewer: Instagram-style vertical reel stack, isolated from the main Reels page. */
let exploreViewerObserver=null;
function openExploreVideo(id,clickedTile=null){
 // Always trust the exact tile passed by its inline click handler; never infer it from activeElement.
 const wanted=String(id);
 const clicked=clickedTile?.matches?.('.videoTile[data-id]')?clickedTile:clickedTile?.closest?.('.videoTile[data-id]');
 const sourceGrid=clicked?.closest('.grid3,.exploreGrid,#exploreGrid')||null;
 const isSavedGrid=!!(clicked?.closest('#myPosts[data-content-scope="saved"]')||clicked?.closest('#userPosts[data-content-scope="saved"]')||((clicked?.closest('#myPosts')||clicked?.closest('#userPosts'))&&profileTab==='saved'));
 const first=postIndex.get(wanted);
 if(!clicked||String(clicked.dataset.id)!==wanted){if(first)openPostDetail(wanted);return}
 const cards=[...(sourceGrid?.querySelectorAll('.videoTile[data-id]')||[])];
 const ids=cards.map(x=>String(x.dataset.id));
 const start=ids.indexOf(wanted);
 // Build only from this exact grid and put the clicked tile first. Saved never falls back to Reels/feed.
 const orderedIds=start<0?[wanted]:(isSavedGrid?[wanted,...ids.slice(start+1)]:[wanted,...ids.slice(start+1)]);
 const vids=[];const seen=new Set();
 for(const pid of orderedIds){if(seen.has(pid))continue;seen.add(pid);const p=postIndex.get(pid);if(p&&String(p.type).toLowerCase()==='video'&&(p.mediaUrl||p.media_url||p.videoUrl||p.video_url))vids.push({...p,id:pid,mediaUrl:p.mediaUrl||p.media_url||p.videoUrl||p.video_url})}
 if(!vids.length&&first&&(first.mediaUrl||first.media_url||first.videoUrl||first.video_url))vids.push({...first,id:wanted,mediaUrl:first.mediaUrl||first.media_url||first.videoUrl||first.video_url});
 if(!vids.length)return;
 let overlay=document.getElementById('exploreReelViewer');if(!overlay){overlay=document.createElement('div');overlay.id='exploreReelViewer';overlay.className='exploreReelViewer';overlay.innerHTML='<button class="exploreViewerClose" aria-label="Close" onclick="closeExploreVideo()">×</button><div class="exploreViewerList" id="exploreViewerList"></div>';document.body.appendChild(overlay)}
 const list=overlay.querySelector('#exploreViewerList');exploreViewerObserver?.disconnect();exploreViewerObserver=null;releaseVideos(list);list.innerHTML=vids.map(p=>reelHTML(p)).join('');list.scrollTop=0;overlay.classList.add('show');document.body.classList.add('exploreViewerOpen');
 // Reset scroll synchronously and again after layout, so a previous session's scroll position cannot win.
 requestAnimationFrame(()=>{list.scrollTop=0;const firstReel=list.querySelector('.reel');if(firstReel)firstReel.scrollIntoView({block:'start'});list.scrollTop=0});
 const box=list;const io=new IntersectionObserver(entries=>entries.forEach(e=>{const v=e.target.querySelector('video');if(!v)return;if(e.isIntersecting&&e.intersectionRatio>.65){setVideoSrc(v);v.preload='auto';playMedia(v);refreshSoundUI()}else{v.pause();dropVideoSrc(v)}}),{root:box,threshold:[0,.65,1]});box.querySelectorAll('.reel').forEach(r=>{io.observe(r);const b=r.querySelector('.reelMute');if(b)b.onclick=toggleMute});exploreViewerObserver=io;
}
function closeExploreVideo(){const overlay=document.getElementById('exploreReelViewer');if(!overlay)return;exploreViewerObserver?.disconnect();exploreViewerObserver=null;releaseVideos(overlay);overlay.classList.remove('show');document.body.classList.remove('exploreViewerOpen')}
(function wireExploreViewerDismiss(){let sx=0,sy=0,armed=false;document.addEventListener('touchstart',e=>{const o=document.getElementById('exploreReelViewer');if(!o?.classList.contains('show')||!e.touches?.length)return;const t=e.touches[0];sx=t.clientX;sy=t.clientY;armed=true},{passive:true,capture:true});document.addEventListener('touchend',e=>{if(!armed||!e.changedTouches?.length)return;const t=e.changedTouches[0],dx=t.clientX-sx,dy=t.clientY-sy;armed=false;if(dx>85&&Math.abs(dy)<75)closeExploreVideo()},{passive:true,capture:true});document.addEventListener('touchcancel',()=>{armed=false},{passive:true,capture:true})})();
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeExploreVideo()});

/* ---- Reels ---- */
let reelsObserver=null,reelsCursor="",reelsMoreLoading=false;
const reelHTML=p=>`<section class="reel" data-id="${esc(p.id)}" data-creator="${esc(p.username)}"><video data-src="${esc(window.creatorHubApiUrl(p.mediaUrl))}" loop playsinline preload="none" onclick="toggleFeedVideo(this)"></video><div class="reelShade"></div><div class="reelInfo"><button class="userLink" onclick="viewUser('${esc(p.username)}')">${avatarHTML({username:p.username,avatarUrl:p.avatarUrl},"miniAvatar")}${userTag(p)}</button><button class="reelFollow ${p.isFollowing||currentUser?.following?.includes(p.username)?"isFollowing":""}" onclick="toggleReelFollow('${esc(p.username)}',this)" ${!currentUser||p.username===currentUser.username?"hidden":""}>${p.isFollowing||currentUser?.following?.includes(p.username)?"Following":"Follow"}</button>${p.caption?`<p>${richText(p.caption)}</p>`:""}<div class="reelViews">▶ <span data-views="${esc(p.id)}">${viewText(p)}</span></div></div><div class="reelActions"><button class="likeBtn ${p.liked?"liked":""}" onclick="likePost('${esc(p.id)}',this)">${p.liked?iconFill("heart"):icon("heart")}</button><span class="reelCount likeRowMini">${compact((p.likes||0)+(window.vbLikes?window.vbLikes(p):0))}</span><button onclick="openPostDetail('${esc(p.id)}')" aria-label="Comments">${icon("comment")}</button><span class="reelCount" data-cc>${compact((p.commentCount||0)+(window.vbCmt?window.vbCmt(p):0))}</span><button onclick="sharePost('${esc(p.id)}')">${icon("send")}</button><button class="saveBtn ${p.isSaved?"isSaved":""}" onclick="saveItem('${esc(p.id)}','post',this)">${p.isSaved?iconFill("bookmark"):icon("bookmark")}</button><button class="reelMute" aria-label="Sound">${soundIcon()}</button></div></section>`;

async function toggleReelFollow(username,button){if(!currentUser){openAuth("login");return}if(!button||button.disabled)return;const was=button.classList.contains("isFollowing");if(was&&!confirm(`Unfollow ${username}?`))return;button.disabled=true;try{const d=await api("follow",{username});const following=!!d.following,pending=!!d.pending;button.textContent=pending?"Requested":following?"Following":"Follow";button.classList.toggle("isFollowing",following||pending);if(Array.isArray(currentUser.following)){currentUser.following=currentUser.following.filter(x=>x!==username);if(following)currentUser.following.push(username);rememberUser(currentUser)}document.querySelectorAll(`.reelFollow`).forEach(b=>{if(b!==button&&b.closest(".reel")?.dataset.creator===username){b.textContent=pending?"Requested":following?"Following":"Follow";b.classList.toggle("isFollowing",following||pending)}})}catch(e){toast(e.message||"Couldn't update follow")}finally{button.disabled=false}}
/** Reels are fetched a few at a time (scan up to 4 feed pages for videos) and more load as you swipe down. */
async function fetchReelPage(cursor){const vids=[];let c=cursor,pages=0;const seen=new Set();while(pages<12&&vids.length<12){const d=await getJSON(`/.netlify/functions/posts?limit=24${c?"&cursor="+encodeURIComponent(c):""}`);for(const p of (d.posts||[])){if(p.type==="video"&&!seen.has(String(p.id))){seen.add(String(p.id));vids.push(p)}}c=d.nextCursor||"";pages++;if(!c)break}return{vids:diversifyCreators(vids),cursor:c}}
function wireReels(box,sections){
  if(!window.reelPreload){window.reelPreload=new IntersectionObserver(es=>es.forEach(e=>{const v=e.target.querySelector("video");if(!v)return;if(e.isIntersecting){setVideoSrc(v)}else dropVideoSrc(v)}),{root:box,rootMargin:"100% 0px"})}
  if(!reelsObserver){reelsObserver=new IntersectionObserver(es=>es.forEach(e=>{const v=e.target.querySelector("video");if(!v)return;
    if(e.isIntersecting&&e.intersectionRatio>.65&&!$("postDetailModal").classList.contains("show")&&!storyOpen()){
      const wasOut=v.dataset.chWasOut==="1";
      if(wasOut){v.removeAttribute("poster");v.dataset.chWasOut="0";try{v.currentTime=0}catch{}}
      setVideoSrc(v);v.preload="auto";
      if(!e.target.classList.contains("reelFast")&&v.playbackRate!==1)try{v.playbackRate=1}catch{};
      playMedia(v);refreshSoundUI();
      const all=[...box.querySelectorAll(".reel")];if(all.indexOf(e.target)>=all.length-3)loadMoreReels()
    }else if(e.intersectionRatio<=.55){
      v.dataset.chWasOut="1";
      v.playbackRate=1;
      e.target.classList.remove("reelFast");
      v.pause();
    }}),{root:box,threshold:[0,.55,.65,1]})}
  sections.forEach(r=>{
    window.reelPreload.observe(r);reelsObserver.observe(r);
    const b=r.querySelector(".reelMute");if(b)b.onclick=toggleMute;
    if(!r.__speedHold){r.__speedHold=1;wireReelSpeedHold(r)}
  })
}
function wireReelSpeedHold(reel){
  const v = reel.querySelector("video");
  if(!v) return;
  let holding = false, pid = 0, moved = false, startX = 0, startY = 0;
  const zoneOf = (clientX) => {
    const r = reel.getBoundingClientRect();
    const x = clientX - r.left;
    const w = Math.max(1, r.width);
    if(x < w * 0.28) return "left";
    if(x > w * 0.72) return "right";
    return "mid";
  };
  const clientX = (e) => e.clientX ?? e.touches?.[0]?.clientX ?? e.changedTouches?.[0]?.clientX ?? 0;
  const clientY = (e) => e.clientY ?? e.touches?.[0]?.clientY ?? e.changedTouches?.[0]?.clientY ?? 0;
  const speedOn = () => {
    holding = true;
    reel.classList.add("reelFast");
    try {
      if(v.paused) v.play().catch(()=>{});
      v.playbackRate = 1.75;
    } catch {}
  };
  const speedOff = () => {
    if(!holding) return;
    holding = false;
    reel.classList.remove("reelFast");
    try { v.playbackRate = 1; } catch {}
    try { if(pid) reel.releasePointerCapture(pid); } catch {}
    pid = 0;
  };
  const onDown = (e) => {
    if(e.target.closest("button,a,.reelMute,.reelLike,.reelComment,.reelShare,.reelFollow,.userLink,.reelActions,.reelMeta")) return;
    const z = zoneOf(clientX(e));
    startX = clientX(e); startY = clientY(e); moved = false;
    if(z === "mid") {
      /* pause/play only in center — never while speeding */
      if(holding) return;
      if(e.pointerType === "mouse" && e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      if(v.paused) playMedia(v); else try { v.pause(); } catch {}
      return;
    }
    /* left / right edge → speed hold */
    e.preventDefault();
    e.stopPropagation();
    pid = e.pointerId ?? 1;
    try { reel.setPointerCapture(pid); } catch {}
    speedOn();
  };
  const onMove = (e) => {
    if(!holding) return;
    const dx = Math.abs(clientX(e) - startX), dy = Math.abs(clientY(e) - startY);
    if(dy > 40 && dy > dx * 1.2) {
      /* vertical scroll intent — cancel speed, let scroll work */
      speedOff();
      return;
    }
    e.preventDefault();
    try { if(v.playbackRate < 1.5) v.playbackRate = 1.75; } catch {}
  };
  const onUp = (e) => {
    if(holding) {
      e.preventDefault();
      e.stopPropagation();
      speedOff();
    }
  };
  reel.addEventListener("pointerdown", onDown, { passive: false });
  reel.addEventListener("pointermove", onMove, { passive: false });
  reel.addEventListener("pointerup", onUp, { passive: false });
  reel.addEventListener("pointercancel", onUp, { passive: false });
  reel.addEventListener("lostpointercapture", () => speedOff(), { passive: true });
}
async function loadMoreReels(){if(reelsMoreLoading||!reelsCursor)return;reelsMoreLoading=true;const box=$("reelsList");
  try{const r=await fetchReelPage(reelsCursor);reelsCursor=r.cursor;const have=new Set([...box.querySelectorAll(".reel")].map(x=>x.dataset.id)),fresh=r.vids.filter(p=>!have.has(p.id));const last=box.querySelector(".reel:last-of-type")?.dataset.creator||"";const vids=diversifyCreators(fresh,last);rememberPosts(vids);
    const before=box.querySelectorAll(".reel").length;box.insertAdjacentHTML("beforeend",vids.map(reelHTML).join(""));wireReels(box,[...box.querySelectorAll(".reel")].slice(before))}
  catch(e){}finally{reelsMoreLoading=false}}
async function loadReels(){const box=$("reelsList");releaseVideos(box);box.innerHTML='<div class="spinner"></div>';
  try{const r=await fetchReelPage("");reelsCursor=r.cursor;const vids=r.vids;rememberPosts(vids);
    if(!vids.length){box.innerHTML=`<div class="empty"><div class="emptyIcon">${icon("reels")}</div><h3>No reels yet</h3><p class="muted">Video posts show up here as reels.</p><button class="btnGradient" onclick="openPost()">Post a video</button></div>`;return}
    reelsObserver?.disconnect();window.reelPreload?.disconnect();reelsObserver=null;window.reelPreload=null;
    releaseVideos(box);box.innerHTML=vids.map(reelHTML).join("");wireReels(box,[...box.querySelectorAll(".reel")])}
  catch(e){box.innerHTML=`<div class="empty"><h3>${esc(e.message)}</h3><button class="btnGradient" onclick="loadReels()">Try again</button></div>`}}
function pauseReels(){document.querySelectorAll("#reelsList video").forEach(v=>v.pause())}
/* Native-feeling back gesture: only a swipe starting at the far left edge exits Reels. */
(()=>{let startX=0,startY=0,active=false;const box=()=>$("reelsList");document.addEventListener("touchstart",e=>{if(currentView!=="reels"||!e.touches?.length)return;const t=e.touches[0];startX=t.clientX;startY=t.clientY;active=startX<=28},{passive:true});document.addEventListener("touchend",e=>{if(!active||currentView!=="reels"||!e.changedTouches?.length)return;const t=e.changedTouches[0],dx=t.clientX-startX,dy=t.clientY-startY;active=false;if(dx>95&&Math.abs(dy)<75){pauseReels();show("feed")}},{passive:true})})();

/* ---- Suggestions / right rail ---- */
let suggestionsAt=0;
async function loadSuggestions(force=false){if(!force&&Date.now()-suggestionsAt<60000){renderRail();return}suggestionsAt=Date.now();try{const d=await getJSON("/.netlify/functions/posts?suggest=1");window.suggested=d.users||[]}catch{window.suggested=window.suggested||[]}renderRail()}
const suggestGone=new Set();
function visibleSuggestions(){const me=currentUser?.username,fol=new Set(currentUser?.following||[]);return(window.suggested||[]).filter(u=>u&&!u.isPrivate&&u.username!==me&&!fol.has(u.username)&&!suggestGone.has(u.username))}
function renderRail(){const rail=$("rightRail");if(!rail)return;const me=currentUser,list=visibleSuggestions();
  setHTML(rail,`${me?`<div class="railMe"><button class="userLink" onclick="show('profile')">${avatarHTML(me,"railAvatar")}<div><b>${userTag(me)}</b><small>${esc(me.displayName||me.username)}</small></div></button><button class="linkBtn" onclick="logout()">Switch</button></div>`:`<div class="railMe"><div><b class="shineText">Join CreatorHub</b><small>Log in to follow creators</small></div><button class="linkBtn" onclick="openAuth('login')">Log in</button></div>`}
  ${list.length?`<div class="railHead"><span class="shineText">Suggested for you</span></div>${list.slice(0,6).map(u=>`<div class="railUser" data-u="${esc(u.username)}"><button class="userLink" onclick="viewUser('${esc(u.username)}')">${avatarHTML(u,"miniAvatar")}<div><b>${userTag(u)}</b><small>${u.followedByFriend?`Followed by ${esc(u.followedByFriend)}`:`${compact(u.followerCount)} followers`}</small></div></button><button class="linkBtn" onclick="quickFollow('${esc(u.username)}',this)">Follow</button></div>`).join("")}`:""}
  <footer class="railFoot">© ${new Date().getFullYear()} CreatorHub · Made for creators</footer>`);
  const strip=$("suggestStrip");if(strip)setHTML(strip,list.length&&me?`<div class="railHead"><span class="shineText">Suggested for you</span></div><div class="suggestRow">${list.slice(0,8).map(u=>`<div class="suggestCard" data-u="${esc(u.username)}"><button onclick="viewUser('${esc(u.username)}')">${avatarHTML(u,"suggestAvatar")}<b>${userTag(u)}</b><small>${u.followedByFriend?`Followed by ${esc(u.followedByFriend)}`:"Suggested for you"}</small></button><button class="btnGradient sm" onclick="quickFollow('${esc(u.username)}',this)">Follow</button></div>`).join("")}</div>`:"")}
async function quickFollow(username,btn){if(!currentUser){openAuth("login");return}btn.disabled=true;
  try{const d=await api("follow",{username});
    if(d.following||d.pending){suggestGone.add(username);if(d.following)currentUser.following=[...new Set([...(currentUser.following||[]),username])];
      document.querySelectorAll(".railUser,.suggestCard").forEach(el=>{if(el.dataset.u===username)el.classList.add("leaving")});
      setTimeout(()=>{renderRail();if(visibleSuggestions().length<4)loadSuggestions(true)},240)}
    else{btn.textContent="Follow";btn.disabled=false}}
  catch(e){toast(e.message);btn.disabled=false}}

/* =====================================================================
   Stories
   ===================================================================== */
/* One-thing-at-a-time audio: opening a story pauses every playing feed/reel/detail video (remembered so it can resume),
   and closing a story fully stops story media. Live streams (srcObject) are left alone. */
let storyResume=[];
const storyOpen=()=>!!$("storyViewer")?.classList.contains("show");
function pauseOutsideMedia(){storyResume=[...document.querySelectorAll("video")].filter(v=>!v.closest("#storyViewer")&&!v.srcObject&&!v.paused&&!v.ended);document.querySelectorAll("video").forEach(v=>{if(!v.closest("#storyViewer")&&!v.srcObject)try{v.pause()}catch{}})}
function resumeOutsideMedia(){const list=storyResume;storyResume=[];if(storyOpen())return;list.forEach(v=>{if(v.isConnected&&v.getClientRects().length&&!v.closest(".hidden"))v.play().catch(()=>{})})}
const seenStories=new Set((()=>{try{return JSON.parse(localStorage.getItem("ch_seen_stories")||"[]")}catch{return []}})());
function markStorySeen(id){seenStories.add(id);try{localStorage.setItem("ch_seen_stories",JSON.stringify([...seenStories].slice(-400)))}catch{}}
function groupSeen(g){return (g.items||[]).every(st=>seenStories.has(st.id))}
function renderStoryStrip(grouped){
  const box=$("storyStrip");if(!box)return;
  const me=currentUser,mine=(grouped||[]).find(g=>me&&g.username===me.username);
  const others=(grouped||[]).filter(g=>g!==mine).sort((a,b)=>groupSeen(a)-groupSeen(b));const sharing=!!mine?.items?.some(x=>x.pending);
  setHTML(box,`<div class="storyCircle"><button class="storyBtn" onclick="${mine?`openStoryViewer('${esc(me.username)}',true)`:"openStoryComposer()"}"><span class="storyRing ${sharing?"sharing":mine?(groupSeen(mine)?"seen":""):"none"}" ${sharing?`id="myStoryRing" style="--p:${storyProgress}%"`:""}>${avatarHTML(me||{username:"+"},"storyAvatar")}</span></button><button class="storyAdd" onclick="openStoryComposer()" aria-label="Add story">+</button><small class="storyCircleName">${sharing?`Sharing… <span id="myStoryPct">${storyProgress}%</span>`:"Your story"}</small></div>`+
    `<button class="storyCircle goLiveCircle" onclick="openLiveStart()"><span class="storyRing liveRingBtn"><span class="storyAvatar liveIconAvatar">${icon("live")}</span></span><small>Go Live</small></button>`+
    others.map(g=>`<button class="storyCircle" onclick="openStoryViewer('${esc(g.username)}',true)"><span class="storyRing ${groupSeen(g)?"seen":""}">${avatarHTML(g,"storyAvatar")}</span><small class="storyCircleName"><span class="storyNameLine">${customBadgesHTML(g)}${verifiedBadge(g,"storyVerified")}<span class="storyUserLabel">${esc(nameOf(g)||g.username)}</span></span></small></button>`).join(""));
}
function groupStories(stories){const grouped=[];for(const st of stories||[]){let g=grouped.find(x=>x.username===st.username);if(!g){g={username:st.username,avatarUrl:st.avatarUrl,isVerified:st.isVerified,isFounder:st.isFounder,displayBadges:st.displayBadges||[],nameColor:st.nameColor,items:[]};grouped.push(g)}else if(!g.displayBadges?.length&&st.displayBadges?.length)g.displayBadges=st.displayBadges;g.items.push(st)}return grouped}
async function loadStories(){const box=$("storyStrip");if(!box)return;if(!window.storyGroups)renderStoryStrip([]);try{const d=await getJSON("/.netlify/functions/posts?stories=1");const pending=(window.storyGroups||[]).flatMap(g=>g.items||[]).filter(x=>x.pending);window.storyGroups=groupStories(d.stories);
    for(const st of [...myRecentStories.filter(x=>Date.now()-new Date(x.createdAt)<120000),...pending]){const g=window.storyGroups.find(x=>x.username===st.username);const have=g&&g.items.some(x=>x.id===st.id);if(have){const it=g.items.find(x=>x.id===st.id);if(st.mediaUrl?.startsWith("blob:"))it.mediaUrl=st.mediaUrl}else addMyStory(st)}
    renderStoryStrip(window.storyGroups)}catch(e){renderStoryStrip(window.storyGroups||[])}}
function openStoryComposer(){if(!currentUser){openAuth("login");return}$("storyModal").classList.add("show")}
function closeStoryComposer(){$("storyModal").classList.remove("show");{const sp=$("storyPreview");releaseVideos(sp);if(sp.__url){try{URL.revokeObjectURL(sp.__url)}catch{}sp.__url=null}}["storyInput","storyGalleryInput","storyCameraInput"].forEach(id=>$(id).value="");$("storyPreview").classList.remove("hasMedia");$("storyPreview").innerHTML='<div class="storyPlaceholder">Choose a photo or video</div>';$("storyText").value="";$("storyError").textContent=""}
function copyStoryFile(e){const file=e.target.files?.[0];if(!file)return;const dt=new DataTransfer();dt.items.add(file);$("storyInput").files=dt.files;previewStory({target:$("storyInput")})}
function previewStory(e){const f=e.target.files[0],p=$("storyPreview");if(!f)return;releaseVideos(p);if(p.__url){try{URL.revokeObjectURL(p.__url)}catch{}}const url=URL.createObjectURL(f);p.__url=url;p.innerHTML=(f.type.startsWith("video/")?`<video src="${url}" controls playsinline></video>`:`<img src="${url}" alt="Story preview">`)+`<span class="storyTextOverlay" id="storyTextOverlay">${esc($("storyText").value)}</span>`;p.classList.add("hasMedia")}
function updateStoryTextPreview(){const o=$("storyTextOverlay");if(o)o.textContent=$("storyText").value}
/** My recently shared stories are kept on this device for a minute so they never "disappear" while the server catches up. */
let myRecentStories=[],storyProgress=0;
function setStoryProgress(p){storyProgress=p;$("myStoryRing")?.style.setProperty("--p",p+"%");const t=$("myStoryPct");if(t)t.textContent=p+"%"}
function addMyStory(st){const groups=window.storyGroups||[];let g=groups.find(x=>x.username===st.username);if(!g){g={username:st.username,avatarUrl:currentUser.avatarUrl,isVerified:currentUser.isVerified,isFounder:currentUser.isFounder,items:[]};groups.unshift(g)}g.items=g.items.filter(x=>x.id!==st.id&&x.id!==st.localId);g.items.push(st);window.storyGroups=groups;renderStoryStrip(groups)}
async function createStory(){const f=$("storyInput").files[0],err=$("storyError");if(!f){err.textContent="Choose a photo or video.";return}if(f.type&&!/^image\/|^video\//.test(f.type)){err.textContent="Only photos and videos are supported.";return}
  const text=$("storyText").value.trim(),localId="local-"+Date.now(),local={id:localId,localId,username:currentUser.username,type:(f.type||"").startsWith("video/")?"video":"image",mediaUrl:URL.createObjectURL(f),text,createdAt:new Date().toISOString(),pending:true};
  storyProgress=0;closeStoryComposer();addMyStory(local);uploadsInFlight++;
  try{const d=await uploadQueue.run(async()=>{const ready=await prepareMedia(f);const uploadId=await uploadChunks(ready,"story",{onProgress:p=>setStoryProgress(Math.min(95,p))});setStoryProgress(98);return withRetry(()=>postsApi({action:"finalizeStory",uploadId,text,contentType:ready.type||f.type||"application/octet-stream"}),4)});
    if(d.story){const st={...d.story,localId,mediaUrl:local.mediaUrl,serverMediaUrl:d.story.mediaUrl};myRecentStories=[...myRecentStories.filter(x=>Date.now()-new Date(x.createdAt)<120000),st];addMyStory(st)}toast("Story shared")}
  catch(e){const g=(window.storyGroups||[]).find(x=>x.username===currentUser.username);if(g){g.items=g.items.filter(x=>x.id!==localId);if(!g.items.length)window.storyGroups=window.storyGroups.filter(x=>x!==g)}renderStoryStrip(window.storyGroups||[]);toast("Story failed: "+(e.message||"try again"))}
  finally{uploadsInFlight--}}
/* ---- Story viewer: Instagram-style tap zones, hold-to-pause, one full screen per person, live viewer list ---- */
const storyViewSent=new Set();
function openStoryViewer(username,fromFeed=false){
 const groups=window.storyGroups||[],gi=groups.findIndex(x=>x.username===username);if(gi<0)return;const allowGroupAdvance=fromFeed===true;
 const modal=$("storyViewer"),stage=$("storyViewerStage"),sheet=$("storyViewersSheet");
 if(window.__storyStop)window.__storyStop();
 if(!storyOpen())pauseOutsideMedia();
 modal.classList.add("show");document.body.classList.add("storyLocked");
 let groupIndex=gi,itemIndex=0,timer=null,viewTimer=null,start=0,elapsed=0,duration=7000,video=null,closed=false,sheetOpen=false,viewerSig="",viewerCount=0,viewerRequestToken=0;
 const holds=new Set();
 const firstUnseen=groups[gi].items.findIndex(st=>!seenStories.has(st.id));if(firstUnseen>0)itemIndex=firstUnseen;
 const isMine=g=>!!currentUser&&g.username===currentUser.username;
 const realId=st=>st&&st.id&&!st.pending&&!String(st.id).startsWith("local-");
 const finishClose=()=>{closed=true;cleanupMedia();closeStoryViewer()};
 const onKey=e=>{if(closed)return;if(e.key==="Escape"){if(sheetOpen)closeSheetNow();else finishClose()}else if(e.key==="ArrowRight")advance(1);else if(e.key==="ArrowLeft")advance(-1);else if(e.key===" "){e.preventDefault();toggleStick()}};
 document.addEventListener("keydown",onKey);
 window.__storyStop=()=>{closed=true;cleanupMedia();document.removeEventListener("keydown",onKey);window.__storyPause=window.__storyResume=null;sheetOpen=false;sheet.classList.remove("show");sheet.innerHTML="";window.__storyStop=null};
 function cleanupMedia(){if(video){video.onloadedmetadata=null;video.onended=null;video.onerror=null;video.pause();video.removeAttribute("src");video.load();video=null}clearInterval(timer);timer=null;clearTimeout(viewTimer);viewTimer=null}
 /* pause reasons: "touch" (finger held down), "stick" (middle tap), "sheet" (viewer list open) */
 const isPaused=()=>holds.size>0;
 window.__storyPause=()=>setHold("reply",true);window.__storyResume=()=>setHold("reply",false);
 function setHold(reason,on){const was=isPaused();if(on)holds.add(reason);else holds.delete(reason);const now=isPaused();stage.classList.toggle("paused",now);stage.classList.toggle("holding",holds.has("touch"));stage.classList.toggle("stuck",holds.has("stick"));if(was===now)return;if(now){if(video)video.pause()}else{start=performance.now()-elapsed;if(video)video.play().catch(()=>{})}}
 function toggleStick(){setHold("stick",!holds.has("stick"))}
 /* ---------- touch / mouse: one gesture at a time ---------- */
 let gest=null;
 const ignoreTarget=e=>!!e.target.closest("button,a,input,textarea,.storyViewersSheet");
 stage.onpointerdown=e=>{
   if(gest||ignoreTarget(e)||(e.pointerType==="mouse"&&e.button!==0))return;
   if(sheetOpen){gest={id:e.pointerId,closeOnly:true};return}
   gest={id:e.pointerId,x:e.clientX,y:e.clientY,moved:false,held:false,timer:null};
   gest.timer=setTimeout(()=>{if(gest&&!gest.moved&&!gest.held){gest.held=true;setHold("touch",true)}},230);
   try{stage.setPointerCapture(e.pointerId)}catch{}
 };
 stage.onpointermove=e=>{if(!gest||gest.closeOnly||e.pointerId!==gest.id)return;if(Math.abs(e.clientX-gest.x)>12||Math.abs(e.clientY-gest.y)>12){gest.moved=true;clearTimeout(gest.timer)}};
 const endGesture=(e,cancelled)=>{
   if(!gest||e.pointerId!==gest.id)return;const g=gest;gest=null;clearTimeout(g.timer);
   try{stage.releasePointerCapture(e.pointerId)}catch{}
   if(g.closeOnly){if(!cancelled)closeSheetNow();return}
   if(g.held)setHold("touch",false);
   if(cancelled||closed)return;
   const dx=e.clientX-g.x,dy=e.clientY-g.y;
   if(g.moved){
     if(dy < -75 && Math.abs(dy)>Math.abs(dx)*1.25){openStoryReply(groups[groupIndex],curStory());return}
     if(dy>90&&Math.abs(dy)>Math.abs(dx)*1.4){finishClose();return}
     if(Math.abs(dx)>70&&Math.abs(dx)>Math.abs(dy)*1.4){if(allowGroupAdvance)jumpGroup(dx<0?1:-1)}
     return;
   }
   if(g.held)return;                                   // a hold is only a pause — never a tap
   const r=stage.getBoundingClientRect(),rel=(e.clientX-r.left)/r.width;
   if(rel<.33)advance(-1);else if(rel>.67)advance(1);else toggleStick();
 };
 stage.onpointerup=e=>endGesture(e,false);
 stage.onpointercancel=e=>endGesture(e,true);
 stage.oncontextmenu=e=>e.preventDefault();
 stage.onclick=e=>{const b=e.target.closest("[data-act]");if(!b)return;const act=b.dataset.act;if(act==="close")finishClose();else if(act==="viewers")openSheet()};
 modal.onclick=e=>{if(e.target===modal)closeStoryViewer()};
 /* ---------- viewer list (owner only, live) ---------- */
 const curStory=()=>groups[groupIndex]?.items?.[itemIndex];
 const viewersHTML=list=>list.length?list.map(v=>`<button class="storyViewerRow" onclick="closeStoryViewer(true);viewUser('${esc(v.username)}')">${avatarHTML(v,"messageAvatar")}<span class="svName">${userTag(v)}</span><small>${timeAgo(v.at)}</small></button>`).join(""):`<div class="storyViewersEmpty">${icon("eye")}<p>No views yet</p><small>People who watch your story will show up here the moment they do.</small></div>`;
 function paintViewers(d){viewerCount=d.count||0;const c=stage.querySelector(".storyViewersBtn b");if(c)c.textContent=compact(viewerCount);const sig=(d.viewers||[]).map(v=>v.username).join(",")+"|"+viewerCount;if(sheetOpen&&sig!==viewerSig){const list=sheet.querySelector(".storyViewersList");if(list){list.innerHTML=viewersHTML(d.viewers||[]);const t=sheet.querySelector(".storyViewersTitle b");if(t)t.textContent=compact(viewerCount)}}else if(sheetOpen){sheet.querySelectorAll(".storyViewerRow small").forEach((el,i)=>{const v=(d.viewers||[])[i];if(v)el.textContent=timeAgo(v.at)})}viewerSig=sig}
 async function pollViewers(){clearTimeout(viewTimer);viewTimer=null;const st=curStory(),g=groups[groupIndex];if(closed||!st||!g||!isMine(g)||!realId(st))return;
   const id=st.id,token=++viewerRequestToken;try{if(!document.hidden){const d=await postsApi({action:"storyViewers",id});if(!closed&&token===viewerRequestToken&&curStory()?.id===id)paintViewers(d)}}catch(e){}
   if(!closed&&curStory()?.id===id)viewTimer=setTimeout(pollViewers,sheetOpen?2000:4000)}
 function openSheet(){const st=curStory();if(!st||!realId(st))return;sheetOpen=true;setHold("sheet",true);viewerSig="";
   sheet.innerHTML=`<div class="storyViewersGrab"></div><div class="storyViewersTitle"><span>${icon("eye")} Viewers <b>${compact(viewerCount)}</b></span><button class="iconBtn" data-sheet-close aria-label="Close viewers">${icon("close")}</button></div><div class="storyViewersList"><div class="spinner"></div></div>`;
   sheet.querySelector("[data-sheet-close]").onclick=closeSheetNow;sheet.classList.add("show");pollViewers()}
 function closeSheetNow(){if(!sheetOpen)return;sheetOpen=false;sheet.classList.remove("show");setHold("sheet",false);clearTimeout(viewTimer);viewTimer=setTimeout(pollViewers,4000)}
 /* ---------- rendering: one full screen per person ---------- */
 const screenHTML=(g,st)=>{const mine=isMine(g);return `<div class="storyUi"><div class="storyProgress">${g.items.map((_,i)=>`<span class="${i<itemIndex?"done":""}"><i></i></span>`).join("")}</div><div class="storyHeadRow"><button class="storyProfileLink" onclick="closeStoryViewer(true);viewUser('${esc(g.username)}')">${avatarHTML(g,"storyHeadAvatar")}<span class="storyIdentity igStoryName"><b>${esc(g.username)}</b>${verifiedBadge({...g,isVerified:g.isVerified||st.isVerified})}</span></button><small class="storyTime">${timeAgo(st.createdAt)}</small><span class="storyHeadSpacer"></span>${mine&&realId(st)?`<button class="storyViewersBtn" data-act="viewers" aria-label="See who viewed your story">${icon("eye")}<b>${compact(viewerCount)}</b></button>`:""}<button class="storyCloseX" data-act="close" aria-label="Close">${icon("close")}</button></div></div>`+(st.type==="video"?`<video src="${esc(st.mediaUrl)}" autoplay playsinline preload="auto"></video>`:`<img src="${esc(st.mediaUrl)}" draggable="false" alt="">`)+(st.text?`<div class="storyPublishedText">${esc(st.text)}</div>`:"")+`<button class="storyDownloadBtn" onclick="downloadMedia('${esc(st.mediaUrl)}','${esc(g.username)}-story-${esc(st.id)}')" aria-label="Save to device">${icon("download")}</button>`};
 let shownGroup=-1;
 const render=(dirGroup=0)=>{
   viewerRequestToken++;clearTimeout(viewTimer);viewTimer=null;cleanupMedia();holds.delete("touch");holds.delete("stick");elapsed=0;duration=7000;start=performance.now();
   const g=groups[groupIndex];if(!g||!g.items?.length){finishClose();return}if(itemIndex>=g.items.length)itemIndex=g.items.length-1;
   const st=g.items[itemIndex];markStorySeen(st.id);
   const mineNow=isMine(g);if(!mineNow||shownGroup!==groupIndex)viewerCount=Number(st.viewCount)||0;
   if(sheetOpen){sheetOpen=false;sheet.classList.remove("show");holds.delete("sheet")}
   stage.classList.toggle("paused",isPaused());stage.classList.remove("holding","stuck");
   const old=stage.querySelector(".storyScreen:not(.leaving)"),el=document.createElement("div");el.className="storyScreen";el.innerHTML=screenHTML(g,st);
   if(old&&dirGroup){old.classList.add("leaving",dirGroup>0?"toLeft":"toRight");old.querySelectorAll("video").forEach(v=>{try{v.pause();v.muted=true}catch{}});setTimeout(()=>old.remove(),340);el.classList.add(dirGroup>0?"fromRight":"fromLeft")}
   else stage.querySelectorAll(".storyScreen").forEach(x=>x.remove());
   stage.appendChild(el);shownGroup=groupIndex;
   const bar=el.querySelectorAll(".storyProgress span")[itemIndex]?.querySelector("i");video=el.querySelector("video");
   const finish=()=>{if(!closed)advance(1)};
   if(video){video.onloadedmetadata=()=>{if(closed)return;duration=Math.max(1000,(Number.isFinite(video.duration)&&video.duration>0?video.duration*1000:7000));start=performance.now()-elapsed;if(!isPaused())video.play().catch(()=>{})};video.onended=finish;video.onerror=()=>{duration=7000;start=performance.now()-elapsed};if(isPaused())video.pause()}
   timer=setInterval(()=>{if(closed||isPaused())return;elapsed=Math.min(duration,performance.now()-start);if(bar)bar.style.width=(elapsed/duration*100)+"%";if(elapsed>=duration)finish()},40);
   if(!isMine(g)&&currentUser&&realId(st)&&!storyViewSent.has(st.id)){storyViewSent.add(st.id);postsApi({action:"viewStory",id:st.id}).catch(()=>storyViewSent.delete(st.id))}
   if(mineNow&&realId(st))pollViewers();
   const n=g.items[itemIndex+1]||groups[groupIndex+1]?.items?.[0];if(n?.mediaUrl){if(n.type==="video"){const v=document.createElement("video");v.preload="auto";v.src=window.creatorHubApiUrl(n.mediaUrl)}else{const im=new Image();im.src=window.creatorHubApiUrl(n.mediaUrl)}}
 };
 /* next/previous story; crossing into another person's stories slides in their own screen */
 function advance(dir){if(closed)return;
   const g=groups[groupIndex];
   if(dir>0){if(itemIndex<g.items.length-1){itemIndex++;render();return}if(allowGroupAdvance&&groupIndex<groups.length-1){groupIndex++;itemIndex=0;render(1);return}finishClose();return}
   if(itemIndex>0){itemIndex--;render();return}
   if(groupIndex>0){groupIndex--;itemIndex=groups[groupIndex].items.length-1;render(-1);return}
   itemIndex=0;render()}                                            // nothing before the first story: just restart it
 function jumpGroup(dir){if(closed)return;const t=groupIndex+dir;if(t<0||t>=groups.length){if(dir>0)finishClose();return}groupIndex=t;itemIndex=0;render(dir)}
 render();
}
function openStoryReply(group,story){
 if(!currentUser){openAuth("login");return} if(!group||!story||group.username===currentUser.username)return;
 const stage=$("storyViewerStage");if(!stage)return;
 stage.querySelector(".storyReplySheet")?.remove();
 const isVideo=story.type==="video";const sheet=document.createElement("div");sheet.className="storyReplySheet";
 sheet.innerHTML=`<div class="storyReplyHandle"></div><div class="storyReplyContext"><span><b>Reply to ${esc(group.username)}</b></span><button type="button" class="storyReplyClose" aria-label="Close">×</button></div><form class="storyReplyForm"><input maxlength="2000" placeholder="Reply to story…" aria-label="Reply to story" required><button type="submit">Send</button></form>`;
 stage.appendChild(sheet);
 const input=sheet.querySelector("input"),closeReply=()=>{sheet.remove();stage.classList.remove("replying");if(window.__storyResume)window.__storyResume()};
 stage.classList.add("replying");if(window.__storyPause)window.__storyPause();stage.querySelectorAll("video").forEach(v=>v.pause());
 sheet.addEventListener("pointerdown",e=>e.stopPropagation());sheet.addEventListener("pointermove",e=>e.stopPropagation());sheet.addEventListener("pointerup",e=>e.stopPropagation());
 sheet.querySelector(".storyReplyClose").onclick=closeReply;
 let startY=null,dragging=false;
 sheet.addEventListener("pointerdown",e=>{if(e.target.closest("input,button,form"))return;startY=e.clientY;dragging=true;try{sheet.setPointerCapture(e.pointerId)}catch{}},{passive:true});
 sheet.addEventListener("pointermove",e=>{if(!dragging||startY==null)return;const dy=e.clientY-startY;if(dy>0){sheet.style.transform=`translateY(${Math.min(dy,180)}px)`;sheet.style.opacity=String(Math.max(.35,1-dy/220))}},{passive:true});
 sheet.addEventListener("pointerup",e=>{if(!dragging)return;dragging=false;const dy=(e.clientY-startY)||0;sheet.style.transform="";sheet.style.opacity="";if(dy>48)closeReply();startY=null},{passive:true});
 sheet.addEventListener("touchstart",e=>{startY=e.touches?.[0]?.clientY??null},{passive:true});
 sheet.addEventListener("touchend",e=>{if(startY!==null&&e.changedTouches?.[0]&&e.changedTouches[0].clientY-startY>48)closeReply();startY=null},{passive:true});
 setTimeout(()=>input.focus({preventScroll:true}),80);
 sheet.querySelector("form").onsubmit=async e=>{e.preventDefault();const value=input.value.trim();if(!value)return;const send=sheet.querySelector('button[type="submit"]');send.disabled=true;send.textContent="Sending…";try{await msgApi("POST",{action:"send",to:group.username,text:value,storyReply:{storyId:String(story.id||""),storyOwner:group.username,storyType:isVideo?"video":"photo",mediaUrl:story.mediaUrl||"",storyText:story.text||""}});closeReply();toast("Story reply sent");if(window.__storyResume)window.__storyResume()}catch(err){send.disabled=false;send.textContent="Send";toast(err.message||"Could not send story reply")}};
}
function closeStoryViewer(noResume){document.body.classList.remove("storyLocked");if(window.__storyStop)window.__storyStop();const stage=$("storyViewerStage");stage?.querySelectorAll("video").forEach(v=>{v.pause();v.removeAttribute("src");v.load()});if(stage){stage.innerHTML="";stage.classList.remove("paused","holding","stuck");stage.onpointerdown=stage.onpointermove=stage.onpointerup=stage.onpointercancel=stage.onclick=null}$("storyViewersSheet")?.classList.remove("show");$("storyViewer").classList.remove("show");renderStoryStrip(window.storyGroups||[]);if(noResume===true)storyResume=[];else resumeOutsideMedia()}
function openProfileStory(username){const g=(window.storyGroups||[]).find(x=>x.username===username);if(g&&g.items?.length){openStoryViewer(username);return}getJSON("/.netlify/functions/posts?stories=1").then(d=>{window.storyGroups=groupStories(d.stories);if(window.storyGroups.some(g=>g.username===username))openStoryViewer(username);else toast("No active story")}).catch(()=>toast("Story unavailable"))}

/* =====================================================================
   Create post
   ===================================================================== */
function openPost(){if(!currentUser){openAuth("login");return}$("postModal").classList.add("show");$("postError").textContent=""}
function closePost(){$("postModal").classList.remove("show");{const pv=$("preview");releaseVideos(pv);if(pv.__url){try{URL.revokeObjectURL(pv.__url)}catch{}pv.__url=null}}$("mediaInput").value="";$("cameraInput").value="";$("preview").innerHTML=`<div class="pickerEmpty">${icon("image")}<span>Drag photos and videos here</span></div>`;$("caption").value="";$("captionCount").textContent="0/2,200"}
function choosePostMedia(e){const file=e.target.files?.[0];if(!file)return;const dt=new DataTransfer();dt.items.add(file);$("mediaInput").files=dt.files;previewMedia({target:$("mediaInput")})}
function previewMedia(e){const f=e.target.files[0],preview=$("preview");if(!f)return;releaseVideos(preview);if(preview.__url){try{URL.revokeObjectURL(preview.__url)}catch{}}const url=URL.createObjectURL(f);preview.__url=url;preview.innerHTML=(f.type.startsWith("video/")?`<video src="${url}" controls playsinline></video>`:`<img src="${url}" alt="Selected photo">`)+`<button type="button" class="mediaReplace" onclick="$('mediaInput').click()">Change</button>`}
async function createUploadVideoThumbnail(file){if(!file||!/^video\//i.test(file.type||""))return "";const url=URL.createObjectURL(file);let v;try{v=document.createElement("video");v.muted=true;v.playsInline=true;v.setAttribute("playsinline","");v.preload="auto";v.src=url;await new Promise((resolve,reject)=>{let settled=false;const finish=(err)=>{if(settled)return;settled=true;clearTimeout(timer);err?reject(err):resolve()};const timer=setTimeout(()=>finish(Error("thumbnail timeout")),12000);v.addEventListener("loadeddata",()=>finish(),{once:true});v.addEventListener("error",()=>finish(Error("video frame unavailable")),{once:true});v.load()});if(!v.videoWidth||!v.videoHeight)return "";if(Number.isFinite(v.duration)&&v.duration>.15){const target=Math.min(.6,Math.max(.08,v.duration*.06));try{await new Promise(resolve=>{let settled=false;const finish=()=>{if(settled)return;settled=true;clearTimeout(timer);resolve()};const timer=setTimeout(finish,2200);v.addEventListener("seeked",finish,{once:true});v.currentTime=target})}catch(_){}}await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));const w=Math.min(640,v.videoWidth),h=Math.max(1,Math.round(w*v.videoHeight/v.videoWidth)),c=document.createElement("canvas");c.width=w;c.height=h;const ctx=c.getContext("2d");if(!ctx)return "";ctx.drawImage(v,0,0,w,h);return c.toDataURL("image/jpeg",.78)}catch(_){return ""}finally{if(v){try{v.pause();v.removeAttribute("src");v.load()}catch(_){}}URL.revokeObjectURL(url)}}

/** Photos are resized on the phone before uploading (a 4 MB camera photo becomes ~300 KB), so they upload almost instantly. */
async function prepareMedia(file){
  if(!file||!file.type.startsWith("image/")||/gif/.test(file.type))return file;
  try{
    const url=URL.createObjectURL(file);const img=await new Promise((res,rej)=>{const i=new Image();i.onload=()=>res(i);i.onerror=rej;i.src=url});
    const max=1440,scale=Math.min(1,max/Math.max(img.naturalWidth,img.naturalHeight));const w=Math.round(img.naturalWidth*scale),h=Math.round(img.naturalHeight*scale);
    const c=document.createElement("canvas");c.width=w;c.height=h;c.getContext("2d").drawImage(img,0,0,w,h);URL.revokeObjectURL(url);
    const blob=await new Promise(r=>c.toBlob(r,"image/jpeg",.82));
    if(!blob||blob.size>=file.size&&file.type==="image/jpeg")return file;
    return new File([blob],(file.name||"photo").replace(/\.[^.]+$/,"")+".jpg",{type:"image/jpeg"});
  }catch(e){return file}
}
/** Posting is instant: the modal closes right away, the post appears at the top of the feed and uploads in the background. */
let uploadsInFlight=0;
window.addEventListener("beforeunload",e=>{if(uploadsInFlight){e.preventDefault();e.returnValue=""}});
async function createPost(){let file=$("mediaInput").files[0];const error=$("postError");error.textContent="";if(!file){error.textContent="Choose a photo or video first.";return}if(file.type&&!file.type.startsWith("image/")&&!file.type.startsWith("video/")){error.textContent="Only photos and videos are supported.";return}
  if(!file.type){const t={mp4:"video/mp4",m4v:"video/mp4",mov:"video/quicktime",webm:"video/webm","3gp":"video/3gpp",jpg:"image/jpeg",jpeg:"image/jpeg",png:"image/png",webp:"image/webp",gif:"image/gif"}[(file.name.split(".").pop()||"").toLowerCase()];if(t)file=new File([file],file.name,{type:t})}
  if(file.size>100*1024*1024){error.textContent="That file is over 100 MB. Trim it or pick a smaller one.";return}
  
  const caption=$("caption").value,localId="pending-"+Date.now(),previewUrl=URL.createObjectURL(file),isVideo=(file.type||"").startsWith("video/");
  closePost();show("feed",{keepScroll:true});
  const card=document.createElement("article");card.className="post pendingPost";card.id=localId;
  card.innerHTML=`<div class="postHead"><div class="userLink">${avatarHTML(currentUser)}<div class="postUser">${userTag(currentUser)}<small class="pendingLabel">Posting… 0%</small></div></div></div><div class="mediaWrap">${isVideo?`<video class="postMedia localPreview" src="${previewUrl}#t=0.1" muted playsinline preload="metadata"></video>`:`<img class="postMedia" src="${previewUrl}" alt="">`}<div class="uploadBar"><i></i></div></div>`;
  $("pendingPosts").prepend(card);$("feedEmpty").style.display="none";
  const label=card.querySelector(".pendingLabel"),bar=card.querySelector(".uploadBar i");
  const dropPreview=()=>{releaseVideos(card);try{URL.revokeObjectURL(previewUrl)}catch{}};
  uploadsInFlight++;
  try{const d=await uploadQueue.run(async()=>{label.textContent="Posting… 0%";const ready=await prepareMedia(file);const thumbJob=isVideo?createUploadVideoThumbnail(file):Promise.resolve("");const uploadId=await uploadChunks(ready,"post",{onProgress:p=>{label.textContent=`Posting… ${p}%`;bar.style.width=p+"%"}});label.textContent="Finishing…";const thumbnailDataUrl=await thumbJob;
      return withRetry(()=>postsApi({action:"finalizeUpload",uploadId,caption,contentType:ready.type||file.type||"application/octet-stream",thumbnailDataUrl}),4)},()=>{label.textContent="In queue…"});
    dropPreview();card.remove();if(d.post){feedPosts=[d.post,...feedPosts.filter(p=>p.id!==d.post.id)];rememberPosts([d.post]);if(!document.getElementById("post-"+d.post.id)){$("feedList").insertAdjacentHTML("afterbegin",postHTML(d.post));$("feedList").__h=null;observeFeedVideos($("feedList"))}}
    toast("Your post has been shared");profileData=null}
  catch(e){label.textContent="Upload failed";card.classList.add("failed");card.querySelector(".mediaWrap").insertAdjacentHTML("beforeend",`<div class="failBox"><b>${esc(e.message||"Upload failed")}</b><button class="btnGradient sm">Try again</button><button class="btnSoft sm">Discard</button></div>`);
    const [retry,discard]=card.querySelectorAll(".failBox button");retry.onclick=()=>{dropPreview();card.remove();const dt=new DataTransfer();dt.items.add(file);openPost();$("mediaInput").files=dt.files;previewMedia({target:$("mediaInput")});$("caption").value=caption};discard.onclick=()=>{dropPreview();card.remove()}}
  finally{uploadsInFlight--}}
async function withRetry(fn,tries=3){for(let i=0;;i++){try{return await fn()}catch(e){if(i>=tries-1||(e.status&&e.status<500&&e.status!==409&&e.status!==429))throw e;await sleep(800*2**i)}}}

/* =====================================================================
   Profiles
   ===================================================================== */
let profileTab="posts",profileData=null;
function profileHeader(u,own){
  const label=u.isFollowing?"Following":u.requestPending?"Requested":u.isPrivate?"Request":"Follow";
  const locked=u.isPrivate&&!own&&!u.isFollowing;
  const followers=u.followerCount??(u.followers||[]).length,following=u.followingCount??(u.following||[]).length;
  const isStaff=own&&["admin","kervo","developer"].includes(String(u.username||"").toLowerCase());
  const actions=own?`<button class="btnSoft grow" onclick="openEditProfile()">Edit profile</button><button class="btnSoft grow" onclick="openStoryComposer()">Add story</button>${isStaff?`<button class="btnGradient grow chModToolBtn" onclick="openStaffTools()"><span>⚒</span> Mod tools</button>`:""}`
    :currentUser?`${u.incomingRequest?`<button class="btnGradient grow" onclick="acceptFromProfile('${esc(u.username)}')">Confirm</button><button class="btnSoft grow" onclick="denyFromProfile('${esc(u.username)}')">Delete</button>`:""}<button id="followBtn" class="${u.isFollowing||u.requestPending?"btnSoft":"btnGradient"} grow" onclick="toggleFollow('${esc(u.username)}')">${label}</button><button class="btnSoft grow" onclick="openThread('${esc(u.username)}')">Message</button>`
    :`<button class="btnGradient grow" onclick="openAuth('login')">Follow</button>`;
  const hasStory=(window.storyGroups||[]).some(g=>g.username===u.username);
  // Top bar: name (tap to switch accounts on your own profile) on the left, three-line menu on the right.
  const top=own?`<div class="profileTopBar"><button class="acctSwitchBtn" onclick="openAccountSwitcher()" aria-label="Switch account"><h2>${userTag(u,"lg")}</h2>${icon("chevron","acctChev")}</button><div class="profileTopBtns"><button class="iconBtn" onclick="openPost()" aria-label="New post">${icon("plus")}</button><button class="iconBtn" onclick="openSheet(ownMenuHTML())" aria-label="Menu">${icon("menu")}</button></div></div>`
    :`<div class="profileTopBar"><h2>${userTag(u,"lg")}</h2></div>`;
  return `${top}<div class="profileHeader">
   <button class="profileAvatarBtn ${hasStory?"hasStory":""}" onclick="openProfileStory('${esc(u.username)}')" aria-label="View story"><span class="profileRing">${avatarHTML(u,"profileAvatarImg")}</span></button>
   <div class="stats"><span><b>${compact(u.postCount||0)}</b><i>posts</i></span><button ${locked?"disabled":""} onclick="showFollowers('${esc(u.username)}')"><b>${compact(followers)}</b><i>followers</i></button><button ${locked?"disabled":""} onclick="showFollowing('${esc(u.username)}')"><b>${compact(following)}</b><i>following</i></button></div>
  </div>
  <div class="profileBioBlock">${u.isPrivate?`<span class="profileTags"><span class="privateMark">${icon("lock")} Private</span></span>`:""}${u.bio?`<p class="profileBio" style="${bioStyle(u)}">${richText(u.bio)}</p>`:""}</div>
  <div class="profileActions">${actions}</div>
  <div class="profileTabs">${[["posts","grid","Posts"],["reels","reels","Reels"],...(own?[["saved","bookmark","Saved"]]:[])].map(([k,ic,l])=>`<button class="${profileTab===k?"active":""}" onclick="setProfileTab('${k}',${own})">${icon(ic)}<span>${l}</span></button>`).join("")}</div>`}
function ownMenuHTML(){return `<div class="sheetList">${isStaffUser(currentUser)?`<button onclick="closeSheet();openStaffTools()">Staff tools · Colorways & badges</button>`:""}<button onclick="closeSheet();openEditProfile()">Edit profile</button><button onclick="closeSheet();setProfileTab('saved',true)">Saved</button><button onclick="closeSheet();openStoryComposer()">Add to story</button><button onclick="closeSheet();openSupportChat()">Help & Support</button><button onclick="closeSheet();openAccountSwitcher()">Switch account</button><button class="danger" onclick="logout()">Log out</button><button onclick="closeSheet()">Cancel</button></div>`}
async function openSupportChat(){if(!currentUser){openAuth("login");return}if(String(currentUser.username||"").toLowerCase()==="support"){toast("You are already on the bot account.");return}try{show("messages");await openThread("kervobot")}catch(e){toast(e.message||"Could not open support chat")}}
async function setProfileTab(tab,own){profileTab=tab;const u=profileData;if(!u)return;const target=$(own?"myPosts":"userPosts");document.querySelectorAll(".profileTabs button").forEach(b=>b.classList.toggle("active",b.getAttribute("onclick").includes(`'${tab}'`)));
  if(u.isPrivate&&!own&&!u.isFollowing){target.innerHTML=`<div class="empty compact"><div class="emptyIcon">${icon("lock")}</div><h3>This account is private</h3><p class="muted">Follow this account to see their photos and videos.</p></div>`;return}
  if(tab==="saved"){target.dataset.contentScope="saved";target.scrollTop=0;target.innerHTML='<div class="spinner"></div>';try{const d=await getJSON("/.netlify/functions/posts?saved=1");const saved=(d.items||[]).filter(x=>x.savedKind!=="story");renderPostsGrid(saved,target,"Nothing saved yet");target.scrollTop=0;requestAnimationFrame(()=>{target.scrollTop=0;const grid=target.querySelector(".grid3");if(grid)grid.scrollTop=0})}catch(e){target.innerHTML=`<div class="empty compact"><h3>${esc(e.message)}</h3></div>`}return}
  const posts=(u.posts||[]).filter(p=>tab!=="reels"||p.type==="video");renderPostsGrid(posts,target,tab==="reels"?"No reels yet":own?"Share your first photo or video":"No posts yet")}
async function loadMyProfile(force=false){const card=$("profileCard");if(!force&&currentUser&&profileData&&String(profileData.username||"").toLowerCase()===String(currentUser.username||"").toLowerCase()&&card&&card.innerHTML.trim()&&$("myPosts")&&$("myPosts").innerHTML.trim())return;if(!currentUser){card.innerHTML='<div class="empty compact"><h3>Log in to view your profile</h3><button class="btnGradient" onclick="openAuth()">Log in</button></div>';$("myPosts").innerHTML="";return}
  if(!profileData||profileData.username!==currentUser.username){card.innerHTML=profileHeader(currentUser,true);$("myPosts").innerHTML='<div class="spinner"></div>'}
  try{const d=await getJSON("/.netlify/functions/posts?user="+encodeURIComponent(currentUser.username));const merged={...currentUser,...d,username:d.username||currentUser.username,avatarUrl:(d.avatarUrl||d.avatarData||currentUser.avatarUrl||currentUser.avatarData||""),avatarData:(d.avatarData||currentUser.avatarData||""),nameColor:d.nameColor||currentUser.nameColor,displayBadges:Array.isArray(d.displayBadges)?d.displayBadges:currentUser.displayBadges};/* Never let a missing avatar field from API wipe the PFP. */if(!merged.avatarUrl&&!merged.avatarData){merged.avatarUrl=currentUser.avatarUrl||"";merged.avatarData=currentUser.avatarData||""}currentUser={...currentUser,...merged,posts:undefined};if(merged.avatarUrl||merged.avatarData)rememberAvatar(merged.username,merged.avatarData||merged.avatarUrl);rememberUser(currentUser);profileData=merged;profileTab=profileTab==="saved"?"saved":"posts";card.innerHTML=profileHeader(merged,true);setProfileTab(profileTab,true)}catch(e){toast(e.message)}}
async function viewUser(username){username=String(username||"").toLowerCase();if(!username)return;closeSheet();if(currentUser&&username===currentUser.username){show("profile");return}
  VIEWS.forEach(v=>$(v)?.classList.toggle("hidden",v!=="userProfile"));currentView="userProfile";document.body.dataset.view="userProfile";document.querySelectorAll("[data-view]").forEach(b=>b.classList.remove("active"));scrollTo({top:0});
  $("userProfileCard").innerHTML=`<div class="profileHeader">${avatarHTML(username,"profileAvatarImg shimmer")}<div class="profileInfo"><h2>${userTag(username,"lg")}</h2></div></div>`;$("userPosts").innerHTML='<div class="spinner"></div>';
  try{const d=await getJSON("/.netlify/functions/posts?user="+encodeURIComponent(username));const merged={...d,username:d.username||username,avatarUrl:d.avatarUrl||avatarDir.get(username)||"",displayBadges:Array.isArray(d.displayBadges)?d.displayBadges:(nameDir.get(username)?.badges||[]),nameColor:d.nameColor||nameDir.get(username)?.c||"default"};if(merged.avatarUrl||merged.avatarData)rememberAvatar(merged.username,merged.avatarData||merged.avatarUrl);profileData=merged;profileTab="posts";$("userProfileCard").innerHTML=profileHeader(merged,false);setProfileTab("posts",false)}catch(e){$("userProfileCard").innerHTML=`<div class="empty compact"><h3>${e.status===404?"Sorry, this page isn't available.":esc(e.message)}</h3><button class="btnSoft" onclick="show('feed')">Back to home</button></div>`;$("userPosts").innerHTML=""}}
async function acceptFromProfile(username){try{await api("acceptRequest",{username});toast("Request confirmed");loadNotifications();viewUser(username)}catch(e){toast(e.message)}}
async function denyFromProfile(username){try{await api("denyRequest",{username});toast("Request deleted");loadNotifications();viewUser(username)}catch(e){toast(e.message)}}
async function toggleFollow(username){const btn=$("followBtn");if(!btn)return;if(btn.textContent==="Following"&&!confirm(`Unfollow ${username}?`))return;btn.disabled=true;try{const d=await api("follow",{username});btn.textContent=d.pending?"Requested":d.following?"Following":(profileData?.isPrivate?"Request":"Follow");btn.className=d.pending||d.following?"btnSoft":"btnGradient";if(d.following||d.following===false)viewUser(username)}catch(e){toast(e.message)}finally{btn.disabled=false}}
async function showFollowers(username){try{const d=await getJSON("/.netlify/functions/posts?user="+encodeURIComponent(username));peopleSheet("Followers",d.followers||[])}catch(e){toast(e.message)}}
async function showFollowing(username){try{const d=await getJSON("/.netlify/functions/posts?user="+encodeURIComponent(username));peopleSheet("Following",d.following||[])}catch(e){toast(e.message)}}
function peopleSheet(title,names){openSheet(`<div class="sheetTitle">${esc(title)}</div><div class="sheetPeople">${names.length?names.map(n=>`<button class="person" onclick="viewUser('${esc(n)}')">${avatarHTML(n)}<div class="personInfo"><b>${userTag(n)}</b></div></button>`).join(""):'<p class="muted center pad">No one yet.</p>'}</div>`)}
function openSheet(html){$("sheetBody").innerHTML=html;$("sheetModal").classList.add("show")}
function closeSheet(){$("sheetModal")?.classList.remove("show")}

/* =====================================================================
   Auth + edit profile
   ===================================================================== */
function openAuth(mode="login"){authMode=mode;$("authModal").classList.add("show");$("authError").textContent="";$("authUsername").value="";$("authPassword").value="";updateAuthUI();setTimeout(()=>$("authUsername").focus(),60)}
function closeAuth(){$("authModal").classList.remove("show");authAdding=false}
function toggleAuth(){authMode=authMode==="login"?"signup":"login";updateAuthUI()}
function updateAuthUI(){const s=authMode==="signup";$("authSubtitle").textContent=s?"Sign up to see photos, videos and lives from your friends.":"Welcome back! Log in with your username.";$("authButton").textContent=s?"Sign up":"Log in";$("authSwitch").innerHTML=s?"Have an account? <b>Log in</b>":"Don't have an account? <b>Sign up</b>";$("authPassword").autocomplete=s?"new-password":"current-password"}
async function submitAuth(){const username=$("authUsername").value.trim(),password=$("authPassword").value,error=$("authError");error.textContent="";if(!username||!password){error.textContent="Enter a username and password.";return}if(authMode==="signup"&&!/^[A-Za-z0-9_]{3,20}$/.test(username)){error.textContent="Username must be 3–20 characters using letters, numbers, or _.";return}if(authMode==="signup"&&password.length<8){error.textContent="Password must be at least 8 characters.";return}const b=$("authButton");b.disabled=true;b.textContent="Please wait…";
  try{const slot=slotForLogin(username);if(!slot){error.textContent="You can add up to "+MAX_ACCOUNTS+" accounts. Log out of one first.";return}
    const d=await api(authMode,{username,password,slot});const adding=authAdding;closeAuth();setActiveSlot(slot);if(d.access_token||d.refresh_token)saveSlotSession(slot,d.access_token,d.refresh_token);rememberAccount(d.user,slot);rememberUser(d.user);
    if(adding&&!d.recoveryCodes?.length){if(safeReload())return}   // clean slate for the newly active account
    currentUser=null;signedIn(d.user,false);if(d.recoveryCodes?.length)showRecoveryCodes(d.recoveryCodes);show("feed")}catch(e){error.textContent=e.message}finally{b.disabled=false;b.textContent=authMode==="signup"?"Sign up":"Log in"}}
function showRecoveryCodes(codes){openSheet(`<div class="sheetTitle">Save your recovery codes</div><p class="muted pad">Each code can reset your password once. Keep them somewhere safe — they won't be shown again.</p><pre class="codes">${codes.map(esc).join("\n")}</pre><div class="sheetList"><button onclick="navigator.clipboard?.writeText('${codes.join("\\n")}');toast('Copied')">Copy codes</button><button onclick="closeSheet()">I saved them</button></div>`)}
/* ---- Bio styling: font, colour, bold ---- */
const BIO_FONTS={default:{label:"Default",css:"inherit"},serif:{label:"Serif",css:"Georgia,'Times New Roman',serif"},mono:{label:"Monospace",css:"ui-monospace,SFMono-Regular,Menlo,Consolas,monospace"},hand:{label:"Handwritten",css:"'Segoe Print','Bradley Hand','Marker Felt','Comic Sans MS',cursive"},rounded:{label:"Rounded",css:"ui-rounded,'SF Pro Rounded','Varela Round','Nunito',system-ui,sans-serif"},display:{label:"Display",css:"'Trebuchet MS','Futura','Avenir Next',system-ui,sans-serif;letter-spacing:.04em"},typewriter:{label:"Typewriter",css:"'Courier New',Courier,monospace"}};
function bioStyle(u){const f=BIO_FONTS[u?.bioFont]||BIO_FONTS.default,col=HEX6.test(u?.bioColor||"")?readableHex(u.bioColor.toLowerCase()):"";return `font-family:${f.css};font-weight:${u?.bioBold?800:400};${col?`color:${col};`:""}`}
function applyBioFormUI(){const t=$("editBio"),f=$("bioFont"),c=$("bioColor"),b=$("bioBold");if(!t||!f||!c||!b)return;const st={bioFont:f.value,bioColor:c.dataset.set==="1"?c.value:"",bioBold:b.getAttribute("aria-pressed")==="true"};t.style.cssText=bioStyle(st)}
function initBioControls(){const f=$("bioFont"),c=$("bioColor"),b=$("bioBold"),r=$("bioColorReset");if(!f)return;
  f.innerHTML=Object.entries(BIO_FONTS).map(([k,v])=>`<option value="${k}">${v.label}</option>`).join("");
  f.value=BIO_FONTS[currentUser?.bioFont]?currentUser.bioFont:"default";
  const has=HEX6.test(currentUser?.bioColor||"");c.value=has?currentUser.bioColor:"#ffffff";c.dataset.set=has?"1":"0";
  b.setAttribute("aria-pressed",currentUser?.bioBold?"true":"false");b.classList.toggle("on",!!currentUser?.bioBold);
  f.onchange=applyBioFormUI;c.oninput=()=>{c.dataset.set="1";applyBioFormUI()};r.onclick=()=>{c.dataset.set="0";c.value="#ffffff";applyBioFormUI()};
  b.onclick=()=>{const on=b.getAttribute("aria-pressed")!=="true";b.setAttribute("aria-pressed",on);b.classList.toggle("on",on);applyBioFormUI()};applyBioFormUI()}
/* ---- Edit profile: name colour picker ---- */
function renderNameColorPicker(){const box=$("nameColorPicker"),input=$("nameColor");if(!box||!input||!currentUser)return;
  const val=input.value||"default",isF=founder(currentUser.username),defVal=isF?"plain":"default",staff=["admin","kervo","developer"].includes(String(currentUser.username||"").toLowerCase()),unlocked=new Set(Array.isArray(currentUser.unlockedColorways)?currentUser.unlockedColorways:[]),canUse=v=>!/^anim-|^rainbow$/.test(v)||staff||unlocked.has(v);
  if(!canUse(val)){input.value=defVal;}
  const isHex=HEX6.test(val)||!!LEGACY_NAME_COLORS[val],hex=HEX6.test(val)?val:(LEGACY_NAME_COLORS[val]||"#ff4fa3");
  const sw=(v,label,inner)=>`<button type="button" class="ncSwatch ${val===v||(v===defVal&&val==="default"&&!isF)?"on":""}" data-nc-val="${v}" aria-label="${label}" aria-pressed="${val===v}">${inner}<small>${label}</small></button>`;
  box.innerHTML=`<div class="ncRow">${sw(defVal,"Default",`<span class="ncDot ncDefault">Aa</span>`)}${(canUse("rainbow")?sw("rainbow","Rainbow",`<span class="ncDot"><span class="rainbowName">Aa</span></span>`):"")}${Object.entries(NAME_ANIMS).filter(([id])=>canUse(id)).map(([id,a])=>sw(id,a.label,`<span class="ncDot"><span class="animName ${id}" style="${nameParts(id).style}">Aa</span></span>`)).join("")}</div>
  <div class="ncCustom ${isHex?"on":""}"><label class="ncPickWrap" aria-label="Pick any colour"><input type="color" id="ncPick" value="${hex}"><span>Custom colour</span></label><input id="ncHex" class="ncHex" maxlength="7" spellcheck="false" autocapitalize="off" placeholder="#ff4fa3" value="${isHex?hex:""}"></div>
  <div class="ncPreview"><span>Preview</span><span id="ncPreviewName"></span></div>`;
  const setVal=v=>{input.value=v;renderNameColorPicker()};
  box.querySelectorAll("[data-nc-val]").forEach(b=>b.onclick=()=>setVal(b.dataset.ncVal));
  const pick=$("ncPick"),hexIn=$("ncHex");
  pick.oninput=()=>{input.value=pick.value;hexIn.value=pick.value;paintNcPreview();box.querySelectorAll(".ncSwatch").forEach(x=>x.classList.remove("on"));box.querySelector(".ncCustom").classList.add("on")};
  hexIn.oninput=()=>{let v=hexIn.value.trim();if(v&&v[0]!=="#")v="#"+v;if(HEX6.test(v)){input.value=v.toLowerCase();pick.value=v.toLowerCase();paintNcPreview();box.querySelectorAll(".ncSwatch").forEach(x=>x.classList.remove("on"));box.querySelector(".ncCustom").classList.add("on")}};
  paintNcPreview()}
function paintNcPreview(){const el=$("ncPreviewName");if(!el||!currentUser)return;const v=$("nameColor").value||"default",p=nameParts(v==="default"&&founder(currentUser.username)?"rainbow":v);el.className=p.cls;el.style.cssText=p.style;el.style.fontWeight="800";const chosen=[...document.querySelectorAll(".badgeEquipChoice:checked")].map(x=>x.value).slice(0,1);el.innerHTML=chosen.map(k=>k==="admin"?`<span class="editBadgePreviewAdmin" data-badge-name="Admin">⚙️</span>`:k==="mod"?`<span class="editBadgePreviewAdmin" data-badge-name="Mod">🛡</span>`:`<img class="editBadgePreviewArt" src="badges/${k==="developer"?"prismatic":k}.png" alt="" title="${esc(badgeMeta()[k]?.label||k)}">`).join("")+esc(currentUser.username)}
function badgeMeta(){return {nebula_crown:{label:"Nebula Crown",glyph:"✦",art:"cosmic"},solar_crown:{label:"Solar Crown",glyph:"☀",art:"gold"},emerald_dragon:{label:"Emerald Dragon",glyph:"◆",art:"dev"},ocean_sapphire:{label:"Ocean Sapphire",glyph:"◈",art:"prism"},violet_phoenix:{label:"Violet Phoenix",glyph:"✧",art:"heart"},founder:{label:"Founder",glyph:"1st",art:"founder"},annmaries2026:{label:"2026",glyph:"26",art:"year26"},cosmic_elite:{label:"Cosmic Elite",glyph:"🦄",art:"unicorn"},heart_creatorhub:{label:"Heart of CreatorHub",glyph:"♥",art:"heart"},prismatic:{label:"Prismatic",glyph:"✧",art:"prism"},staff:{label:"Staff",glyph:"⛏",art:"staff"},admin:{label:"Admin",glyph:"⚙",art:"admin"},mod:{label:"Mod",glyph:"🔨",art:"mod"},bot:{label:"Bot",glyph:"🤖",art:"bot"},developer:{label:"Developer",glyph:"⌘",art:"dev"},verified_alt:{label:"Verified Creator",glyph:"✓",art:"verifiedAlt"},creator_mosaic:{label:"Hub Pulse",glyph:"✥",art:"mosaic"},creator_spark:{label:"Stage Light",glyph:"✧",art:"spark"},creator_wave:{label:"Stream Flow",glyph:"◉",art:"wave"},creator_prism:{label:"Creator Seal",glyph:"♜",art:"prismNew"},creator_bloom:{label:"Stream Star",glyph:"✿",art:"bloom"},tropical_palms:{label:"Tropical Palms",glyph:"🌴",art:"palms"},iced_out:{label:"Iced Out",glyph:"❄",art:"iced"}}}
function renderBadgeInventory(){const box=$("badgeInventoryEditor");if(!box||!currentUser)return;const staff=isStaffUser(currentUser),all=badgeMeta();const username=String(currentUser.username||"").toLowerCase();const roleExtras=username==="developer"?["developer","admin","mod","staff"]:username==="admin"?["admin","mod","staff"]:username==="support"?["mod","staff"]:username==="tester"?["admin","mod"]:["staff","mod"];
  const owned=[...new Set([...(Array.isArray(currentUser.awardedBadges)?currentUser.awardedBadges:[]),...(staff?["founder","annmaries2026","cosmic_elite","heart_creatorhub","prismatic","tropical_palms","iced_out","nebula_crown","solar_crown","emerald_dragon","ocean_sapphire","violet_phoenix","creator_mosaic","creator_spark","creator_wave","creator_prism","creator_bloom","verified_alt",...roleExtras]:[])])].filter(k=>all[k]);const maxBadges=1;const previous=Array.isArray(currentUser.displayBadges)?currentUser.displayBadges:[];const selected=previous.filter(x=>owned.includes(x)).slice(0,maxBadges);currentUser.displayBadges=selected;if(previous.length>selected.length){const normalized=[...selected];api("updateProfile",{username:currentUser.username,displayBadges:normalized}).then(d=>{if(currentUser&&currentUser.username===d?.user?.username){currentUser.displayBadges=Array.isArray(d.user.displayBadges)?d.user.displayBadges:normalized;rememberUser(currentUser);rememberNameColor(currentUser.username,currentUser.nameColor,currentUser.displayBadges)}}).catch(()=>{});}box.innerHTML=`<h3>Badge collection</h3><p class="hint">Tap any badge to equip it beside your name. Choosing another badge replaces the current one. ${owned.length?"":"Badges awarded by staff will appear here."}</p>${owned.length?`<div class="badgeInventory">${owned.map(k=>{const b=all[k];return `<label class="badgeItem"><input type="checkbox" class="badgeEquipChoice" value="${k}" ${selected.includes(k)?"checked":""} onchange="limitBadgeChoices(this);paintNcPreview()"><span class="chAwardBadge chBadge-${k} badgeArt-${b.art}" data-badge-name="${b.label}">${k==="admin"?`<span class="adminGearEmoji" aria-hidden="true">⚙️</span>`:k==="mod"?`<span class="modHammerMark" aria-hidden="true">🔨</span>`:k==="bot"?`<span class="botBadgeMark" aria-hidden="true">🤖</span>`:k==="verified_alt"?`<span class="verifiedAltMark" aria-hidden="true">✓</span>`:`<img class="badgeImageArt" src="badges/${k==="staff"?"staff":k==="developer"?"prismatic":k}.png" alt="" aria-hidden="true" loading="lazy">`}</span><strong>${b.label}</strong></label>`}).join("")}</div>`:`<div class="noBadgesYet">No badges yet</div>`}`}
let badgeSaveTimer=null,badgeSaveVersion=0,badgeSaveChain=Promise.resolve(),badgeSavePending=false;
function limitBadgeChoices(el){
  if(!currentUser)return;
  const checks=[...document.querySelectorAll(".badgeEquipChoice")];
  // A badge collection is a picker: tapping a badge equips it and replaces the previous one.
  if(el?.checked)checks.forEach(c=>{if(c!==el)c.checked=false});
  const saved=checks.filter(x=>x.checked).map(x=>x.value).slice(0,1);
  currentUser.displayBadges=saved;rememberUser(currentUser);rememberNameColor(currentUser.username,currentUser.nameColor,saved);paintNcPreview();
  badgeSavePending=true;clearTimeout(badgeSaveTimer);const version=++badgeSaveVersion;
  badgeSaveTimer=setTimeout(()=>{
    badgeSaveChain=badgeSaveChain.catch(()=>{}).then(async()=>{
      if(version!==badgeSaveVersion)return;
      const snapshot=[...(currentUser?.displayBadges||[])].slice(0,1);
      try{
        const d=await api("updateProfile",{username:currentUser.username,displayBadges:snapshot});
        if(version!==badgeSaveVersion)return;
        const returned=d?.user&&Array.isArray(d.user.displayBadges)?d.user.displayBadges:null;
        if(returned&&JSON.stringify(returned.slice(0,1))!==JSON.stringify(snapshot))throw new Error("Server did not confirm the latest badge selection");
        currentUser.displayBadges=snapshot;badgeSavePending=false;rememberUser(currentUser);rememberNameColor(currentUser.username,currentUser.nameColor,snapshot);
        document.querySelectorAll(".badgeEquipChoice").forEach(c=>c.checked=snapshot.includes(c.value));
        toast(snapshot.length?"Badge equipped":"Badge removed");
      }catch(e){badgeSavePending=true; if(version===badgeSaveVersion){console.warn("CreatorHub badge equip save failed",e)}}
    });
  },180);
}
function openEditProfile(){if(!currentUser)return;$("editUsername").value=currentUser.username;$("editBio").value=currentUser.bio||"";$("newPassword").value="";$("currentPassword").value="";$("editError").textContent="";$("editAvatarPreview").innerHTML=avatarHTML(currentUser,"editAvatar");$("privateAccount").checked=!!currentUser.isPrivate;const color=$("nameColor");if(color){let nc=currentUser.nameColor||(founder(currentUser.username)?"rainbow":"default");if(/^anim-/.test(nc)&&!NAME_ANIMS[nc])nc="default";color.value=nc}renderNameColorPicker();initBioControls();renderBadgeInventory();$("editAvatarPreview").onclick=()=>document.querySelector("#editProfileModal .avatarChoose input").click();$("editProfileModal").classList.add("show")}
function closeEditProfile(){$("editProfileModal").classList.remove("show")}
async function openStaffTools(){
  if(!currentUser||!isStaffUser(currentUser))return toast("Staff access required");
  let root=document.getElementById("chStaffTools");if(!root){root=document.createElement("div");root.id="chStaffTools";root.className="modal";root.innerHTML=`<div class="modalCard chStaffCard"><div class="chStaffTop"><div><span class="chStaffEyebrow">CREATORHUB · CONTROL CENTER</span><h2>Staff tools</h2><p>Manage account rewards and access in one place.</p></div><button class="iconBtn chStaffClose" aria-label="Close staff tools" onclick="document.getElementById('chStaffTools').classList.remove('show')">✕</button></div><div class="chStaffSearchWrap"><span aria-hidden="true">⌕</span><input id="chStaffSearch" class="input chStaffSearch" placeholder="Search by username…" autocomplete="off"><small>Search for an account to manage badges or name colors.</small></div><div id="chStaffResults" class="chStaffResults"></div></div>`;document.body.appendChild(root)}
  root.classList.add("show");const input=root.querySelector("#chStaffSearch"),results=root.querySelector("#chStaffResults");
  const colors=["rainbow","anim-fire","anim-ocean","anim-sunset","anim-neon","anim-gold","anim-ice","anim-cotton-candy","anim-galaxy","anim-emerald","anim-rose","anim-prism"];
  const badges=Object.fromEntries(Object.entries(badgeMeta()).filter(([k])=>k!=="halloween_nights").map(([k,v])=>[k,v.label]));
  const RECENT_MOD_KEY="ch_mod_recent_user_v1";
  const load=async()=>{const query=input.value.trim();if(query.length>=2){try{localStorage.setItem(RECENT_MOD_KEY,query.replace(/^@/,""))}catch{}}results.innerHTML='<p class="muted">Searching…</p>';try{const d=await api("stafftools",{op:"list",query});const users=d.users||[];const recent=(()=>{try{return localStorage.getItem(RECENT_MOD_KEY)||""}catch{return ""}})();users.sort((a,b)=>{const ar=String(a.username||"").toLowerCase()===recent.toLowerCase()?0:1,br=String(b.username||"").toLowerCase()===recent.toLowerCase()?0:1;return ar-br});results.innerHTML=users.map(u=>`<section class="chStaffUser"><div class="chStaffUserHead"><span class="chStaffAvatar">${esc(String(u.username||"?").slice(0,1).toUpperCase())}</span><div><b>@${esc(u.username)}</b><small>Account rewards & permissions</small></div></div><div class="chStaffStatus"><span><small>Unlocked colors</small><b>${(u.unlockedColorways||[]).length}</b></span><span><small>Earned badges</small><b>${(u.awardedBadges||[]).length}</b></span></div><div class="chStaffField"><label for="c-${esc(u.username)}">Name color</label><select class="input" id="c-${esc(u.username)}">${`<option value="default" ${String(u.nameColor||"default")==="default"?"selected":""}>default</option>`+colors.map(c=>`<option value="${c}" ${String(u.nameColor||"default")===c?"selected":""}>${c}</option>`).join("")}</select><div class="chStaffButtons"><button class="btnGradient sm" onclick="staffAward('${esc(u.username)}','color',document.getElementById('c-${esc(u.username)}').value,true)">Grant color</button><button class="btnSoft sm" onclick="staffAward('${esc(u.username)}','color',document.getElementById('c-${esc(u.username)}').value,false)">Revoke</button></div></div><div class="chStaffField"><label for="b-${esc(u.username)}">Collectible badge</label><select class="input" id="b-${esc(u.username)}">${Object.entries(badges).map(([k,v])=>`<option value="${k}" ${(Array.isArray(u.displayBadges)&&u.displayBadges.includes(k))||(Array.isArray(u.awardedBadges)&&u.awardedBadges.includes(k)&&!(u.displayBadges||[]).length)?"selected":""}>${v}</option>`).join("")}</select><div class="chStaffButtons"><button class="btnGradient sm" onclick="staffAward('${esc(u.username)}','badge',document.getElementById('b-${esc(u.username)}').value,true)">Grant badge</button><button class="btnSoft sm" onclick="staffAward('${esc(u.username)}','badge',document.getElementById('b-${esc(u.username)}').value,false)">Revoke</button></div></div><details class="chStaffDetails"><summary>Current unlocks</summary><p>Colors: ${(u.unlockedColorways||[]).map(esc).join(", ")||"None"}</p><p>Badges: ${(u.awardedBadges||[]).map(x=>esc(badges[x]||x)).join(", ")||"None"}</p></details></section>`).join("")||'<div class="chStaffEmpty"><b>No accounts found</b><p>Try a different username.</p></div>'}catch(e){results.innerHTML=`<p class="muted">${esc(e.message)}</p>`}};
  input.oninput=()=>{clearTimeout(window.chStaffTimer);window.chStaffTimer=setTimeout(load,250)};await load();
}
async function staffAward(username,type,value,grant){try{await api("stafftools",{op:(type==="color"?(grant?"grantcolor":"revokecolor"):(grant?"grantbadge":"revokebadge")),username,...(type==="color"?{color:value}:{badge:value})});toast(grant?"Award granted":"Award revoked");await openStaffTools()}catch(e){toast(e.message)}}

let pendingAvatarData="";
function chooseAvatar(e){const f=e.target.files[0];if(!f||!f.type.startsWith("image/"))return;const reader=new FileReader();reader.onload=()=>{const img=new Image();img.onload=()=>{const size=320,canvas=document.createElement("canvas");canvas.width=size;canvas.height=size;const ctx=canvas.getContext("2d"),side=Math.min(img.width,img.height),sx=(img.width-side)/2,sy=(img.height-side)/2;ctx.drawImage(img,sx,sy,side,side,0,0,size,size);pendingAvatarData=canvas.toDataURL("image/jpeg",.82);$("editAvatarPreview").innerHTML=avatarHTML({username:currentUser.username,avatarData:pendingAvatarData},"editAvatar")};img.src=reader.result};reader.readAsDataURL(f)}
async function saveProfile(){const button=$("saveProfileButton"),error=$("editError"),username=$("editUsername").value.trim(),password=$("newPassword").value;error.textContent="";button.disabled=true;button.textContent="Saving…";
  try{const selectedBadges=(Array.isArray(currentUser.displayBadges)?currentUser.displayBadges:[]).slice(0,1);const selectedColor=$("nameColor")?.value||"default";const staffColors=isStaffUser(currentUser);if((/^anim-|^rainbow$/.test(selectedColor))&&!staffColors&&!(currentUser.unlockedColorways||[]).includes(selectedColor)){throw new Error("Animated name colors must be unlocked by staff first.")}const d=await api("updateProfile",{username,password,currentPassword:$("currentPassword").value,avatarData:pendingAvatarData,isPrivate:$("privateAccount").checked,nameColor:$("nameColor")?.value||"default",bio:$("editBio")?.value||"",bioFont:$("bioFont")?.value||"default",bioColor:$("bioColor")?.dataset.set==="1"?$("bioColor").value:"",bioBold:$("bioBold")?.getAttribute("aria-pressed")==="true",displayBadges:selectedBadges});currentUser={...currentUser,...d.user,displayBadges:Array.isArray(d.user?.displayBadges)?d.user.displayBadges:selectedBadges};rememberUser(currentUser);rememberNameColor(currentUser.username,currentUser.nameColor);pendingAvatarData="";setAccount(currentUser);closeEditProfile();toast(d.usernameChanged?"Profile updated — username changed":"Profile updated");profileData=null;await loadMyProfile()}
  catch(e){error.textContent=e.message}finally{button.disabled=false;button.textContent="Submit"}}

/* =====================================================================
   Notifications (one cheap poll, paused when the tab is hidden)
   ===================================================================== */
let transientQueue=[],transientActive=false,transientTimer=null;
function isOpenDmWith(username){return !!username&&currentThreadUser.toLowerCase()===String(username).toLowerCase()&&!$("messages")?.classList.contains("hidden")&&!$("messageThread")?.classList.contains("hidden")}
function showTransientNotification(n){
  /* Header toasts: follows / requests / comments only — never DMs or likes spam */
  if(!["follow","follow_request","comment","follow_accepted"].includes(n.type))return;
  if(!notificationPrimed)return;
  transientQueue.push(n);
  if(!transientActive)showNextTransient();
}
function dismissTransient(){const box=$("transientNotifications"),b=box?.querySelector(".transientNotification");clearTimeout(transientTimer);if(!b){showNextTransient();return}b.classList.add("out");setTimeout(()=>{box.innerHTML="";showNextTransient()},220)}
function showNextTransient(){const box=$("transientNotifications");if(!box)return;clearTimeout(transientTimer);const n=transientQueue.shift();if(!n){box.innerHTML="";transientActive=false;return}transientActive=true;
  const who=n.fromUser||n.from,isMsg=n.type==="message";
  const preview=isMsg?(n.messageType==="video"?"Sent a video":n.messageType==="image"?"Sent a photo":(n.text||"Sent you a message")):(n.type==="like"?"liked your post":n.type==="comment"?(n.text?"commented: "+n.text:"commented on your post"):"started following you");
  box.innerHTML=`<div class="transientNotification ${isMsg?"isMessage":""}" role="button" tabindex="0">${avatarHTML(who,"transientAvatar")}<span class="transientText"><b>${userTag(who)}</b><small>${isMsg?esc(preview):esc(preview)}</small></span><span class="transientIcon">${isMsg?icon("send"):n.type==="follow"?icon("user"):n.type==="comment"?iconFill("comment"):iconFill("heart")}</span></div>`;
  const el=box.querySelector(".transientNotification");let sy=null;
  const open=()=>{if(isMsg)openThread(n.from);else if(n.postId)openPostDetail(n.postId);else if(n.from)viewUser(n.from);dismissTransient()};
  el.addEventListener("click",()=>{if(el.dataset.swiped)return;open()});
  el.addEventListener("pointerdown",e=>{sy=e.clientY;clearTimeout(transientTimer)});
  el.addEventListener("pointermove",e=>{if(sy!==null&&e.clientY-sy<-14){el.dataset.swiped="1";sy=null;dismissTransient()}});
  el.addEventListener("pointerup",()=>{if(sy!==null&&!el.dataset.swiped)transientTimer=setTimeout(dismissTransient,2200);sy=null});
  transientTimer=setTimeout(dismissTransient,4200)}
/* New direct messages arrive as a top banner, just like follows/likes. Seen-keys stop the same message from popping twice. */
const dmBannerSeen=new Set();let dmBannerPrimed=false;
function handleDmBanners(list){
  /* DMs stay in Messages only — do not push into Activity / header toasts */
  if(!Array.isArray(list))return;
  for(const m of list){dmBannerSeen.add(m.from+"|"+m.createdAt)}
  dmBannerPrimed=true;
}
/* ---- Polling that adapts: fast while you're active, slow when you're idle or the tab is hidden, jittered, backs off on errors ---- */
let lastActive=Date.now();
["pointerdown","keydown","touchstart","scroll","wheel"].forEach(ev=>addEventListener(ev,()=>{lastActive=Date.now()},{passive:true,capture:true}));
const jitter=ms=>Math.round(ms*(0.85+Math.random()*0.3));
function pollDelay(base,failures=0){const idle=Date.now()-lastActive;let ms=base*2**Math.min(failures,4);if(document.hidden)ms=Math.max(ms,30000);else if(idle>600000)ms=Math.max(ms,30000);else if(idle>120000)ms=Math.max(ms,12000);return jitter(Math.min(ms,60000))}
function startNotificationWatcher(){clearTimeout(notificationTimer);const tick=async()=>{if(!currentUser)return;if(!document.hidden)await loadNotifications(true);notificationTimer=setTimeout(tick,pollDelay(4000,notificationFails))};notificationTimer=setTimeout(tick,1500)}
function setBadges(unread,dm){$("notifDot")?.classList.toggle("hidden",!unread);$("mNotifDot")?.classList.toggle("hidden",!unread);document.querySelectorAll("[data-view='notifications']").forEach(t=>t.classList.toggle("hasUnread",!!unread));for(const id of ["dmBadge","mDmBadge"]){const b=$(id);if(b){b.textContent=dm>9?"9+":String(dm||"");b.classList.toggle("hidden",!dm)}}}
function notifText(n){
  if(n.type==="follow")return "started following you.";
  if(n.type==="follow_accepted")return "accepted your follow request.";
  if(n.type==="follow_request")return "requested to follow you.";
  if(n.type==="comment")return (n.text?"commented:":"commented on your post.")+(n.text?`<span class="notifQuote">${richText(n.text)}</span>`:"");
  if(n.type==="message")return n.text?`sent you a message: <span class="notifQuote">${richText(String(n.text).slice(0,80))}</span>`:"sent you a message.";
  if(n.type==="like")return "liked your post.";
  return "sent an update.";
}
function notifBucket(d){const s=(Date.now()-new Date(d))/1000;return s<86400?"Today":s<604800?"This week":"Earlier"}
async function loadNotifications(poll=false){const list=$("notificationList");if(!currentUser){list.innerHTML='<div class="empty"><h3>Log in to see notifications</h3></div>';return}
  try{const d=await api("notifications",poll&&notificationVersion!==null?{since:notificationVersion}:{});notificationFails=0;setBadges(d.unread,d.dmUnread);handleDmBanners(d.dmLatest);if(d.unchanged)return;notificationVersion=d.v??null;
    let items=d.notifications||[];
    /* Activity tab: follows, friend requests, comments only (no DMs, likes, story replies) */
    items=items.filter(n=>["follow","follow_request","follow_accepted","comment"].includes(n.type));
    const incoming=items.filter(n=>!notificationSeenIds.has(n.id));
    const renderKey=items.map(n=>`${n.id}:${n.read?1:0}`).join("|");if(poll&&list.dataset.renderKey===renderKey){items.forEach(n=>notificationSeenIds.add(n.id));notificationPrimed=true;return}
    list.dataset.renderKey=renderKey;
    if(notificationPrimed&&poll)incoming.filter(n=>["follow","follow_request","comment","follow_accepted"].includes(n.type)).slice(0,3).reverse().forEach(showTransientNotification);
    items.forEach(n=>notificationSeenIds.add(n.id));notificationPrimed=true;
    const requests=items.filter(n=>n.type==="follow_request"),rest=items.filter(n=>n.type!=="follow_request");let lastBucket="";
    list.innerHTML=(requests.length?`<div class="notifGroup">Follow requests</div>${requests.map(n=>`<div class="notification ${n.read?"":"unread"}"><button class="userLink" onclick="viewUser('${esc(n.from)}')">${avatarHTML(n.fromUser||n.from,"notifAvatar")}<span><b>${userTag(n.fromUser||n.from)}</b> ${notifText(n)} <small>${timeAgo(n.createdAt)}</small></span></button><div class="requestActions"><button class="btnGradient sm" onclick="handleRequest('${esc(n.from)}','acceptRequest')">Confirm</button><button class="btnSoft sm" onclick="handleRequest('${esc(n.from)}','denyRequest')">Delete</button></div></div>`).join("")}`:"")+
      rest.map(n=>{const b=notifBucket(n.createdAt),head=b!==lastBucket?`<div class="notifGroup">${b}</div>`:"";lastBucket=b;return head+`<button class="notification ${n.read?"":"unread"}" onclick="${n.postId?`openPostDetail('${esc(n.postId)}')`:`viewUser('${esc(n.from)}')`}">${avatarHTML(n.fromUser||n.from,"notifAvatar")}<span><b>${userTag(n.fromUser||n.from)}</b> ${notifText(n)} <small>${timeAgo(n.createdAt)}</small></span>${n.type==="like"?`<span class="notifIcon like">${iconFill("heart")}</span>`:n.type==="comment"?`<span class="notifIcon">${iconFill("comment")}</span>`:n.type==="follow"||n.type==="follow_request"?`<span class="notifIcon">${icon("user")}</span>`:""}${n.postId?`<span class="notifPostPreview">${(()=>{const p=postIndex.get(String(n.postId));if(!p)return "";const u=window.creatorHubApiUrl(p.thumbnailUrl||p.thumbnail||p.previewUrl||p.mediaUrl||"");return p.type==="video"?`<img src="${esc(u)}" loading="lazy" alt="Video preview">`:u?`<img src="${esc(u)}" loading="lazy" alt="Post preview">`:""})()}</span>`:""}</button>`}).join("")||
      (!requests.length?`<div class="empty"><div class="emptyIcon">${icon("heart")}</div><h3>Activity on your posts</h3><p class="muted">When someone likes, comments or follows you, you'll see it here.</p></div>`:"")}
  catch(e){notificationFails=Math.min(notificationFails+1,3)}}
async function handleRequest(username,action){
  const list=$("notificationList");
  const norm=v=>String(v||"").replace(/^@/,"").trim().toLowerCase();
  const requestRow=[...(list?.querySelectorAll(".notification")||[])].find(row=>row.querySelector(".requestActions")&&norm(row.querySelector(".userLink")?.getAttribute("onclick")?.match(/viewUser\('([^']+)'\)/)?.[1])===norm(username));
  const buttons=requestRow?.querySelectorAll("button");
  if(buttons)buttons.forEach(b=>b.disabled=true);
  try{
    const result=await api(action,{username});
    toast(action==="acceptRequest"?"Request confirmed":"Request deleted");
    // Remove this exact request row immediately so stale/cached notification data
    // cannot leave Confirm/Delete visible for this account (including Kervo).
    requestRow?.remove();
    notificationVersion=null;
    await loadNotifications();
    if(action==="acceptRequest"&&list){
      // Remove any stale duplicate request rows for the same username after refresh.
      [...list.querySelectorAll(".notification")].forEach(row=>{
        const link=row.querySelector(".userLink");
        const match=link?.getAttribute("onclick")?.match(/viewUser\('([^']+)'\)/);
        if(row.querySelector(".requestActions")&&match&&norm(match[1])===norm(username))row.remove();
      });
      // Ensure the accepted request is represented as a normal follow activity,
      // preserving the avatar and avoiding duplicate rows.
      const hasFollow=[...list.querySelectorAll(".notification")].some(row=>!row.querySelector(".requestActions")&&norm(row.textContent).includes(norm(username))&&row.textContent.toLowerCase().includes("started following you"));
      if(!hasFollow){
        const empty=list.querySelector(".empty");if(empty)empty.remove();
        const follow=document.createElement("button");follow.className="notification";follow.innerHTML=`${avatarHTML(username,"notifAvatar")}<span><b>${userTag(username)}</b> started following you. <small>Just now</small></span>`;follow.onclick=()=>viewUser(username);list.prepend(follow);
      }
    }
    if(action==="denyRequest"){
      [...(list?.querySelectorAll(".notification")||[])].forEach(row=>{const match=row.querySelector(".userLink")?.getAttribute("onclick")?.match(/viewUser\('([^']+)'\)/);if(row.querySelector(".requestActions")&&match&&norm(match[1])===norm(username))row.remove()});
    }
  }catch(e){if(buttons)buttons.forEach(b=>b.disabled=false);toast(e.message)}
}
async function markNotificationsRead(){if(!currentUser)return;try{await api("readNotifications");setBadges(0,Number($("dmBadge")?.textContent)||0)}catch(e){}}

/* Compact Instagram-style DM typing indicator */
(function(){if(document.getElementById("chTypingDotsStyle"))return;const st=document.createElement("style");st.id="chTypingDotsStyle";st.textContent=`.typingIndicator{display:flex;align-items:center;gap:3px;width:max-content;min-width:0;padding:7px 10px;margin:4px 0 8px 12px;border-radius:14px;background:#24202f;border:1px solid #383047;height:25px;box-sizing:border-box;color:#d9c9ff}.typingIndicator.hidden{display:none!important}.typingIndicator span{display:block;width:5px;height:5px;border-radius:50%;background:linear-gradient(135deg,#b54dff,#ff4fa0);opacity:.55;animation:chTypingBounce .78s infinite cubic-bezier(.2,.7,.3,1)}.typingIndicator span:nth-child(2){animation-delay:.14s}.typingIndicator span:nth-child(3){animation-delay:.28s}@keyframes chTypingBounce{0%,60%,100%{transform:translateY(0);opacity:.4}30%{transform:translateY(-5px);opacity:1}}`;document.head.appendChild(st)})();

/* =====================================================================
   CreatorHub Live
   ===================================================================== */
async function liveApi(method,body={},params=""){
  const opts={method,headers:{"Content-Type":"application/json"}};
  if(method!=="GET")opts.body=JSON.stringify(body);
  const r=await fetch("/.netlify/functions/live"+(params?`?${params}`:""),opts);
  const d=await readJSON(r);
  if(!r.ok){const e=new Error(d.error||"Live service error.");e.status=r.status;throw e}
  return d;
}
function openLiveStart(){if(!currentUser){openAuth("login");return}$("liveStartError").textContent="";$("liveTitle").value=`${currentUser.username}'s live`;$("liveStartModal").classList.add("show")}
function closeLiveStart(){$("liveStartModal").classList.remove("show")}
async function loadLiveNow(){const box=$("liveNow");if(!box||!currentUser){if(box)box.innerHTML="";return}try{const d=await liveApi("GET",{},"action=list"),rooms=d.rooms||[];
  setHTML(box,rooms.length?`<div class="liveNowHead"><span class="livePill">LIVE</span><b class="shineText">Live now</b></div><div class="liveCircleRow">${rooms.map(r=>`<button class="liveCircleCard" onclick="joinLive('${esc(r.id)}')"><span class="liveCircleRing">${avatarHTML({username:r.host,avatarUrl:r.avatarUrl},"liveCircleAvatar")}</span><strong>LIVE</strong><span class="liveCircleLabel">${userTag(liveUser(r))}</span></button>`).join("")}</div>`:"")}catch(e){}}
async function startLive(){
  if(liveStarting)return;if(!currentUser){openAuth("login");return}
  const error=$("liveStartError"),camera=$("liveCamera").checked,mic=$("liveMic").checked;error.textContent="";
  if(!camera&&!mic){error.textContent="Turn on the camera or microphone to start a live.";return}
  liveStarting=true;
  try{
    if(!navigator.mediaDevices?.getUserMedia)throw new Error("Camera and microphone access are not supported in this browser.");
    try{liveStream=await navigator.mediaDevices.getUserMedia({video:camera?{facingMode:"user",width:{ideal:960},height:{ideal:540},frameRate:{ideal:24,max:30}}:false,audio:mic?{echoCancellation:true,noiseSuppression:true}:false})}
    catch(err){if(camera&&err&&/Overconstrained|Constraint/i.test(err.name+err.message))liveStream=await navigator.mediaDevices.getUserMedia({video:true,audio:mic});else if(err&&err.name==="NotAllowedError")throw new Error("Camera/microphone permission was blocked. Allow access in your browser settings and try again.");else if(err&&err.name==="NotFoundError")throw new Error("No camera or microphone was found on this device.");else throw err}
    const d=await liveApi("POST",{action:"create",title:$("liveTitle").value});
    liveRoom=d.room;liveRole="host";window.liveArchiveIndex=0;startLiveRecording();closeLiveStart();await openLiveUI();
    getRtcConfig().then(()=>{if(rtcConfigCache&&!rtcConfigCache.turn&&!liveTurnHinted){liveTurnHinted=true;toast("Tip: viewers on mobile data may not connect until a TURN relay is set up (see README).")}}).catch(()=>{});
  }catch(e){if(liveStream){liveStream.getTracks().forEach(t=>t.stop());liveStream=null}error.textContent=e.message}
  finally{liveStarting=false}
}
async function joinLive(roomId){
  if(!currentUser){openAuth("login");return}
  if(liveJoining)return;liveJoining=true;
  try{
    if(liveRoom){if(liveRoom.id===roomId){$("liveModal").classList.add("show");return}await leaveLive(true)}
    const d=await liveApi("POST",{action:"join",roomId});
    liveRoom=d.room;liveRole=d.role;liveViewerAttempt=0;
    await openLiveUI();
    if(liveRole==="viewer")await setupViewerPeer();
  }catch(e){
    toast(e.message||"Could not join this live");
    if(liveRoom){const r=liveRoom;liveRoom=null;liveRole=null;clearLiveTimers();$("liveModal").classList.remove("show","typing");document.body.classList.remove("liveOpen");unlockBody();liveApi("POST",{action:"leave",roomId:r.id}).catch(()=>{})}
  }finally{liveJoining=false}
}
async function openLiveUI(){
  clearLiveTimers();liveGen++;liveJoinShown=new Map();liveResyncAt.clear();liveViewerSeen.clear();liveRetryPending=false;requestLiveWakeLock();
  liveSeenEvents=new Set();liveSeenSignals=new Set();liveSignalSince=0;liveSeenHearts=new Set((liveRoom.hearts||[]).map(h=>h.id));
  lockBody();document.body.classList.add("liveOpen");$("liveModal").classList.add("show");syncVV();wireLiveComposer();
  $("liveTitleLabel").textContent=liveRoom.title;
  $("liveHostLabel").innerHTML=`${avatarHTML({username:liveRoom.host,avatarUrl:liveRoom.avatarUrl},"miniAvatar")} ${userTag(liveUser(liveRoom))}`;
  document.querySelectorAll(".hostOnly").forEach(el=>el.classList.toggle("hidden",liveRole!=="host"));
  if(liveRole==="host")hideLiveFallback();else showLiveFallback(`Connecting to ${liveRoom.host}…`,"Hang tight — the live video starts in a moment.");
  const video=$("liveVideo");
  video.classList.toggle("selfView",liveRole==="host");if(liveRole==="host"){video.srcObject=liveStream;video.muted=true;await video.play().catch(()=>{})}else{video.srcObject=null;video.onclick=null}
  renderLiveEvents(liveRoom.events||[],true);updateLiveMeta(liveRoom);startLivePolling();
}
function startLivePolling(){liveStopped=false;livePollTimer=setInterval(()=>{if(!document.hidden||liveRole==="host")pollLiveRoom()},2500);pollLiveRoom();scheduleSignalPoll(0);startLiveHealth()}
function scheduleSignalPoll(delay){
  clearTimeout(liveSignalTimer);if(liveStopped||!liveRoom)return;const gen=liveGen;
  liveSignalTimer=setTimeout(async()=>{
    await pollLiveSignals();
    if(gen!==liveGen)return;
    // Fast while negotiating (and for the host so new viewers connect quickly); relaxed once the video is flowing.
    const connected=liveRole==="viewer"&&livePeer&&livePeer.connectionState==="connected";
    scheduleSignalPoll(connected?5000:liveRole==="host"?1000:800);
  },delay);
}
function clearLiveTimers(){liveStopped=true;if(livePollTimer)clearInterval(livePollTimer);clearInterval(liveHealth);clearTimeout(liveSignalTimer);clearTimeout(liveConnTimer);livePollTimer=null;liveHealth=null;liveSignalTimer=null;liveConnTimer=null}
async function pollLiveRoom(){
  if(!liveRoom||livePollBusy)return;livePollBusy=true;const gen=liveGen;
  try{
    const d=await liveApi("GET",{},`roomId=${encodeURIComponent(liveRoom.id)}`);
    if(gen!==liveGen)return; // we left (or rejoined) while this request was in flight
    liveRoom=d.room;updateLiveMeta(liveRoom);renderLiveEvents(liveRoom.events||[]);renderLiveHearts(liveRoom.hearts);
    if(liveRole==="host"){
      const viewers=liveRoom.viewers||[];
      for(const [username,pc] of liveHostPeers){
        if(!viewers.includes(username)&&Date.now()-(liveHostPeerBorn.get(username)||0)>8000){try{pc.close()}catch(e){}liveHostPeers.delete(username);liveHostSids.delete(username);liveHostPeerBorn.delete(username)}
      }
      for(const username of viewers){
        if(liveHostPeers.has(username)){liveViewerSeen.delete(username);continue}
        const first=liveViewerSeen.get(username)||Date.now();liveViewerSeen.set(username,first);
        if(Date.now()-first>7000&&Date.now()-(liveResyncAt.get(username)||0)>9000){liveResyncAt.set(username,Date.now());sendLiveSignal(username,"resync",{t:Date.now()}).catch(()=>{})}
      }
      for(const name of [...liveViewerSeen.keys()])if(!viewers.includes(name))liveViewerSeen.delete(name);
    }
  }catch(e){
    if(gen!==liveGen)return;
    if(e.status===404||e.status===410||/ended|no longer available/i.test(e.message)){toast("This live has ended");leaveLive(false)}
    else if(liveRole==="viewer"&&e.status===403)rejoinLiveSilently(gen);
  }
  finally{livePollBusy=false}
}
async function rejoinLiveSilently(gen){
  if(!liveRoom||gen!==liveGen||liveRejoining)return;liveRejoining=true;
  try{const d=await liveApi("POST",{action:"join",roomId:liveRoom.id});if(gen!==liveGen)return;liveRoom=d.room;renderLiveEvents(liveRoom.events||[]);liveViewerAttempt=0;await setupViewerPeer()}
  catch(e){if(e.status===404||e.status===410){toast("This live has ended");leaveLive(false)}}
  finally{liveRejoining=false}
}
async function pollLiveSignals(){
  if(!liveRoom||liveSignalBusy)return;liveSignalBusy=true;const gen=liveGen;
  try{const d=await liveApi("GET",{},`action=signals&roomId=${encodeURIComponent(liveRoom.id)}&since=${liveSignalSince}`);
    for(const signal of d.signals||[]){if(gen!==liveGen)break;if(!signal?.id||liveSeenSignals.has(signal.id))continue;liveSeenSignals.add(signal.id);liveSignalSince=Math.max(liveSignalSince,(Number(signal.createdAt)||0)-5000);try{await handleLiveSignal(signal)}catch(e){console.warn("live signal failed",e)}}
    if(liveSeenSignals.size>800)liveSeenSignals=new Set([...liveSeenSignals].slice(-300))}catch(e){}
  finally{liveSignalBusy=false}
}
function startLiveHealth(){
  clearInterval(liveHealth);liveLastTime=-1;liveStaleTicks=0;
  liveHealth=setInterval(()=>{
    if(!liveRoom||liveRole!=="viewer"||!livePeer)return;
    const v=liveVideoEl();if(!v||!v.srcObject||v.paused)return;
    const playing=livePeer.connectionState==="connected"&&v.videoWidth>0&&v.currentTime!==liveLastTime;
    liveLastTime=v.currentTime;
    if(playing){liveStaleTicks=0;hideLiveFallback();return}
    if(livePeer.connectionState==="new"||livePeer.connectionState==="connecting")return;
    if(++liveStaleTicks>=3){liveStaleTicks=0;scheduleViewerRetry(liveSid)}
  },4000);
}
async function requestLiveWakeLock(){try{if("wakeLock" in navigator&&!liveWakeLock){liveWakeLock=await navigator.wakeLock.request("screen");liveWakeLock.addEventListener("release",()=>{liveWakeLock=null})}}catch(e){}}
function releaseLiveWakeLock(){try{liveWakeLock&&liveWakeLock.release()}catch(e){}liveWakeLock=null}
function recoverLive(){
  if(!liveRoom)return;requestLiveWakeLock();pollLiveRoom();scheduleSignalPoll(0);
  if(liveRole==="viewer"){const v=liveVideoEl();if(v&&v.srcObject&&v.paused)v.play().catch(()=>{});if(!livePeer||livePeer.connectionState!=="connected"||!(v&&v.videoWidth>0))scheduleViewerRetry(liveSid)}
}
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible"){recoverLive();if(currentUser&&notificationPrimed)loadNotifications(true)}});
window.addEventListener("online",()=>{recoverLive();checkSession(true)});
window.addEventListener("pageshow",e=>{if(e.persisted){checkSession(true);if(currentView==="feed")loadFeed();if(currentView==="reels")loadReels()}});
window.addEventListener("pagehide",()=>{if(liveRoom&&liveRole==="viewer"){try{navigator.sendBeacon(window.creatorHubApiUrl("/.netlify/functions/live"),new Blob([JSON.stringify({action:"leave",roomId:liveRoom.id})],{type:"application/json"}))}catch(e){}}});
async function sendLiveSignal(to,signalType,data,sid=""){if(!liveRoom)return;return liveApi("POST",{action:"signal",roomId:liveRoom.id,to,signalType,data,sid})}
/* ICE servers are refreshed every 10 minutes (TURN credentials expire) instead of being cached forever. After 3 failed
   attempts a viewer forces relay-only mode so strict networks (mobile data, school/work Wi-Fi) still connect. */
async function getRtcConfig(relay=false){
  if(!rtcConfigCache||Date.now()-rtcConfigCache.at>600000){
    let servers=[...RTC_CONFIG.iceServers],turn=false;
    try{const d=await api("ice");if(d.iceServers?.length)servers=d.iceServers;turn=!!d.turn;if(!turn)servers.push(...FALLBACK_TURN)}catch(e){servers.push(...FALLBACK_TURN)}
    rtcConfigCache={servers,turn,at:Date.now()};
  }
  const cfg={iceServers:rtcConfigCache.servers,iceCandidatePoolSize:4};
  if(relay)cfg.iceTransportPolicy="relay";
  return cfg;
}
function liveVideoEl(){return $("liveVideo")}
function showLiveFallback(text,sub){const f=$("liveVideoFallback");if(!f)return;f.classList.remove("hidden");f.innerHTML=`<div class="liveLogo">${icon("live")}</div><b>${esc(text)}</b><span>${esc(sub||"")}</span>`}
function hideLiveFallback(){$("liveVideoFallback")?.classList.add("hidden")}
function playLiveVideo(){
  const video=liveVideoEl();if(!video||!video.srcObject)return;
  video.playsInline=true;video.setAttribute("playsinline","");video.muted=true;
  video.play().then(()=>{if(liveRole==="viewer"){video.muted=false;video.play().catch(()=>{video.muted=true;video.play().catch(()=>{});toast("Tap the video to turn sound on");video.onclick=()=>{video.muted=false;video.play().catch(()=>{});video.onclick=null}})}})
    .catch(()=>{showLiveFallback("Tap to watch","Your browser needs a tap to start playback.");video.onclick=()=>{video.muted=false;video.play().then(hideLiveFallback).catch(()=>{});video.onclick=null}});
}
function teardownViewerPeer(){
  clearTimeout(liveConnTimer);liveConnTimer=null;
  if(livePeer){livePeer.onconnectionstatechange=null;livePeer.ontrack=null;livePeer.onicecandidate=null;try{livePeer.close()}catch(e){}livePeer=null}
  for(const k of [...livePendingIce.keys()])if(k.startsWith("host|"))livePendingIce.delete(k);
}
async function setupViewerPeer(){
  if(!liveRoom||liveRole!=="viewer")return;
  teardownViewerPeer();
  const sid=crypto.randomUUID().replace(/-/g,"").slice(0,12),hostName=liveRoom.host,gen=liveGen;liveViewerAttempt++;liveSid=sid;
  showLiveFallback(`Connecting to ${hostName}…`,"Hang tight — the live video starts in a moment.");
  const pc=new RTCPeerConnection(await getRtcConfig(liveViewerAttempt>=3));
  if(sid!==liveSid||!liveRoom||gen!==liveGen){pc.close();return}
  livePeer=pc;
  pc.addTransceiver("video",{direction:"recvonly"});pc.addTransceiver("audio",{direction:"recvonly"});
  const remote=new MediaStream(),video=liveVideoEl();video.srcObject=remote;
  pc.ontrack=e=>{if(!remote.getTracks().includes(e.track))remote.addTrack(e.track);if(e.track.kind==="video")e.track.onunmute=()=>hideLiveFallback();playLiveVideo()};
  video.onplaying=()=>hideLiveFallback();video.onloadeddata=()=>{if(video.videoWidth)hideLiveFallback()};
  pc.onicecandidate=e=>{if(e.candidate)sendLiveSignal(hostName,"ice",e.candidate.toJSON(),sid).catch(()=>{})};
  pc.onconnectionstatechange=()=>{
    if(sid!==liveSid)return;
    if(pc.connectionState==="connected"){clearTimeout(liveConnTimer);liveViewerAttempt=0;liveRetryPending=false}
    if(pc.connectionState==="failed"||pc.connectionState==="closed")scheduleViewerRetry(sid);
    if(pc.connectionState==="disconnected")setTimeout(()=>{if(sid===liveSid&&pc.connectionState==="disconnected")scheduleViewerRetry(sid)},3500);
  };
  const offer=await pc.createOffer();await pc.setLocalDescription(offer);
  await sendLiveSignal(hostName,"offer",{type:offer.type,sdp:offer.sdp},sid);
  scheduleSignalPoll(300);
  clearTimeout(liveConnTimer);
  liveConnTimer=setTimeout(()=>{if(sid===liveSid&&liveRole==="viewer"&&liveRoom&&!(video.videoWidth>0&&!video.paused))scheduleViewerRetry(sid)},12000);
}
function scheduleViewerRetry(sid){
  if(sid!==liveSid||liveRole!=="viewer"||!liveRoom||liveRetryPending)return;
  showLiveFallback("Reconnecting…",liveViewerAttempt>=4?"Still trying — a strict network can slow this down. Retrying with a relay…":"Re-establishing the live video.");liveRetryPending=true;const gen=liveGen;
  setTimeout(()=>{liveRetryPending=false;if(sid===liveSid&&gen===liveGen&&liveRole==="viewer"&&liveRoom)setupViewerPeer().catch(e=>console.warn("viewer retry failed",e))},400+Math.min(liveViewerAttempt,8)*450);
}
async function createHostPeer(username,sid){
  const pc=new RTCPeerConnection(await getRtcConfig());
  if(liveStream)liveStream.getTracks().forEach(track=>pc.addTrack(track,liveStream));
  pc.onicecandidate=e=>{if(e.candidate)sendLiveSignal(username,"ice",e.candidate.toJSON(),sid).catch(()=>{})};
  pc.onconnectionstatechange=()=>{if(liveHostPeers.get(username)!==pc)return;if(pc.connectionState==="failed"||pc.connectionState==="closed"){try{pc.close()}catch(e){}liveHostPeers.delete(username);liveHostSids.delete(username);liveHostPeerBorn.delete(username)}};
  return pc;
}
/* Every viewer gets its own video encode on the host's device. Capping bitrate/fps per viewer keeps the host from overheating and
   freezing a few minutes into a live (the old uncapped 720p@30 x viewers + a second recording encode was too much). */
const LIVE_VIDEO_BPS=900000,LIVE_VIDEO_FPS=24;
function capHostSender(pc){try{for(const s of pc.getSenders()){if(!s.track||s.track.kind!=="video")continue;const p=s.getParameters();if(!p.encodings||!p.encodings.length)p.encodings=[{}];p.encodings[0].maxBitrate=LIVE_VIDEO_BPS;p.encodings[0].maxFramerate=LIVE_VIDEO_FPS;p.degradationPreference="maintain-framerate";s.setParameters(p).catch(()=>{})}}catch(e){}}
async function flushPendingIce(key,pc){const queued=livePendingIce.get(key)||[];livePendingIce.delete(key);for(const c of queued)await pc.addIceCandidate(c).catch(()=>{})}
async function handleLiveSignal(signal){
  if(!liveRoom||!signal)return;
  const from=signal.from,sid=signal.sid||"";
  if(liveRole==="host"){
    if(signal.signalType==="offer"){
      if(liveHostSids.get(from)===sid&&liveHostPeers.has(from))return;
      const old=liveHostPeers.get(from);if(old){try{old.close()}catch(e){}liveHostPeers.delete(from)}
      const pc=await createHostPeer(from,sid);
      liveHostPeers.set(from,pc);liveHostSids.set(from,sid);liveHostPeerBorn.set(from,Date.now());
      await pc.setRemoteDescription(signal.data);await flushPendingIce(`${from}|${sid}`,pc);
      const answer=await pc.createAnswer();await pc.setLocalDescription(answer);
      capHostSender(pc);
      await sendLiveSignal(from,"answer",{type:answer.type,sdp:answer.sdp},sid);
    }else if(signal.signalType==="ice"&&signal.data){
      const pc=liveHostPeers.get(from);
      if(pc&&liveHostSids.get(from)===sid&&pc.remoteDescription)await pc.addIceCandidate(signal.data).catch(()=>{});
      else{const key=`${from}|${sid}`,q=livePendingIce.get(key)||[];q.push(signal.data);livePendingIce.set(key,q)}
    }
  }else if(liveRole==="viewer"){
    if(signal.signalType==="resync"){const v=liveVideoEl();if(!(livePeer&&livePeer.connectionState==="connected"&&v&&v.videoWidth>0))await setupViewerPeer();return}
    if(sid!==liveSid||!livePeer)return;
    if(signal.signalType==="answer"){if(livePeer.signalingState!=="have-local-offer")return;await livePeer.setRemoteDescription(signal.data);await flushPendingIce(`host|${sid}`,livePeer)}
    else if(signal.signalType==="ice"&&signal.data){if(livePeer.remoteDescription)await livePeer.addIceCandidate(signal.data).catch(()=>{});else{const key=`host|${sid}`,q=livePendingIce.get(key)||[];q.push(signal.data);livePendingIce.set(key,q)}}
  }
}
const liveCount=n=>n>=1000?(n/1000).toFixed(1).replace(/\.0$/,"")+"K":String(n);
function updateLiveMeta(room){const c=liveCount(room.viewerCount||0);$("liveViewerCount").innerHTML=`${icon("user")} ${c}`;const m=$("liveRoomMeta");if(m)m.textContent=`${c} watching`;if(liveViewersOpen)renderLiveViewers()}
function requestLeaveLive(){if(liveRole==="host"&&!confirm("End your live for everyone?"))return;leaveLive()}
/**
 * Chat is updated incrementally: each event is added to the DOM exactly once, so nothing flickers or
 * replays on every poll. "X joined" pops in once, fades out after 5 seconds, and only appears again if
 * that person actually leaves and joins again (the server creates a brand-new join event then).
 */
const JOIN_VISIBLE_MS=5000;
let liveSeenHearts=new Set();
function renderLiveHearts(hearts){for(const h of hearts||[]){if(!h?.id||liveSeenHearts.has(h.id))continue;liveSeenHearts.add(h.id);if(h.username===currentUser?.username)continue;const n=Math.min(h.count||1,6),kind=h.emoji||(h.reaction==="fire"?"fire":"heart");if(h.emoji)setTimeout(()=>{if(liveRoom)burstHeart(n,kind)},Math.random()*2400);else burstHeart(n,kind)}if(liveSeenHearts.size>2000)liveSeenHearts=new Set([...liveSeenHearts].slice(-500))}
const LIVE_COMMENT_MS=13000; // join pops and system notes fade after this; comments stay until the stack overflows
const LIVE_MAX_ITEMS=40;     // once the stack is fuller than this, the oldest comments slide up into the faded edge
let liveViewersOpen=false;
function expireLiveEl(el,life){el.dataset.exp=String(Date.now()+life);setTimeout(()=>el.classList.add("leaving"),Math.max(0,life-500));setTimeout(()=>el.remove(),life)}
/* The faded top edge is small while you're at the bottom (so you see as many comments as possible) and grows smoothly
   the further you scroll up to read older ones, like Instagram lives. It is off while there is nothing to scroll. */
const LIVE_FADE_MIN=18,LIVE_FADE_MAX=64;
function updateLiveFade(){
  const box=$("liveEvents");if(!box)return;
  const overflow=box.scrollHeight>box.clientHeight+2;
  const away=Math.max(0,box.scrollHeight-box.scrollTop-box.clientHeight);
  const fade=overflow?Math.round(LIVE_FADE_MIN+(LIVE_FADE_MAX-LIVE_FADE_MIN)*Math.min(1,away/140)):0;
  box.style.setProperty("--liveFade",fade+"px");
}
function renderLiveEvents(events,initial=false){
  const box=$("liveEvents");if(!box)return;
  if(initial)box.innerHTML="";
  const now=Date.now(),stick=initial||box.scrollHeight-box.scrollTop-box.clientHeight<90;
  for(const el of [...box.children])if(Number(el.dataset.exp)<now)el.remove();
  for(const e of events||[]){
    if(!e||liveSeenEvents.has(e.id))continue;
    liveSeenEvents.add(e.id);
    if(e.type==="leave")continue;
    if(e.type==="heart"){if(!initial&&e.username!==currentUser?.username)burstHeart(Math.min(e.count||1,6),e.reaction==="fire"?"fire":"heart");continue}
    const t=Date.parse(e.createdAt),age=Number.isFinite(t)?Math.max(0,now-t):0;
    if(e.type==="join"){
      if(initial||e.username===currentUser?.username)continue;
      if(age>20000)continue;
      if(liveJoinShown.has(e.username))continue; // announced once per live, when they get in
      liveJoinShown.set(e.username,Date.now());
      const el=document.createElement("div");el.className="liveEvent liveJoinToast";el.dataset.user=e.username;
      el.innerHTML=`${avatarHTML(e.username,"chatAvatar")}<span><b>${userTag(e)}</b> joined</span><span class="joinWave">👋</span>`;
      box.appendChild(el);expireLiveEl(el,JOIN_VISIBLE_MS);
      continue;
    }
    const el=document.createElement("div");
    if(e.type==="system"){
      if(age>=LIVE_COMMENT_MS)continue;
      el.className="liveEvent liveSystem";el.textContent=e.text;expireLiveEl(el,Math.max(1500,LIVE_COMMENT_MS-age))}
    else{el.className="liveEvent liveComment";el.innerHTML=`<div class="lcBody"><div class="lcName">${userTag(e)}</div><div class="lcText">${esc(e.text)}</div></div>`}
    if(!initial)el.classList.add("fresh");
    box.appendChild(el);
  }
  while(box.children.length>LIVE_MAX_ITEMS)box.firstElementChild.remove();
  if(stick)box.scrollTop=box.scrollHeight;
  updateLiveFade();
}
/* Same keyboard behaviour as the post comment sheet: page locked, panel = exactly the visible area, "typing" class while focused. */
function wireLiveComposer(){const input=$("liveComment");if(!input||input.__wired)return;input.__wired=true;const modal=$("liveModal");
  input.addEventListener("focus",()=>{modal.classList.add("typing");trackVV(1400)});
  input.addEventListener("blur",()=>setTimeout(()=>{if(document.activeElement!==input){modal.classList.remove("typing");settleViewport()}},120))}
async function sendLiveComment(){
  if(!liveRoom)return;const input=$("liveComment"),text=input.value.trim();if(!text)return;
  input.value="";if(coarse()){$("liveModal")?.classList.remove("typing");dismissKeyboard()}else input.focus({preventScroll:true});   // keyboard closes -> the live goes back to full screen
  try{const d=await liveApi("POST",{action:"event",roomId:liveRoom.id,type:"comment",text});if(d.room){liveRoom=d.room;renderLiveEvents(d.room.events||[])}
    const b=$("liveEvents");if(b){b.scrollTop=b.scrollHeight;updateLiveFade()}}
  catch(e){input.value=text;toast(e.message)}
}
/* ---- who's watching ---- */
function openLiveViewers(){if(!liveRoom)return;liveViewersOpen=true;$("liveViewersSheet")?.classList.add("show");$("liveViewersBackdrop")?.classList.add("show");renderLiveViewers()}
function closeLiveViewers(){liveViewersOpen=false;$("liveViewersSheet")?.classList.remove("show");$("liveViewersBackdrop")?.classList.remove("show")}
function renderLiveViewers(){
  const list=$("liveViewersList");if(!list||!liveRoom)return;const names=[...(liveRoom.viewers||[]),...(liveRoom.botViewers||[])];
  const title=$("liveViewersTitle");if(title)title.textContent=`Watching · ${liveCount(liveRoom.viewerCount||0)}`;
  const sig=liveRoom.host+"|"+names.join(",");if(list.dataset.sig===sig)return;list.dataset.sig=sig;
  const host=`<div class="lvRow">${avatarHTML({username:liveRoom.host,avatarUrl:liveRoom.avatarUrl},"chatAvatar")}<span class="lvName">${userTag(liveUser(liveRoom))}</span><span class="lvTag host">Host</span></div>`;
  const rows=names.map(n=>`<div class="lvRow">${avatarHTML(n,"chatAvatar")}<span class="lvName">${userTag(n)}</span>${n===currentUser?.username?'<span class="lvTag">You</span>':""}</div>`).join("");
  list.innerHTML=host+(rows||'<div class="lvEmpty">No one else is watching yet.</div>')}
function setLiveReaction(type){liveReaction=type==="fire"?"fire":"heart";document.querySelectorAll(".reactionChoice").forEach(b=>b.classList.toggle("active",b.dataset.reaction===liveReaction))}
/** Taps are shown instantly and batched into one request at most every ~1s, so reaction storms can't overload the live. */
function sendLiveHeart(){
  if(!liveRoom)return;burstHeart(1,liveReaction);liveHeartPending+=1;
  if(liveHeartTimer)return;
  const roomId=liveRoom.id,reaction=liveReaction;
  liveHeartTimer=setTimeout(async()=>{const count=Math.min(12,liveHeartPending);liveHeartPending=0;liveHeartTimer=null;try{await liveApi("POST",{action:"event",roomId,type:"heart",reaction,count})}catch(e){}},1000);
}
function burstHeart(count=3,reaction=liveReaction){
  const wrap=$("liveHearts");if(!wrap||wrap.childElementCount>40)return;
  for(let i=0;i<Math.min(count,6);i++){const h=document.createElement("span");h.className=`floatingHeart ${reaction==="fire"?"floatingFire":""}`;h.textContent=reaction==="fire"?"🔥":reaction==="heart"?"❤️":reaction;h.style.right=(5+Math.random()*12)+"%";h.style.animationDelay=(i*.12+Math.random()*.1)+"s";h.style.setProperty("--drift",(Math.random()*60-30)+"px");wrap.appendChild(h);setTimeout(()=>h.remove(),3400)}
}
function toggleLiveCamera(){if(!liveStream)return;const t=liveStream.getVideoTracks()[0];if(!t)return;t.enabled=!t.enabled;toast(t.enabled?"Camera on":"Camera off")}
function toggleLiveMic(){if(!liveStream)return;const t=liveStream.getAudioTracks()[0];if(!t)return;t.enabled=!t.enabled;toast(t.enabled?"Microphone on":"Microphone muted")}
function startLiveRecording(){if(!liveStream||liveRole!=="host"||typeof MediaRecorder==="undefined")return;const roomId=liveRoom?.id;if(!roomId)return;const mime=["video/webm;codecs=vp8,opus","video/webm","video/webm;codecs=vp9,opus"].find(x=>MediaRecorder.isTypeSupported(x));
  try{liveArchivePromises=[];liveUploadChain=Promise.resolve();window.liveArchiveIndex=0;liveRecorder=new MediaRecorder(liveStream,mime?{mimeType:mime,videoBitsPerSecond:700000,audioBitsPerSecond:64000}:undefined);
    liveRecorderStopPromise=new Promise(resolve=>{liveRecorder.ondataavailable=e=>{if(!e.data?.size)return;const idx=window.liveArchiveIndex=(window.liveArchiveIndex||0)+1,blob=e.data;
      /* chained: one chunk uploads at a time, retried twice, so a slow network can't stack up dozens of in-flight requests */
      liveUploadChain=liveUploadChain.then(()=>uploadLiveArchiveChunk(roomId,blob,idx-1)).catch(err=>console.warn(err));liveArchivePromises=[liveUploadChain]};liveRecorder.onstop=async()=>{try{await Promise.all(liveArchivePromises);await liveApi("POST",{action:"archiveFinalize",roomId});profileData=null;toast("Your live replay was saved to your profile")}catch(e){console.error(e);toast("Live ended, but the replay could not be saved.")}finally{resolve()}}});
    liveRecorder.start(4000)}catch(e){liveRecorder=null;liveRecorderStopPromise=null;console.warn("Live recording unavailable",e)}}
let liveUploadChain=Promise.resolve();
async function uploadLiveArchiveChunk(roomId,blob,index){for(let attempt=0;attempt<3;attempt++){try{const fd=new FormData();fd.append("chunk",blob,"live.webm");fd.append("roomId",roomId);fd.append("index",String(index));const r=await fetch("/.netlify/functions/live",{method:"POST",body:fd});if(r.ok)return;if(r.status>=400&&r.status<500)break}catch(e){}await new Promise(r=>setTimeout(r,800*(attempt+1)))}throw new Error("Replay upload failed")}
async function leaveLive(sendLeave=true){
  const room=liveRoom,role=liveRole;liveGen++;clearLiveTimers();releaseLiveWakeLock();liveRetryPending=false;
  clearTimeout(liveHeartTimer);liveHeartTimer=null;liveHeartPending=0;
  $("liveModal").classList.remove("show","typing");document.body.classList.remove("liveOpen");dismissKeyboard();unlockBody();
  if(role==="host"&&liveRecorder){const recorder=liveRecorder,stopPromise=liveRecorderStopPromise;liveRecorder=null;liveRecorderStopPromise=null;try{recorder.stop();if(sendLeave&&room)liveApi("POST",{action:"leave",roomId:room.id}).catch(()=>{});if(stopPromise)await stopPromise}catch(e){console.warn(e)}}
  else if(sendLeave&&room){liveApi("POST",{action:"leave",roomId:room.id}).catch(()=>{})}
  if(liveStream){liveStream.getTracks().forEach(t=>t.stop());liveStream=null}
  teardownViewerPeer();liveSid="";
  for(const pc of liveHostPeers.values())try{pc.close()}catch(e){}liveHostPeers.clear();liveHostSids.clear();liveHostPeerBorn.clear();livePendingIce.clear();liveRoom=null;liveRole=null;
  const v=$("liveVideo");v.onplaying=null;v.onloadeddata=null;v.onclick=null;v.srcObject=null;$("liveEvents").innerHTML="";closeLiveViewers();const lv=$("liveViewersList");if(lv)lv.dataset.sig="";
  if(currentView==="feed")loadLiveNow();
}

/* =====================================================================
   Direct messages + calls
   ===================================================================== */
async function msgApi(method="GET",body={},params=""){const o={method,headers:{"Content-Type":"application/json"}};if(method!=="GET")o.body=JSON.stringify(body);const r=await fetch("/.netlify/functions/messages"+(params?`?${params}`:""),o);const d=await readJSON(r);if(!r.ok){const e=new Error(d.error||"Messaging error.");e.status=r.status;throw e}return d}
function openThread(username){document.body.classList.remove("kbOpen");if(!currentUser){openAuth("login");return}show("messages");loadThread(username)}
async function loadInbox(){document.body.classList.remove("dmThreadOpen");clearInterval(messagePollTimer);messagePollTimer=null;clearInterval(typingPollTimer);typingPollTimer=null;currentThreadUser="";clearInterval(inboxRefreshTimer);inboxRefreshTimer=null;const box=$("messageInbox"),thread=$("messageThread");thread.classList.add("hidden");box.classList.remove("hidden");$("messages").classList.remove("inThread");
  if(!currentUser){box.innerHTML='<div class="empty compact"><h3>Log in to message people</h3></div>';return}
  if(!box.dataset.loaded)box.innerHTML='<div class="spinner"></div>';
  try{const d=await msgApi("GET",{},"action=inbox");box.dataset.loaded="1";const threads=d.threads||[];
    box.innerHTML=`<div class="inboxHead"><h2>${userTag(currentUser)}</h2></div><div class="inboxLabel">Messages</div>`+(threads.map(t=>`<button class="messageRow ${t.unread?"unread":""}" onclick="loadThread('${esc(t.other.username)}')">${avatarHTML(t.other,"messageAvatar")}<div><b>${userTag(t.other)}</b><small>${t.last?`${t.last.from===currentUser.username?"You: ":""}${messagePreview(t.last)} · ${timeAgo(t.last.createdAt)}`:"Start a conversation"}</small></div>${t.unread?'<span class="unreadDot"></span>':""}</button>`).join("")||`<div class="empty compact"><div class="emptyIcon">${icon("send")}</div><h3>Your messages</h3><p class="muted">Open someone's profile and tap Message to start chatting.</p></div>`)}
  catch(e){box.innerHTML=`<div class="empty compact"><h3>Messages unavailable</h3><p class="muted">${esc(e.message)}</p><button class="btnSoft" onclick="loadInbox()">Try again</button></div>`}finally{if(currentView==="messages"&&!currentThreadUser){inboxRefreshTimer=setInterval(()=>{if(currentView==="messages"&&!currentThreadUser&&!document.hidden)loadInbox()},4000);setTimeout(markInboxTyping,400)}}
}
async function markInboxTyping(){
  if(currentThreadUser||currentView!=="messages"||document.hidden)return;
  const rows=[...document.querySelectorAll(".messageRow")];
  for(const row of rows.slice(0,12)){
    const m=row.getAttribute("onclick")||"";
    const u=(m.match(/loadThread\('([^']+)'\)/)||[])[1];
    if(!u)continue;
    try{
      const d=await msgApi("GET",{},`action=typing&with=${encodeURIComponent(u)}`);
      let tip=row.querySelector(".inboxTyping");
      if(d.typing){
        if(!tip){tip=document.createElement("small");tip.className="inboxTyping";tip.textContent="Typing…";row.querySelector("div")?.appendChild(tip)}
        tip.classList.remove("hidden");
      }else if(tip)tip.classList.add("hidden");
    }catch{}
  }
}
function messagePreview(m){return m.type==="text"?esc(m.text):m.type==="video"?"Sent a video":"Sent a photo"}
async function loadThread(username){document.body.classList.add("dmThreadOpen");const inbox=$("messageInbox"),thread=$("messageThread");
  try{const d=await msgApi("GET",{},`action=thread&with=${encodeURIComponent(username)}`);const t=d.thread;inbox.classList.add("hidden");thread.classList.remove("hidden");$("messages").classList.add("inThread");
    thread.innerHTML=`<div class="threadHead"><button class="iconBtn" onclick="loadInbox()">${icon("back")}</button><button class="threadPerson" onclick="viewUser('${esc(username)}')">${avatarHTML(t.other,"messageAvatar")}<b>${userTag(t.other)}</b></button><div class="threadCalls"><button class="iconBtn" onclick="startCall('${esc(username)}',false)" aria-label="Voice call">${icon("phone")}</button><button class="iconBtn" onclick="startCall('${esc(username)}',true)" aria-label="Video call">${icon("video")}</button></div></div><div id="messageList" class="messageList">${(t.messages||[]).map(renderMessage).join("")}</div><div id="typingIndicator" class="typingIndicator hidden" aria-label="Typing" aria-live="polite"><span></span><span></span><span></span></div><div class="messageComposer"><label class="attachButton" aria-label="Send photo or video">${icon("image")}<input type="file" accept="image/*,video/*" onchange="sendMessageMedia(event,'${esc(username)}')"></label><textarea id="messageInput" rows="1" enterkeyhint="send" placeholder="Message…" onfocus="keepDmComposerVisible()" oninput="autoGrowMessage(this);setDmTyping('${esc(username)}',this.value.length>0)" onkeydown="if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();sendMessage('${esc(username)}')}"></textarea><button class="sendMessageButton" onclick="sendMessage('${esc(username)}')">Send</button></div>`;
    $("messageList").scrollTop=999999;currentThreadUser=username;clearInterval(inboxRefreshTimer);inboxRefreshTimer=null;clearInterval(messagePollTimer);clearInterval(typingPollTimer);messagePollTimer=setInterval(()=>refreshThread(username),2500);typingPollTimer=setInterval(()=>pollDmTyping(username),1500)}catch(e){toast(e.message)}}
/* DM list is synced message-by-message: existing bubbles (and their photos/videos) are never re-created, so nothing flickers. */
function syncMessageList(list,msgs){
  const prevScroll=list.scrollTop,prevH=list.scrollHeight;
  const nearBottom=prevH-prevScroll-list.clientHeight<120;
  const have=new Map();
  list.querySelectorAll(".msgRow[data-local-id],.messageBubble[data-local-id]").forEach(el=>{
    const row=el.classList.contains("msgRow")?el:el.closest(".msgRow")||el;
    const id=row.dataset.localId||el.dataset.localId;if(id)have.set(id,row);
  });
  const ids=new Set(msgs.map(m=>String(m.id)));
  const serverTexts=new Set(msgs.filter(m=>m.from===currentUser.username&&m.type==="text").map(m=>String(m.text||"")));
  for(const [id,el] of have){
    if(ids.has(id))continue;
    if(id.startsWith("local-")){
      const text=el.querySelector(".messageBubble")?.dataset.text||el.dataset.text||"";
      if(serverTexts.has(text)){el.remove();continue}
      if(Date.now()-Number(id.slice(6))>8000)el.remove();
      continue;
    }
    el.remove();
  }
  let prev=null;
  for(const m of msgs){
    const id=String(m.id);let el=have.get(id);
    if(el&&el.isConnected){
      const small=el.querySelector("small");
      const status=m.from===currentUser.username?(m.seenAt?"Seen":m.deliveredAt?"Delivered":m.pending?"Sending…":"Sent"):"";
      const t=`${timeAgo(m.createdAt)} ${status}`.trim();
      if(small&&small.textContent.trim()!==t)small.textContent=t;
    }else{
      /* skip if a local optimistic with same text still rendering */
      if(m.from===currentUser.username&&m.type==="text"){
        const dup=[...list.querySelectorAll(".msgRow[data-local-id^='local-']")].find(r=>(r.querySelector(".messageBubble")?.dataset.text||"")===String(m.text||""));
        if(dup){dup.outerHTML=renderMessage(m);prev=list.querySelector(`[data-local-id="${id}"]`);continue}
      }
      const tpl=document.createElement("template");tpl.innerHTML=renderMessage(m).trim();el=tpl.content.firstElementChild;el.classList.add("fresh");
      const anchor=prev?prev.nextElementSibling:list.firstElementChild;
      list.insertBefore(el,anchor);
    }
    prev=el;
  }
  if(nearBottom)list.scrollTop=list.scrollHeight;
  else list.scrollTop=Math.max(0,prevScroll+(list.scrollHeight-prevH));
}
async function setDmTyping(to,isTyping){if(!currentUser||currentThreadUser!==to)return;clearTimeout(typingSendTimer);const now=Date.now();if(isTyping&&now-lastTypingSent<900){typingSendTimer=setTimeout(()=>setDmTyping(to,true),950-(now-lastTypingSent));return}lastTypingSent=now;try{await msgApi("POST",{action:"typing",to,typing:!!isTyping})}catch(e){}}
async function pollDmTyping(username){if(currentThreadUser!==username||currentView!=="messages"||document.hidden)return;try{const d=await msgApi("GET",{},`action=typing&with=${encodeURIComponent(username)}`);const el=$("typingIndicator");if(el){el.classList.toggle("hidden",!d.typing);el.setAttribute("aria-label",d.typing?"Typing":"")}}catch(e){}}
async function refreshThread(username){if(currentThreadUser!==username||$("messages")?.classList.contains("hidden")||document.hidden)return;try{const d=await msgApi("GET",{},`action=thread&with=${encodeURIComponent(username)}`),list=$("messageList");if(!list||currentThreadUser!==username)return;syncMessageList(list,d.thread?.messages||[])}catch(e){}}
function renderMessage(m){const mine=m.from===currentUser.username;const isBot=!!m.bot||String(m.from||"").toLowerCase()==="kervobot";const who=m.from||(mine?currentUser?.username:"");const src=m.mediaKey?window.creatorHubApiUrl('/.netlify/functions/messages?action=media&key='+encodeURIComponent(m.mediaKey)):'';const body=m.type==="text"?esc(m.text):(m.type==="video"?`<video class="messageMedia" src="${esc(src)}" controls playsinline preload="metadata"></video>`:`<img class="messageMedia" src="${esc(src)}" loading="lazy" alt="">`);const sr=m.storyReply||m.story_reply||null;const story=sr&&sr.mediaUrl?`<div class="storyReplyPreview" role="group" aria-label="Replied story"><div class="storyReplyPreviewHead">↩ Replied to ${esc(sr.storyOwner||"story")}</div>${sr.storyType==="video"?`<video class="storyReplyMedia" src="${esc(window.creatorHubApiUrl(sr.mediaUrl))}" muted playsinline controls preload="metadata"></video>`:`<img class="storyReplyMedia" src="${esc(window.creatorHubApiUrl(sr.mediaUrl))}" alt="Original story" loading="lazy">`}${sr.storyText?`<div class="storyReplyStoryText">${esc(sr.storyText)}</div>`:""}</div>`:"";const status=mine?`<span class="messageStatus">${m.seenAt?"Seen":m.deliveredAt?"Delivered":m.pending?"Sending…":"Sent"}</span>`:"";const av=who?`<button class="msgAvatarBtn" onclick="viewUser('${esc(who)}')" aria-label="${esc(who)}">${avatarHTML({username:who},"msgAvatar")}</button>`:"";return `<div class="msgRow ${mine?"mine":"theirs"} ${isBot?"botRow":""}" data-local-id="${esc(m.id||"")}"><div class="messageBubble ${mine?"mine":""} ${isBot?"botMsg":""} ${m.type!=="text"?"media":""}" data-kind="${m.type}" data-from="${esc(m.from||"")}" data-text="${m.type==="text"?esc(m.text):""}">${story}<div class="msgBody">${body}</div><small>${timeAgo(m.createdAt)} ${status}</small></div>${av}</div>`}
function autoGrowMessage(el){el.style.height="auto";el.style.height=Math.min(el.scrollHeight,120)+"px"}
function keepDmComposerVisible(){trackVV(1400);pinDmBottom(900)}
async function sendMessage(to){
  const input=$("messageInput"),text=input.value.trim(),list=$("messageList");
  if(!text||input.dataset.sending==="1")return;
  input.dataset.sending="1";
  setDmTyping(to,false);
  const optimistic={id:"local-"+Date.now(),from:currentUser.username,type:"text",text,createdAt:new Date().toISOString(),pending:true};
  input.value="";input.style.height="auto";
  if(coarse())dismissKeyboard();else input.focus();
  if(list){list.insertAdjacentHTML("beforeend",renderMessage(optimistic));list.scrollTop=list.scrollHeight}
  const isBotChat=String(to).toLowerCase()==="kervobot";
  const tip=$("typingIndicator");
  if(isBotChat&&tip){tip.classList.remove("hidden");tip.setAttribute("aria-label","Typing")}
  try{
    const d=await msgApi("POST",{action:"send",to,text});
    const local=list?.querySelector(`[data-local-id="${optimistic.id}"]`);
    if(local&&d.message){
      local.outerHTML=renderMessage(d.message);
    }else if(local&&d.message?.id){
      local.dataset.localId=d.message.id;
    }
    /* Drop any leftover optimistic clones with same text */
    if(list&&d.message){
      list.querySelectorAll(".msgRow[data-local-id^='local-']").forEach(el=>{
        const t=el.querySelector(".messageBubble")?.dataset.text||el.dataset.text;
        if(t===text)el.remove();
      });
      if(!list.querySelector(`[data-local-id="${d.message.id}"]`)){
        list.insertAdjacentHTML("beforeend",renderMessage(d.message));
      }
    }
    if(d.supportReply&&list){
      if(tip)tip.classList.add("hidden");
      const rid=String(d.supportReply.id||"");
      if(rid&&!list.querySelector(`[data-local-id="${rid}"]`))list.insertAdjacentHTML("beforeend",renderMessage(d.supportReply));
      requestAnimationFrame(()=>{list.scrollTop=list.scrollHeight});
    }
    /* Do not force refreshThread after send — polling will catch up without cloning */
  }catch(e){
    list?.querySelector(`[data-local-id="${optimistic.id}"]`)?.remove();
    input.value=text;if(tip)tip.classList.add("hidden");toast(e.message);
  }finally{
    input.dataset.sending="";
  }
}
async function sendMessageMedia(e,to){const input=e.target,original=input.files[0];if(!original)return;input.value="";
  const type=original.type||(/\.(mov|mp4|m4v|webm|3gp)$/i.test(original.name)?"video/mp4":"image/jpeg");
  if(!type.startsWith("image/")&&!type.startsWith("video/")){toast("Choose a photo or video.");return}
  const list=$("messageList"),localId="local-"+Date.now(),url=URL.createObjectURL(original),isVideo=type.startsWith("video/");
  list?.insertAdjacentHTML("beforeend",`<div class="messageBubble mine media" data-local-id="${localId}">${isVideo?`<video class="messageMedia" src="${url}" muted playsinline></video>`:`<img class="messageMedia" src="${url}" alt="">`}<small class="messageStatus">Sending… 0%</small></div>`);if(list)list.scrollTop=list.scrollHeight;
  const bubble=()=>$("messageList")?.querySelector(`[data-local-id="${localId}"]`);uploadsInFlight++;
  try{const file=await prepareMedia(original);const ftype=file.type||type;const uploadId=crypto.randomUUID(),chunkSize=2.5*1024*1024,total=Math.max(1,Math.ceil(file.size/chunkSize));let next=0,done=0;
    const worker=async()=>{while(next<total){const index=next++;const fd=new FormData();fd.append("to",to);fd.append("chunk",file.slice(index*chunkSize,Math.min(file.size,(index+1)*chunkSize),ftype),file.name||"media");fd.append("uploadId",uploadId);fd.append("index",String(index));fd.append("contentType",ftype);fd.append("filename",file.name||(isVideo?"video.mp4":"photo.jpg"));
      for(let a=0;a<4;a++){const r=await uploadGate.run(()=>fetch("/.netlify/functions/messages",{method:"POST",body:fd}));if(r.ok)break;const d=await readJSON(r);if((r.status<500&&r.status!==429)||a===3)throw new Error(d.error||"Media upload failed");await sleep(500*2**a)}
      done++;const s=bubble()?.querySelector("small");if(s)s.textContent=`Sending… ${Math.round(done/total*100)}%`}};
    await Promise.all(Array.from({length:Math.min(4,total)},worker));
    const fin=await withRetry(()=>msgApi("POST",{action:"finalizeMedia",uploadId}));const s=bubble()?.querySelector("small");if(s)s.textContent="Sent";if(fin?.supportReply){const l=$("messageList");if(l){l.insertAdjacentHTML("beforeend",renderMessage(fin.supportReply));l.scrollTop=l.scrollHeight}}setTimeout(()=>refreshThread(to),String(to).toLowerCase()==="kervobot"?800:300)}
  catch(err){bubble()?.remove();toast(err.message||"Couldn't send media")}finally{uploadsInFlight--}}
let callId=null,callPeer=null,callStream=null,callPoll=null,callSeen=new Set(),callRole=null,callOther=null;
async function startCall(to,video){if(!currentUser)return;try{const d=await msgApi("POST",{action:"callStart",to,video});callId=d.callId;callRole="caller";callOther=to;callStream=await navigator.mediaDevices.getUserMedia({audio:true,video});callPeer=new RTCPeerConnection(await getRtcConfig());callStream.getTracks().forEach(t=>callPeer.addTrack(t,callStream));$("localCallVideo").srcObject=callStream;$("remoteCallVideo").srcObject=null;$("callName").innerHTML=userTag(d.to||to);$("callStatus").textContent=video?"Video calling…":"Calling…";$("callModal").classList.add("show");
  callPeer.ontrack=e=>{$("remoteCallVideo").srcObject=e.streams[0];$("callStatus").textContent="Connected"};callPeer.onicecandidate=e=>e.candidate&&msgApi("POST",{action:"signal",callId,to,signalType:"ice",data:e.candidate.toJSON()}).catch(()=>{});const offer=await callPeer.createOffer();await callPeer.setLocalDescription(offer);await msgApi("POST",{action:"signal",callId,to,signalType:"offer",data:offer});startCallPolling()}catch(e){toast(e.message);endCall()}}
function startCallPolling(){clearInterval(callPoll);callPoll=setInterval(pollCall,900);pollCall()}
async function pollCall(){if(!callId)return;try{const d=await msgApi("GET",{},`action=signals&callId=${encodeURIComponent(callId)}`);for(const s of d.signals||[]){if(callSeen.has(s.id))continue;callSeen.add(s.id);if(s.signalType==="offer"&&callRole==="callee"){await callPeer.setRemoteDescription(s.data);const a=await callPeer.createAnswer();await callPeer.setLocalDescription(a);await msgApi("POST",{action:"signal",callId,to:callOther,signalType:"answer",data:a})}else if(s.signalType==="answer"&&callRole==="caller")await callPeer.setRemoteDescription(s.data);else if(s.signalType==="ice")await callPeer.addIceCandidate(s.data).catch(()=>{})}}catch(e){}}
function toggleCallMic(){const t=callStream?.getAudioTracks()[0];if(t){t.enabled=!t.enabled;toast(t.enabled?"Mic on":"Muted")}}
function toggleCallCamera(){const t=callStream?.getVideoTracks()[0];if(t){t.enabled=!t.enabled;toast(t.enabled?"Camera on":"Camera off")}}
function endCall(){const oldId=callId,oldOther=callOther;clearInterval(callPoll);callPoll=null;if(oldId&&oldOther)msgApi("POST",{action:"callEnd",callId:oldId,from:oldOther}).catch(()=>{});if(callPeer){callPeer.close();callPeer=null}callStream?.getTracks().forEach(t=>t.stop());callStream=null;callId=null;callRole=null;callOther=null;$("callModal")?.classList.remove("show")}
let incomingCallTimer=null,incomingCallSeen=new Set(),pendingInvite=null;
function startIncomingCallWatcher(){clearTimeout(incomingCallTimer);const tick=async()=>{if(!currentUser)return;if(!document.hidden)await pollIncomingCalls();incomingCallTimer=setTimeout(tick,pollDelay(5000))};incomingCallTimer=setTimeout(tick,2500)}
async function pollIncomingCalls(){if(!currentUser||callId)return;try{const d=await msgApi("GET",{},"action=incomingCalls");for(const inv of d.calls||[]){if(incomingCallSeen.has(inv.callId))continue;incomingCallSeen.add(inv.callId);pendingInvite=inv;$("incomingCallBody").innerHTML=`${avatarHTML(inv.fromUser||inv.from,"callAvatar")}<div><b>${userTag(inv.fromUser||inv.from)}</b><small>Incoming ${inv.video?"video ":""}call…</small></div>`;$("incomingCall").classList.add("show");break}}catch(e){}}
async function answerIncoming(accept){const inv=pendingInvite;pendingInvite=null;$("incomingCall").classList.remove("show");if(!inv)return;if(accept)await acceptIncomingCall(inv);else msgApi("POST",{action:"callAnswer",callId:inv.callId,from:inv.from,accepted:false}).catch(()=>{})}
async function acceptIncomingCall(inv){try{callId=inv.callId;callRole="callee";callOther=inv.from;callStream=await navigator.mediaDevices.getUserMedia({audio:true,video:!!inv.video});callPeer=new RTCPeerConnection(await getRtcConfig());callStream.getTracks().forEach(t=>callPeer.addTrack(t,callStream));$("localCallVideo").srcObject=callStream;$("callName").innerHTML=userTag(inv.fromUser||inv.from);$("callStatus").textContent="Connecting…";$("callModal").classList.add("show");callPeer.ontrack=e=>{$("remoteCallVideo").srcObject=e.streams[0];$("callStatus").textContent="Connected"};callPeer.onicecandidate=e=>e.candidate&&msgApi("POST",{action:"signal",callId,to:inv.from,signalType:"ice",data:e.candidate.toJSON()}).catch(()=>{});await msgApi("POST",{action:"callAnswer",callId:inv.callId,from:inv.from,accepted:true});startCallPolling()}catch(e){toast(e.message);endCall()}}

/* =====================================================================
   Boot
   ===================================================================== */
hydrateIcons();
// Sturdy, app-like screen: no pinch/double-tap zoom, no long-press copy menus.
document.addEventListener("gesturestart",e=>e.preventDefault(),{passive:false});
document.addEventListener("touchmove",e=>{if(e.touches&&e.touches.length>1)e.preventDefault()},{passive:false});
// Instagram-style pinch-to-zoom on photos and videos only: zooms while pinching, snaps back on release.
(()=>{const SEL=".postMedia,.detailMedia img,.detailMedia video,.storyViewerStage img,.storyViewerStage video,.messageMedia,.reel video,.tile img,.tile video";let el=null,startDist=0,cx=0,cy=0;
  const dist=t=>Math.hypot(t[0].clientX-t[1].clientX,t[0].clientY-t[1].clientY);
  document.addEventListener("touchstart",e=>{if(e.touches.length!==2)return;const t=e.target.closest(SEL);if(!t)return;el=t;startDist=dist(e.touches);const r=el.getBoundingClientRect();cx=(e.touches[0].clientX+e.touches[1].clientX)/2-r.left;cy=(e.touches[0].clientY+e.touches[1].clientY)/2-r.top;el.style.transformOrigin=`${cx}px ${cy}px`;el.style.transition="none";el.style.position=el.style.position||"relative";el.style.zIndex="90"},{passive:true});
  document.addEventListener("touchmove",e=>{if(!el||e.touches.length!==2)return;e.preventDefault();const k=Math.max(1,Math.min(4,dist(e.touches)/startDist));el.style.transform=`scale(${k})`},{passive:false});
  const end=()=>{if(!el)return;const t=el;el=null;t.style.transition="transform .25s ease";t.style.transform="";setTimeout(()=>{t.style.zIndex="";t.style.transition=""},260)};
  document.addEventListener("touchend",e=>{if(e.touches.length<2)end()});document.addEventListener("touchcancel",end)})();
let lastTouchEnd=0;document.addEventListener("touchend",e=>{const now=Date.now();if(now-lastTouchEnd<300&&!e.target.closest("input,textarea"))e.preventDefault();lastTouchEnd=now},{passive:false});
document.addEventListener("contextmenu",e=>{if(!e.target.closest("input,textarea"))e.preventDefault()});
$("liveEvents")?.addEventListener("scroll",updateLiveFade,{passive:true});
$("searchInput").addEventListener("input",()=>{clearTimeout(window.searchTimer);window.searchTimer=setTimeout(searchPeople,220)});
$("caption")?.addEventListener("input",e=>{$("captionCount").textContent=`${e.target.value.length.toLocaleString()}/2,200`});
document.querySelectorAll(".modal").forEach(m=>m.addEventListener("click",e=>{if(e.target!==m)return;if(m.id==="postDetailModal")closePostDetail();else if(m.id==="sheetModal")closeSheet();else if(["postModal","editProfileModal","authModal","liveStartModal","storyModal"].includes(m.id))m.classList.remove("show")}));
document.addEventListener("keydown",e=>{if(e.key==="Escape"){closeSheet();closePostDetail()}});
(()=>{const cached=cachedUser();if(cached){currentUser=cached;setAccount(cached);document.body.classList.add("loggedIn")}else{setAccount(null);document.body.classList.add("loggedOut")}})();
// Choose the destination before first paint so account switching never flashes Home.
let initialView="feed";
try{const dest=localStorage.getItem("ch_after_account_switch_destination");if(dest==="profile"){initialView="profile";localStorage.removeItem("ch_after_account_switch_destination")}else if(sessionStorage.getItem("ch_last_view_v1")==="discover")initialView="discover"}catch{}
show(initialView,{skipPersist:true});
checkSession(false,0,true);
setInterval(()=>{if(!document.hidden)checkSession(true)},300000);

/* ---- Long-session janitor: every minute trim caches that would otherwise grow forever (the usual cause of lag/crashes after hours) ---- */
function trimMap(m,max){if(m.size<=max)return;let drop=m.size-max;for(const k of m.keys()){if(drop--<=0)break;m.delete(k)}}
function trimSet(st,max){if(st.size<=max)return;let drop=st.size-max;for(const k of st){if(drop--<=0)break;st.delete(k)}}
setInterval(()=>{
  try{
    trimMap(avatarDir,1500);trimMap(nameDir,1500);
    if(postIndex.size>1200){let drop=postIndex.size-900;for(const k of postIndex.keys()){if(drop<=0)break;if(!document.getElementById("post-"+k)&&!document.querySelector(`[data-id="${CSS.escape(k)}"]`)){postIndex.delete(k);drop--}}}
    trimSet(notificationSeenIds,600);trimSet(liveSeenEvents,4000);trimSet(liveSeenSignals,800);trimSet(liveSeenHearts,800);trimMap(liveJoinShown,300);trimMap(liveViewerSeen,300);
    if(typeof dmBannerSeen!=="undefined")trimSet(dmBannerSeen,400);
    // Release decoders/connections of videos far outside the screen (feed, reels, detail never keep more than needed).
    document.querySelectorAll("video[src]").forEach(v=>{if(v.srcObject||v.closest("#storyViewer,#liveModal,#callModal,#postDetailModal"))return;const r=v.getBoundingClientRect();if(r.bottom<-innerHeight*1.5||r.top>innerHeight*2.5){if(v.dataset.src){try{v.pause()}catch{}v.removeAttribute("src");v.load()}}});
  }catch(e){}
},60000);
// Hidden tab: stop all CSS animations (name colours, story rings, spinners) so a background tab costs ~nothing.
document.addEventListener("visibilitychange",()=>document.documentElement.classList.toggle("tabHidden",document.hidden));
if(location.hash.startsWith("#post-"))setTimeout(()=>openPostDetail(location.hash.slice(6)),400);


/* CreatorHub mobile interaction refinements: account quick-toggle + edge-swipe dismissal. */
(()=>{
  const PREV="ch_previous_slot";
  async function toggleRecentAccount(){
    if(!currentUser){openAuth("login");return}
    let target=0;try{target=Number(localStorage.getItem(PREV))||0}catch{}
    const accounts=loadAccounts(),active=activeSlot();
    if(!target||target===active||!accounts.some(a=>a.slot===target)){
      const fallback=accounts.find(a=>a.slot!==active);if(fallback)target=fallback.slot;
    }
    if(!target){openAccountSwitcher();return}
    await switchAccount(target,"profile");
  }
  // Double-tap the same active tab to refresh. Single tap never reloads.
  let lastTabTap=0,lastTabName="";
  document.addEventListener("pointerup",e=>{
    const b=e.target.closest("[data-view]"); if(!b || b.id==="tabProfile" || b.dataset.view==="profile")return;
    const name=b.dataset.view,now=Date.now();
    if(lastTabName===name && now-lastTabTap<380 && name===currentView){
      lastTabTap=0;
      if(name==="profile"){loadMyProfile(true)}
      else if(name==="feed"){loadFeed();loadLiveNow();loadStories();loadSuggestions()}
      else if(name==="discover")loadExplore(); else if(name==="reels")loadReels();
      else if(name==="messages"){/* only reload inbox list, not an open thread */if(!currentThreadUser)loadInbox()}
      else if(name==="notifications")loadNotifications();
    } else {lastTabName=name;lastTabTap=now}
  },true);
  // Holding the profile/avatar tab opens the account switcher from any view. Tapping any navigation tab dismisses it.
  let holdTimer=0,holdFired=false;
  document.addEventListener("pointerdown",e=>{const b=e.target.closest("#tabProfile,[data-view='profile']");if(!b)return;holdFired=false;holdTimer=setTimeout(()=>{holdFired=true;openAccountSwitcher()},550)},true);
  document.addEventListener("pointerup",()=>clearTimeout(holdTimer),true);
  document.addEventListener("pointercancel",()=>clearTimeout(holdTimer),true);
  document.addEventListener("click",e=>{const b=e.target.closest("[data-view]");if(b&&document.querySelector("#sheetModal.show"))closeSheet()},true);
  let lastProfileTap=0,lastProfileX=0,lastProfileY=0;
  document.addEventListener("pointerup",e=>{
    const btn=e.target.closest("#tabProfile,[data-view='profile']");if(!btn)return;
    const now=Date.now(),x=e.clientX||0,y=e.clientY||0;
    if(holdFired){lastProfileTap=0;return} if(now-lastProfileTap<330&&Math.abs(x-lastProfileX)<42&&Math.abs(y-lastProfileY)<42){lastProfileTap=0;e.preventDefault();e.stopPropagation();toggleRecentAccount()}
    else{lastProfileTap=now;lastProfileX=x;lastProfileY=y}
  },true);
  // Stable tab swipes: never clone entire live views into an overlay (that freezes controls/media on iOS).
  // Threads use a dedicated right-swipe to return to the DM inbox; the inbox itself remains a normal tab.
  const swipeTabs=["feed","discover","reels","messages","profile"];
  let gesture=null;
  document.addEventListener("touchstart",e=>{
    if(!e.touches||e.touches.length!==1)return;
    // Reel viewers own their horizontal gestures; never let the main tab navigator steal them.
    if(document.getElementById("exploreReelViewer")?.classList.contains("show")||document.getElementById("savedReelViewer")?.classList.contains("show"))return;
    if(document.body.classList.contains("storyLocked")||document.querySelector("#storyViewer.show,#postModal.show,#authModal.show,#sheetModal.show,.modal.show:not(#postDetailModal),.sheet.show,.storyReplySheet")||$("postDetailModal")?.classList.contains("show"))return;
    const t=e.touches[0];
    if(currentView==="messages"&&currentThreadUser){
      if(e.target.closest("input,textarea,select,[contenteditable='true'],.messageComposer"))return;
      gesture={x:t.clientX,y:t.clientY,lastX:t.clientX,lastY:t.clientY,thread:true};return;
    }
    if(!swipeTabs.includes(currentView))return;
    if(e.target.closest("input,textarea,select,a,[contenteditable='true'],.stories,.storyStrip,.horizontalScroll,.noSwipe,.messageComposer,.threadHead"))return;
    gesture={x:t.clientX,y:t.clientY,lastX:t.clientX,lastY:t.clientY,thread:false};
  },{passive:true,capture:true});
  document.addEventListener("touchmove",e=>{if(!gesture||!e.touches?.length)return;const t=e.touches[0];gesture.lastX=t.clientX;gesture.lastY=t.clientY;},{passive:true,capture:true});
  function finishSwipe(){
    if(!gesture)return;const g=gesture;gesture=null;const dx=g.lastX-g.x,dy=g.lastY-g.y;
    if(Math.abs(dx)<58||Math.abs(dx)<Math.abs(dy)*1.25)return;
    if(g.thread){if(dx>0)loadInbox();return;}
    const i=swipeTabs.indexOf(currentView),next=swipeTabs[i+(dx<0?1:-1)];if(!next)return;
    if(currentView==="reels")pauseReels();show(next,{swipe:true,keepScroll:true});
  }
  document.addEventListener("touchend",finishSwipe,{passive:true,capture:true});
  document.addEventListener("touchcancel",()=>{gesture=null},{passive:true,capture:true});
})();
