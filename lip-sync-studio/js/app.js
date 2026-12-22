/* App: controls, background, playback and exports (PNG, GIF, video, transparent player). */
/* ---------- background: transparent or any colour ---------- */
const bgT=$('bgT'),bgC=$('bgC');
function setBG(v){BG=v;[stage,$('stage2')].filter(Boolean).forEach(s=>{s.style.background=v||'';s.classList.toggle('checker',!v)});bgT.setAttribute('aria-pressed',String(!v));
  if(v)bgC.value=v;
  document.querySelectorAll('.sw').forEach(b=>b.setAttribute('aria-pressed',String(!!v&&b.dataset.c.toLowerCase()===v.toLowerCase())))}
bgT.onclick=()=>setBG(null);bgC.oninput=()=>setBG(bgC.value);
document.querySelectorAll('.sw').forEach(b=>{b.style.background=b.dataset.c;b.onclick=()=>setBG(b.dataset.c)});
setBG(null);
$('png').onclick=()=>{const S=960,oc=document.createElement('canvas');oc.width=oc.height=S;const x=oc.getContext('2d');
  x.setTransform(S/240,0,0,S/240,0,0);draw(x,cur,lastP||REST,lastL,lastT);
  oc.toBlob(b=>{save(b,'avatar'+(BG?'':'-transparent')+'.png');msg(BG?'PNG saved.':'Transparent PNG saved (smooth edges, works on any background).')})};

/* ---------- UI ---------- */
let cur=AV[0],demoMode=false,dur=0,playing=false;
let activeSource=null,userAudioData=null;
let audio=new Audio(),ctxA=null,dest=null,mediaSrc=null;

audio.onended=()=>{playing=false;activeSource=null;updateBtnStates()};

function ensureAudioGraph(){
  if(!ctxA){
    ctxA=new (window.AudioContext||window.webkitAudioContext)();
    dest=ctxA.createMediaStreamDestination();
    mediaSrc=ctxA.createMediaElementSource(audio);
    mediaSrc.connect(dest);
    mediaSrc.connect(ctxA.destination);
  }
}

const msg=t=>$('msg').textContent=t;
const btns=on=>['gif','vid','pl'].forEach(k=>$(k).disabled=!on);
function updateBtnStates(){
  if($('sampleMale'))$('sampleMale').setAttribute('aria-pressed',String(activeSource==='male'&&playing));
  if($('sampleFemale'))$('sampleFemale').setAttribute('aria-pressed',String(activeSource==='female'&&playing));
  $('play').disabled=!userAudioData;
  $('play').textContent=(activeSource==='user'&&playing)?'⏸ Pause':'▶ Play';
}
/* Avatar type filter: Female (default), Male or Both. The data file has no gender field, so it is looked up by name here
   (or set a.g='f'/'m' on an avatar). An avatar with no known gender only shows under Both. */
const GENDER={'Ponytail':'f','Male \u00b7 Young':'m','Boy':'m','Girl':'f','Woman \u00b7 Sari':'f','Business':'m','Curly Hair':'f','Woman \u00b7 Afro':'f','Indian girl':'f','Kawaii Indian':'f'};
let gfilter='f';
const shownAV=()=>AV.filter(a=>gfilter==='all'||(a.g||GENDER[a.name])===gfilter);
function setGender(g){
  gfilter=g;
  [['f','g_f'],['m','g_m'],['all','g_all']].forEach(p=>$(p[1]).setAttribute('aria-pressed',String(p[0]===g)));
  const l=shownAV();if(l.length&&!l.includes(cur))cur=l[0];   // the avatar on show must be one of those listed
  renderThumbs();
}
const avs=$('avs');
function renderThumbs(){
  avs.innerHTML='';
  shownAV().forEach(a=>{
    const b=document.createElement('button');b.className='av';b.setAttribute('aria-pressed',a===cur);
    const cv=document.createElement('canvas');cv.width=cv.height=76;
    const x=cv.getContext('2d');x.scale(76/240,76/240);draw(x,a,{open:.55,wide:.5,teeth:.6,loud:0},0,0);
    const l=document.createElement('span');l.style.fontSize='13px';l.textContent=a.name;
    b.append(cv,l);b.onclick=()=>{cur=a;renderThumbs()};avs.append(b);
  });
}
/* Lip-sync method: A = original (audio.js), B = new LPC method (audio-v2.js). B is the default.
   The method switch and Compare buttons are commented out in index.html (search it for "Lip-sync method").
   Un-comment that markup and they work again: with it present both methods are analysed when a file loads,
   so switching is instant. Without it only the LPC method is analysed. */
const hasMethodUI=!!($('engA')&&$('engB')&&$('cmp')&&$('stage2')&&$('fig2'));
let engine='B',compare=false,sc2=null;
const pose=t=>engine==='B'&&env2?poseAtV2(t):poseAt(t);
const poseOf=(e,t)=>e==='B'&&env2?poseAtV2(t):poseAt(t);
const NAMES={A:'Original',B:'New (LPC)'};
function showLabels(){
  $('cap1').hidden=!compare;$('cap1').textContent=NAMES.A;$('fig2').hidden=!compare;$('cap2').textContent=NAMES.B;
  $('engA').disabled=$('engB').disabled=compare;
  $('cmp').setAttribute('aria-pressed',String(compare));
}
/* Photo size: how much of the portrait is shown. Applies to the preview, thumbnails and every export. */
function setFrame(f){frame=f;['close','medium','full'].forEach(k=>$('fr_'+k).setAttribute('aria-pressed',String(k===f)));renderThumbs()}
['close','medium','full'].forEach(k=>$('fr_'+k).onclick=()=>setFrame(k));
['f','m','all'].forEach(g=>$('g_'+g).onclick=()=>setGender(g));
/* Head movement: Off / Gentle. Applies to the preview and to every export. */
function setTurn(m){turnMode=m;['off','gentle'].forEach(k=>$('hm_'+k).setAttribute('aria-pressed',String(k===m)))}
['off','gentle'].forEach(k=>$('hm_'+k).onclick=()=>setTurn(k));

function setEngine(e){engine=e;$('engA').setAttribute('aria-pressed',String(e==='A'));$('engB').setAttribute('aria-pressed',String(e==='B'))}
if(hasMethodUI){
  sc2=$('stage2').getContext('2d',{willReadFrequently:true});
  setEngine(engine);                    // the buttons start on the default method
  $('engA').onclick=()=>setEngine('A');$('engB').onclick=()=>setEngine('B');
  /* Compare: the left avatar always uses the Original method and the right one the New method, driven by the same audio. */
  $('cmp').onclick=()=>{compare=!compare;showLabels()};
}

async function setupUserAudio(buf, srcUrl, label){
  if(buf.duration<MIN_AUDIO){msg(`That audio is too short (${(buf.duration*1000).toFixed(0)} ms). Please choose a clip of at least ${MIN_AUDIO} seconds.`);return false}
  if(buf.duration>MAX_AUDIO){msg(`That audio is ${(buf.duration/60).toFixed(1)} minutes long. The limit is ${MAX_AUDIO/60} minutes. Please choose a shorter file.`);return false}
  const e1=hasMethodUI?await analyse(buf):null,e2=await analyseV2(buf);
  userAudioData={buf,url:srcUrl,name:label,env:e1,env2:e2,dur:buf.duration};
  env=e1;env2=e2;dur=buf.duration;
  ensureAudioGraph();
  audio.pause();
  audio.src=srcUrl;
  audio.currentTime=0;
  playing=false;activeSource=null;updateBtnStates();
  btns(true);msg(`Loaded ${label} (${dur.toFixed(1)} s). Press Play to preview.`+(dur>30?' GIF export uses the first 30 s.':''));
  return true;
}

$('file').onchange=async e=>{
  const f=e.target.files[0];if(!f)return;demoMode=false;msg('Analysing speech…');
  try{
    const ac=new (window.AudioContext||window.webkitAudioContext)(),buf=await ac.decodeAudioData(await f.arrayBuffer());ac.close();
    await setupUserAudio(buf, URL.createObjectURL(f), f.name);
  }catch(err){console.error(err);msg('That file could not be decoded. Try an MP3, WAV, M4A or OGG file.')}
};

async function toggleSample(type, file, name){
  demoMode=false;
  ensureAudioGraph();
  if(activeSource===type&&playing){
    audio.pause();
    playing=false;
    activeSource=null;
    updateBtnStates();
    msg(`Paused ${name}.`);
    return;
  }
  msg(`Loading ${name}…`);
  try{
    const res=await fetch(file);
    if(!res.ok)throw new Error(`HTTP ${res.status}`);
    const ab=await res.arrayBuffer();
    const ac=new (window.AudioContext||window.webkitAudioContext)(),buf=await ac.decodeAudioData(ab.slice(0));ac.close();
    env=hasMethodUI?await analyse(buf):null;env2=await analyseV2(buf);dur=buf.duration;
    const blob=new Blob([ab],{type:'audio/wav'});
    audio.pause();
    audio.src=URL.createObjectURL(blob);
    audio.currentTime=0;
    activeSource=type;
    await ctxA.resume();
    await audio.play();
    playing=true;
    updateBtnStates();
    btns(true);
    msg(`Playing ${name}. The avatar lips move to the speech!`);
  }catch(err){console.error(err);msg(`Could not load ${name}.`)}
}

/* Sample files are found relative to this script (/lip-sync-studio/js/app.js), not to the page address, so they load
   whether the page is opened as /lip-sync-studio or /lip-sync-studio/ (a relative 'audio/...' would miss the folder name). */
const APP_BASE=new URL('../',document.currentScript.src);
if($('sampleMale'))$('sampleMale').onclick=()=>toggleSample('male',new URL('audio/sample-male.wav',APP_BASE).href,'Sample voice (Male)');
if($('sampleFemale'))$('sampleFemale').onclick=()=>toggleSample('female',new URL('audio/sample-female.wav',APP_BASE).href,'Sample voice (Female)');

function loop(){
  const t=playing&&audio?audio.currentTime:performance.now()/1000;
  const fromAudio=playing&&(env||env2),P=live.on?live.pose:fromAudio?(compare?poseOf('A',t):pose(t)):demoMode?demoPose(t):REST;   // live = microphone (js/live.js)
  const L=lidAt(t);lastP=P;lastL=L;lastT=t;sc.setTransform(K,0,0,K,0,0);draw(sc,cur,P,L,t);if(packing)drawPack(P,L,t);
  if(compare){sc2.setTransform(K,0,0,K,0,0);draw(sc2,cur,!live.on&&fromAudio?poseOf('B',t):P,L,t)}
  requestAnimationFrame(loop);
}

$('play').onclick=async()=>{
  demoMode=false;
  if(!userAudioData)return;
  ensureAudioGraph();
  if(activeSource==='user'&&playing){
    audio.pause();playing=false;updateBtnStates();return;
  }
  if(activeSource!=='user'){
    env=userAudioData.env;env2=userAudioData.env2;dur=userAudioData.dur;
    if(audio.src!==userAudioData.url)audio.src=userAudioData.url;
    audio.currentTime=0;
    activeSource='user';
  }
  await ctxA.resume();
  await audio.play();
  playing=true;
  updateBtnStates();
};

$('gif').onclick=async()=>{
  if(playing)$('play').click();
  const tr=!BG,S=288,step=.08,total=Math.floor(Math.min(dur,30)/step);
  const oc=document.createElement('canvas');oc.width=oc.height=S;
  const x=oc.getContext('2d',{willReadFrequently:true});x.setTransform(K,0,0,K,0,0);
  btns(false);msg('Preparing colors…');await tick();
  const samples=[];
  [[0,0,0],[.6,1,.3],[1,0,0],[.4,.5,0],[.2,0,.9]].forEach(([o,w,l],k)=>{
    draw(x,cur,{open:o,wide:w,teeth:o<.5?1:.3,loud:o},l,k*.9);const d=x.getImageData(0,0,S,S).data;
    for(let j=0;j<S*S;j+=7)if(d[j*4+3]>128)samples.push([d[j*4],d[j*4+1],d[j*4+2]]);
  });
  const pal=medianCut(samples),cache=new Map();if(tr)pal[255]=[0,0,0];
  const near=(r,g,b)=>{const key=(r>>3)<<10|(g>>3)<<5|(b>>3);let v=cache.get(key);
    if(v!==undefined)return v;let best=0,bd=1e9;
    for(let i=0;i<(tr?255:256);i++){const p=pal[i],dr=p[0]-r,dg=p[1]-g,db=p[2]-b,dd=dr*dr+dg*dg+db*db;if(dd<bd){bd=dd;best=i}}
    cache.set(key,best);return best};
  const frames=[];
  for(let f=0;f<total;f++){
    const t=f*step;draw(x,cur,pose(t),lidAt(t),t);
    const px=x.getImageData(0,0,S,S).data,idx=new Uint8Array(S*S);
    for(let j=0;j<S*S;j++)idx[j]=(tr&&px[j*4+3]<128)?255:near(px[j*4],px[j*4+1],px[j*4+2]);
    frames.push(idx);
    if(f%4===0){msg(`Building GIF… ${Math.round(f/total*100)}%`);await tick()}
  }
  save(gifBlob(frames,S,S,8,pal,tr),'lipsync-avatar.gif');btns(true);
  msg((tr?'Transparent GIF saved (GIF transparency is on/off, so edges can look slightly jagged; use the PNG for smooth edges). ':'GIF saved. ')+'GIFs cannot carry sound, so play your audio alongside it, or use the video export.');
};
async function hasAlpha(blob){            // decode a frame and look for see-through pixels
  const v=document.createElement('video');v.muted=true;v.src=URL.createObjectURL(blob);
  await new Promise(r=>{v.onloadeddata=r;v.onerror=r});await v.play().catch(()=>{});await new Promise(r=>setTimeout(r,250));
  const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(v,0,0,64,64);
  const d=g.getImageData(0,0,64,64).data;let t=0;for(let k=3;k<d.length;k+=4)if(d[k]<128)t++;
  v.pause();URL.revokeObjectURL(v.src);return t>40;
}
const showPrev=blob=>{const pv=$('vprev');pv.src=URL.createObjectURL(blob);pv.style.display='block';pv.classList.toggle('checker',!BG);pv.style.background=BG||''};
$('vid').onclick=async()=>{
  if(!window.MediaRecorder){msg('This browser cannot record video.');return}
  audio.pause();audio.currentTime=0;await ctxA.resume();
  const stream=new MediaStream([...stage.captureStream(30).getVideoTracks(),...dest.stream.getAudioTracks()]);
  const types=['video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus'].filter(t=>MediaRecorder.isTypeSupported(t));
  if(!types.length)types.push('');
  const recs=types.map(t=>{const r=new MediaRecorder(stream,t?{mimeType:t}:undefined),o={r,ch:[]};r.ondataavailable=e=>o.ch.push(e.data);
    o.done=new Promise(res=>r.onstop=res);return o});          // two encoders: one of them may keep transparency
  btns(false);msg(BG?'Recording in real time…':'Recording a transparent video in real time…');
  const end=async()=>{audio.removeEventListener('ended',end);await new Promise(r=>setTimeout(r,300));recs.forEach(o=>o.r.stop());await Promise.all(recs.map(o=>o.done));
    const blobs=recs.map(o=>new Blob(o.ch,{type:o.r.mimeType||'video/webm'}));
    if(BG){save(blobs[0],'lipsync-avatar.webm');showPrev(blobs[0]);msg('Video saved with sound. A preview is shown below.');btns(true);return}
    msg('Checking transparency…');let good=null;
    for(const b of blobs){if(await hasAlpha(b)){good=b;break}}
    if(good){save(good,'lipsync-avatar-transparent.webm');showPrev(good);msg('Transparent video saved (WebM with sound). It stays see-through in Chrome and Edge.')}
    else msg('Your browser cannot save transparency inside a video. Use "Download transparent player" instead: it works in any browser and keeps the background fully transparent.');
    btns(true)};
  audio.addEventListener('ended',end);recs.forEach(o=>o.r.start());playing=true;await audio.play();
};

/* ---------- transparent player: colour + matte packed side by side, rebuilt into real alpha in any browser ---------- */
const PR=360,pk=document.createElement('canvas'),px=pk.getContext('2d'),tmp=document.createElement('canvas'),tx=tmp.getContext('2d'),mt=document.createElement('canvas'),mx=mt.getContext('2d');
pk.width=PR*2;pk.height=PR;tmp.width=tmp.height=mt.width=mt.height=PR;
function drawPack(P,L,t){
  tx.setTransform(1,0,0,1,0,0);tx.clearRect(0,0,PR,PR);tx.setTransform(PR/240,0,0,PR/240,0,0);
  forceT=true;draw(tx,cur,P,L,t);forceT=false;
  px.fillStyle='#000';px.fillRect(0,0,PR*2,PR);px.drawImage(tmp,0,0);                 // left: colour over black
  mx.globalCompositeOperation='source-over';mx.clearRect(0,0,PR,PR);mx.drawImage(tmp,0,0);
  mx.globalCompositeOperation='source-in';mx.fillStyle='#fff';mx.fillRect(0,0,PR,PR);px.drawImage(mt,PR,0); // right: alpha matte
}
const PLAYER=String.raw`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Transparent avatar</title>
<style>html,body{margin:0;min-height:100%}body{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;min-height:100vh;font:15px system-ui,sans-serif;background:transparent}
canvas{max-width:100%;max-height:78vh;cursor:pointer}.ui{display:flex;gap:10px;align-items:center;flex-wrap:wrap;justify-content:center}
button{font:inherit;font-weight:600;border:0;border-radius:10px;padding:8px 14px;background:#5b4ce6;color:#fff;cursor:pointer}
.ck{background:conic-gradient(#d9d9e3 25%,#fff 0 50%,#d9d9e3 0 75%,#fff 0) 0 0/24px 24px}input[type=color]{width:40px;height:32px;padding:2px;border-radius:8px;border:1px solid #ccc}</style></head>
<body class="ck"><canvas id="c" width="__W__" height="__H__"></canvas>
<div class="ui" id="ui"><button id="p">▶ Play</button><label><input type="checkbox" id="lp"> Loop</label>
<label>Background <input type="color" id="bg" value="#ffffff"></label><button id="ckb">Checkerboard</button></div>
<video id="v" src="__SRC__" playsinline preload="auto" style="position:absolute;width:1px;height:1px;opacity:0"></video>
<script>
const v=document.getElementById('v'),c=document.getElementById('c'),x=c.getContext('2d'),W=__W__,H=__H__,p=document.getElementById('p');
const w=document.createElement('canvas');w.width=W*2;w.height=H;const wx=w.getContext('2d',{willReadFrequently:true}),out=x.createImageData(W,H);
function paint(){wx.drawImage(v,0,0,W*2,H);const s=wx.getImageData(0,0,W*2,H).data,d=out.data;
  for(let y=0;y<H;y++){let i=y*W*8,j=i+W*4,k=y*W*4;
    for(let n=0;n<W;n++,i+=4,j+=4,k+=4){const a=s[j];
      if(a<4){d[k]=d[k+1]=d[k+2]=d[k+3]=0;continue}
      const f=255/a;d[k]=Math.min(255,s[i]*f);d[k+1]=Math.min(255,s[i+1]*f);d[k+2]=Math.min(255,s[i+2]*f);d[k+3]=a}}
  x.putImageData(out,0,0)}
function tick(){paint();if(!v.paused)requestAnimationFrame(tick)}
v.addEventListener('loadeddata',()=>{v.currentTime=.05});v.addEventListener('seeked',paint);
v.addEventListener('play',()=>{p.textContent='⏸ Pause';tick()});v.addEventListener('pause',()=>{p.textContent='▶ Play'});
const toggle=()=>{if(v.paused){if(v.ended)v.currentTime=0;v.play()}else v.pause()};p.onclick=c.onclick=toggle;
document.getElementById('lp').onchange=e=>v.loop=e.target.checked;
document.getElementById('bg').oninput=e=>{document.body.classList.remove('ck');document.body.style.background=e.target.value};
document.getElementById('ckb').onclick=()=>{document.body.style.background='';document.body.classList.add('ck')};
if(location.hash==='#clean')document.getElementById('ui').style.display='none';   // add #clean to the link when embedding
`+'</scr'+'ipt></body></html>';
$('pl').onclick=async()=>{
  if(!window.MediaRecorder){msg('This browser cannot record video.');return}
  audio.pause();audio.currentTime=0;await ctxA.resume();
  const stream=new MediaStream([...pk.captureStream(30).getVideoTracks(),...dest.stream.getAudioTracks()]);
  const mt0=['video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm','video/mp4'].find(t=>MediaRecorder.isTypeSupported(t));
  const rec=new MediaRecorder(stream,mt0?{mimeType:mt0}:undefined),ch=[];rec.ondataavailable=e=>ch.push(e.data);
  rec.onstop=()=>{packing=false;const blob=new Blob(ch,{type:(rec.mimeType||'video/webm').split(';')[0]});
    const fr=new FileReader();fr.onload=()=>{
      const html=PLAYER.split('__W__').join(PR).split('__H__').join(PR).split('__SRC__').join(fr.result);
      save(new Blob([html],{type:'text/html'}),'transparent-avatar-player.html');
      msg('Saved transparent-avatar-player.html. Open it in any browser: the avatar is fully transparent, with sound, and you can pick any background colour. To embed it in a web page, use an iframe with #clean added to the file link.');btns(true)};
    fr.readAsDataURL(blob)};
  btns(false);msg('Recording the transparent player in real time…');
  const end=()=>{audio.removeEventListener('ended',end);setTimeout(()=>rec.stop(),300)};
  audio.addEventListener('ended',end);packing=true;rec.start();playing=true;await audio.play();
};
loadAvatars();renderThumbs();loop();
