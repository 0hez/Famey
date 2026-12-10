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
const CAM={stream:null,mode:"story",facing:"environment",rec:null,chunks:[],tick:0,t0:0,secs:0,thumb:"",ov:null,starting:false,filter:0,grid:false,timer:0,flash:false,torch:false,counting:0,lastTap:0};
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
function camBuild(){
  if(CAM.ov)return CAM.ov;
  const ov=document.createElement("div");ov.id="igCam";ov.className="igCam";ov.hidden=true;
  ov.innerHTML=`<video id="igCamVideo" playsinline muted autoplay></video>
  <div class="igCamGrid" id="igCamGrid" hidden></div>
  <div class="igCamCount" id="igCamCount" hidden></div>
  <div class="igCamTop"><button type="button" class="igCamBtn" id="igCamClose" aria-label="Close">${ICON.x}</button><span class="igCamTimer" id="igCamTimer" hidden>0:00</span><span style="width:42px"></span></div>
  <div class="igCamSide">
    <button type="button" class="igCamBtn" id="igCamFlash" aria-label="Flash" hidden>${ICON.bolt}</button>
    <button type="button" class="igCamBtn" id="igCamTimerBtn" aria-label="Timer">${ICON.timer}<b id="igCamTimerLbl"></b></button>
    <button type="button" class="igCamBtn" id="igCamGridBtn" aria-label="Grid">${ICON.grid}</button>
  </div>
  <div class="igCamBottom">
    <div class="igCamFilters" id="igCamFilters">${filterChips(CAM.filter)}</div>
    <div class="igCamRow">
      <button type="button" class="igCamLib" id="igCamLib" aria-label="Open photo library">${ICON.img}</button>
      <button type="button" class="igCamShutter" id="igCamShutter" aria-label="Tap for photo, hold for video"><span></span></button>
      <button type="button" class="igCamBtn igCamFlipBtn" id="igCamFlip" aria-label="Flip camera">${ICON.flip}</button>
    </div>
    <div class="igCamHint">Tap for photo · hold for video · swipe filters</div>
    <div class="igCamModes"><button type="button" data-m="post">POST</button><button type="button" data-m="story">STORY</button></div>
  </div>
  <input id="igCamFile" type="file" accept="image/*,video/*" style="position:absolute;left:-9999px;width:1px;height:1px;opacity:0">`;
  document.body.appendChild(ov);CAM.ov=ov;
  const flip=()=>{CAM.facing=CAM.facing==="user"?"environment":"user";camStart().catch(camFail)};
  $q("#igCamClose",ov).onclick=camClose;
  $q("#igCamFlip",ov).onclick=flip;
  $q("#igCamLib",ov).onclick=()=>$q("#igCamFile",ov).click();
  $q("#igCamFile",ov).onchange=e=>{const f=e.target.files&&e.target.files[0];e.target.value="";if(f)camDone(f,0)};
  ov.querySelectorAll(".igCamModes button").forEach(b=>b.onclick=()=>{CAM.mode=b.dataset.m;camModeUI()});
  $q("#igCamFilters",ov).addEventListener("click",e=>{const b=e.target.closest("button[data-i]");if(!b)return;CAM.filter=+b.dataset.i;camFilterUI()});
  $q("#igCamGridBtn",ov).onclick=()=>{CAM.grid=!CAM.grid;$q("#igCamGrid",ov).hidden=!CAM.grid;$q("#igCamGridBtn",ov).classList.toggle("on",CAM.grid)};
  $q("#igCamTimerBtn",ov).onclick=()=>{CAM.timer=CAM.timer===0?3:CAM.timer===3?10:0;$q("#igCamTimerLbl",ov).textContent=CAM.timer?CAM.timer+"s":"";$q("#igCamTimerBtn",ov).classList.toggle("on",!!CAM.timer)};
  $q("#igCamFlash",ov).onclick=async()=>{
    const tr=CAM.stream&&CAM.stream.getVideoTracks()[0];if(!tr)return;
    try{await tr.applyConstraints({advanced:[{torch:!CAM.flash}]});CAM.flash=!CAM.flash;$q("#igCamFlash",ov).classList.toggle("on",CAM.flash)}catch(_){}
  };
  /* double-tap the picture to flip, like Instagram */
  ov.addEventListener("click",e=>{if(e.target.id!=="igCamVideo"&&e.target!==ov&&e.target.id!=="igCamGrid")return;const n=Date.now();if(n-CAM.lastTap<320){CAM.lastTap=0;flip()}else CAM.lastTap=n});
  const sh=$q("#igCamShutter",ov);let holdT=0,isRec=false;
  sh.addEventListener("pointerdown",e=>{e.preventDefault();try{sh.setPointerCapture(e.pointerId)}catch(_){}isRec=false;clearTimeout(holdT);
    holdT=setTimeout(()=>{if(CAM.counting)return;isRec=camRecStart()},380)});
  const up=e=>{clearTimeout(holdT);if(isRec){isRec=false;camRecStop()}else if(e.type==="pointerup")camShutterTap()};
  sh.addEventListener("pointerup",up);sh.addEventListener("pointercancel",up);
  sh.addEventListener("contextmenu",e=>e.preventDefault());
  document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!ov.hidden)camClose()});
  document.addEventListener("visibilitychange",()=>{if(ov.hidden)return;if(document.hidden)camStop();else camStart().catch(camFail)});
  return ov;
}
function camModeUI(){CAM.ov.querySelectorAll(".igCamModes button").forEach(b=>b.classList.toggle("on",b.dataset.m===CAM.mode))}
function camFilterUI(){
  const ov=CAM.ov;ov.querySelectorAll("#igCamFilters button").forEach(b=>b.classList.toggle("on",+b.dataset.i===CAM.filter));
  const v=$q("#igCamVideo",ov);if(v)v.style.setProperty("filter",fCss(FILTERS[CAM.filter]));
  const on=$q("#igCamFilters button.on",ov);if(on&&on.scrollIntoView)try{on.scrollIntoView({block:"nearest",inline:"center"})}catch(_){}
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
  const tries=[{...base,width:{ideal:portrait?1080:1920},height:{ideal:portrait?1920:1080}},base];
  let lastErr;
  for(const video of tries){
    try{return await navigator.mediaDevices.getUserMedia({video,audio:true})}
    catch(e){lastErr=e;try{return await navigator.mediaDevices.getUserMedia({video,audio:false})}catch(e2){lastErr=e2}}
  }
  throw lastErr;
}
async function camStart(){
  if(CAM.starting)return;CAM.starting=true;
  try{
    camStop();
    const v=$q("#igCamVideo",CAM.ov);
    const s=await camGetStream();
    CAM.stream=s;v.srcObject=s;v.classList.toggle("mirror",CAM.facing==="user");
    v.style.setProperty("filter",fCss(FILTERS[CAM.filter]));
    try{await v.play()}catch(_){}
    /* torch (flash) only exists on some phones; show the button only if the camera reports it */
    CAM.flash=false;let torch=false;
    try{const tr=s.getVideoTracks()[0],caps=tr.getCapabilities?tr.getCapabilities():{};torch=!!caps.torch}catch(_){}
    const fb=$q("#igCamFlash",CAM.ov);fb.hidden=!torch;fb.classList.remove("on");
  }finally{CAM.starting=false}
}
function camStop(){
  try{if(CAM.rec&&CAM.rec.state!=="inactive"){CAM.rec.onstop=null;CAM.rec.stop()}}catch(_){}
  CAM.rec=null;clearInterval(CAM.tick);
  if(CAM.counting){clearInterval(CAM.counting);CAM.counting=0}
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
/* crop the live picture to exactly what is on screen (fixes square selfies) */
function camPhoto(){
  const v=$q("#igCamVideo",CAM.ov);if(!v||!v.videoWidth)return;
  const vw=v.videoWidth,vh=v.videoHeight,tw=CAM.ov.clientWidth||innerWidth,th=CAM.ov.clientHeight||innerHeight;
  const s=Math.max(tw/vw,th/vh),sw=tw/s,sh=th/s,sx=(vw-sw)/2,sy=(vh-sh)/2;
  const k=Math.min(1,1920/Math.max(sw,sh)),c=document.createElement("canvas");c.width=Math.round(sw*k);c.height=Math.round(sh*k);
  c.getContext("2d").drawImage(v,sx,sy,sw,sh,0,0,c.width,c.height);
  c.toBlob(b=>{if(b)camDone(new File([b],"photo-"+Date.now()+".jpg",{type:"image/jpeg"}),0)},"image/jpeg",.92);
}
function camShutterTap(){
  const ov=CAM.ov,cnt=$q("#igCamCount",ov);
  if(CAM.counting){clearInterval(CAM.counting);CAM.counting=0;cnt.hidden=true;return}
  if(!CAM.timer){camPhoto();return}
  let k=CAM.timer;cnt.hidden=false;cnt.textContent=k;
  CAM.counting=setInterval(()=>{k--;if(k<=0){clearInterval(CAM.counting);CAM.counting=0;cnt.hidden=true;camPhoto()}else cnt.textContent=k},1000);
}
function camMime(){
  if(typeof MediaRecorder==="undefined")return null;
  for(const m of ["video/mp4;codecs=avc1","video/mp4","video/webm;codecs=vp9,opus","video/webm;codecs=vp8,opus","video/webm"]){try{if(MediaRecorder.isTypeSupported(m))return m}catch(_){}}
  return "";
}
function camRecStart(){
  const mime=camMime();if(mime===null||!CAM.stream)return false;
  try{CAM.rec=new MediaRecorder(CAM.stream,mime?{mimeType:mime}:undefined)}catch(_){CAM.rec=null;return false}
  CAM.chunks=[];const rec=CAM.rec;
  rec.ondataavailable=e=>{if(e.data&&e.data.size)CAM.chunks.push(e.data)};
  rec.onstop=()=>{
    clearInterval(CAM.tick);
    const type=(rec.mimeType||mime||"video/mp4").split(";")[0]||"video/mp4";
    const blob=new Blob(CAM.chunks,{type});CAM.rec=null;const secs=(Date.now()-CAM.t0)/1000;
    if(blob.size>1000)camDone(new File([blob],"video-"+Date.now()+"."+(/mp4/.test(type)?"mp4":"webm"),{type}),secs);
    else CAM.ov.classList.remove("recording");
  };
  rec.start(250);CAM.t0=Date.now();CAM.ov.classList.add("recording");
  const tm=$q("#igCamTimer",CAM.ov);tm.hidden=false;tm.textContent="0:00";
  CAM.tick=setInterval(()=>{const s=Math.floor((Date.now()-CAM.t0)/1000);tm.textContent=Math.floor(s/60)+":"+String(s%60).padStart(2,"0");if(s>=60)camRecStop()},250);
  return true;
}
function camRecStop(){try{if(CAM.rec&&CAM.rec.state!=="inactive")CAM.rec.stop()}catch(_){}}
async function camOpen(mode){
  if(!currentUser){openAuth("login");return}
  const canCam=!!(navigator.mediaDevices&&navigator.mediaDevices.getUserMedia);
  CAM.mode=mode;
  if(!canCam){(mode==="story"?origStory:origPost)();return}
  const ov=camBuild();ov.hidden=false;document.body.classList.add("igCamOpen");camModeUI();camFilterUI();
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

/* ---------- Review screen: filters, trim, slo-mo / fast, then continue to the normal composer ---------- */
const REV={ov:null,file:null,url:"",mode:"story",isVideo:false,filter:0,speed:1,start:0,end:0,dur:0,busy:false};
function revBuild(){
  if(REV.ov)return REV.ov;
  const ov=document.createElement("div");ov.id="igRev";ov.className="igRev";ov.hidden=true;
  ov.innerHTML=`<div class="igRevStage" id="igRevStage"></div>
  <div class="igRevTop"><button type="button" class="igCamBtn" id="igRevBack" aria-label="Back">${ICON.back}</button><button type="button" class="igRevNext" id="igRevNext">Next</button></div>
  <div class="igRevBottom">
    <div class="igRevTools" id="igRevTools" hidden>
      <div class="igRevRow"><span>Start</span><input type="range" id="igRevStart" min="0" max="1000" step="1" value="0"><b id="igRevStartT">0:00</b></div>
      <div class="igRevRow"><span>End</span><input type="range" id="igRevEnd" min="0" max="1000" step="1" value="1000"><b id="igRevEndT">0:00</b></div>
      <div class="igRevSpeed" id="igRevSpeed"><button type="button" data-s="0.5">Slo-mo</button><button type="button" data-s="1" class="on">Normal</button><button type="button" data-s="2">Fast</button></div>
    </div>
    <div class="igCamFilters" id="igRevFilters"></div>
  </div>
  <div class="igRevBusy" id="igRevBusy" hidden><div><i></i><span id="igRevBusyT">Processing…</span></div></div>`;
  document.body.appendChild(ov);REV.ov=ov;
  $q("#igRevBack",ov).onclick=()=>{if(REV.busy)return;const m=REV.mode;revClose();camOpen(m)};
  $q("#igRevFilters",ov).addEventListener("click",e=>{const b=e.target.closest("button[data-i]");if(!b)return;REV.filter=+b.dataset.i;CAM.filter=REV.filter;revFilterUI()});
  $q("#igRevSpeed",ov).addEventListener("click",e=>{const b=e.target.closest("button[data-s]");if(!b)return;REV.speed=+b.dataset.s;
    ov.querySelectorAll("#igRevSpeed button").forEach(x=>x.classList.toggle("on",x===b));const m=$q("#igRevMedia",ov);if(m&&m.playbackRate!==undefined)m.playbackRate=REV.speed});
  $q("#igRevStart",ov).oninput=e=>{const m=$q("#igRevMedia",ov);let v=e.target.value/1000*REV.dur;if(v>REV.end-.5)v=Math.max(0,REV.end-.5);REV.start=v;
    e.target.value=Math.round(v/REV.dur*1000);$q("#igRevStartT",ov).textContent=fmtT(v);if(m)try{m.currentTime=v}catch(_){}};
  $q("#igRevEnd",ov).oninput=e=>{let v=e.target.value/1000*REV.dur;if(v<REV.start+.5)v=Math.min(REV.dur,REV.start+.5);REV.end=v;
    e.target.value=Math.round(v/REV.dur*1000);$q("#igRevEndT",ov).textContent=fmtT(v)};
  $q("#igRevNext",ov).onclick=revNext;
  return ov;
}
function revFilterUI(){
  const ov=REV.ov;ov.querySelectorAll("#igRevFilters button").forEach(b=>b.classList.toggle("on",+b.dataset.i===REV.filter));
  const m=$q("#igRevMedia",ov);if(m)m.style.setProperty("filter",fCss(FILTERS[REV.filter]));
}
function revBusy(on,t){const ov=REV.ov;if(!ov)return;$q("#igRevBusy",ov).hidden=!on;if(t)$q("#igRevBusyT",ov).textContent=t}
function revClose(){
  const ov=REV.ov;if(!ov)return;
  const m=$q("#igRevMedia",ov);if(m&&m.pause)try{m.pause()}catch(_){}
  $q("#igRevStage",ov).innerHTML="";ov.hidden=true;document.body.classList.remove("igCamOpen");
  if(REV.url){try{URL.revokeObjectURL(REV.url)}catch(_){}REV.url=""}
}
function reviewOpen(file,mode,secs){
  const ov=revBuild();
  if(REV.url){try{URL.revokeObjectURL(REV.url)}catch(_){}}
  REV.file=file;REV.mode=mode;REV.isVideo=/^video\//i.test(file.type||"")||/\.(mp4|mov|m4v|webm)$/i.test(file.name||"");
  REV.filter=CAM.filter;REV.speed=1;REV.start=0;REV.end=0;REV.dur=0;REV.busy=false;REV.url=URL.createObjectURL(file);
  $q("#igRevStage",ov).innerHTML=REV.isVideo?`<video id="igRevMedia" src="${REV.url}" playsinline muted loop autoplay></video>`:`<img id="igRevMedia" src="${REV.url}" alt="">`;
  $q("#igRevFilters",ov).innerHTML=filterChips(REV.filter);
  const tools=$q("#igRevTools",ov);tools.hidden=true;
  ov.querySelectorAll("#igRevSpeed button").forEach(x=>x.classList.toggle("on",x.dataset.s==="1"));
  $q("#igRevStart",ov).value=0;$q("#igRevEnd",ov).value=1000;$q("#igRevStartT",ov).textContent="0:00";
  revBusy(false);ov.hidden=false;document.body.classList.add("igCamOpen");revFilterUI();
  if(REV.isVideo){
    const m=$q("#igRevMedia",ov);
    const meta=()=>{
      let d=m.duration;if(!isFinite(d)||!d)d=secs||0;
      if(!d)return;REV.dur=d;REV.start=0;REV.end=d;tools.hidden=false;$q("#igRevEndT",ov).textContent=fmtT(d);
    };
    m.addEventListener("loadedmetadata",meta);
    m.addEventListener("timeupdate",()=>{if(REV.end&&m.currentTime>=REV.end-.05){try{m.currentTime=REV.start}catch(_){}m.play().catch(()=>{})}});
    m.addEventListener("play",()=>{m.playbackRate=REV.speed});
  }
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
  const f=FILTERS[REV.filter],useF=REV.filter>0&&CTX_FILTER;
  if(REV.filter>0&&!CTX_FILTER&&typeof toast==="function")toast("Filters can’t be added to video on this browser — photos only");
  const v=document.createElement("video");v.playsInline=true;v.setAttribute("playsinline","");v.preload="auto";v.src=REV.url;
  await new Promise((res,rej)=>{v.onloadeddata=res;v.onerror=()=>rej(new Error("load"));setTimeout(()=>rej(new Error("load timeout")),15000)});
  const dur=REV.dur||v.duration||0,start=REV.start,end=REV.end||dur;
  const k=Math.min(1,1280/Math.max(v.videoWidth,v.videoHeight)),W=Math.max(2,Math.round(v.videoWidth*k/2)*2),H=Math.max(2,Math.round(v.videoHeight*k/2)*2);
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
      cx.filter=useF?fCss(f):"none";cx.drawImage(v,0,0,W,H);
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
async function revNext(){
  if(REV.busy)return;REV.busy=true;
  let out=REV.file;
  try{
    if(!REV.isVideo){
      if(REV.filter>0){revBusy(true,"Applying filter…");out=await revExportPhoto()}
    }else{
      const trimmed=REV.dur&&(REV.start>.05||REV.end<REV.dur-.05);
      if(REV.filter>0||trimmed||REV.speed!==1){revBusy(true,"Processing 0%");out=await revExportVideo()}
    }
  }catch(e){console.warn("Edit failed, using original",e);out=REV.file;if(typeof toast==="function")toast("Couldn’t apply edits — using the original")}
  revBusy(false);REV.busy=false;const mode=REV.mode;revClose();camSend(out,mode);
}

/* ---------- 3. Activity: bubble over the heart + grouped rows (likes, follows, comments) ---------- */
const BUB={counts:{like:0,comment:0,follow:0},el:null,timer:0};
const bubType=t=>t==="like"?"like":t==="comment"?"comment":(t==="follow"||t==="follow_request"||t==="follow_accepted")?"follow":null;
function bubTarget(){
  const c=[...document.querySelectorAll('[data-view="notifications"]')].map(b=>({b,r:(b.querySelector(".navIcon,svg")||b).getBoundingClientRect()})).filter(x=>x.r.width>0&&x.r.height>0);
  return c.length?c[c.length-1].r:null;
}
function bubHide(){
  clearTimeout(BUB.timer);const el=BUB.el;BUB.counts={like:0,comment:0,follow:0};BUB.el=null;
  if(el){el.classList.add("out");setTimeout(()=>el.remove(),240)}
}
function bubDraw(popType){
  const r=bubTarget();if(!r)return;
  if(!BUB.el){const el=document.createElement("div");el.className="igBubble";el.setAttribute("role","status");el.onclick=()=>{bubHide();show("notifications")};document.body.appendChild(el);BUB.el=el}
  const el=BUB.el,c=BUB.counts;
  el.innerHTML=[["like",iconFill("heart")],["follow",icon("user")],["comment",iconFill("comment")]].filter(([t])=>c[t]>0).map(([t,svg])=>`<span class="igBubItem ${t===popType?"pop":""}">${svg}<b>${c[t]>99?"99+":c[t]}</b></span>`).join("");
  const w=el.offsetWidth,cx=r.left+r.width/2,left=Math.min(Math.max(cx,w/2+8),innerWidth-w/2-8);
  el.style.left=left+"px";el.style.bottom=(innerHeight-r.top+12)+"px";el.style.setProperty("--tx",(cx-left+w/2)+"px");
  clearTimeout(BUB.timer);BUB.timer=setTimeout(bubHide,5500);
}
function bubAdd(list){
  if(document.hidden||currentView==="notifications")return;
  let last=null;
  for(const n of list){const t=bubType(n.type);if(t){BUB.counts[t]++;last=t}}
  if(last)bubDraw(last);
}
function igGroup(rest){
  const out=[],map=new Map();
  for(const n of rest){
    const kind=n.type==="like"&&n.postId?"like":n.type==="follow"?"follow":"single";
    if(kind==="single"){out.push({kind,items:[n]});continue}
    const key=kind+"|"+(kind==="like"?n.postId:"")+"|"+notifBucket(n.createdAt);
    let g=map.get(key);if(!g){g={kind,items:[]};map.set(key,g);out.push(g)}
    if(!g.items.some(x=>String(x.from).toLowerCase()===String(n.from).toLowerCase()))g.items.push(n);
  }
  return out;
}
function igWho(items){
  const t=x=>`<b>${userTag(x.fromUser||x.from)}</b>`;
  if(items.length===1)return t(items[0]);
  if(items.length===2)return `${t(items[0])} and ${t(items[1])}`;
  const o=items.length-2;return `${t(items[0])}, ${t(items[1])} and ${o} other${o>1?"s":""}`;
}
function igRow(g){
  const f=g.items[0],read=g.items.every(n=>n.read);
  const text=g.items.length>1?(g.kind==="like"?"liked your post.":"started following you."):notifText(f);
  const go=f.postId?`openPostDetail('${esc(f.postId)}')`:`viewUser('${esc(f.from)}')`;
  const ic=f.type==="like"?`<span class="notifIcon like">${iconFill("heart")}</span>`:f.type==="comment"?`<span class="notifIcon">${iconFill("comment")}</span>`:(f.type==="follow"||f.type==="follow_request")?`<span class="notifIcon">${icon("user")}</span>`:"";
  const prev=f.postId?`<span class="notifPostPreview">${(()=>{const p=postIndex.get(String(f.postId));if(!p)return "";const u=window.creatorHubApiUrl(p.thumbnailUrl||p.thumbnail||p.previewUrl||p.mediaUrl||"");return p.type==="video"?`<img src="${esc(u)}" loading="lazy" alt="Video preview">`:u?`<img src="${esc(u)}" loading="lazy" alt="Post preview">`:""})()}</span>`:"";
  return `<button class="notification ${read?"":"unread"}" onclick="${go}">${avatarHTML(f.fromUser||f.from,"notifAvatar")}<span>${igWho(g.items)} ${text} <small>${timeAgo(f.createdAt)}</small></span>${ic}${prev}</button>`;
}
function igRender(items){
  const reqs=items.filter(n=>n.type==="follow_request"),rest=items.filter(n=>n.type!=="follow_request");
  let last="";
  const reqHTML=reqs.length?`<div class="notifGroup">Follow requests</div>`+reqs.map(n=>`<div class="notification ${n.read?"":"unread"}"><button class="userLink" onclick="viewUser('${esc(n.from)}')">${avatarHTML(n.fromUser||n.from,"notifAvatar")}<span><b>${userTag(n.fromUser||n.from)}</b> ${notifText(n)} <small>${timeAgo(n.createdAt)}</small></span></button><div class="requestActions"><button class="btnGradient sm" onclick="handleRequest('${esc(n.from)}','acceptRequest')">Confirm</button><button class="btnSoft sm" onclick="handleRequest('${esc(n.from)}','denyRequest')">Delete</button></div></div>`).join(""):"";
  const body=igGroup(rest).map(g=>{const b=notifBucket(g.items[0].createdAt),head=b!==last?`<div class="notifGroup">${b}</div>`:"";last=b;return head+igRow(g)}).join("");
  return reqHTML+body||`<div class="empty"><div class="emptyIcon">${icon("heart")}</div><h3>Activity on your posts</h3><p class="muted">When someone likes, comments or follows you, you'll see it here.</p></div>`;
}
window.loadNotifications=async function(poll=false){
  const list=$("notificationList");
  if(!currentUser){list.innerHTML='<div class="empty"><h3>Log in to see notifications</h3></div>';return}
  try{
    const d=await api("notifications",poll&&notificationVersion!==null?{since:notificationVersion}:{});
    notificationFails=0;setBadges(d.unread,d.dmUnread);handleDmBanners(d.dmLatest);
    if(d.unchanged)return;
    notificationVersion=d.v??null;
    const items=(d.notifications||[]).filter(n=>["follow","follow_request","follow_accepted","comment","like"].includes(n.type));
    const incoming=items.filter(n=>!notificationSeenIds.has(n.id));
    const key=items.map(n=>`${n.id}:${n.read?1:0}`).join("|");
    if(poll&&list.dataset.renderKey===key){items.forEach(n=>notificationSeenIds.add(n.id));notificationPrimed=true;return}
    list.dataset.renderKey=key;
    if(notificationPrimed&&poll&&incoming.length)bubAdd(incoming);
    items.forEach(n=>notificationSeenIds.add(n.id));notificationPrimed=true;
    list.innerHTML=igRender(items);
  }catch(e){notificationFails=Math.min(notificationFails+1,3)}
};
window.__igUpdate={igGroup,igWho,bubType,SEAL};
})();
