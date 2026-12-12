/* CreatorHub update: Instagram-style verified check (before the name), camera-first posting with filters/trim/slo-mo, activity bubble + grouped activity.
   Loads AFTER app.js and replaces a few of its functions. */
(function(){
"use strict";
const $q=(s,r=document)=>r.querySelector(s);
const SEAL="M12.00 1.00 L12.57 1.09 L13.12 1.32 L13.64 1.66 L14.11 2.07 L14.55 2.49 L14.97 2.86 L15.40 3.15 L15.86 3.34 L16.36 3.44 L16.92 3.47 L17.53 3.49 L18.15 3.53 L18.76 3.65 L19.31 3.88 L19.78 4.22 L20.12 4.69 L20.35 5.24 L20.47 5.85 L20.51 6.47 L20.53 7.08 L20.56 7.64 L20.66 8.14 L20.85 8.60 L21.14 9.03 L21.51 9.45 L21.93 9.89 L22.34 10.36 L22.68 10.88 L22.91 11.43 L23.00 12.00 L22.91 12.57 L22.68 13.12 L22.34 13.64 L21.93 14.11 L21.51 14.55 L21.14 14.97 L20.85 15.40 L20.66 15.86 L20.56 16.36 L20.53 16.92 L20.51 17.53 L20.47 18.15 L20.35 18.76 L20.12 19.31 L19.78 19.78 L19.31 20.12 L18.76 20.35 L18.15 20.47 L17.53 20.51 L16.92 20.53 L16.36 20.56 L15.86 20.66 L15.40 20.85 L14.97 21.14 L14.55 21.51 L14.11 21.93 L13.64 22.34 L13.12 22.68 L12.57 22.91 L12.00 23.00 L11.43 22.91 L10.88 22.68 L10.36 22.34 L9.89 21.93 L9.45 21.51 L9.03 21.14 L8.60 20.85 L8.14 20.66 L7.64 20.56 L7.08 20.53 L6.47 20.51 L5.85 20.47 L5.24 20.35 L4.69 20.12 L4.22 19.78 L3.88 19.31 L3.65 18.76 L3.53 18.15 L3.49 17.53 L3.47 16.92 L3.44 16.36 L3.34 15.86 L3.15 15.40 L2.86 14.97 L2.49 14.55 L2.07 14.11 L1.66 13.64 L1.32 13.12 L1.09 12.57 L1.00 12.00 L1.09 11.43 L1.32 10.88 L1.66 10.36 L2.07 9.89 L2.49 9.45 L2.86 9.03 L3.15 8.60 L3.34 8.14 L3.44 7.64 L3.47 7.08 L3.49 6.47 L3.53 5.85 L3.65 5.24 L3.88 4.69 L4.22 4.22 L4.69 3.88 L5.24 3.65 L5.85 3.53 L6.47 3.49 L7.08 3.47 L7.64 3.44 L8.14 3.34 L8.60 3.15 L9.03 2.86 L9.45 2.49 L9.89 2.07 L10.36 1.66 L10.88 1.32 L11.43 1.09Z";

/* ---------- 1. Verified check right after the name ---------- */
window.verifiedBadge=function(u,size=""){
  return isVerifiedUser(u)
    ?`<svg class="vBadge ig ${size}" viewBox="0 0 24 24" role="img" aria-label="Verified"><title>Verified</title><path fill="#0095f6" d="${SEAL}"/><path d="M7.6 12.4l3.1 3 5.8-6" fill="none" stroke="#fff" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/></svg>`
    :"";
};
window.userTag=function(u,size=""){
  return `<span class="userTag">${customBadgesHTML(u)}${verifiedBadge(u,size)}${founderBadge(u)}${nameHTML(u)}</span>`;
};
/* the story row builds its own markup, so re-draw it once so it uses the new badge */
try{if(window.storyGroups&&typeof renderStoryStrip==="function")renderStoryStrip(window.storyGroups)}catch(e){}

/* ---------- 2. Camera: filters, timer, grid, flash, swipe-to-open, review screen with trim + slo-mo ---------- */
const FILTERS=[
 {n:"Normal",b:1,c:1,s:1,sep:0,g:0},{n:"Clarendon",b:1.08,c:1.25,s:1.3,sep:0,g:0},{n:"Juno",b:1.05,c:1.1,s:1.45,sep:.08,g:0},
 {n:"Lark",b:1.15,c:.95,s:1.1,sep:0,g:0},{n:"Valencia",b:1.08,c:1.05,s:1.1,sep:.25,g:0},{n:"Warm",b:1.05,c:1.05,s:1.2,sep:.3,g:0},
 {n:"Fade",b:1.1,c:.85,s:.8,sep:0,g:0},{n:"Vivid",b:1.05,c:1.15,s:1.7,sep:0,g:0},{n:"Moon",b:1.1,c:1.1,s:1,sep:0,g:1},{n:"Noir",b:.95,c:1.5,s:1,sep:0,g:1}
];
const fCss=f=>(!f||f.n==="Normal")?"none":`brightness(${f.b}) contrast(${f.c}) saturate(${f.s}) sepia(${f.sep}) grayscale(${f.g})`;
const CTX_FILTER=(()=>{try{const c=document.createElement("canvas");c.width=c.height=1;const x=c.getContext("2d");if(!("filter" in x))return false;x.filter="grayscale(1)";x.fillStyle="#f00";x.fillRect(0,0,1,1);const d=x.getImageData(0,0,1,1).data;return d[0]===d[1]}catch(_){return false}})();
function pixelFilter(d,f){
  for(let i=0;i<d.length;i+=4){
    let r=d[i]*f.b,g=d[i+1]*f.b,b=d[i+2]*f.b;
    r=(r-128)*f.c+128;g=(g-128)*f.c+128;b=(b-128)*f.c+128;
    let l=.2126*r+.7152*g+.0722*b;r=l+(r-l)*f.s;g=l+(g-l)*f.s;b=l+(b-l)*f.s;
    if(f.sep){const sr=.393*r+.769*g+.189*b,sg=.349*r+.686*g+.168*b,sb=.272*r+.534*g+.131*b;r+=(sr-r)*f.sep;g+=(sg-g)*f.sep;b+=(sb-b)*f.sep}
    if(f.g){l=.2126*r+.7152*g+.0722*b;r+=(l-r)*f.g;g+=(l-g)*f.g;b+=(l-b)*f.g}
    d[i]=r;d[i+1]=g;d[i+2]=b;
  }
}
const CAM={stream:null,mode:"story",facing:"user",rec:null,chunks:[],tick:0,t0:0,secs:0,thumb:"",ov:null,starting:false,filter:0,grid:false,timer:0,flash:false,torch:false,counting:0,lastTap:0,cv:null,cx:null,raf:0,boom:false,layout:false,slots:[],nameT:0,zoom:1,zoomT:1,bg:null,zEl:null,fill:false,fxT:0};
const ICON={
  x:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19"/></svg>',
  back:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
  flip:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 7h-3l-1.5-2h-7L7 7H4a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1V8a1 1 0 0 0-1-1z"/><path d="M9 13a3 3 0 0 1 5.2-2M15 13a3 3 0 0 1-5.2 2"/><path d="M14.2 9.2v1.8h-1.8M9.8 16.8V15h1.8"/></svg>',
  img:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="1.6"/><path d="M21 15l-5-5L5 21"/></svg>',
  bolt:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2L4 14h7l-1 8 9-12h-7z"/></svg>',
  timer:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M9 2h6"/></svg>',
  grid:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18M15 3v18M3 9h18M3 15h18"/></svg>'
};
const fmtT=s=>{s=Math.max(0,s||0);return Math.floor(s/60)+":"+String(Math.floor(s%60)).padStart(2,"0")};
function filterChips(sel,cb){
  return FILTERS.map((f,i)=>`<button type="button" data-i="${i}" class="${i===sel?"on":""}">${f.n}</button>`).join("");
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
ICON.bolt='<svg viewBox="0 0 24 24" fill="currentColor"><path d="M13.5 2L5 13.5h6L10 22l9-12h-6z"/></svg>';
ICON.boltOff='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M13.5 2L5 13.5h6L10 22l4-5.4M17 12l2-2h-5l1.5-3"/><path d="M3 3l18 18"/></svg>';
ICON.gear='<svg viewBox="0 0 24 24" fill="currentColor"><path fill-rule="evenodd" d="M10.2 2h3.6l.6 2.500 1.800.800 2.200-1.400 2.500 2.500-1.400 2.200.8 1.800 2.500.6v3.600l-2.500.6-.8 1.800 1.400 2.200-2.500 2.500-2.200-1.400-1.800.8-.6 2.500h-3.600l-.6-2.500-1.800-.8-2.200 1.400-2.500-2.500 1.400-2.200-.8-1.800L2 13.800v-3.600l2.500-.6.8-1.800-1.400-2.200 2.500-2.500 2.200 1.400 1.800-.8zM12 8.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7z"/></svg>';
ICON.aa='<svg viewBox="0 0 40 24" fill="currentColor"><text x="0" y="20" font-size="22" font-weight="700" font-family="Inter,system-ui,sans-serif">Aa</text></svg>';
ICON.boom='<svg viewBox="0 0 28 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M14 12c-2-3.5-4.2-5-6.5-5a5 5 0 0 0 0 10c2.3 0 4.5-1.500 6.500-5zm0 0c2 3.5 4.200 5 6.500 5a5 5 0 0 0 0-10c-2.300 0-4.500 1.500-6.500 5z"/></svg>';
ICON.layout='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3.5"/><path d="M11 3v18M11 12h10"/></svg>';
ICON.fx='<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5.200" r="3"/><circle cx="18.500" cy="9.800" r="3"/><circle cx="16" cy="17.500" r="3"/><circle cx="8" cy="17.500" r="3"/><circle cx="5.500" cy="9.800" r="3"/></svg>';
ICON.chev='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 9l7 7 7-7"/></svg>';
const FX_COL=["linear-gradient(135deg,#ffd36e,#ff7aa8 50%,#7a6cff)","linear-gradient(135deg,#ffb36b,#e2554f)","linear-gradient(135deg,#7de2ff,#3a6bff)","linear-gradient(135deg,#b8ffcf,#2fbf8a)","linear-gradient(135deg,#ffe9a8,#c98b4a)","linear-gradient(135deg,#f0f0f0,#6d6d6d)","linear-gradient(135deg,#ffc2e2,#b35cff)","linear-gradient(135deg,#ffefc2,#ff9a3c)","linear-gradient(135deg,#c2d6ff,#6a5cff)"];
const FX_SAMPLE="linear-gradient(135deg,#f6b26b,#c0508b 55%,#3a2e7a)";
function camBuild(){
  if(CAM.ov)return CAM.ov;
  const ov=document.createElement("div");ov.id="igCam";ov.className="igCam";ov.hidden=true;
  ov.innerHTML=`<div class="igCamView" id="igCamView">
    <video id="igCamVideo" playsinline muted autoplay></video>
    <canvas id="igCamCanvas"></canvas>
    <div class="igCamGrid" id="igCamGrid" hidden></div>
    <div class="igCamFlashFx" id="igCamFlashFx"></div>
    <div class="igCamCount" id="igCamCount" hidden></div>
    <div class="igCamZoom" id="igCamZoom" hidden>1.0x</div>
    <div class="igCamTop">
      <button type="button" class="igCamBtn" id="igCamClose" aria-label="Close">${ICON.x}</button>
      <div class="igCamTopMid"><button type="button" class="igCamBtn" id="igCamFlash" aria-label="Flash">${ICON.boltOff}</button><span class="igCamTimer" id="igCamTimer" hidden>0:00</span></div>
      <button type="button" class="igCamBtn" id="igCamSettingsBtn" aria-label="Settings">${ICON.gear}</button>
    </div>
    <div class="igCamSettings" id="igCamSettings" hidden>
      <label><span>Selfie fills screen</span><button type="button" class="igSw" id="igCamFillBtn" aria-label="Fill screen"></button></label>
      <label><span>Grid</span><button type="button" class="igSw" id="igCamGridBtn" aria-label="Grid"></button></label>
      <label><span>Timer</span><div class="igSeg" id="igCamTimerSeg"><button type="button" data-t="0" class="on">Off</button><button type="button" data-t="3">3s</button><button type="button" data-t="10">10s</button></div></label>
    </div>
    <div class="igCamLayoutPill" id="igCamLayoutPill" hidden>1 / 2</div>
    <div class="igCamTools" id="igCamTools">
      <button type="button" data-t="create">${ICON.aa}<span>Create</span></button>
      <button type="button" data-t="boom">${ICON.boom}<span>Boomerang</span></button>
      <button type="button" data-t="layout">${ICON.layout}<span>Layout</span></button>
      <button type="button" data-t="fx" class="on">${ICON.fx}<span><em>NEW</em>Effects</span></button>
      <button type="button" data-t="more" class="igCamMore" aria-label="Collapse">${ICON.chev}</button>
    </div>
    <div class="igCamFxName" id="igCamFxName"></div>
    <div class="igCamCapture">
      <div class="igCamFx" id="igCamFilters">${FILTERS.map((f,i)=>`<button type="button" data-i="${i}" class="${i===CAM.filter?"on":""}" aria-label="${f.n}"><i style="background:${FX_COL[i%FX_COL.length]};filter:${fCss(f)}"></i></button>`).join("")}</div>
      <button type="button" class="igCamShutter" id="igCamShutter" aria-label="Tap for photo, hold for video"><span></span></button>
    </div>
  </div>
  <div class="igCamBar">
    <button type="button" class="igCamLib" id="igCamLib" aria-label="Open photo library">${ICON.img}</button>
    <div class="igCamModes"><button type="button" data-m="post">POST</button><button type="button" data-m="story">STORY</button></div>
    <button type="button" class="igCamFlipBtn" id="igCamFlip" aria-label="Flip camera">${ICON.flip}</button>
  </div>
  <input id="igCamFile" type="file" accept="image/*,video/*" style="position:absolute;left:-9999px;width:1px;height:1px;opacity:0">`;
  document.body.appendChild(ov);CAM.ov=ov;
  CAM.cv=$q("#igCamCanvas",ov);CAM.cx=CAM.cv.getContext("2d");
  const flip=()=>{CAM.facing=CAM.facing==="user"?"environment":"user";camStart().catch(camFail)};
  $q("#igCamClose",ov).onclick=camClose;
  $q("#igCamFlip",ov).onclick=flip;
  $q("#igCamLib",ov).onclick=()=>$q("#igCamFile",ov).click();
  $q("#igCamFile",ov).onchange=e=>{const f=e.target.files&&e.target.files[0];e.target.value="";if(f)camDone(f,0)};
  ov.querySelectorAll(".igCamModes button").forEach(b=>b.onclick=()=>{CAM.mode=b.dataset.m;camModeUI()});
  $q("#igCamFilters",ov).addEventListener("click",e=>{const b=e.target.closest("button[data-i]");if(!b)return;CAM.filter=+b.dataset.i;camFilterUI(true)});
  $q("#igCamSettingsBtn",ov).onclick=()=>{const s=$q("#igCamSettings",ov);s.hidden=!s.hidden};
  $q("#igCamFillBtn",ov).onclick=()=>{CAM.fill=!CAM.fill;$q("#igCamFillBtn",ov).classList.toggle("on",CAM.fill)};
  /* filters: scroll the row under the shutter to pick one, like Instagram */
  (()=>{const fx=$q("#igCamFilters",ov);let t=0;fx.addEventListener("scroll",()=>{clearTimeout(t);t=setTimeout(()=>{
    const r=fx.getBoundingClientRect(),cx=r.left+r.width/2;let best=-1,bd=1e9;
    fx.querySelectorAll("button[data-i]").forEach(b=>{const q=b.getBoundingClientRect(),d=Math.abs(q.left+q.width/2-cx);if(d<bd){bd=d;best=+b.dataset.i}});
    if(best>=0&&best!==CAM.filter){CAM.filter=best;camFilterUI(true)}},90)},{passive:true})})();
  $q("#igCamGridBtn",ov).onclick=()=>{CAM.grid=!CAM.grid;$q("#igCamGrid",ov).hidden=!CAM.grid;$q("#igCamGridBtn",ov).classList.toggle("on",CAM.grid)};
  $q("#igCamTimerSeg",ov).addEventListener("click",e=>{const b=e.target.closest("button[data-t]");if(!b)return;CAM.timer=+b.dataset.t;
    ov.querySelectorAll("#igCamTimerSeg button").forEach(x=>x.classList.toggle("on",x===b))});
  $q("#igCamFlash",ov).onclick=async()=>{
    CAM.flash=!CAM.flash;const fb=$q("#igCamFlash",ov);fb.innerHTML=CAM.flash?ICON.bolt:ICON.boltOff;
    const tr=CAM.stream&&CAM.stream.getVideoTracks()[0];
    if(CAM.torch&&tr){try{await tr.applyConstraints({advanced:[{torch:CAM.flash}]})}catch(_){}}
  };
  $q("#igCamTools",ov).addEventListener("click",e=>{
    const b=e.target.closest("button[data-t]");if(!b)return;const t=b.dataset.t;
    if(t==="create"){camCreate();return}
    if(t==="more"){$q("#igCamTools",ov).classList.toggle("collapsed");return}
    if(t==="boom"){CAM.boom=!CAM.boom;if(CAM.boom){CAM.layout=false;CAM.slots=[]}}
    if(t==="layout"){CAM.layout=!CAM.layout;CAM.slots=[];if(CAM.layout)CAM.boom=false}
    if(t==="fx"){$q("#igCamFilters",ov).classList.toggle("hide")}
    camToolsUI();
  });
  /* double-tap the picture to flip, like Instagram */
  $q("#igCamView",ov).addEventListener("click",e=>{if(e.target.id!=="igCamCanvas"&&e.target.id!=="igCamGrid")return;
    $q("#igCamSettings",ov).hidden=true;const n=Date.now();if(n-CAM.lastTap<320){CAM.lastTap=0;flip()}else CAM.lastTap=n});
  (function(){
    let g=null;
    ov.addEventListener("touchstart",e=>{
      g=null;if(ov.classList.contains("recording")||CAM.counting||!e.touches||e.touches.length!==1)return;
      if(e.target.closest&&e.target.closest(".igCamFx,.igCamSettings,.igCamShutter"))return;
      const t=e.touches[0];g={x:t.clientX,y:t.clientY,lx:t.clientX,ly:t.clientY};
    },{passive:true});
    ov.addEventListener("touchmove",e=>{if(g&&e.touches&&e.touches[0]){g.lx=e.touches[0].clientX;g.ly=e.touches[0].clientY}},{passive:true});
    ov.addEventListener("touchend",()=>{if(!g)return;const d=g;g=null;const dx=d.lx-d.x,dy=d.ly-d.y;if(dx<-85&&-dx>Math.abs(dy)*1.7)camClose()},{passive:true});
    ov.addEventListener("touchcancel",()=>{g=null},{passive:true});
  })();
  const sh=$q("#igCamShutter",ov);let holdT=0,isRec=false,refY=0;
  sh.addEventListener("pointerdown",e=>{e.preventDefault();try{sh.setPointerCapture(e.pointerId)}catch(_){}isRec=false;refY=e.clientY;clearTimeout(holdT);
    holdT=setTimeout(()=>{if(CAM.counting||CAM.boom||CAM.layout)return;isRec=camRecStart()},380)});
  /* while holding to record: slide finger UP to zoom in, back DOWN to zoom out */
  sh.addEventListener("pointermove",e=>{if(!isRec)return;const dy=refY-e.clientY-60;CAM.zoomT=Math.max(1,Math.min(5,1+Math.max(0,dy)/(innerHeight*.5)*4))});
  const up=e=>{clearTimeout(holdT);if(isRec){isRec=false;camRecStop()}else if(e.type==="pointerup")camShutterTap()};
  sh.addEventListener("pointerup",up);sh.addEventListener("pointercancel",up);
  sh.addEventListener("contextmenu",e=>e.preventDefault());
  document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!ov.hidden)camClose()});
  document.addEventListener("visibilitychange",()=>{if(ov.hidden)return;if(document.hidden)camStop();else camStart().catch(camFail)});
  return ov;
}
function camToolsUI(){
  const ov=CAM.ov;
  ov.querySelectorAll("#igCamTools button[data-t]").forEach(b=>{
    const t=b.dataset.t;b.classList.toggle("on",(t==="boom"&&CAM.boom)||(t==="layout"&&CAM.layout)||(t==="fx"&&!$q("#igCamFilters",ov).classList.contains("hide")))});
  const p=$q("#igCamLayoutPill",ov);p.hidden=!CAM.layout;p.textContent=(CAM.slots.length+1)+" / 2";
}
function camModeUI(){CAM.ov.querySelectorAll(".igCamModes button").forEach(b=>b.classList.toggle("on",b.dataset.m===CAM.mode))}
function camFilterUI(showName){
  const ov=CAM.ov;ov.querySelectorAll("#igCamFilters button").forEach(b=>b.classList.toggle("on",+b.dataset.i===CAM.filter));
  const c=$q("#igCamCanvas",ov);if(c)c.style.setProperty("filter",fCss(FILTERS[CAM.filter]));
  const on=$q("#igCamFilters button.on",ov);if(on&&on.scrollIntoView)try{on.scrollIntoView({block:"nearest",inline:"center"})}catch(_){}
  if(showName){const n=$q("#igCamFxName",ov);n.textContent=FILTERS[CAM.filter].n;n.classList.add("show");clearTimeout(CAM.nameT);CAM.nameT=setTimeout(()=>n.classList.remove("show"),900)}
}
function camSetThumb(url){CAM.thumb=url||"";const b=$q("#igCamLib",CAM.ov);if(!b)return;if(CAM.thumb){b.style.backgroundImage=`url("${CAM.thumb}")`;b.classList.add("hasThumb")}else{b.style.backgroundImage="";b.classList.remove("hasThumb")}}
async function camMakeThumb(file){
  try{
    if(/^video\//i.test(file.type)&&typeof createUploadVideoThumbnail==="function"){return await createUploadVideoThumbnail(file)}
    const url=URL.createObjectURL(file);
    const img=await new Promise((res,rej)=>{const i=new Image();i.onload=()=>res(i);i.onerror=rej;i.src=url});
    const s=96,c=document.createElement("canvas");c.width=c.height=s;const x=c.getContext("2d");
    const m=Math.min(img.naturalWidth,img.naturalHeight),sx=(img.naturalWidth-m)/2,sy=(img.naturalHeight-m)/2;
    x.drawImage(img,sx,sy,m,m,0,0,s,s);URL.revokeObjectURL(url);return c.toDataURL("image/jpeg",.7);
  }catch(_){return ""}
}
async function camGetStream(){
  const portrait=innerHeight>=innerWidth,base={facingMode:{ideal:CAM.facing}};
  const W=portrait?1080:1440,H=portrait?1440:1080;
  /* 4:3 uses the whole sensor (widest view). 9:16 formats are a tight crop that looks zoomed in on iPhone. */
  /* Selfie: ask for the plain front camera (same as Live) - asking for a size makes iPhone pick a cropped, zoomed-in mode */
  const tries=CAM.facing==="user"?[{facingMode:"user"},true]
    :[{...base,width:{ideal:W},height:{ideal:H},aspectRatio:{ideal:W/H}},{...base,aspectRatio:{ideal:W/H}},base];
  let lastErr;
  for(const video of tries){
    try{return await navigator.mediaDevices.getUserMedia({video,audio:true})}
    catch(e){lastErr=e;try{return await navigator.mediaDevices.getUserMedia({video,audio:false})}catch(e2){lastErr=e2}}
  }
  throw lastErr;
}
/* The picture is painted onto a canvas, cropped to fill the viewfinder (iPhone Safari ignores object-fit on live video) */
function camLoop(){
  const ov=CAM.ov,c=CAM.cv;
  if(!ov||ov.hidden||!CAM.stream){CAM.raf=0;return}
  const v=$q("#igCamVideo",ov);
  if(v.videoWidth&&c.clientWidth){
    /* while recording the canvas size is locked, so the saved video never changes size halfway */
    if(!CAM.rec){
      const dpr=Math.min(devicePixelRatio||1,2),W0=Math.round(c.clientWidth*dpr)&~1,H0=Math.round(c.clientHeight*dpr)&~1;
      if(c.width!==W0||c.height!==H0){c.width=W0;c.height=H0}
    }
    const W=c.width,H=c.height,vw=v.videoWidth,vh=v.videoHeight,x=CAM.cx;
    CAM.zoom+=(CAM.zoomT-CAM.zoom)*.25;if(Math.abs(CAM.zoomT-CAM.zoom)<.003)CAM.zoom=CAM.zoomT;
    /* Default: show the WHOLE camera picture (no crop = no "zoomed in" selfie), soft blurred fill behind it.
       "Fill screen" in camera settings switches back to edge-to-edge crop. */
    if(CAM.facing!=="user"||CAM.fill){const s=Math.max(W/vw,H/vh)*CAM.zoom,dw=vw*s,dh=vh*s;x.drawImage(v,(W-dw)/2,(H-dh)/2,dw,dh)}
    else{
      const b=CAM.bg||(CAM.bg=document.createElement("canvas")),bw=24,bh=Math.max(2,Math.round(24*H/W));
      if(b.width!==bw||b.height!==bh){b.width=bw;b.height=bh}
      const bx=b.getContext("2d"),bs=Math.max(bw/vw,bh/vh);bx.drawImage(v,(bw-vw*bs)/2,(bh-vh*bs)/2,vw*bs,vh*bs);
      x.imageSmoothingEnabled=true;x.imageSmoothingQuality="high";x.drawImage(b,0,0,W,H);x.fillStyle="rgba(0,0,0,.28)";x.fillRect(0,0,W,H);
      const s=Math.min(W/vw,H/vh)*CAM.zoom,dw=vw*s,dh=vh*s;x.drawImage(v,(W-dw)/2,(H-dh)/2,dw,dh);
    }
    const z=CAM.zEl||(CAM.zEl=$q("#igCamZoom",ov));
    if(z){const show=!!CAM.rec&&CAM.zoom>1.02;if(z.hidden===show)z.hidden=!show;if(show)z.textContent=CAM.zoom.toFixed(1)+"x"}
  }
  CAM.raf=requestAnimationFrame(camLoop);
}
async function camStart(){
  if(CAM.starting)return;CAM.starting=true;
  try{
    camStop();
    const v=$q("#igCamVideo",CAM.ov);
    const s=await camGetStream();
    CAM.stream=s;v.srcObject=s;CAM.cv.classList.toggle("mirror",CAM.facing==="user");CAM.ov.classList.toggle("selfie",CAM.facing==="user");
    CAM.cv.style.setProperty("filter",fCss(FILTERS[CAM.filter]));
    try{await v.play()}catch(_){}
    CAM.flash=false;CAM.torch=false;CAM.zoom=CAM.zoomT=1;
    try{
      const tr=s.getVideoTracks()[0],caps=tr.getCapabilities?tr.getCapabilities():{};CAM.torch=!!caps.torch;
      if(CAM.facing==="environment"&&caps.zoom&&typeof caps.zoom.min==="number")await tr.applyConstraints({advanced:[{zoom:caps.zoom.min}]}).catch(()=>{});
    }catch(_){}
    $q("#igCamFlash",CAM.ov).innerHTML=ICON.boltOff;
    if(!CAM.raf)CAM.raf=requestAnimationFrame(camLoop);
  }finally{CAM.starting=false}
}
function camStop(){
  try{if(CAM.rec&&CAM.rec.state!=="inactive"){CAM.rec.onstop=null;CAM.rec.stop()}}catch(_){}
  CAM.rec=null;clearInterval(CAM.tick);
  if(CAM.counting){clearInterval(CAM.counting);CAM.counting=0}
  if(CAM.raf){cancelAnimationFrame(CAM.raf);CAM.raf=0}
  if(CAM.stream){CAM.stream.getTracks().forEach(t=>{try{t.stop()}catch(_){}});CAM.stream=null}
  const v=CAM.ov&&$q("#igCamVideo",CAM.ov);if(v)v.srcObject=null;
  if(CAM.ov){CAM.ov.classList.remove("recording");const t=$q("#igCamTimer",CAM.ov);if(t)t.hidden=true;const c=$q("#igCamCount",CAM.ov);if(c)c.hidden=true}
}
function camClose(){camStop();if(CAM.ov)CAM.ov.hidden=true;document.body.classList.remove("igCamOpen")}
function camFail(e){
  console.warn("Camera unavailable",e);camClose();
  if(typeof toast==="function")toast("Camera unavailable — pick from your library instead");
  (CAM.mode==="story"?origStory:origPost)();
}
function camSend(file,mode){
  if(mode==="story"){origStory();copyStoryFile({target:{files:[file]}})}
  else{origPost();choosePostMedia({target:{files:[file]}})}
}
function camDone(file,secs){
  const mode=CAM.mode;camClose();
  camMakeThumb(file).then(u=>{if(u&&CAM.ov)camSetThumb(u)});
  reviewOpen(file,mode,secs||0);
}
/* copy of the current viewfinder picture (same framing + zoom as on screen) */
function camGrab(){
  const c=CAM.cv;if(!c||!c.width)return null;
  const o=document.createElement("canvas");o.width=c.width;o.height=c.height;o.getContext("2d").drawImage(c,0,0);return o;
}
function drawCover(x,src,dx,dy,dw,dh){
  const s=Math.max(dw/src.width,dh/src.height),sw=dw/s,sh=dh/s;
  x.drawImage(src,(src.width-sw)/2,(src.height-sh)/2,sw,sh,dx,dy,dw,dh);
}
function canvasToFile(c,name){return new Promise(r=>c.toBlob(b=>r(b?new File([b],name+"-"+Date.now()+".jpg",{type:"image/jpeg"}):null),"image/jpeg",.92))}
async function camPhoto(){
  const fx=$q("#igCamFlashFx",CAM.ov);
  if(CAM.flash&&!CAM.torch&&CAM.facing==="user"){fx.classList.add("on");await sleep(300)}
  const fr=camGrab();fx.classList.remove("on");if(!fr)return;
  if(CAM.layout){
    CAM.slots.push(fr);
    if(CAM.slots.length<2){camToolsUI();return}
    const c=document.createElement("canvas");c.width=1080;c.height=1920;const x=c.getContext("2d");x.fillStyle="#000";x.fillRect(0,0,1080,1920);
    drawCover(x,CAM.slots[0],0,0,1080,958);drawCover(x,CAM.slots[1],0,962,1080,958);CAM.slots=[];camToolsUI();
    const f=await canvasToFile(c,"layout");if(f)camDone(f,0);return;
  }
  const f=await canvasToFile(fr,"photo");if(f)camDone(f,0);
}
function camShutterTap(){
  const ov=CAM.ov,cnt=$q("#igCamCount",ov);
  if(CAM.counting){clearInterval(CAM.counting);CAM.counting=0;cnt.hidden=true;return}
  const go=()=>{CAM.boom?camBoomerang():camPhoto()};
  if(!CAM.timer){go();return}
  let k=CAM.timer;cnt.hidden=false;cnt.textContent=k;
  CAM.counting=setInterval(()=>{k--;if(k<=0){clearInterval(CAM.counting);CAM.counting=0;cnt.hidden=true;go()}else cnt.textContent=k},1000);
}
/* Boomerang: grab ~1s of frames, then loop forward + backward */
async function camBoomerang(){
  const ov=CAM.ov,mt=camMime();if(mt===null){if(typeof toast==="function")toast("Boomerang isn’t supported on this browser");return}
  const v=$q("#igCamVideo",ov),view=$q("#igCamView",ov);if(!v.videoWidth)return;
  const W=540,H=Math.round(W*view.clientHeight/view.clientWidth),frames=[];
  ov.classList.add("recording");
  for(let i=0;i<10;i++){const c=document.createElement("canvas");c.width=W;c.height=H;drawCover(c.getContext("2d"),CAM.cv,0,0,W,H);frames.push(c);await sleep(100)}
  ov.classList.remove("recording");
  if(typeof toast==="function")toast("Making boomerang…");
  const cv=document.createElement("canvas");cv.width=W;cv.height=H;const x=cv.getContext("2d");x.drawImage(frames[0],0,0);
  const rec=new MediaRecorder(cv.captureStream(20),mt?{mimeType:mt}:undefined),chunks=[];
  rec.ondataavailable=e=>{if(e.data&&e.data.size)chunks.push(e.data)};const done=new Promise(r=>{rec.onstop=r});
  const seq=[...frames,...frames.slice(1,-1).reverse()];rec.start(200);
  for(let l=0;l<3;l++)for(const f of seq){x.drawImage(f,0,0);await sleep(50)}
  rec.stop();await done;
  const type=(rec.mimeType||mt||"video/mp4").split(";")[0],blob=new Blob(chunks,{type});
  if(blob.size>1000)camDone(new File([blob],"boomerang-"+Date.now()+"."+(/mp4/.test(type)?"mp4":"webm"),{type}),2.7);
}
/* Create: a colour-gradient story you add text to */
async function camCreate(){
  const G=[["#ff7a45","#ff3d8b"],["#a64dff","#3ad1ff"],["#ffd166","#ef476f"],["#06d6a0","#118ab2"],["#7b2ff7","#f107a3"]],g=G[Math.floor(Math.random()*G.length)];
  const c=document.createElement("canvas");c.width=1080;c.height=1920;const x=c.getContext("2d"),gr=x.createLinearGradient(0,0,1080,1920);
  gr.addColorStop(0,g[0]);gr.addColorStop(1,g[1]);x.fillStyle=gr;x.fillRect(0,0,1080,1920);
  const f=await canvasToFile(c,"create");if(!f)return;camClose();camSend(f,"story");
}
function camMime(){
  if(typeof MediaRecorder==="undefined")return null;
  for(const m of ["video/mp4;codecs=avc1","video/mp4","video/webm;codecs=vp9,opus","video/webm;codecs=vp8,opus","video/webm"]){try{if(MediaRecorder.isTypeSupported(m))return m}catch(_){}}
  return "";
}
function camRecStart(){
  const mime=camMime();if(mime===null||!CAM.stream)return false;
  /* record the viewfinder canvas (so zoom + framing are saved exactly as seen) with the mic audio */
  let src=CAM.stream;
  try{if(CAM.cv.captureStream){const vs=CAM.cv.captureStream(30);src=new MediaStream([...vs.getVideoTracks(),...CAM.stream.getAudioTracks()])}}catch(_){src=CAM.stream}
  try{CAM.rec=new MediaRecorder(src,mime?{mimeType:mime,videoBitsPerSecond:5e6}:{videoBitsPerSecond:5e6})}
  catch(_){try{CAM.rec=new MediaRecorder(src,mime?{mimeType:mime}:undefined)}catch(__){CAM.rec=null;return false}}
  CAM.chunks=[];const rec=CAM.rec;CAM.zoomT=1;
  rec.ondataavailable=e=>{if(e.data&&e.data.size)CAM.chunks.push(e.data)};
  rec.onstop=()=>{
    clearInterval(CAM.tick);
    const type=(rec.mimeType||mime||"video/mp4").split(";")[0]||"video/mp4";
    const blob=new Blob(CAM.chunks,{type});CAM.rec=null;CAM.zoomT=1;CAM.zoom=1;const secs=(Date.now()-CAM.t0)/1000;
    if(blob.size>1000)camDone(new File([blob],"video-"+Date.now()+"."+(/mp4/.test(type)?"mp4":"webm"),{type}),secs);
    else CAM.ov.classList.remove("recording");
  };
  rec.start(250);CAM.t0=Date.now();CAM.ov.classList.add("recording");
  const tm=$q("#igCamTimer",CAM.ov);tm.hidden=false;tm.textContent="0:00";$q("#igCamFlash",CAM.ov).hidden=true;
  CAM.tick=setInterval(()=>{const s=Math.floor((Date.now()-CAM.t0)/1000);tm.textContent=Math.floor(s/60)+":"+String(s%60).padStart(2,"0");if(s>=60)camRecStop()},250);
  return true;
}
function camRecStop(){try{if(CAM.rec&&CAM.rec.state!=="inactive")CAM.rec.stop()}catch(_){}try{$q("#igCamFlash",CAM.ov).hidden=false}catch(_){}}
async function camOpen(mode){
  if(!currentUser){openAuth("login");return}
  const canCam=!!(navigator.mediaDevices&&navigator.mediaDevices.getUserMedia);
  CAM.mode=mode;
  if(!canCam){(mode==="story"?origStory:origPost)();return}
  const ov=camBuild();ov.hidden=false;document.body.classList.add("igCamOpen");camModeUI();camFilterUI();camToolsUI();
  try{await camStart()}catch(e){camFail(e)}
}
const origPost=window.openPost,origStory=window.openStoryComposer;
window.openPost=()=>camOpen("post");
window.openStoryComposer=()=>camOpen("story");

/* swipe right on the main feed opens the camera (story), like Instagram */
(function(){
  let g=null;
  document.addEventListener("touchstart",e=>{
    g=null;
    if(!e.touches||e.touches.length!==1||currentView!=="feed")return;
    if(document.body.classList.contains("igCamOpen")||document.body.classList.contains("storyLocked"))return;
    if(document.querySelector(".modal.show,#storyViewer.show,.sheet.show,.storyReplySheet"))return;
    if(e.target.closest&&e.target.closest("input,textarea,select,.storyStrip,.stories,.horizontalScroll,.noSwipe,[contenteditable='true']"))return;
    const t=e.touches[0];if(t.clientX<22)return;
    g={x:t.clientX,y:t.clientY,lx:t.clientX,ly:t.clientY};
  },{passive:true,capture:true});
  document.addEventListener("touchmove",e=>{if(g&&e.touches&&e.touches[0]){g.lx=e.touches[0].clientX;g.ly=e.touches[0].clientY}},{passive:true,capture:true});
  document.addEventListener("touchend",()=>{
    if(!g)return;const d=g;g=null;const dx=d.lx-d.x,dy=d.ly-d.y;
    if(dx>85&&dx>Math.abs(dy)*1.7)camOpen("story");
  },{passive:true,capture:true});
  document.addEventListener("touchcancel",()=>{g=null},{passive:true,capture:true});
})();

/* ---------- Review screen (like Instagram): filters, Trim button (videos), speed, caption, ONE button to share ---------- */
ICON.cut='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M8.6 7.6L20 18M8.6 16.4L20 6"/></svg>';
ICON.arrow='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
ICON.sparkle='<svg viewBox="0 0 24 24" fill="currentColor"><path d="M10 3l1.6 4.4L16 9l-4.4 1.6L10 15l-1.6-4.4L4 9l4.4-1.6z"/><path d="M17.5 12l1 2.5 2.5 1-2.5 1-1 2.5-1-2.5-2.5-1 2.5-1z"/></svg>';
const SPEEDS=[1,.5,2];
const REV={ov:null,file:null,url:"",mode:"story",isVideo:false,filter:0,speed:1,start:0,end:0,dur:0,busy:false,loop:0,headRaf:0,fxOpen:false,fxT:0,thumbsId:0,thumbsUrl:"",snap:null,drag:false};
function revBuild(){
  if(REV.ov)return REV.ov;
  const ov=document.createElement("div");ov.id="igRev";ov.className="igRev";ov.hidden=true;
  ov.innerHTML=`<div class="igRevStage" id="igRevStage"></div>
  <button type="button" class="igRevX" id="igRevBack" aria-label="Close">${ICON.x}</button>
  <div class="igRevSide" id="igRevSide">
    <button type="button" id="igRevAa" aria-label="Add text"><span class="ico">${ICON.aa}</span></button>
    <button type="button" id="igRevFxBtn" aria-label="Filters"><span class="ico">${ICON.sparkle}</span></button>
    <button type="button" id="igRevTrimBtn" aria-label="Trim" hidden><span class="ico">${ICON.cut}</span></button>
    <button type="button" id="igRevSpeedBtn" aria-label="Speed" hidden><span class="ico"><b id="igRevSpeedT">1x</b></span></button>
  </div>
  <div class="igRevFxName" id="igRevFxName"></div>
  <div class="igRevFilters" id="igRevFilters" hidden></div>
  <input class="igRevCap" id="igRevCap" type="text" placeholder="Add a caption…" maxlength="300" enterkeyhint="done" autocomplete="off">
  <div class="igRevBottom" id="igRevBottom">
    <button type="button" class="igRevPill" id="igRevSend"><span class="igRevAv" id="igRevAv"></span><span id="igRevSendT">Your story</span></button>
    <button type="button" class="igRevGo" id="igRevGo" aria-label="Share">${ICON.arrow}</button>
  </div>
  <div class="igTrimBar" id="igTrimBar" hidden>
    <div class="igTrimInfo" id="igTrimInfo">0:00</div>
    <div class="igTrimTrack" id="igTrimTrack"><div class="igTrimStrip" id="igTrimStrip"></div><div class="igTrimSel" id="igTrimSel"><i class="h l"></i><i class="h r"></i></div><i class="igTrimHead" id="igTrimHead"></i></div>
    <div class="igTrimBtns"><button type="button" id="igTrimCancel">Cancel</button><button type="button" class="pri" id="igTrimDone">Done</button></div>
  </div>
  <div class="igRevBusy" id="igRevBusy" hidden><div><i></i><span id="igRevBusyT">Processing…</span></div></div>`;
  document.body.appendChild(ov);REV.ov=ov;
  $q("#igRevBack",ov).onclick=()=>{if(REV.busy)return;const m=REV.mode;revClose();camOpen(m)};
  $q("#igRevFilters",ov).addEventListener("click",e=>{const b=e.target.closest("button[data-i]");if(!b)return;REV.filter=+b.dataset.i;CAM.filter=REV.filter;revFilterUI(true)});
  $q("#igRevAa",ov).onclick=()=>$q("#igRevCap",ov).focus();
  $q("#igRevFxBtn",ov).onclick=()=>{REV.fxOpen=!REV.fxOpen;revChrome(true)};
  $q("#igRevSpeedBtn",ov).onclick=()=>{
    REV.speed=SPEEDS[(SPEEDS.indexOf(REV.speed)+1)%SPEEDS.length];$q("#igRevSpeedT",ov).textContent=REV.speed+"x";
    const m=$q("#igRevMedia",ov);if(m)m.playbackRate=REV.speed;
  };
  $q("#igRevTrimBtn",ov).onclick=trimOpen;
  $q("#igTrimCancel",ov).onclick=()=>{if(REV.snap){REV.start=REV.snap.s;REV.end=REV.snap.e}trimClose()};
  $q("#igTrimDone",ov).onclick=trimClose;
  ov.querySelectorAll(".igTrimSel .h").forEach(h=>h.addEventListener("pointerdown",trimDragStart));
  $q("#igTrimTrack",ov).addEventListener("pointerdown",trimScrub);
  $q("#igRevSend",ov).onclick=revSend;$q("#igRevGo",ov).onclick=revSend;
  $q("#igRevCap",ov).addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();e.target.blur()}});
  /* swipe left / right on the picture to change filter, like Instagram */
  (function(){
    let g=null;const st=$q("#igRevStage",ov);
    st.addEventListener("touchstart",e=>{g=null;if(e.touches.length!==1||REV.busy)return;const t=e.touches[0];g={x:t.clientX,y:t.clientY,lx:t.clientX,ly:t.clientY}},{passive:true});
    st.addEventListener("touchmove",e=>{if(g&&e.touches[0]){g.lx=e.touches[0].clientX;g.ly=e.touches[0].clientY}},{passive:true});
    st.addEventListener("touchend",()=>{
      if(!g)return;const d=g;g=null;const dx=d.lx-d.x,dy=d.ly-d.y;
      if(Math.abs(dx)>60&&Math.abs(dx)>Math.abs(dy)*1.7){const n=FILTERS.length;REV.filter=(REV.filter+(dx<0?1:-1)+n)%n;CAM.filter=REV.filter;revFilterUI(true)}
    },{passive:true});
  })();
  return ov;
}
function revChrome(on){
  const ov=REV.ov;["igRevBottom","igRevSide","igRevCap"].forEach(i=>{$q("#"+i,ov).hidden=!on});
  $q("#igRevFilters",ov).hidden=!(on&&REV.fxOpen);$q("#igRevFxBtn",ov).classList.toggle("on",!!REV.fxOpen);
}
function revFilterUI(flash){
  const ov=REV.ov;ov.querySelectorAll("#igRevFilters button").forEach(b=>b.classList.toggle("on",+b.dataset.i===REV.filter));
  const m=$q("#igRevMedia",ov);if(m)m.style.setProperty("filter",fCss(FILTERS[REV.filter]));
  const on=$q("#igRevFilters button.on",ov);if(on&&on.scrollIntoView&&!$q("#igRevFilters",ov).hidden)try{on.scrollIntoView({block:"nearest",inline:"center"})}catch(_){}
  if(flash===true){const n=$q("#igRevFxName",ov);n.textContent=FILTERS[REV.filter].n;n.classList.add("show");clearTimeout(REV.fxT);REV.fxT=setTimeout(()=>n.classList.remove("show"),900)}
}
function revBusy(on,t){const ov=REV.ov;if(!ov)return;$q("#igRevBusy",ov).hidden=!on;if(t)$q("#igRevBusyT",ov).textContent=t}
function revClose(){
  const ov=REV.ov;if(!ov)return;
  clearInterval(REV.loop);REV.loop=0;REV.thumbsId++;
  const m=$q("#igRevMedia",ov);if(m&&m.pause)try{m.pause()}catch(_){}
  $q("#igRevStage",ov).innerHTML="";ov.hidden=true;document.body.classList.remove("igCamOpen");
  $q("#igTrimBar",ov).hidden=true;
  if(REV.url){try{URL.revokeObjectURL(REV.url)}catch(_){}REV.url=""}
}
/* webm files from MediaRecorder often report an infinite length - this finds the real one */
function revDuration(m,fallback){
  /* we already know how long a camera recording is, so don't seek to the end to measure it (that caused the pause) */
  if(fallback>0&&!(isFinite(m.duration)&&m.duration>0))return Promise.resolve(fallback);
  return new Promise(res=>{
    const ok=()=>isFinite(m.duration)&&m.duration>0;
    const go=()=>{
      if(ok())return res(m.duration);
      const fix=()=>{m.removeEventListener("timeupdate",fix);const d=ok()?m.duration:(fallback||0);try{m.currentTime=0}catch(_){}res(d)};
      m.addEventListener("timeupdate",fix);try{m.currentTime=1e101}catch(_){res(fallback||0)}
      setTimeout(()=>res(ok()?m.duration:(fallback||0)),2500);
    };
    if(m.readyState>=1)go();else m.addEventListener("loadedmetadata",go,{once:true});
  });
}
function reviewOpen(file,mode,secs){
  const ov=revBuild();
  if(REV.url){try{URL.revokeObjectURL(REV.url)}catch(_){}}
  clearInterval(REV.loop);REV.thumbsId++;
  REV.file=file;REV.mode=mode;REV.isVideo=/^video\//i.test(file.type||"")||/\.(mp4|mov|m4v|webm)$/i.test(file.name||"");
  REV.filter=CAM.filter;REV.speed=1;REV.start=0;REV.end=0;REV.dur=0;REV.busy=false;REV.thumbsUrl="";REV.snap=null;REV.url=URL.createObjectURL(file);
  $q("#igRevStage",ov).innerHTML=REV.isVideo
    ?`<video id="igRevMedia" src="${REV.url}" playsinline muted loop autoplay></video>`
    :`<img id="igRevMedia" src="${REV.url}" alt="">`;
  $q("#igRevFilters",ov).innerHTML=filterChips(REV.filter);
  $q("#igRevSendT",ov).textContent=mode==="story"?"Your story":"Share post";
  $q("#igRevCap",ov).value="";
  $q("#igRevTrimBtn",ov).hidden=true;$q("#igRevTrimBtn",ov).classList.remove("on");
  $q("#igRevSpeedBtn",ov).hidden=true;$q("#igRevSpeedT",ov).textContent="1x";
  $q("#igTrimBar",ov).hidden=true;REV.fxOpen=false;revChrome(true);
  try{$q("#igRevAv",ov).innerHTML=typeof avatarHTML==="function"?avatarHTML(currentUser,""):""}catch(_){}
  revBusy(false);ov.hidden=false;document.body.classList.add("igCamOpen");revFilterUI();
  if(REV.isVideo){
    const m=$q("#igRevMedia",ov);
    m.addEventListener("play",()=>{m.playbackRate=REV.speed});
    m.muted=true;m.play().catch(()=>{});m.addEventListener("loadeddata",()=>{if(m.paused&&!REV.drag)m.play().catch(()=>{})},{once:true});
    revDuration(m,secs).then(d=>{
      if(!d||REV.ov.hidden)return;
      REV.dur=d;REV.start=0;REV.end=d;
      $q("#igRevTrimBtn",ov).hidden=false;$q("#igRevSpeedBtn",ov).hidden=false;
      m.play().catch(()=>{});
    });
    /* keep playing only inside the trimmed part */
    REV.loop=setInterval(()=>{
      const m2=$q("#igRevMedia",ov);if(!m2||ov.hidden||!REV.end||REV.drag)return;
      if(m2.currentTime>=REV.end-.05||m2.currentTime<REV.start-.3){try{m2.currentTime=REV.start}catch(_){}if(m2.paused)m2.play().catch(()=>{})}
    },60);
  }
}
/* ----- Trim: tap Trim, drag the two ends over the strip of frames, Done ----- */
function trimUI(){
  const ov=REV.ov,d=REV.dur||1,sel=$q("#igTrimSel",ov);
  sel.style.left=(REV.start/d*100)+"%";sel.style.width=((REV.end-REV.start)/d*100)+"%";
  $q("#igTrimInfo",ov).textContent=(REV.end-REV.start).toFixed(1)+"s";
}
function trimOpen(){
  const ov=REV.ov;if(!REV.dur)return;
  REV.snap={s:REV.start,e:REV.end};
  revChrome(false);$q("#igTrimBar",ov).hidden=false;
  trimUI();if(REV.thumbsUrl!==REV.url){REV.thumbsUrl=REV.url;revThumbs()}
  if(!REV.headRaf)REV.headRaf=requestAnimationFrame(trimHeadLoop);
}
/* the white line that shows where the video is right now */
function trimHeadLoop(){
  const ov=REV.ov;if(!ov||ov.hidden||$q("#igTrimBar",ov).hidden){REV.headRaf=0;return}
  const m=$q("#igRevMedia",ov),h=$q("#igTrimHead",ov);
  if(m&&REV.dur)h.style.left=(Math.max(0,Math.min(REV.dur,m.currentTime))/REV.dur*100)+"%";
  REV.headRaf=requestAnimationFrame(trimHeadLoop);
}
/* drag on the strip to scrub through the video */
function trimScrub(e){
  if(e.target.closest&&e.target.closest(".h"))return;
  e.preventDefault();
  const tr=e.currentTarget,m=$q("#igRevMedia",REV.ov);if(!m)return;
  const rect=tr.getBoundingClientRect();try{tr.setPointerCapture(e.pointerId)}catch(_){}
  REV.drag=true;m.pause();
  const go=ev=>{const t=Math.max(REV.start,Math.min(REV.end-.05,(ev.clientX-rect.left)/rect.width*REV.dur));try{m.currentTime=t}catch(_){}};
  go(e);
  const mv=ev=>go(ev),up=()=>{tr.removeEventListener("pointermove",mv);tr.removeEventListener("pointerup",up);tr.removeEventListener("pointercancel",up);REV.drag=false;m.play().catch(()=>{})};
  tr.addEventListener("pointermove",mv);tr.addEventListener("pointerup",up);tr.addEventListener("pointercancel",up);
}
function trimClose(){
  const ov=REV.ov;$q("#igTrimBar",ov).hidden=true;revChrome(true);
  const trimmed=REV.start>.05||REV.end<REV.dur-.05;$q("#igRevTrimBtn",ov).classList.toggle("on",trimmed);
  const m=$q("#igRevMedia",ov);if(m){try{m.currentTime=REV.start}catch(_){}m.play().catch(()=>{})}
}
function trimDragStart(e){
  e.preventDefault();e.stopPropagation();
  const h=e.currentTarget,left=h.classList.contains("l"),ov=REV.ov,m=$q("#igRevMedia",ov);
  const w=$q("#igTrimTrack",ov).getBoundingClientRect().width||1,x0=e.clientX,s0=REV.start,e0=REV.end,MIN=Math.min(1,REV.dur/2);
  try{h.setPointerCapture(e.pointerId)}catch(_){}
  REV.drag=true;if(m)m.pause();
  const mv=ev=>{
    const dt=(ev.clientX-x0)/w*REV.dur;
    if(left)REV.start=Math.max(0,Math.min(e0-MIN,s0+dt));else REV.end=Math.min(REV.dur,Math.max(s0+MIN,e0+dt));
    trimUI();if(m)try{m.currentTime=left?REV.start:Math.max(REV.start,REV.end-.05)}catch(_){}
  };
  const up=()=>{
    h.removeEventListener("pointermove",mv);h.removeEventListener("pointerup",up);h.removeEventListener("pointercancel",up);
    REV.drag=false;if(m){try{m.currentTime=REV.start}catch(_){}m.play().catch(()=>{})}
  };
  h.addEventListener("pointermove",mv);h.addEventListener("pointerup",up);h.addEventListener("pointercancel",up);
}
async function revThumbs(){
  const id=++REV.thumbsId,strip=$q("#igTrimStrip",REV.ov),N=8;
  strip.innerHTML="";for(let i=0;i<N;i++)strip.appendChild(document.createElement("i"));
  const v=document.createElement("video");v.muted=true;v.playsInline=true;v.setAttribute("playsinline","");v.preload="auto";v.src=REV.url;
  try{await new Promise((res,rej)=>{v.onloadeddata=res;v.onerror=rej;setTimeout(rej,8000)})}catch(_){return}
  const cells=[...strip.children],cv=document.createElement("canvas"),w=cv.width=72,h=cv.height=128,x=cv.getContext("2d");
  for(let i=0;i<N;i++){
    if(id!==REV.thumbsId)break;
    try{
      v.currentTime=Math.max(0,Math.min(REV.dur-.05,(i+.5)/N*REV.dur));
      await new Promise(r=>{v.onseeked=r;setTimeout(r,1200)});
      const k=Math.max(w/v.videoWidth,h/v.videoHeight);
      x.drawImage(v,(w-v.videoWidth*k)/2,(h-v.videoHeight*k)/2,v.videoWidth*k,v.videoHeight*k);
      cells[i].style.backgroundImage=`url(${cv.toDataURL("image/jpeg",.6)})`;
    }catch(_){}
  }
  try{v.removeAttribute("src");v.load()}catch(_){}
}
async function revExportPhoto(){
  const f=FILTERS[REV.filter];
  const img=await new Promise((res,rej)=>{const i=new Image();i.onload=()=>res(i);i.onerror=rej;i.src=REV.url});
  const k=Math.min(1,2048/Math.max(img.naturalWidth,img.naturalHeight)),c=document.createElement("canvas");
  c.width=Math.round(img.naturalWidth*k);c.height=Math.round(img.naturalHeight*k);const x=c.getContext("2d");
  if(CTX_FILTER){x.filter=fCss(f);x.drawImage(img,0,0,c.width,c.height)}
  else{x.drawImage(img,0,0,c.width,c.height);const id=x.getImageData(0,0,c.width,c.height);pixelFilter(id.data,f);x.putImageData(id,0,0)}
  const blob=await new Promise(r=>c.toBlob(r,"image/jpeg",.92));if(!blob)throw new Error("photo export failed");
  return new File([blob],"photo-"+Date.now()+".jpg",{type:"image/jpeg"});
}
async function revExportVideo(){
  const f=FILTERS[REV.filter],useF=REV.filter>0&&CTX_FILTER,usePix=REV.filter>0&&!CTX_FILTER;
  const v=document.createElement("video");v.playsInline=true;v.setAttribute("playsinline","");v.preload="auto";v.src=REV.url;
  await new Promise((res,rej)=>{v.onloadeddata=res;v.onerror=()=>rej(new Error("load"));setTimeout(()=>rej(new Error("load timeout")),15000)});
  const dur=REV.dur||v.duration||0,start=REV.start,end=REV.end||dur;
  const k=Math.min(1,(usePix?720:1280)/Math.max(v.videoWidth,v.videoHeight)),W=Math.max(2,Math.round(v.videoWidth*k/2)*2),H=Math.max(2,Math.round(v.videoHeight*k/2)*2);
  const cv=document.createElement("canvas");cv.width=W;cv.height=H;const cx=cv.getContext("2d");
  const out=cv.captureStream(30);let ac=null;
  if(REV.speed===1){
    try{
      ac=new (window.AudioContext||window.webkitAudioContext)();const src=ac.createMediaElementSource(v),dest=ac.createMediaStreamDestination();
      src.connect(dest);dest.stream.getAudioTracks().forEach(t=>out.addTrack(t));if(ac.state==="suspended")await ac.resume();
    }catch(_){ac=null}
  }else v.muted=true;
  const mime=camMime();if(mime===null)throw new Error("no recorder");
  const rec=new MediaRecorder(out,mime?{mimeType:mime}:undefined),chunks=[];
  rec.ondataavailable=e=>{if(e.data&&e.data.size)chunks.push(e.data)};
  const done=new Promise(res=>{rec.onstop=res});
  v.currentTime=start;await new Promise(r=>{v.onseeked=r;setTimeout(r,1500)});
  v.playbackRate=REV.speed;rec.start(250);await v.play();
  const t0=Date.now(),maxMs=((end-start)/REV.speed)*1000+10000;
  await new Promise(resolve=>{
    const step=()=>{
      if(CTX_FILTER)cx.filter=useF?fCss(f):"none";cx.drawImage(v,0,0,W,H);if(usePix){const id=cx.getImageData(0,0,W,H);pixelFilter(id.data,f);cx.putImageData(id,0,0)}
      const p=(v.currentTime-start)/Math.max(.1,end-start);revBusy(true,"Processing "+Math.min(99,Math.max(0,Math.round(p*100)))+"%");
      if(v.ended||v.currentTime>=end-.03||Date.now()-t0>maxMs){resolve();return}
      requestAnimationFrame(step);
    };step();
  });
  v.pause();rec.stop();await done;if(ac)try{ac.close()}catch(_){}
  const type=(rec.mimeType||mime||"video/mp4").split(";")[0],blob=new Blob(chunks,{type});
  if(blob.size<1000)throw new Error("empty export");
  return new File([blob],"edit-"+Date.now()+"."+(/mp4/.test(type)?"mp4":"webm"),{type});
}
/* ----- One tap share: hands the finished file to the app's own composer and presses its share button for you ----- */
function igVisible(el){return !!(el&&el.getClientRects().length)&&!el.closest("#igRev,#igCam")}
function igShareBtn(mode){
  const inBox=b=>b.closest('.modal,.modalBack,.sheet,dialog,[role="dialog"],[class*="omposer"],[class*="odal"]');
  const re=mode==="story"?/share\s*to\s*(your\s*)?story|add\s*to\s*(your\s*)?story/i:/^\s*(share|post|publish)\b/i;
  const all=[...document.querySelectorAll("button")].filter(b=>igVisible(b)&&re.test((b.textContent||"").trim()));
  return all.filter(inBox).pop()||(mode==="story"?all.pop():null)||null;
}
function igSetCaption(text){
  if(!text)return;
  const box=[...document.querySelectorAll("textarea,input[type=text]")].filter(igVisible)[0];if(!box)return;
  const proto=box.tagName==="TEXTAREA"?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;
  const set=Object.getOwnPropertyDescriptor(proto,"value").set;set.call(box,text);
  box.dispatchEvent(new Event("input",{bubbles:true}));box.dispatchEvent(new Event("change",{bubbles:true}));
}
async function igAutoShare(file,mode,caption){
  camSend(file,mode);
  let btn=null;const t0=Date.now();
  while(Date.now()-t0<30000){
    btn=igShareBtn(mode);
    if(btn&&!btn.disabled&&btn.getAttribute("aria-disabled")!=="true")break;
    btn=null;await sleep(150);
  }
  if(!btn)return false;
  igSetCaption(caption);await sleep(350);
  btn=igShareBtn(mode)||btn;btn.click();
  const t1=Date.now();
  while(Date.now()-t1<60000){await sleep(250);const b=igShareBtn(mode);if(!b)return true}
  return false;
}
async function revSend(){
  if(REV.busy)return;REV.busy=true;
  const cap=($q("#igRevCap",REV.ov).value||"").trim(),mode=REV.mode;
  let out=REV.file;
  try{
    if(!REV.isVideo){
      if(REV.filter>0){revBusy(true,"Applying filter…");out=await revExportPhoto()}
    }else{
      const trimmed=REV.dur&&(REV.start>.05||REV.end<REV.dur-.05);
      if(REV.filter>0||trimmed||REV.speed!==1){revBusy(true,"Processing 0%");out=await revExportVideo()}
    }
  }catch(e){console.warn("Edit failed, using original",e);out=REV.file;if(typeof toast==="function")toast("Couldn’t apply edits — using the original")}
  revBusy(true,mode==="story"?"Adding to your story…":"Posting…");
  let ok=false;
  try{ok=await igAutoShare(out,mode,cap)}catch(e){console.warn("Auto share failed",e)}
  revBusy(false);REV.busy=false;revClose();
  if(ok){if(typeof toast==="function")toast(mode==="story"?"Added to your story":"Posted")}
  else if(typeof toast==="function")toast("Tap share to finish");
}

/* ---------- 3. Activity: bubble over the heart + grouped rows (likes, follows, comments) ---------- */
const DEL=(()=>{try{return new Set(JSON.parse(localStorage.getItem("igDeletedPosts")||"[]"))}catch(_){return new Set()}})();
function delSave(){try{localStorage.setItem("igDeletedPosts",JSON.stringify([...DEL].slice(-500)))}catch(_){}}
const igAlive=n=>!(n&&n.postId&&DEL.has(String(n.postId)));
/* when a post is deleted, forget its likes/comments in Activity */
function igWrapDelete(){
  ["deletePost","removePost","confirmDeletePost","deleteMyPost","deletePostConfirmed"].forEach(name=>{
    const f=window[name];if(typeof f!=="function"||f.__ig)return;
    const w=async function(...a){
      const id=a[0]!=null&&typeof a[0]!=="object"?String(a[0]):(a[0]&&a[0].id?String(a[0].id):"");
      const had=!!id&&typeof postIndex!=="undefined"&&postIndex.has&&postIndex.has(id);
      const r=await f.apply(this,a);
      if(id)setTimeout(()=>{try{if(had&&!postIndex.has(id)){DEL.add(id);delSave();notificationVersion=null;loadNotifications()}}catch(_){}},900);
      return r;
    };
    w.__ig=1;window[name]=w;
  });
}
igWrapDelete();setTimeout(igWrapDelete,1500);

const BUB={el:null,items:[],seen:new Set(),prev:{like:0,follow:0,comment:0},view:"",uid:"",drawn:false};
const BUB_SVG={
  like:'<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 2.7 4.5 6.4 4.5c2.1 0 3.8 1.2 5.6 3.3 1.8-2.1 3.5-3.3 5.6-3.3 3.7 0 5.5 3.9 4 7.3C19.5 16.4 12 21 12 21z"/></svg>',
  follow:'<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="7.5" r="4.2"/><path d="M3.5 21c0-4.7 3.8-8 8.5-8s8.5 3.3 8.5 8z"/></svg>',
  comment:'<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.5C6.2 2.5 1.8 6.4 1.8 11.3c0 2.6 1.3 4.9 3.3 6.5L4 21.8l4.3-2.2c1.1.3 2.4.5 3.7.5 5.8 0 10.2-3.9 10.2-8.8S17.8 2.5 12 2.5z"/></svg>'
};
const bubType=t=>t==="like"?"like":t==="comment"?"comment":(t==="follow"||t==="follow_request"||t==="follow_accepted")?"follow":null;
const igUid=()=>{try{return String(currentUser&&(currentUser.username||currentUser.name||currentUser.id||currentUser.email)||"").toLowerCase()}catch(_){return ""}};
function seenSave(){try{localStorage.setItem("igBubSeen:"+BUB.uid,JSON.stringify([...BUB.seen].slice(-600)))}catch(_){}}
/* each account remembers what it has already seen, so a lit heart only happens once per new activity (even after log out / switch account) */
function bubUser(){
  const u=igUid();if(u===BUB.uid)return;
  BUB.uid=u;BUB.items=[];BUB.prev={like:0,follow:0,comment:0};BUB.drawn=false;
  try{BUB.seen=new Set(JSON.parse(localStorage.getItem("igBubSeen:"+u)||"[]"))}catch(_){BUB.seen=new Set()}
  bubHide();
}
function bubMarkSeen(){bubUser();BUB.items.forEach(n=>BUB.seen.add(n.id));seenSave();bubHide()}
function bubTarget(){
  const c=[...document.querySelectorAll('[data-view="notifications"]')].map(b=>({b,r:(b.querySelector(".navIcon,svg")||b).getBoundingClientRect()})).filter(x=>x.r.width>0&&x.r.height>0);
  return c.length?c[c.length-1].r:null;
}
function bubCounts(){
  const c={like:0,follow:0,comment:0};
  for(const n of BUB.items){if(n.read||BUB.seen.has(n.id)||!igAlive(n))continue;const t=bubType(n.type);if(t)c[t]++}
  return c;
}
const bubLit=on=>document.querySelectorAll('[data-view="notifications"]').forEach(b=>b.classList.toggle("igLit",on));
function bubHide(){bubLit(false);const el=BUB.el;BUB.el=null;BUB.prev={like:0,follow:0,comment:0};BUB.drawn=false;if(el){el.classList.add("out");setTimeout(()=>el.remove(),240)}}
/* heart lights up + bubble (heart / person / comment with counts) until you open Activity */
function bubDraw(){
  bubUser();
  const c=bubCounts();
  if(!(c.like+c.follow+c.comment)||document.hidden||typeof currentView==="undefined"||currentView==="notifications"||!BUB.uid){bubHide();return}
  const r=bubTarget();if(!r){bubHide();return}
  bubLit(true);
  if(!BUB.el){const el=document.createElement("div");el.className="igBubble";el.setAttribute("role","status");
    el.onclick=()=>{bubMarkSeen();show("notifications")};document.body.appendChild(el);BUB.el=el}
  const el=BUB.el,prev=BUB.prev;
  el.innerHTML=["like","follow","comment"].filter(t=>c[t]>0).map(t=>`<span class="igBubItem ${BUB.drawn&&c[t]>prev[t]?"pop":""}">${BUB_SVG[t]}<b>${c[t]>99?"99+":c[t]}</b></span>`).join("");
  BUB.prev=c;BUB.drawn=true;
  const w=el.offsetWidth,cx=r.left+r.width/2,left=Math.min(Math.max(cx,w/2+8),innerWidth-w/2-8);
  el.style.left=left+"px";el.style.bottom=(innerHeight-r.top+12)+"px";el.style.setProperty("--tx",(cx-left+w/2)+"px");
}
function bubSync(items){
  bubUser();BUB.items=items||[];
  if(typeof currentView!=="undefined"&&currentView==="notifications"){bubMarkSeen();return}
  bubDraw();
}
setInterval(()=>{
  bubUser();
  const v=typeof currentView==="undefined"?"":currentView;
  if(v!==BUB.view){BUB.view=v;if(v==="notifications")bubMarkSeen();else bubDraw()}
},400);
document.addEventListener("click",e=>{if(e.target.closest&&e.target.closest('[data-view="notifications"]'))bubMarkSeen()},true);
addEventListener("resize",()=>{if(BUB.el)bubDraw()});
document.addEventListener("visibilitychange",()=>{if(!document.hidden)bubDraw()});
const CROWDED=20;   /* the newest 20 always get their own row; older likes and follows group up */
function igGroup(rest){
  const out=[],map=new Map();
  rest.forEach((n,i)=>{
    const kind=n.type==="like"&&n.postId?"like":n.type==="follow"?"follow":"single";
    if(i<CROWDED||kind==="single"){out.push({kind:"single",key:"n"+n.id,items:[n]});return}
    const key=kind+"|"+(kind==="like"?n.postId:"")+"|"+notifBucket(n.createdAt);
    let g=map.get(key);if(!g){g={kind,key,items:[]};map.set(key,g);out.push(g)}
    if(!g.items.some(x=>String(x.from).toLowerCase()===String(n.from).toLowerCase()))g.items.push(n);
  });
  return out;
}
/* ---------- Activity (clean list): tabs, one row style, unread dot, post thumbnail on the right ---------- */
const ACT={items:[],tab:"all"};
const acName=u=>u&&u.__bot?`<b class="acName">${esc(u.name)}</b>`:`<b class="acName">${nameHTML(u)}${verifiedBadge(u)}</b>`;
const acAvatar=n=>n.bot?`<img class="notifAvatar" src="${vbAvatar(n.from)}" alt="">`:avatarHTML(n.fromUser||n.from,"notifAvatar");
function igWho(items){
  const t=x=>acName(x.bot?{__bot:1,name:x.from}:(x.fromUser||x.from));
  if(items.length===1)return t(items[0]);
  if(items.length===2)return `${t(items[0])} and ${t(items[1])}`;
  const o=items.length-2;return `${t(items[0])}, ${t(items[1])} and ${o} other${o>1?"s":""}`;
}
function acThumb(f){
  if(!f.postId)return "";const p=postIndex.get(String(f.postId));if(!p)return `<span class="acThumb"></span>`;
  const u=window.creatorHubApiUrl(p.thumbnailUrl||p.thumbnail||p.previewUrl||p.mediaUrl||"");
  return `<span class="acThumb">${u?`<img src="${esc(u)}" loading="lazy" alt="">`:""}</span>`;
}
function igRow(g){
  const f=g.items[0],read=g.items.every(n=>n.read);
  const text=g.items.length>1?(g.kind==="like"?"liked your post.":"started following you."):f.bot?(f.type==="like"?"liked your post.":f.type==="follow"?"started following you.":`commented: ${esc(f.text)}`):notifText(f);
  const go=f.postId?`openPostDetail('${esc(f.postId)}')`:`viewUser('${esc(f.from)}')`;
  const av=g.items.length>1
    ?`<span class="acAv two">${acAvatar(g.items[1])}${acAvatar(f)}</span>`
    :`<span class="acAv">${acAvatar(f)}</span>`;
  const right=f.postId?acThumb(f):f.bot?`<span class="acBtn">Follow back</span>`:`<span class="acBtn">View</span>`;
  return `<button data-k="${esc(g.key)}" class="acRow ${read?"":"unread"}" onclick="${go}">${av}<span class="acText">${igWho(g.items)} <span class="acWhat">${text}</span> <time>${timeAgo(f.createdAt)}</time></span>${right}</button>`;
}
const AC_TABS=[["all","All"],["like","Likes"],["comment","Comments"],["follow","Follows"]];
function acTabsHTML(){return `<div class="acTabs" role="tablist">${AC_TABS.map(([k,l])=>`<button type="button" role="tab" data-ac="${k}" class="${ACT.tab===k?"on":""}" aria-selected="${ACT.tab===k}">${l}</button>`).join("")}</div>`}
/* redraw in place: rows already on screen (and their pictures) are kept, so nothing blinks */
function acPaint(list,html){
  const t=document.createElement("template");t.innerHTML=html;
  const next=t.content.firstElementChild,cur=list.querySelector(":scope>.acList");
  if(!cur||!next){list.innerHTML=html;return}
  const keyOf=e=>e.dataset.k||(e.classList.contains("acTabs")?"tabs":e.className+"|"+e.textContent);
  const old=new Map([...cur.children].map(e=>[keyOf(e),e]));
  [...next.children].forEach((n,i)=>{
    const k=keyOf(n);let e=old.get(k);
    if(e){old.delete(k);acUpdate(e,n)}else e=n;
    if(cur.children[i]!==e)cur.insertBefore(e,cur.children[i]||null);
  });
  old.forEach(e=>e.remove());
}
function acUpdate(e,n){
  if(e.classList.contains("acTabs")){if(e.innerHTML!==n.innerHTML)e.innerHTML=n.innerHTML;return}
  if(!e.dataset.k)return;
  if(e.className!==n.className)e.className=n.className;
  if(e.getAttribute("onclick")!==n.getAttribute("onclick"))e.setAttribute("onclick",n.getAttribute("onclick"));
  const a=e.querySelector(".acText"),b=n.querySelector(".acText");if(a&&b&&a.innerHTML!==b.innerHTML)a.innerHTML=b.innerHTML;
  const who=x=>[...x.querySelectorAll(".acAv img")].map(i=>i.dataset.avatarName||i.getAttribute("src")).join();
  const av=e.querySelector(".acAv"),av2=n.querySelector(".acAv");if(av&&av2&&av2.querySelector("img")&&who(e)!==who(n))av.replaceWith(av2);
  const th=e.querySelector(".acThumb"),th2=n.querySelector(".acThumb");if(th&&th2&&!th.querySelector("img")&&th2.querySelector("img"))th.replaceWith(th2);
}
function igRender(items){
  ACT.items=items;
  const want=n=>ACT.tab==="all"||(ACT.tab==="follow"?/follow/.test(n.type):n.type===ACT.tab);
  const shown=items.filter(want);
  const reqs=shown.filter(n=>n.type==="follow_request"),rest=shown.filter(n=>n.type!=="follow_request");
  let last="";
  const reqHTML=reqs.length?`<div class="acHead">Follow requests</div>`+reqs.map(n=>`<div class="acRow req ${n.read?"":"unread"}"><button class="acRowMain" onclick="viewUser('${esc(n.from)}')"><span class="acAv">${avatarHTML(n.fromUser||n.from,"notifAvatar")}</span><span class="acText">${acName(n.fromUser||n.from)} <span class="acWhat">wants to follow you.</span> <time>${timeAgo(n.createdAt)}</time></span></button><span class="acReqBtns"><button class="acBtn pri" onclick="handleRequest('${esc(n.from)}','acceptRequest')">Confirm</button><button class="acBtn" onclick="handleRequest('${esc(n.from)}','denyRequest')">Delete</button></span></div>`).join(""):"";
  const body=igGroup(rest).map(g=>{const b=notifBucket(g.items[0].createdAt),head=b!==last?`<div class="acHead">${b.charAt(0).toUpperCase()+b.slice(1).toLowerCase()}</div>`:"";last=b;return head+igRow(g)}).join("");
  const empty=`<div class="acEmpty"><div class="acEmptyIc">${icon("heart")}</div><h3>${ACT.tab==="all"?"No activity yet":"Nothing here yet"}</h3><p>Likes, comments and new followers on your account show up here.</p></div>`;
  return `<div class="acList">${acTabsHTML()}${(reqHTML+body)||empty}</div>`;
}
document.addEventListener("click",e=>{const b=e.target.closest&&e.target.closest(".acTabs button[data-ac]");if(!b)return;
  ACT.tab=b.dataset.ac;const list=document.getElementById("notificationList");if(list){acPaint(list,igRender(ACT.items));list.dataset.renderKey=""}});
window.loadNotifications=async function(poll=false){
  const list=$("notificationList");
  if(!currentUser){list.innerHTML='<div class="empty"><h3>Log in to see notifications</h3></div>';return}
  try{
    const d=await api("notifications",poll&&notificationVersion!==null?{since:notificationVersion}:{});
    notificationFails=0;setBadges(d.unread,d.dmUnread);handleDmBanners(d.dmLatest);
    if(d.unchanged){if(VB.dirty)vbPaint();return}
    notificationVersion=d.v??null;
    VB.real=(d.notifications||[]).filter(n=>["follow","follow_request","follow_accepted","comment","like"].includes(n.type)).filter(igAlive);
    const items=vbMerge(VB.real);
    const incoming=items.filter(n=>!notificationSeenIds.has(n.id));
    const key=items.map(n=>`${n.id}:${n.read?1:0}`).join("|");
    if(poll&&list.dataset.renderKey===key){items.forEach(n=>notificationSeenIds.add(n.id));notificationPrimed=true;bubSync(items);return}
    list.dataset.renderKey=key;
    bubSync(items);
    items.forEach(n=>notificationSeenIds.add(n.id));notificationPrimed=true;
    acPaint(list,igRender(items));
  }catch(e){notificationFails=Math.min(notificationFails+1,3)}
};
/* tap your own profile picture -> opens your story (uses the same ring as the story row on the feed) */
(function(){
  let busy=false;
  function ownRing(){
    const own=[...document.querySelectorAll(".storyCircle")].find(c=>c.querySelector(".storyAdd"));if(!own)return null;
    const ring=own.querySelector(".storyRing");
    if(!ring||ring.classList.contains("none")||ring.classList.contains("liveRingBtn"))return null;
    return ring;
  }
  document.addEventListener("click",e=>{
    if(busy)return;const t=e.target;
    if(!t||!t.closest||t.closest(".storyCircle,.storyStrip,.stories,#storyViewer,#igRev,#igCam"))return;
    if(typeof currentView==="undefined"||!/profile/i.test(String(currentView)))return;
    const av=t.closest('[class*="avatar" i],[class*="pfp" i],[id*="vatar" i]');if(!av)return;
    const holder=av.closest('[class*="profile" i],[id*="rofile" i]');if(!holder)return;
    const txt=(holder.textContent||"").toLowerCase(),me=igUid();
    if(!(/edit profile/.test(txt)||(me&&txt.includes(me))))return;
    const ring=ownRing();if(!ring)return;
    e.preventDefault();e.stopPropagation();busy=true;try{ring.click()}finally{busy=false}
  },true);
})();

/* ---------- Go viral: bot fans that like, comment and follow like you're famous (switch in Settings) ---------- */
const VB={real:[],dirty:false,t:0};
const FIRST=["jay","mia","kai","zoe","leo","ava","nico","luna","eli","nova","max","ivy","theo","aria","milo","jade","ezra","skye","rio","nina","omar","lila","finn","maya","dante","cleo","axel","rosa","jace","noor","kian","elle","remy","tia","zane","ines","beau","sana","cruz","yara","drew","amara","sol","kira","otis","lexi","reid","dina","marco","isla"];
const LAST=["rivera","kim","brooks","silva","nguyen","carter","patel","diaz","moore","lopez","reyes","khan","bennett","price","ortiz","hayes","cole","ward","flores","james","ali","grant","perez","lane","stone"];
const WORDS=["vibes","daily","official","world","szn","fits","clips","x","hq","era","mode","wave","nation","club","tv","jpg"];
const EMO=["🌴","🎧","🏀","🌙","🔥","🌸","⚡","🎮","🍓","🌊","🦋","💎","🎨","📸","🛹","🌵","🪐","🍒","🧃","🎸"];
const CMT=["😍❤️‍🔥","🔥🔥","🔥🔥tuff","🔥🔥🔥","🔥🥇","💫 🔥🔥"];
const rng=seed=>()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
const pick=(r,a)=>a[Math.floor(r()*a.length)];
const vbName=r=>pick(r,(vbState()||{}).bots||[]);   /* only real bot accounts */
const vbAvatar=name=>window.creatorHubApiUrl(`/.netlify/functions/posts?avatar=${encodeURIComponent(name)}&v=2`);
try{for(const [k,v] of avatarDir)if(/loremflickr|picsum/.test(v))avatarDir.delete(k)}catch(_){}   /* forget old outside-site links */
const vbKey=()=>"bsViral:"+igUid();
let vbRaw=null,vbObj=null;   /* only re-read the saved data when it changed: avatars ask for it a lot */
function vbState(){try{const raw=localStorage.getItem(vbKey());if(raw!==vbRaw){vbRaw=raw;vbObj=JSON.parse(raw||"null")}return vbObj}catch(_){return null}}
function vbSave(st){try{localStorage.setItem(vbKey(),JSON.stringify(st))}catch(_){}}
const vbOn=()=>{const st=vbState();return !!(st&&st.on)};
/* famous-account growth: fast at first, then keeps climbing */
const vbFollowers=min=>Math.floor(42*Math.pow(Math.max(0,min),.86));
function vbMyPosts(){try{if(typeof postIndex==="undefined")return[];const me=igUid();
  return [...postIndex.values()].filter(p=>{const a=p&&(p.username||p.author||p.user||p.owner||p.userId||(p.authorUser&&p.authorUser.username));return a&&String(typeof a==="object"?(a.username||a.id):a).toLowerCase()===me}).map(p=>String(p.id||p._id||p.postId)).filter(Boolean)}catch(_){return[]}}
function vbT0(st,pid){st.tally=st.tally||{};const t=st.tally[pid]||(st.tally[pid]={l:0,n:0,c:[]});t.lk=t.lk||[];t.cm=t.cm||[];return t}
/* older saves may hold repeats: keep one of each, once */
function vbDedupe(st){
  if(st.dedup===2)return;
  const seen=new Set();st.foll=[];
  st.ev=(st.ev||[]).filter(e=>{const k=e.type+"|"+e.from+"|"+(e.postId||"");if(seen.has(k))return false;seen.add(k);if(e.type==="follow")st.foll.push(e.from);return true});
  Object.values(st.tally||{}).forEach(t=>{t.lk=[];t.cm=[];const u=new Set();t.c=t.c.filter(c=>{if(u.has(c.username))return false;u.add(c.username);return true})});
  st.ev.forEach(e=>{if(!e.postId)return;const t=vbT0(st,e.postId);if(e.type==="like"&&!t.lk.includes(e.from))t.lk.push(e.from);if(e.type==="comment"&&!t.cm.includes(e.from))t.cm.push(e.from)});
  Object.values(st.tally||{}).forEach(t=>{t.l=Math.max(t.lk.length,Math.min(t.l,t.lk.length));t.n=t.c.length});
  st.dedup=2;
}
function vbTick(){
  const st=vbState();if(!st||!st.on||!igUid()||!(st.bots||[]).length)return;
  vbLoadMine(st);vbDedupe(st);
  const now=Date.now(),r=rng(now&0x7fffffff),mins=(now-st.start)/60000,lastMins=(st.last-st.start)/60000;
  const newF=Math.max(0,vbFollowers(mins)-vbFollowers(lastMins));st.fol=vbFollowers(mins);
  const posts=st.posts=[...new Set([...(st.posts||[]),...vbMyPosts()])].filter(id=>!DEL.has(id)),ev=[],album=st.album||{};
  const span=Math.max(1,now-st.last),gap=span>120000;   /* coming back after a while: spread a burst over the time you were away */
  const free=used=>st.bots.filter(b=>!used.has(b));
  const emit=(type,from,extra)=>ev.push({id:"bot-"+now+"-"+Math.floor(r()*1e9),bot:true,type,from,createdAt:new Date(now-Math.floor(r()*span)).toISOString(),read:false,...extra});
  const fset=new Set(st.foll=st.foll||[]);
  const nF=Math.min(newF,gap?14:3);
  for(let i=0;i<nF;i++){const f=free(fset);if(!f.length)break;const b=pick(r,f);fset.add(b);st.foll.push(b);emit("follow",b)}   /* each fan follows once; the number keeps growing after that */
  if(posts.length){
    const nL=Math.min(gap?18:3,Math.round(newF*1.6*r()));
    for(let i=0;i<nL;i++){const pid=pick(r,posts),t=vbT0(st,pid),f=free(new Set(t.lk));
      if(!f.length){if(r()<.5)t.l++;continue}   /* everyone already liked it: the count climbs quietly, no repeat names */
      const b=pick(r,f);t.lk.push(b);emit("like",b,{postId:pid})}
    const nC=Math.min(gap?6:1,r()<.35||gap?Math.ceil(nL/5):0);
    for(let i=0;i<nC;i++){const pid=pick(r,posts),t=vbT0(st,pid),f=free(new Set(t.cm));if(!f.length)continue;
      const b=pick(r,f);t.cm.push(b);emit("comment",b,{postId:pid,text:r()<.16&&album[b]?album[b]:pick(r,CMT)})}
  }
  const fol=st.fol||0,hf=id=>[...String(id)].reduce((h,c)=>(h*31+c.charCodeAt(0))>>>0,0)/4294967296;
  for(const pid of posts){const t=vbT0(st,pid),w=.6+.4*hf(pid);
    const wantL=Math.round(Math.min(6000,fol*.75*w));if(t.l<wantL)t.l=wantL;   /* up to about 6k likes */
    const wantN=Math.round(Math.min(620,fol*.078*w));
    if(t.n<wantN){const add=Math.min(wantN-t.n,25);   /* 500+ comments, a few at a time; the same fan can comment again */
      for(let i=0;i<add;i++){const b=pick(r,st.bots),useAlbum=album[b]&&!t.cm.includes(b)&&r()<.1;if(useAlbum)t.cm.push(b);
        t.c.push({id:"bot-"+now+"-"+Math.floor(r()*1e9),username:b,text:useAlbum?album[b]:pick(r,CMT),createdAt:new Date(now-Math.floor(r()*span)).toISOString()});t.n++}
      t.c=t.c.sort((x,y)=>x.createdAt.localeCompare(y.createdAt)).slice(-150)}}
  vbAddTally(st,ev);st.last=now;st.ev=[...ev,...(st.ev||[])].sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).slice(0,1000);vbSave(st);
  if(ev.length){VB.dirty=true;vbPaint()}
  vbCount();
}
function vbMerge(real){const st=vbState();if(!st||!(st.ev||[]).length)return real;
  const seen=new Set();
  return [...real,...(st.ev||[]).filter(igAlive).filter(e=>{const k=e.type+"|"+e.from+"|"+(e.postId||"");if(seen.has(k))return false;seen.add(k);return true})].sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt))}
function vbPaint(){VB.dirty=false;const items=vbMerge(VB.real);
  const list=document.getElementById("notificationList");
  if(list&&typeof currentView!=="undefined"&&currentView==="notifications"){acPaint(list,igRender(items));list.dataset.renderKey=""}
  bubSync(items)}
/* your follower count on your own profile = real followers + fans */
const fmtN=n=>n>=1e6?(n/1e6).toFixed(n<1e7?1:0).replace(/\.0$/,"")+"M":n>=1e4?(n/1e3).toFixed(n<1e5?1:0).replace(/\.0$/,"")+"K":n.toLocaleString();
const parseN=t=>{const m=/^([\d.,]+)\s*([KkMm]?)$/.exec(String(t).trim());if(!m)return null;let v=parseFloat(m[1].replace(/,/g,""));if(/k/i.test(m[2]))v*=1e3;if(/m/i.test(m[2]))v*=1e6;return Math.round(v)};
function vbCount(){   /* keep the follower number on your own profile current (it is already right when drawn) */
  const st=vbState();if(!st)return;
  document.querySelectorAll("[data-vbreal]").forEach(b=>{const want=compact((+b.dataset.vbreal||0)+(st.fol||0));if(b.textContent!==want)b.textContent=want});
}
window.bsSetViral=on=>{let st=vbState()||{start:Date.now(),last:Date.now(),fol:0,ev:[],reset:"new",pool:2};
  /* turning it back on carries on from the frozen number (no burst for the time it was off) */
  if(on&&!st.on){st.start=Date.now()-((st.fol?Math.pow(st.fol/42,1/.86):0)*60000);st.last=Date.now()}
  if(!on&&st.on){const mins=(Date.now()-st.start)/60000;st.fol=Math.max(st.fol||0,vbFollowers(mins))}
  st.on=!!on;vbSave(st);VB.dirty=true;vbPaint();vbCount();vbPush()};
setInterval(vbTick,4000);
let vcT=0;new MutationObserver(()=>{clearTimeout(vcT);vcT=setTimeout(vbCount,200)}).observe(document.documentElement,{subtree:true,childList:true,characterData:true});
/* the switch, in everyone's Settings */
function vbRow(id){
  const row=document.createElement("div");row.id=id;row.className="bsViralRow";
  row.innerHTML=`<div><b>Go viral</b><small>Bot fans like, comment and follow you like you're famous. Turn it off to freeze everything where it is; turn it on to keep growing.</small></div><button type="button" class="bsSw ${vbOn()?"on":""}" aria-pressed="${vbOn()}" aria-label="Go viral"></button>`;
  row.querySelector("button").onclick=e=>{const on=!vbOn();window.bsSetViral(on);
    document.querySelectorAll(".bsViralRow .bsSw").forEach(b=>{b.classList.toggle("on",on);b.setAttribute("aria-pressed",on)});
    if(typeof toast==="function")toast(on?"Go viral is on":"Go viral is off")};
  return row;
}
const placeRow=(h,row)=>{
  if(!/^(H\d|HEADER)$/.test(h.tagName)&&!/title|header/i.test(h.className)){h.insertAdjacentElement("afterbegin",row);return}
  const sc=window.__bsScreenOf?window.__bsScreenOf(h):null;
  if(sc&&sc.keep!==sc.root)sc.keep.insertAdjacentElement("afterend",row);else h.insertAdjacentElement("afterend",row)};
const titles=()=>[...document.querySelectorAll("h1,h2,h3,h4,header,.sheetTitle,.modalTitle,[class*='title' i],[class*='header' i]")]
  .filter(x=>!x.closest("button,a,#igCam,#bsLook,#bsModTabs")&&x.children.length<4&&(x.textContent||"").trim().length<40&&x.getBoundingClientRect().width>0);
function vbInjectSetting(){
  if(!igUid())return;
  /* Settings page */
  if(!document.getElementById("bsViralRow")){
    const h=titles().find(x=>/settings/i.test(x.textContent))
      ||[...document.querySelectorAll("#settings,#settingsView,[data-view-root='settings'],[id*='settings' i]:not(button),[class*='settingsPage' i],[class*='settingsView' i]")].find(x=>x.getBoundingClientRect().height>100);
    if(h)placeRow(h,vbRow("bsViralRow"));
  }
  /* Edit profile: sit with the other settings, just above Submit and Log out */
  const spot=document.getElementById("editError");
  if(spot){
    let row=document.getElementById("bsViralRowEP");
    if(!row){row=vbRow("bsViralRowEP");spot.parentElement.insertBefore(row,spot)}
    const sw=row.querySelector(".bsSw"),on=vbOn();sw.classList.toggle("on",on);sw.setAttribute("aria-pressed",on);
  }
}
let vsT=0;new MutationObserver(()=>{clearTimeout(vsT);vsT=setTimeout(vbInjectSetting,250)}).observe(document.documentElement,{subtree:true,childList:true});
/* ---------- show the bot likes + comments on the posts themselves ---------- */
function vbAddTally(st,ev){
  if(!st.tally){st.tally={};ev=[...ev,...(st.ev||[])]}
  for(const e of ev){if(!e.postId)continue;const t=vbT0(st,e.postId);
    if(e.type==="like"){t.l++;if(!t.lk.includes(e.from))t.lk.push(e.from)}
    if(e.type==="comment"){if(!t.cm.includes(e.from))t.cm.push(e.from);t.n++;t.c=[...t.c,{id:e.id,username:e.from,text:e.text,createdAt:e.createdAt}].sort((a,b)=>a.createdAt.localeCompare(b.createdAt)).slice(-150)}}
}
let vbAsked="";
function vbLoadMine(st){const me=igUid();if(vbAsked===me||vbMyPosts().length)return;vbAsked=me;
  getJSON("/.netlify/functions/posts?user="+encodeURIComponent(me)).then(d=>rememberPosts(d.posts)).catch(()=>{vbAsked=""})}
const BOTS=new Set();
/* my posts use this device's numbers; everyone else's use what the server sent */
const VMAP=new Map();
const vbT=(id,post)=>{const p=post||postIndex.get(String(id));if(p&&p.viral)VMAP.set(String(id),p.viral);let t=null;
  if(!p||String(p.username||"").toLowerCase()===igUid()){const st=vbState();if(st){if(!st.tally){vbAddTally(st,[]);vbSave(st)}t=st.tally[String(id)]||null}}
  t=t||(p&&p.viral)||VMAP.get(String(id))||null;if(t)t.c.forEach(c=>BOTS.add(c.username));return t};
window.vbLikes=p=>{const t=vbT(p.id,p);return t?t.l:0};
window.vbCmt=p=>{const t=vbT(p.id,p);return t?t.n:0};
const vbBot=name=>BOTS.has(String(name||""));
/* add the bot comments only while the app is drawing, so the real post data is never changed */
function vbWith(id,fn){const p=postIndex.get(String(id)),t=p&&vbT(id);if(!t||!t.c.length||p.__vb)return fn();
  const had=p.comments,count=p.commentCount;
  p.__vb=1;p.comments=[...(had||[]),...t.c].sort((a,b)=>String(a.createdAt).localeCompare(String(b.createdAt)));
  p.commentCount=Math.max(count||0,(had||[]).length)+t.n;
  try{return fn()}finally{p.comments=had;p.commentCount=count;delete p.__vb}}
const oLiked=window.likedLine,oPost=window.postHTML,oList=window.renderCommentList,oSync=window.syncCommentCounts,oCm=window.commentHTML;
window.likedLine=p=>{const t=p&&vbT(p.id,p);return oLiked(t?{...p,likes:(p.likes||0)+t.l}:p)};
window.postHTML=p=>vbWith(p.id,()=>oPost(p));
window.renderCommentList=stick=>vbWith(cv.id,()=>oList(stick));
window.syncCommentCounts=id=>vbWith(id,()=>oSync(id));
window.commentHTML=(c,state,isReply)=>{const h=oCm(c,state,isReply);if(!String(c.id).startsWith("bot-"))return h;
  const d=document.createElement("div");d.innerHTML=h;d.querySelectorAll(".cmActions,.cmLike").forEach(x=>x.remove());return d.innerHTML};
/* keep whatever is already on screen up to date */
function vbPosts(){
  document.querySelectorAll("[data-id]").forEach(root=>{
    const id=root.dataset.id,t=vbT(id),p=postIndex.get(id);if(!t||!p)return;
    const key=t.l+":"+t.n+":"+(p.likes||0);if(root.dataset.vb===key)return;root.dataset.vb=key;
    const row=root.querySelector(".likeRow");if(row)row.innerHTML=likedLine(p);
    const mini=root.querySelector(".likeRowMini");if(mini)mini.textContent=compact((p.likes||0)+t.l);
    window.syncCommentCounts(id);
    if(String(cv.id)===id)window.renderCommentList(false);
  });
}
setInterval(vbPosts,1000);
/* send my numbers to the server so everyone can see them; it answers with the bot accounts and any staff reset */
function vbPush(){const st=vbState();if(!st||!igUid())return;
  const tally=Object.fromEntries(Object.entries(st.tally||{}).slice(-60).map(([k,t])=>[k,{l:t.l,n:t.n,c:t.c.slice(-20)}]));
  postsApi({action:"viralSync",on:!!st.on,fol:st.fol||0,tally,reset:st.reset||0,ids:(st.posts||[]).slice(-200)}).then(d=>{
    const now=vbState();if(!now)return;
    if(now.reset!=="new"&&(now.reset||0)!==d.resetAt){vbWipe();return}
    now.reset=d.resetAt;now.bots=d.bots;now.album=d.album||{};(d.bots||[]).forEach(n=>BOTS.add(n));
    const alive=new Set(d.alive||[]),dead=(now.posts||[]).filter(id=>!alive.has(String(id)));
    if(dead.length){   /* deleted posts get nothing more */
      dead.forEach(id=>{DEL.add(String(id));delete (now.tally||{})[id]});delSave();
      now.posts=(now.posts||[]).filter(id=>alive.has(String(id)));now.ev=(now.ev||[]).filter(e=>!e.postId||alive.has(String(e.postId)));VB.dirty=true}
    if(now.pool!==2&&d.bots.length){   /* older made-up names become real accounts */
      const to=n=>d.bots[[...String(n)].reduce((h,c)=>(h*31+c.charCodeAt(0))>>>0,0)%d.bots.length];
      (now.ev||[]).forEach(e=>e.from=to(e.from));Object.values(now.tally||{}).forEach(t=>t.c.forEach(c=>c.username=to(c.username)));now.pool=2;now.dedup=0}
    vbSave(now);
  }).catch(()=>{})}
function vbWipe(){try{localStorage.removeItem(vbKey())}catch(_){}location.reload()}
setInterval(vbPush,10000);setTimeout(vbPush,2000);
/* Mod tools: reset every bot like, comment, follow and DM */
const RESETTERS=["kervo","admin","developer","staff"];
try{STAFF_NAMES.add("staff")}catch(_){}
setInterval(()=>{
  const card=document.querySelector("#chStaffTools .chStaffCard");
  if(!card||!RESETTERS.includes(igUid())||card.querySelector("#bsReset"))return;
  const b=document.createElement("button");b.id="bsReset";b.type="button";b.className="btnDanger full";b.textContent="Reset all bot activity";
  let armed=0;
  b.onclick=()=>{
    if(Date.now()-armed>4000){armed=Date.now();b.textContent="Tap again to wipe it for everyone";return}
    b.disabled=true;b.textContent="Resetting…";
    postsApi({action:"viralReset"}).then(()=>vbState()?vbWipe():location.reload()).catch(e=>{b.disabled=false;b.textContent="Reset all bot activity";toast(e.message)});
  };
  card.querySelector(".chStaffTop")?.insertAdjacentElement("afterend",b)||card.prepend(b);
},700);
const oHead=window.profileHeader;
window.profileHeader=(u,own)=>{
  const st=own?vbState():null,real=u.followerCount??(u.followers||[]).length;
  const addF=st?(st.fol||0):(u.viralFollowers||0),addG=st?0:(u.viralFollowing||0);
  let html=oHead(addF||addG?{...u,followerCount:real+addF,followingCount:(u.followingCount??(u.following||[]).length)+addG}:u,own);
  if(st)html=html.replace(/<b>([^<]*)<\/b><i>followers<\/i>/,`<b data-vbreal="${real}">$1</b><i>followers</i>`);
  return html;
};
window.__igUpdate={igGroup,igWho,bubType,SEAL};
})();

/* ===================== Blue Starr: story bar sync, brand, Site look (mod tool) ===================== */
(function(){
"use strict";
/* ---------- Story bar: our own bar drawn over the app's one.
   Video stories: follows the video itself (stays at 0 while it loads, stops when it buffers, ends when the video ends).
   Photo stories: copies the app's timer. ---------- */
const SB={raf:0,key:"",idx:0,el:null,endT:0,tracks:null};
function sbTracks(root){
  const rr=root.getBoundingClientRect(),lim=rr.top+Math.min(140,rr.height*.2),groups=new Map();
  root.querySelectorAll("*").forEach(e=>{if(e.closest("#bsBar"))return;const r=e.getBoundingClientRect();
    if(r.height>0&&r.height<=6&&r.width>10&&r.top<lim){const p=e.parentElement;(groups.get(p)||groups.set(p,[]).get(p)).push(e)}});
  let best=null,bw=0;groups.forEach(v=>{const w=v.reduce((t,e)=>t+e.getBoundingClientRect().width,0);if(v.length>(best?best.length:0)||(best&&v.length===best.length&&w>bw)){best=v;bw=w}});
  return best&&best.length?best.sort((x,y)=>x.getBoundingClientRect().left-y.getBoundingClientRect().left):null;
}
function sbRatio(t){
  const tw=t.getBoundingClientRect().width||1;let w=0;
  t.querySelectorAll("*").forEach(c=>{w=Math.max(w,c.getBoundingClientRect().width)});
  for(const ps of["::before","::after"]){const cs=getComputedStyle(t,ps);if(cs.content&&cs.content!=="none"){const pw=parseFloat(cs.width);if(pw>0){let sc=1;const m=/matrix\(([^,]+)/.exec(cs.transform||"");if(m)sc=parseFloat(m[1]);w=Math.max(w,pw*sc)}}}
  return Math.max(0,Math.min(1,w/tw));
}
function sbMedia(root){let best=null,ba=0;const vw=innerWidth*innerHeight;
  root.querySelectorAll("video,img").forEach(m=>{if(m.closest("#bsBar"))return;const r=m.getBoundingClientRect(),ar=r.width*r.height;if(ar>vw*.3&&ar>ba){best=m;ba=ar}});return best}
function sbBar(root,n,top){
  let el=SB.el;
  if(!el||!root.contains(el)){el=SB.el=document.createElement("div");el.id="bsBar";root.appendChild(el)}
  if(el.children.length!==n)el.innerHTML=Array.from({length:n},()=>"<i><b></b></i>").join("");
  el.style.top=top+"px";return [...el.children].map(c=>c.firstElementChild);
}
function sbLoop(){
  SB.raf=0;const root=document.getElementById("storyViewer");
  if(!root||!root.classList.contains("show")){if(SB.el){SB.el.remove();SB.el=null}SB.key="";if(SB.tracks)SB.tracks=null;return}
  const tr=sbTracks(root);
  if(tr){
    const p=tr[0].parentElement;p.classList.add("bsHideBars");
    const m=sbMedia(root),v=m&&m.tagName==="VIDEO"?m:null;if(v){v.loop=false;v.removeAttribute("loop")}
    const key=m?(m.currentSrc||m.src||""):"";
    if(key!==SB.key){SB.key=key;
      let full=0;tr.forEach(t=>{if(sbRatio(t)>=.9)full++});SB.idx=Math.min(full,tr.length-1);
      if(v)v.addEventListener("ended",()=>{clearTimeout(SB.endT);SB.endT=setTimeout(()=>{
        if(SB.key!==key)return;const el=document.elementFromPoint(innerWidth*.88,innerHeight*.5);if(el)el.click()},350)},{once:true});
    }
    let r;
    if(v){const d=v.duration;r=isFinite(d)&&d>0?(v.readyState>=2?v.currentTime/d:0):sbRatio(tr[SB.idx]||tr[0])}
    else r=sbRatio(tr[SB.idx]||tr[0]);
    const fills=sbBar(root,tr.length,tr[0].getBoundingClientRect().top-root.getBoundingClientRect().top);
    fills.forEach((f,i)=>{f.style.transform="scaleX("+(i<SB.idx?1:i>SB.idx?0:Math.min(1,r))+")"});
  }
  SB.raf=requestAnimationFrame(sbLoop);
}
new MutationObserver(()=>{const r=document.getElementById("storyViewer");if(r&&r.classList.contains("show")&&!SB.raf)SB.raf=requestAnimationFrame(sbLoop)})
  .observe(document.documentElement,{subtree:true,attributes:true,attributeFilter:["class"],childList:true});

/* ---------- Brand: Blue Starr ---------- */
const SEEN=new Set(["CreatorHub","Creator Hub","Blue Starr"]);
const reEsc=t=>t.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
let BRAND="Blue Starr",OLD;
function brandRe(){OLD=new RegExp([...SEEN].filter(n=>n&&n!==BRAND).map(reEsc).join("|").replace(/ /g,"\\s?")||"(?!)","gi")}
window.__bsSetBrand=n=>{n=String(n||"").trim()||"Blue Starr";if(n===BRAND)return;if(BRAND.length>=3)SEEN.add(BRAND);BRAND=n;brandRe();brandFix()};
brandRe();
function brandFix(){
  document.querySelectorAll(".logoText,.authLogo").forEach(e=>{if(e.textContent.trim()!==BRAND)e.textContent=BRAND});
  if(OLD.test(document.title))document.title=document.title.replace(OLD,BRAND);OLD.lastIndex=0;
  const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT,{acceptNode:n=>{const p=n.parentElement;OLD.lastIndex=0;
    return p&&!p.closest("script,style,textarea,input,[contenteditable='true'],#bsLook")&&OLD.test(n.nodeValue)?1:2}});
  const hit=[];while(w.nextNode())hit.push(w.currentNode);hit.forEach(n=>{OLD.lastIndex=0;n.nodeValue=n.nodeValue.replace(OLD,BRAND)});
}
let bT=0;const brandSoon=()=>{clearTimeout(bT);bT=setTimeout(brandFix,150)};
new MutationObserver(brandSoon).observe(document.documentElement,{subtree:true,childList:true,characterData:true});
brandFix();

/* ---------- Site look editor (button in the mod tools) ---------- */
const FONTS={"System":"-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif","Inter":"Inter","Manrope":"Manrope","Poppins":"Poppins","Space Grotesk":"Space Grotesk","Outfit":"Outfit","Sora":"Sora","DM Sans":"DM Sans","Nunito":"Nunito","Playfair Display":"Playfair Display"};
const LOGO_FONTS={"Great Vibes":"Great Vibes","Pacifico":"Pacifico","Dancing Script":"Dancing Script","Satisfy":"Satisfy","Playfair Display":"Playfair Display","Same as text":""};
const PRESETS={
  "Blue Starr":{brand:"Blue Starr",logoSize:42,logoC1:"#2f80ff",logoC2:"#9be7ff",logoAnim:true,font:"Inter",logoFont:"Great Vibes",a1:"#2f80ff",a2:"#7cd4ff",bg:"#070b18",surface:"#0f1630",text:"#eaf1ff",radius:14,scale:100,anim:true,speed:8,aurora:true,btn:"pill",glow:true},
  "Midnight":{font:"Manrope",logoFont:"Playfair Display",a1:"#8b5cf6",a2:"#22d3ee",bg:"#05050a",surface:"#111118",text:"#f2f2f7",radius:12,scale:100,anim:true,speed:10,aurora:false,btn:"rounded",glow:false},
  "Clean light":{font:"DM Sans",logoFont:"Satisfy",a1:"#1d6bff",a2:"#00b3ff",bg:"#f6f8fc",surface:"#ffffff",text:"#0d1426",radius:12,scale:100,anim:false,speed:8,aurora:false,btn:"rounded",glow:false},
  "Sunset":{font:"Poppins",logoFont:"Pacifico",a1:"#ff5e62",a2:"#ffb347",bg:"#140a10",surface:"#22121a",text:"#fff1ec",radius:18,scale:100,anim:true,speed:6,aurora:true,btn:"pill",glow:true},
  "Mono":{font:"Space Grotesk",logoFont:"",a1:"#ffffff",a2:"#9a9a9a",bg:"#000000",surface:"#121212",text:"#ffffff",radius:4,scale:100,anim:false,speed:8,aurora:false,btn:"square",glow:false}
};
const KEY="bsLook";
const BDEF={brand:"Blue Starr",logoSize:42,logoC1:"#2f80ff",logoC2:"#9be7ff",logoAnim:true};
Object.values(PRESETS).forEach(p=>{for(const k in BDEF)if(!(k in p))p[k]=k==="logoC1"?p.a1:k==="logoC2"?p.a2:BDEF[k]});
let LOOK;try{LOOK={...PRESETS["Blue Starr"],...JSON.parse(localStorage.getItem(KEY)||"{}")}}catch(_){LOOK={...PRESETS["Blue Starr"]}}
function gfont(name){if(!name||name==="System"||document.querySelector(`link[data-bsf="${name}"]`))return;
  const l=document.createElement("link");l.rel="stylesheet";l.dataset.bsf=name;
  l.href="https://fonts.googleapis.com/css2?family="+encodeURIComponent(name)+":wght@400;500;600;700;800&display=swap";document.head.appendChild(l)}
function lookApply(){
  if(window.__bsSetBrand)window.__bsSetBrand(LOOK.brand);
  const L=LOOK,ff=FONTS[L.font]||L.font,lf=L.logoFont?`'${L.logoFont}'`:`'${ff}'`;
  gfont(L.font);gfont(L.logoFont);
  const br=L.btn==="pill"?"999px":L.btn==="square"?"4px":"10px",grad=`linear-gradient(100deg,${L.a1},${L.a2},${L.a1})`;
  let el=document.getElementById("bsLookCss");if(!el){el=document.createElement("style");el.id="bsLookCss";document.head.appendChild(el)}
  el.textContent=`
:root{--bg:${L.bg}!important;--surface:${L.surface}!important;--card:${L.surface}!important;--panel:${L.surface}!important;--text:${L.text}!important;--fg:${L.text}!important;
  --accent:${L.a1}!important;--accent2:${L.a2}!important;--bsA1:${L.a1};--bsA2:${L.a2};--bsR:${L.radius}px;--bsBtnR:${br}}
html{font-size:${L.scale}%}
html,body{background:${L.bg}!important;color:${L.text}}
body,button,input,textarea,select{font-family:'${ff}',-apple-system,system-ui,sans-serif!important}
.logoText,.authLogo{font-family:${lf},cursive!important;background-image:linear-gradient(100deg,${L.logoC1},${L.logoC2},${L.logoC1})!important;background-size:300% 100%!important;
  -webkit-background-clip:text!important;background-clip:text!important;-webkit-text-fill-color:transparent!important;}
.logoText{font-size:${L.logoSize}px!important}.mobileTop .logoText{font-size:${Math.round(L.logoSize*.9)}px!important}.authLogo{font-size:${Math.round(L.logoSize*1.55)}px!important}
.logoText,.authLogo{${L.logoAnim&&L.anim?`animation:bsShift ${L.speed}s linear infinite!important;`:"animation:none!important;"}}
h1{background-image:${grad};background-size:300% 100%;-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;${L.anim?`animation:bsShift ${L.speed}s linear infinite;`:""}}
.btnGradient{background:${grad}!important;background-size:200% 100%!important;color:#fff!important;border-radius:${br}!important}
.btnSoft,.acBtn,.acTabs button{border-radius:${br}!important}
.acTabs button.on{background:${L.a1}!important;border-color:${L.a1}!important;color:#fff!important}
.acRow.unread::before,.igSw.on{background:${L.a1}!important}
.modal .card,.sheet,.card{border-radius:var(--bsR)!important}
${L.glow?`.btnGradient{box-shadow:0 6px 22px ${L.a1}55!important}`:""}
${L.aurora?`body::before{content:"";position:fixed;inset:-20%;z-index:-1;pointer-events:none;
  background:radial-gradient(40% 35% at 20% 15%,${L.a1}2e,transparent 70%),radial-gradient(35% 30% at 85% 80%,${L.a2}24,transparent 70%);
  ${L.anim?`animation:bsAurora ${L.speed*3}s ease-in-out infinite alternate;`:""}}`:""}
@keyframes bsShift{to{background-position:300% 0}}
@keyframes bsAurora{to{transform:translate3d(6%,4%,0) rotate(8deg)}}
@media (prefers-reduced-motion:reduce){.logoText,.authLogo,h1,body::before{animation:none!important}}`;
}
function lookSave(){try{localStorage.setItem(KEY,JSON.stringify(LOOK))}catch(_){}}
lookApply();

function row(label,inner){return `<label class="bsRow"><span>${label}</span>${inner}</label>`}
function sel(k,opts){return `<select data-k="${k}">${Object.keys(opts).map(o=>`<option${LOOK[k]===(o==="Same as text"?"":o)||LOOK[k]===o?" selected":""} value="${o==="Same as text"?"":o}">${o}</option>`).join("")}</select>`}
function col(k){return `<input type="color" data-k="${k}" value="${LOOK[k]}">`}
function rng(k,min,max,unit){return `<span class="bsRng"><input type="range" data-k="${k}" min="${min}" max="${max}" value="${LOOK[k]}"><output>${LOOK[k]}${unit}</output></span>`}
function sw(k){return `<button type="button" class="bsSw ${LOOK[k]?"on":""}" data-sw="${k}" aria-pressed="${!!LOOK[k]}"></button>`}
function seg(k,opts){return `<span class="bsSeg">${opts.map(o=>`<button type="button" data-seg="${k}" data-v="${o}" class="${LOOK[k]===o?"on":""}">${o[0].toUpperCase()+o.slice(1)}</button>`).join("")}</span>`}
function panelHTML(){return `<div class="bsSheet" role="dialog" aria-label="Site look">
  <header><h2>Site look</h2><button type="button" class="bsX" data-act="close" aria-label="Close">✕</button></header>
  <div class="bsBody">
    <section><h3>Presets</h3><div class="bsPresets">${Object.keys(PRESETS).map(n=>`<button type="button" data-preset="${n}" style="--p1:${PRESETS[n].a1};--p2:${PRESETS[n].a2};--pb:${PRESETS[n].bg}"><i></i>${n}</button>`).join("")}</div></section>
    <section><h3>Brand</h3>${row("Brand name",`<input type="text" data-k="brand" maxlength="24" value="${String(LOOK.brand).replace(/"/g,"&quot;")}">`)}${row("Logo font",sel("logoFont",LOGO_FONTS))}${row("Logo size",rng("logoSize",24,64,"px"))}${row("Logo colour 1",col("logoC1"))}${row("Logo colour 2",col("logoC2"))}${row("Animate logo",sw("logoAnim"))}</section>
    <section><h3>Text</h3>${row("Font",sel("font",FONTS))}${row("Text size",rng("scale",85,120,"%"))}</section>
    <section><h3>Colours</h3>${row("Accent",col("a1"))}${row("Second accent",col("a2"))}${row("Background",col("bg"))}${row("Cards & panels",col("surface"))}${row("Text colour",col("text"))}</section>
    <section><h3>Motion</h3>${row("Animated colours",sw("anim"))}${row("Animation speed",rng("speed",3,20,"s"))}${row("Glow background",sw("aurora"))}${row("Button glow",sw("glow"))}</section>
    <section><h3>Shape</h3>${row("Buttons",seg("btn",["pill","rounded","square"]))}${row("Card corners",rng("radius",0,28,"px"))}</section>
  </div>
  <footer><button type="button" data-act="reset">Reset to Blue Starr</button><button type="button" class="pri" data-act="close">Done</button></footer>
</div>`}
function openLook(host){
  let ov;
  if(host){ov=host;ov.className="bsInline";ov.innerHTML=panelHTML();if(ov.dataset.bound){return}ov.dataset.bound="1"}
  else{ov=document.getElementById("bsLook");if(ov)ov.remove();ov=document.createElement("div");ov.id="bsLook";ov.innerHTML=panelHTML();document.body.appendChild(ov)}
  const reopen=()=>host?openLook(host):openLook();
  const set=(k,v)=>{LOOK[k]=v;lookApply();lookSave()};
  ov.addEventListener("change",e=>{const t=e.target;if(t.dataset.k==="brand")set("brand",t.value.trim()||"Blue Starr")});
  ov.addEventListener("input",e=>{const t=e.target,k=t.dataset.k;if(!k||k==="brand")return;const v=t.type==="range"?+t.value:t.value;set(k,v);
    const o=t.parentElement.querySelector("output");if(o)o.textContent=v+(k==="scale"?"%":k==="speed"?"s":"px")});
  ov.addEventListener("click",e=>{
    if(e.target===ov&&!host)return ov.remove();
    const b=e.target.closest("button");if(!b)return;
    if(b.dataset.sw){set(b.dataset.sw,!LOOK[b.dataset.sw]);b.classList.toggle("on",LOOK[b.dataset.sw]);b.setAttribute("aria-pressed",LOOK[b.dataset.sw])}
    else if(b.dataset.seg){set(b.dataset.seg,b.dataset.v);b.parentElement.querySelectorAll("button").forEach(x=>x.classList.toggle("on",x===b))}
    else if(b.dataset.preset){LOOK={...PRESETS[b.dataset.preset],brand:LOOK.brand};lookApply();lookSave();reopen()}
    else if(b.dataset.act==="reset"){LOOK={...PRESETS["Blue Starr"]};lookApply();lookSave();reopen()}
    else if(b.dataset.act==="close"){if(host){const r=document.querySelector('#bsModTabs button[data-tab="roles"]');if(r)r.click()}else ov.remove()}
  });
}
window.openSiteLook=openLook;
/* "Customize site" = its own tab button inside the Mod tool (next to the other tabs, NOT inside role assigning).
   Only for kervo, admin, mod, staff and developer accounts. */
const LOOK_USERS=["kervo","admin"],LOOK_ROLES=/^(owner|admin|administrator|mod|moderator|staff|dev|developer)$/i;
function canCustomize(){try{
  const u=window.currentUser||(typeof currentUser!=="undefined"?currentUser:null);if(!u)return false;
  const name=String(u.username||u.handle||u.name||u.id||"").toLowerCase().replace(/^@/,"");
  const roles=[u.role,u.rank,...(Array.isArray(u.roles)?u.roles:[]),...(Array.isArray(u.badges)?u.badges.map(b=>b&&(b.role||b.name||b)):[])].filter(Boolean).map(String);
  return LOOK_USERS.includes(name)||roles.some(r=>LOOK_ROLES.test(r.trim()))||u.isAdmin===true||u.isMod===true||u.isStaff===true||u.isDeveloper===true;
}catch(_){return false}}
/* the whole screen/panel a title belongs to (not the little header bar it sits in), and the block inside it holding the title */
function screenOf(h){
  let e=h.parentElement,root=null;
  while(e&&e!==document.body){
    if(e.matches(".modal,.sheet,[role='dialog']")){root=e;break}
    const r=e.getBoundingClientRect();if(r.height>=innerHeight*.5&&r.width>=Math.min(innerWidth,360)*.8){root=e;break}
    e=e.parentElement}
  root=root||h.parentElement;
  /* step into a modal's card if the overlay only wraps it */
  while(root.children.length===1&&root.firstElementChild.contains(h)&&root.firstElementChild!==h)root=root.firstElementChild;
  let keep=h;while(keep.parentElement&&keep.parentElement!==root)keep=keep.parentElement;
  return {root,keep};
}
window.__bsScreenOf=screenOf;
const MOD_RE=/\b(mod(erator)?\s*tools?|mod\s*panel|admin\s*(panel|tools?)|staff\s*tools?)\b/i;
const IC_PTR='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 9l5 12 1.8-5.2L21 14z"/><path d="M7.2 2.2l.8 2.9M2.2 7.2l2.9.8M12 3.5l-1.5 2.5M3.5 12l2.5-1.5"/></svg>';
const IC_HAM='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 12l-8.4 8.4a2 2 0 0 1-2.8-2.8L12.2 9"/><path d="M17.6 15L22 10.6M20.9 11.7l-1.3-1.3a2 2 0 0 1-.6-1.4V7.9l-2.3-2.3A6 6 0 0 0 12.5 4H9l.9.8a6.2 6.2 0 0 1 2.1 4.6V11l2 2h1.2a2 2 0 0 1 1.4.6l1.3 1.3"/></svg>';
function modHeads(){
  return [...document.querySelectorAll("h1,h2,h3,h4,.sheetTitle,.modalTitle,[class*='title' i]")]
    .filter(h=>h.children.length<3&&MOD_RE.test(h.textContent)&&!h.closest("#bsModTabs,#bsLook")&&h.getBoundingClientRect().width>0);
}
function injectBtn(){
  document.querySelectorAll(".bsTab,.bsModBtn").forEach(e=>e.remove());   /* old buttons from the last version */
  if(!canCustomize()){document.querySelectorAll("#bsModTabs,#bsModLook").forEach(e=>e.remove());return}
  modHeads().forEach(h=>{
    const {root,keep}=screenOf(h);if(!root||root.querySelector("#bsModTabs")||document.getElementById("bsModTabs"))return;
    /* the block with the Mod tool title stays; everything below it is the "Role assigning" page */
    const tabs=document.createElement("div");tabs.id="bsModTabs";tabs.setAttribute("role","tablist");
    tabs.innerHTML=`<button type="button" role="tab" data-tab="roles" class="on" aria-selected="true">${IC_PTR}<span>Role assigning</span></button><button type="button" role="tab" data-tab="look" aria-selected="false">${IC_HAM}<span>Customize</span></button>`;
    const panel=document.createElement("div");panel.id="bsModLook";panel.hidden=true;
    keep.insertAdjacentElement("afterend",tabs);tabs.insertAdjacentElement("afterend",panel);   /* tabs right under the Mod tool title, full width */
    const pages=()=>[...root.children].filter(c=>c!==keep&&c!==tabs&&c!==panel);
    tabs.addEventListener("click",e=>{const b=e.target.closest("button[data-tab]");if(!b)return;
      const look=b.dataset.tab==="look";
      tabs.querySelectorAll("button").forEach(x=>{x.classList.toggle("on",x===b);x.setAttribute("aria-selected",x===b)});
      pages().forEach(c=>{if(look){if(!c.dataset.bsHid){c.dataset.bsHid="1";c.dataset.bsDisp=c.style.display;c.style.display="none"}}
        else if(c.dataset.bsHid){c.style.display=c.dataset.bsDisp||"";delete c.dataset.bsHid}});
      panel.hidden=!look;if(look)openLook(panel);
    });
  });
}
let iT=0;new MutationObserver(()=>{clearTimeout(iT);iT=setTimeout(injectBtn,250)}).observe(document.documentElement,{subtree:true,childList:true});
injectBtn();
})();
