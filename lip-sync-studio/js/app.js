/* App: controls, background, playback and exports (PNG, GIF, video, transparent player). */
/* ---------- background: transparent or any colour ---------- */
const bgT=$('bgT'),bgC=$('bgC');
function setBG(v){BG=v;[stage,$('stage2')].filter(Boolean).forEach(s=>{s.style.background=v||'';s.classList.toggle('checker',!v)});bgT.setAttribute('aria-pressed',String(!v));
  if(v)bgC.value=v;
  document.querySelectorAll('.sw').forEach(b=>b.setAttribute('aria-pressed',String(!!v&&b.dataset.c.toLowerCase()===v.toLowerCase())))}
bgT.onclick=()=>setBG(null);bgC.oninput=()=>setBG(bgC.value);
document.querySelectorAll('.sw').forEach(b=>{b.style.background=b.dataset.c;b.onclick=()=>setBG(b.dataset.c)});
setBG(null);
/* ---------- canvas size: Default (square), 16:9 or 9:16. In 16:9 / 9:16 the avatar sits in one corner of the canvas ----------
   The avatar is always drawn by draw() into a 240-unit square; drawScene() places that square on the canvas.
   Every output (preview, video, transparent player, GIF, PNG) goes through drawScene(), so they all follow this choice. */
let LAY='1:1',CORNER='br',layBusy=false,popOn=false;               // LAY: '1:1' | '16:9' | '9:16'; CORNER: tl | tr | bl | br
const AVF=.55,MARG=.03;                                  // avatar side and edge gap, as a fraction of the shorter canvas side
/* [width,height]: sq = side of the default square canvas, long = longer side of a 16:9 / 9:16 canvas */
const layDims=(sq,long)=>LAY==='16:9'?[long,Math.round(long*9/16)]:LAY==='9:16'?[Math.round(long*9/16),long]:[sq,sq];
/* ---------- script text: the words appear on the 16:9 / 9:16 canvas in step with the audio (never on the square canvas) ----------
   The text uses the part of the canvas the avatar does not: beside it on 16:9, above or below it on 9:16. Words appear in
   proportion to how far the audio has played; when the text is longer than the space, it scrolls up a line at a time.
   Syntax (the text is drawn on the canvas, so the video, transparent player, GIF and PNG all carry it):
     # Title            a line whose first visible character is # is a title: centred at the top, stays until the next title
     [Heading]          text in square brackets is a heading: own line, larger, gold; the words after it, until the next
                        [heading], form one page. Text before the first [heading] has no heading.
     **bold**  *italic*  _italic_  ***bold italic***  ~~strike~~  `code`
     {red:text}  {#ff8800:text}   colour (any CSS colour name or hex); other styles can be nested inside
     [text](https://...)          link: drawn underlined in blue (a video or picture cannot be clicked, so the address is not shown)
     \* \_ \# \[ \{ ...           a backslash shows the next special character as it is */
const SAMPLE_TEXT='Hello! This is a quick demo. Watch how the avatar blinks, smiles and moves its lips in time with my voice. Everything runs right here in your browser.';
let capT=null;                                           // seconds played of the current audio; null = show no text (set every frame by loop())
const HEADC='#ffd54f',TITLEC='#80deea',LINKC='#64b5f6',CODEC='#ffe0b2',MONO='ui-monospace,Consolas,"Courier New",monospace';
const CAPC={key:'',secs:[],sp:{}};
/* Timing from the audio: shared/audio-sync.js (also used by video-maker) matches each sentence of the script to the pauses in the
   recording, so the words appear when they are spoken. Without it, or when the sentences do not line up with the pauses, the
   words are spread evenly over the audio by their number of letters. */
let SYNCM=null,curBuf=null,bufId=0;const PAUSEC={buf:null,p:null};
const useAudio=buf=>{curBuf=buf;bufId++};                // call whenever the audio being played changes
const audioPauses=()=>{
  if(!SYNCM||!curBuf)return null;
  if(PAUSEC.buf!==curBuf){PAUSEC.buf=curBuf;PAUSEC.p=SYNCM.findPauses(curBuf)}
  return PAUSEC.p;
};
const capPlain=w=>w.runs.map(r=>r.s).join('');
/* Give every body word the time it is spoken (as a share of the audio, 0..1), sentence by sentence. Returns false if it cannot. */
function capSyncWords(parts,total){
  const pz=audioPauses();if(!pz||!(total>0))return false;
  const sents=[];
  parts.forEach(p=>{let cur=null;p.bw.forEach(w=>{if(!cur){cur=[];sents.push(cur)}cur.push(w);if(/[.!?\u2026]["'\u201d\u2019)\]]*$/.test(capPlain(w)))cur=null})});
  const al=SYNCM.alignSentences(sents.map(s=>s.map(capPlain).join(' ')),pz,total);
  if(!al.speech)return false;
  sents.forEach((s,i)=>{
    const{a,b}=al.speech[i],L=s.reduce((n,w)=>n+w.len+1,0);let off=0;
    s.forEach(w=>{w.f=clamp((a+off/L*(b-a))/total,0,1);off+=w.len+1})});
  return true;
}
const CAPB={body:{w:600,m:1,col:'#fff'},head:{w:800,m:1.3,col:HEADC},title:{w:900,m:1.6,col:TITLEC}};   // weight, size multiplier, colour
const runFont=(st,fs,b)=>st.code?'600 '+fs*b.m*.9+'px '+MONO:(st.i?'italic ':'')+(st.b?900:b.w)+' '+fs*b.m+'px system-ui,sans-serif';
const CAPESC='\\*_~`{}[]#';
/* index of the marker that closes the one opened just before `from` (not escaped, not glued to a space), or -1 */
function capClose(s,from,mk){
  for(let i=s.indexOf(mk,from);i>=0;i=s.indexOf(mk,i+1)){
    if(s[i-1]==='\\'||i<=from||/\s/.test(s[i-1]))continue;
    if(mk.length===1&&(s[i+1]===mk||s[i-1]===mk))continue;
    if(mk==='_'&&/\w/.test(s[i+1]||''))continue;
    return i}
  return -1;
}
/* text -> runs [{s,st}] where st = {b,i,s,code,link,col}: the inline syntax above */
function capParse(s,st){
  const out=[];let buf='';
  const flush=()=>{if(buf){out.push({s:buf,st});buf=''}};
  const sub=(inner,ch)=>{flush();out.push(...capParse(inner,Object.assign({},st,ch)))};
  for(let i=0;i<s.length;){
    const c=s[i],nx=s[i+1];let m,mk=null;
    if(c==='\\'&&nx&&CAPESC.includes(nx)){buf+=nx;i+=2;continue}
    if(c==='*')mk=s.startsWith('***',i)?'***':s.startsWith('**',i)?'**':'*';
    else if(c==='~'&&nx==='~')mk='~~';
    else if(c==='_'&&!/\w/.test(s[i-1]||''))mk='_';
    if(mk){
      const a=i+mk.length,k=a<s.length&&!/\s/.test(s[a])?capClose(s,a,mk):-1;
      if(k>0){sub(s.slice(a,k),mk==='***'?{b:1,i:1}:mk==='**'?{b:1}:mk==='~~'?{s:1}:{i:1});i=k+mk.length;continue}
    }else if(c==='`'){
      const k=s.indexOf('`',i+1);
      if(k>i+1){flush();out.push({s:s.slice(i+1,k),st:Object.assign({},st,{code:1})});i=k+1;continue}
    }else if(c==='['&&(m=/^\[([^\]]+)\]\(([^)\s]*)\)/.exec(s.slice(i)))){
      sub(m[1],{link:1});i+=m[0].length;continue;
    }else if(c==='{'&&(m=/^\{([#\w]+):/.exec(s.slice(i)))&&CSS.supports('color',m[1])){
      let d=1,j=i+m[0].length;
      for(;j<s.length;j++){if(s[j]==='\\'){j++;continue}if(s[j]==='{')d++;else if(s[j]==='}'&&--d===0)break}
      if(j<s.length){sub(s.slice(i+m[0].length,j),{col:m[1]});i=j+1;continue}
    }
    buf+=c;i++;
  }
  flush();return out;
}
/* runs -> words [{runs:[{s,st,font,w}],w,len}]: a word is whatever sits between spaces, so **bo**ld stays one word */
function capWords(c,runs,fs,b){
  const words=[];let cur=null;
  runs.forEach(r=>r.s.split(/(\s+)/).forEach(pc=>{
    if(!pc)return;
    if(/^\s+$/.test(pc)){cur=null;return}
    if(!cur){cur={runs:[],w:0,len:0};words.push(cur)}
    const font=runFont(r.st,fs,b);c.font=font;
    const w=c.measureText(pc).width+(r.st.code?fs*.2:0);   // code gets a little padding either side
    cur.runs.push({s:pc,st:r.st,font,w});cur.w+=w;cur.len+=pc.length}));
  return words;
}
function capWrap(words,maxW,sp){                         // words -> lines of words that fit maxW
  const lines=[];let ln=[],w=0;
  words.forEach(wd=>{const ww=wd.w+sp;
    if(ln.length&&w+ww>maxW){lines.push(ln);ln=[];w=0}
    ln.push(wd);w+=ww});
  if(ln.length)lines.push(ln);
  return lines;
}
const capLineW=(ln,sp)=>ln.reduce((n,w)=>n+w.w,0)+sp*(ln.length-1);
/* Split the script into pages [{title, head: heading lines or [], body: wrapped lines, f: where the page starts (0..1)}].
   f = share of the body words before it, so the timing follows the spoken words (headings and titles take no time of their own). */
function capLayout(c,txt,fs,maxW){
  const key=txt+'|'+fs+'|'+maxW+'|'+bufId+(SYNCM?1:0);if(CAPC.key===key)return CAPC.secs;
  const spOf=b=>{c.font=runFont({},fs,b);return c.measureText(' ').width};
  const sp={body:spOf(CAPB.body),head:spOf(CAPB.head),title:spOf(CAPB.title)};
  const parts=[];let head=null,title=null,pend=false;
  const push=(body,final)=>{                              // close the page: its heading, the current title and the words
    const bw=capWords(c,capParse(body,{}),fs,CAPB.body);
    if(head||bw.length||(final&&pend)){parts.push({h:head,t:title,bw});head=null;pend=false}};
  const addText=t=>{                                      // text that may hold [headings] (a [text](link) is not a heading)
    const re=/\[([^\]]+)\](?!\()/g;let last=0,m;
    while((m=re.exec(t))){push(t.slice(last,m.index));head=capWords(c,capParse(m[1].trim(),{}),fs,CAPB.head);last=re.lastIndex}
    push(t.slice(last))};                                 // (a title with nothing after it still gets a page, see below)
  let chunk='';
  txt.split(/\r?\n/).forEach(ln=>{
    const m=/^\s*#+\s*(.*)$/.exec(ln);                    // first visible character is # -> title line
    if(m){addText(chunk);chunk='';const t=m[1].trim();title=t?capWords(c,capParse(t,{}),fs,CAPB.title):null;pend=true}
    else chunk+=ln+'\n'});
  addText(chunk);if(pend)push('',true);
  const tot=parts.reduce((n,p)=>n+p.bw.reduce((a,w)=>a+w.len+1,0),0)||1;let pos=0;
  parts.forEach(p=>p.bw.forEach(w=>{w.f=pos/tot;pos+=w.len+1}));   // spread over the audio by letters (the fallback)
  capSyncWords(parts,dur);                                          // better: by the pauses in the audio
  let lastF=0;
  const tl=new Map(),secs=parts.map(p=>{
    const s={f:p.bw.length?p.bw[0].f:lastF,title:[],head:[],body:[]};
    if(p.t){if(!tl.has(p.t))tl.set(p.t,capWrap(p.t,maxW,sp.title));s.title=tl.get(p.t)}
    if(p.h)s.head=capWrap(p.h,maxW,sp.head);
    if(p.bw.length)lastF=p.bw[p.bw.length-1].f;
    s.body=capWrap(p.bw,maxW,sp.body);
    return s});
  CAPC.key=key;CAPC.secs=secs;CAPC.sp=sp;return secs;
}
/* Draw one line of words starting at x (top of the text at y); every run keeps its own font, colour and decoration. */
function capDrawLine(c,ws,x,y,fs,b,sp){
  const lh=fs*b.m,bar=(bx,by,bw,bh,col)=>{c.fillStyle='rgba(0,0,0,.85)';c.fillRect(bx-1,by-1,bw+2,bh+2);c.fillStyle=col;c.fillRect(bx,by,bw,bh)};
  c.lineWidth=fs*(.1+.1*b.m);
  ws.forEach((wd,i)=>{
    if(i)x+=sp;
    wd.runs.forEach(r=>{
      const st=r.st,col=st.col||(st.link?LINKC:st.code?CODEC:b.col),pad=st.code?fs*.1:0,tx=x+pad,tw=r.w-2*pad;
      c.font=r.font;
      if(st.code){c.fillStyle='rgba(20,20,30,.85)';c.fillRect(x,y-lh*.04,r.w,lh*1.2)}
      c.strokeText(r.s,tx,y);c.fillStyle=col;c.fillText(r.s,tx,y);
      if(st.b)c.fillText(r.s,tx+fs*.03,y);                // extra pass: bold shows even in fonts that have only one heavy weight
      if(st.link)bar(tx,y+lh*1.02,tw,Math.max(2,lh*.07),col);
      if(st.s)bar(tx,y+lh*.55,tw,Math.max(2,lh*.07),col);
      x+=r.w});
  });
}
function drawCaption(c,W,H,s,g,ct){
  const txt=$('script').value.trim();if(!txt||!(dur>0))return;
  const fs=Math.round(Math.min(W,H)*.066),lh=Math.round(fs*1.35),hl=Math.round(fs*1.3*1.35),tl=Math.round(fs*1.6*1.35),gap=Math.round(fs*.35);
  let x0=g,x1=W-g,y0=g,y1=H-g;                           // free area = canvas minus the avatar's corner
  if(W>H){if(CORNER[1]==='r')x1=W-s-2*g;else x0=s+2*g}else{if(CORNER[0]==='t')y0=s+2*g;else y1=H-s-2*g}
  const secs=capLayout(c,txt,fs,x1-x0),sp=CAPC.sp,p=clamp(ct/dur,0,1);
  let k=-1;secs.forEach((q,i)=>{if(q.f<=p)k=i});         // the page being spoken now
  if(k<0)return;
  const q=secs[k],titleH=q.title.length?q.title.length*tl+gap:0,headH=q.head.length?q.head.length*hl+gap:0,y2=y0+titleH,
    maxLines=Math.max(1,Math.floor((y1-y2-headH)/lh)),n=Math.min(q.body.length,maxLines);
  let last=-1;q.body.forEach((ln,i)=>{if(ln[0].f<=p)last=i});   // body line holding the newest word
  const first=Math.max(0,last-maxLines+1),top=W>H?y2+(y1-y2-headH-n*lh)/2:y2;
  c.setTransform(1,0,0,1,0,0);c.textBaseline='top';c.textAlign='left';c.lineJoin='round';c.strokeStyle='rgba(0,0,0,.85)';   // white / gold with a dark outline reads on any background
  let y=y0;
  q.title.forEach(ln=>{                                   // title: top middle, biggest
    capDrawLine(c,ln,(x0+x1)/2-capLineW(ln,sp.title)/2,y,fs,CAPB.title,sp.title);y+=tl});
  y=top;
  q.head.forEach((ln,i)=>{                               // heading: own line(s), bigger, gold, with an underline bar
    capDrawLine(c,ln,x0,y,fs,CAPB.head,sp.head);
    if(i===q.head.length-1){const bw=Math.min(x1-x0,capLineW(ln,sp.head)),by=y+Math.round(fs*1.3*1.15),bh=Math.max(3,Math.round(fs*.1));
      c.fillStyle='rgba(0,0,0,.85)';c.fillRect(x0-2,by-2,bw+4,bh+4);c.fillStyle=HEADC;c.fillRect(x0,by,bw,bh)}
    y+=hl});
  y=top+headH;
  for(let i=first;i<=last;i++){
    capDrawLine(c,q.body[i].filter(w=>w.f<=p),x0,y,fs,CAPB.body,sp.body);y+=lh;
  }
}

function drawScene(c,W,H,P,L,t,ct=capT){
  c.setTransform(1,0,0,1,0,0);
  if(LAY==='1:1'){c.setTransform(W/240,0,0,W/240,0,0);draw(c,cur,P,L,t);return}
  c.clearRect(0,0,W,H);const bgc=forceT?null:BG;if(bgc){c.fillStyle=bgc;c.fillRect(0,0,W,H)}
  const m=Math.min(W,H),s=Math.round(m*AVF),g=Math.round(m*MARG);
  c.setTransform(s/240,0,0,s/240,CORNER[1]==='l'?g:W-s-g,CORNER[0]==='t'?g:H-s-g);
  draw(c,cur,P,L,t);
  if(ct!=null)drawCaption(c,W,H,s,g,ct);
}
function applyLayout(){
  const[w,h]=popOn?layDims(720,1280):layDims(288,960);   // a bigger picture while the popup is open, so it stays sharp
  if(stage.width!==w||stage.height!==h){stage.width=w;stage.height=h}
  stage.style.aspectRatio=w+'/'+h;stage.style.setProperty('--ar',w/h);stage.classList.toggle('v916',LAY==='9:16');
  $('popup').disabled=layBusy;
  document.querySelectorAll('.lay[data-ar]').forEach(b=>{b.setAttribute('aria-pressed',String(b.dataset.ar===LAY));b.disabled=layBusy});
  document.querySelectorAll('.lay[data-c]').forEach(b=>{b.setAttribute('aria-pressed',String(b.dataset.c===CORNER&&LAY!=='1:1'));b.disabled=layBusy||LAY==='1:1'});
}
document.querySelectorAll('.lay[data-ar]').forEach(b=>b.onclick=()=>{LAY=b.dataset.ar;applyLayout()});
document.querySelectorAll('.lay[data-c]').forEach(b=>b.onclick=()=>{CORNER=b.dataset.c;applyLayout()});
applyLayout();
$('png').onclick=()=>{const[W,H]=layDims(960,1920),oc=document.createElement('canvas');oc.width=W;oc.height=H;const x=oc.getContext('2d');
  drawScene(x,W,H,lastP||REST,lastL,lastT);
  oc.toBlob(b=>{save(b,'avatar'+(BG?'':'-transparent')+'.png');msg(BG?'PNG saved.':'Transparent PNG saved (smooth edges, works on any background).')})};

/* ---------- UI ---------- */
let cur=AV[0],demoMode=false,dur=0,playing=false;
let activeSource=null,userAudioData=null,lastSource=null;   // lastSource: 'male' | 'female' | 'user', kept while paused so the popup can resume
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
const btns=on=>{['gif','vid','pl'].forEach(k=>$(k).disabled=!on);layBusy=!on;if(!on)setPop(false);applyLayout()};   // the canvas size is locked while an export runs
function updateBtnStates(){
  if($('sampleMale'))$('sampleMale').setAttribute('aria-pressed',String(activeSource==='male'&&playing));
  if($('sampleFemale'))$('sampleFemale').setAttribute('aria-pressed',String(activeSource==='female'&&playing));
  $('play').disabled=!userAudioData;
  $('play').textContent=(activeSource==='user'&&playing)?'⏸ Pause':'▶ Play';
  $('pp_play').textContent=playing?'⏸ Pause':'▶ Play';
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
  if($('script').value.trim()===SAMPLE_TEXT)$('script').value='';   // the sample's script does not belong to your audio
  userAudioData={buf,url:srcUrl,name:label,env:e1,env2:e2,dur:buf.duration};lastSource='user';
  env=e1;env2=e2;dur=buf.duration;useAudio(buf);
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
    env=hasMethodUI?await analyse(buf):null;env2=await analyseV2(buf);dur=buf.duration;useAudio(buf);
    $('script').value=SAMPLE_TEXT;
    const blob=new Blob([ab],{type:'audio/wav'});
    audio.pause();
    audio.src=URL.createObjectURL(blob);
    audio.currentTime=0;
    activeSource=lastSource=type;
    await ctxA.resume();
    await audio.play();
    playing=true;
    updateBtnStates();autoPop();
    btns(true);
    msg(`Playing ${name}. The avatar lips move to the speech!`);
  }catch(err){console.error(err);msg(`Could not load ${name}.`)}
}

/* Sample files are found relative to this script (/lip-sync-studio/js/app.js), not to the page address, so they load
   whether the page is opened as /lip-sync-studio or /lip-sync-studio/ (a relative 'audio/...' would miss the folder name). */
const APP_BASE=new URL('../',document.currentScript.src);
import(new URL('../shared/audio-sync.js',APP_BASE).href).then(m=>{SYNCM=m}).catch(err=>console.warn('audio-sync not loaded; the script text is timed by letters only',err));
if($('sampleMale'))$('sampleMale').onclick=()=>toggleSample('male',new URL('audio/sample-male.wav',APP_BASE).href,'Sample voice (Male)');
if($('sampleFemale'))$('sampleFemale').onclick=()=>toggleSample('female',new URL('audio/sample-female.wav',APP_BASE).href,'Sample voice (Female)');

function loop(){
  const t=playing&&audio?audio.currentTime:performance.now()/1000;
  const fromAudio=playing&&(env||env2),P=live.on?live.pose:fromAudio?(compare?poseOf('A',t):pose(t)):demoMode?demoPose(t):REST;   // live = microphone (js/live.js)
  capT=!live.on&&(playing||audio.currentTime>0)?audio.currentTime:null;   // text stays (full) after the audio ends, and when paused
  const L=lidAt(t);lastP=P;lastL=L;lastT=t;drawScene(sc,stage.width,stage.height,P,L,t);if(packing)drawPack(P,L,t);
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
    env=userAudioData.env;env2=userAudioData.env2;dur=userAudioData.dur;useAudio(userAudioData.buf);
    if(audio.src!==userAudioData.url)audio.src=userAudioData.url;
    audio.currentTime=0;
    activeSource='user';
  }
  await ctxA.resume();
  await audio.play();
  playing=true;lastSource='user';
  updateBtnStates();autoPop();
};

/* ---------- popup: the preview fills the window while audio plays ----------
   The Popup box means "open it when audio plays". The same canvas is restyled (body.pop in css/style.css), so audio, avatar and text
   carry on without a break. A bar gives Pause / Stop / Close; Close (or Esc) also unticks the box. On a phone the browser's own
   full screen is used too, where it allows it (iPhone Safari does not, so the window-sized overlay is what always works).
   It closes by itself when an export starts, because the exports record the canvas at its normal size. */
function setPop(on){
  if(on&&layBusy)return;
  if(on===popOn)return;
  popOn=on;document.body.classList.toggle('pop',on);applyLayout();
  if(on){
    $('pp_play').focus({preventScroll:true});
    if(document.fullscreenEnabled&&matchMedia('(max-width:740px)').matches)$('stages').requestFullscreen({navigationUI:'hide'}).catch(()=>{});
  }else if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});
}
function autoPop(){if($('popup').checked)setPop(true)}
function closePop(){$('popup').checked=false;setPop(false);$('popup').focus({preventScroll:true})}
$('popup').onchange=()=>{if($('popup').checked){if(playing)setPop(true)}else setPop(false)};
$('pp_close').onclick=closePop;
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&popOn&&!document.fullscreenElement)closePop()});
$('pp_play').onclick=async()=>{
  if(playing){audio.pause();playing=false;updateBtnStates();return}
  if(!audio.getAttribute('src'))return;                   // nothing loaded yet
  ensureAudioGraph();activeSource=activeSource||lastSource;
  await ctxA.resume();await audio.play();playing=true;updateBtnStates();
};
$('pp_stop').onclick=()=>{
  audio.pause();audio.currentTime=0;playing=false;
  if(activeSource!=='user')activeSource=null;             // same as pausing a sample voice
  updateBtnStates();
};

$('gif').onclick=async()=>{
  if(playing)$('play').click();
  const tr=!BG,[W,H]=layDims(288,480),step=.08,total=Math.floor(Math.min(dur,30)/step);
  const oc=document.createElement('canvas');oc.width=W;oc.height=H;
  const x=oc.getContext('2d',{willReadFrequently:true});
  btns(false);msg('Preparing colors…');await tick();
  const samples=[];
  [[0,0,0],[.6,1,.3],[1,0,0],[.4,.5,0],[.2,0,.9]].forEach(([o,w,l],k)=>{
    drawScene(x,W,H,{open:o,wide:w,teeth:o<.5?1:.3,loud:o},l,k*.9,dur);const d=x.getImageData(0,0,W,H).data;   // dur = all the text, so its colours are in the palette
    for(let j=0;j<W*H;j+=7)if(d[j*4+3]>128)samples.push([d[j*4],d[j*4+1],d[j*4+2]]);
  });
  const pal=medianCut(samples),cache=new Map();if(tr)pal[255]=[0,0,0];
  const near=(r,g,b)=>{const key=(r>>3)<<10|(g>>3)<<5|(b>>3);let v=cache.get(key);
    if(v!==undefined)return v;let best=0,bd=1e9;
    for(let i=0;i<(tr?255:256);i++){const p=pal[i],dr=p[0]-r,dg=p[1]-g,db=p[2]-b,dd=dr*dr+dg*dg+db*db;if(dd<bd){bd=dd;best=i}}
    cache.set(key,best);return best};
  const frames=[];
  for(let f=0;f<total;f++){
    const t=f*step;drawScene(x,W,H,pose(t),lidAt(t),t,t);
    const px=x.getImageData(0,0,W,H).data,idx=new Uint8Array(W*H);
    for(let j=0;j<W*H;j++)idx[j]=(tr&&px[j*4+3]<128)?255:near(px[j*4],px[j*4+1],px[j*4+2]);
    frames.push(idx);
    if(f%4===0){msg(`Building GIF… ${Math.round(f/total*100)}%`);await tick()}
  }
  save(gifBlob(frames,W,H,8,pal,tr),'lipsync-avatar.gif');btns(true);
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
  setPop(false);                                          // record the canvas at its normal size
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
let PW=360,PH=360;                                       // size of one half of the packed picture; set from the canvas size by sizePack()
const pk=document.createElement('canvas'),px=pk.getContext('2d'),tmp=document.createElement('canvas'),tx=tmp.getContext('2d'),mt=document.createElement('canvas'),mx=mt.getContext('2d');
function sizePack(){[PW,PH]=layDims(360,640);pk.width=PW*2;pk.height=PH;tmp.width=mt.width=PW;tmp.height=mt.height=PH}
sizePack();
function drawPack(P,L,t){
  tx.setTransform(1,0,0,1,0,0);tx.clearRect(0,0,PW,PH);
  forceT=true;drawScene(tx,PW,PH,P,L,t);forceT=false;
  px.fillStyle='#000';px.fillRect(0,0,PW*2,PH);px.drawImage(tmp,0,0);                 // left: colour over black
  mx.globalCompositeOperation='source-over';mx.clearRect(0,0,PW,PH);mx.drawImage(tmp,0,0);
  mx.globalCompositeOperation='source-in';mx.fillStyle='#fff';mx.fillRect(0,0,PW,PH);px.drawImage(mt,PW,0); // right: alpha matte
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
  setPop(false);
  audio.pause();audio.currentTime=0;await ctxA.resume();sizePack();
  const stream=new MediaStream([...pk.captureStream(30).getVideoTracks(),...dest.stream.getAudioTracks()]);
  const mt0=['video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm','video/mp4'].find(t=>MediaRecorder.isTypeSupported(t));
  const rec=new MediaRecorder(stream,mt0?{mimeType:mt0}:undefined),ch=[];rec.ondataavailable=e=>ch.push(e.data);
  rec.onstop=()=>{packing=false;const blob=new Blob(ch,{type:(rec.mimeType||'video/webm').split(';')[0]});
    const fr=new FileReader();fr.onload=()=>{
      const html=PLAYER.split('__W__').join(PW).split('__H__').join(PH).split('__SRC__').join(fr.result);
      save(new Blob([html],{type:'text/html'}),'transparent-avatar-player.html');
      msg('Saved transparent-avatar-player.html. Open it in any browser: the avatar is fully transparent, with sound, and you can pick any background colour. To embed it in a web page, use an iframe with #clean added to the file link.');btns(true)};
    fr.readAsDataURL(blob)};
  btns(false);msg('Recording the transparent player in real time…');
  const end=()=>{audio.removeEventListener('ended',end);setTimeout(()=>rec.stop(),300)};
  audio.addEventListener('ended',end);packing=true;rec.start();playing=true;await audio.play();
};
loadAvatars();renderThumbs();loop();
