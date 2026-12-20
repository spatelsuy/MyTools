/* Record from the microphone: the avatar lip-syncs live while you speak.
   When you stop, the recording is loaded like an uploaded file, so Play and all exports work on it.
   Uses the same mouth-shape rules as analyse() in audio.js (keep the two in sync). */
const live={on:false,pose:{open:0,wide:.4,teeth:0,loud:0}};
(function(){
  const MAX_SEC=300;                                   // auto-stop after 5 minutes
  let stream=null,actx=null,an=null,rec=null,chunks=[],timer=null,raf=0,lastBlob=null,lastName='recording.webm';
  let tAccum=0,tResume=0,paused=false;

  function elapsedSecs(){
    return tAccum+(paused?0:(performance.now()-tResume)/1000);
  }

  function pauseRec(){
    if(!live.on||!rec||rec.state!=='recording')return;
    try{rec.pause()}catch(e){}
    tAccum+=(performance.now()-tResume)/1000;
    paused=true;
    live.pose.open=0;live.pose.loud=0;
    if($('pauserec')){$('pauserec').textContent='▶ Resume';$('pauserec').setAttribute('aria-pressed','true')}
    msg('Recording paused. Press Resume to continue.');
  }

  function resumeRec(){
    if(!live.on||!rec||rec.state!=='paused')return;
    try{rec.resume()}catch(e){}
    tResume=performance.now();
    paused=false;
    if($('pauserec')){$('pauserec').textContent='⏸ Pause';$('pauserec').setAttribute('aria-pressed','false')}
    msg('Recording… speak and the avatar follows your voice. Press Stop when you are done.');
  }

  function togglePause(){
    if(paused)resumeRec();
    else pauseRec();
  }

  function targets(lv,f1,f2,hi){
    let o=0,w=.4,te=0;
    if(lv>0){
      if(hi>.5){o=.1+.12*lv;w=.6;te=1}                                   // s, sh, f
      else{const vow=clamp((f1-300)/500,0,1);o=lv*(.3+.7*vow);w=clamp((f2-1250)/650,-1,1);
        if(w<-.3)o=Math.max(o,lv*.38);te=(o<.45&&w>.25)?1:.35*o}
    }
    return[o,w,te];
  }

  function makeStepper(){
    const N=2048,buf=new Float32Array(N),win=new Float32Array(N).map((_,i)=>.5-.5*Math.cos(T*i/(N-1)));
    const binHz=actx.sampleRate/N,bin=hz=>Math.max(1,Math.round(hz/binHz)),hw=Math.max(1,Math.round(75/binHz));
    let ref=.03,nf=.002,so=0,sw=.4,st=0,sl=0,last=performance.now();
    return function step(){
      if(paused){live.pose.open=0;live.pose.loud=0;return}
      an.getFloatTimeDomainData(buf);
      const now=performance.now(),dt=Math.min(100,now-last);last=now;
      const re=new Float32Array(N),im=new Float32Array(N);let e=0;
      for(let i=0;i<N;i++){e+=buf[i]*buf[i];re[i]=buf[i]*win[i]}
      const rms=Math.sqrt(e/N);fft(re,im);
      const half=N/2,mag=new Float32Array(half);for(let k=0;k<half;k++)mag[k]=Math.hypot(re[k],im[k]);
      const sm=new Float32Array(half);
      for(let k=hw;k<half-hw;k++){let s=0;for(let j=-hw;j<=hw;j++)s+=mag[k+j];sm[k]=s/(2*hw+1)}
      let f1=0,v1=0;for(let k=bin(250);k<=bin(1000);k++)if(sm[k]>v1){v1=sm[k];f1=k}
      let f2=0,v2=0;for(let k=Math.max(bin(900),f1+bin(250));k<=bin(2800);k++)if(sm[k]>v2){v2=sm[k];f2=k}
      let hi=0,tot=1e-9;for(let k=bin(190);k<=Math.min(half-1,bin(8000));k++){const p=mag[k]*mag[k];tot+=p;if(k>=bin(4000))hi+=p}
      // adaptive loudness reference and noise floor, so quiet and loud microphones both work
      ref=Math.max(.02,rms>ref?rms:ref*(1-.03*dt/1000));
      nf=Math.max(.0005,Math.min(rms,nf*(1+.3*dt/1000)));
      const thr=Math.max(ref*.07,nf*2.5),lv=rms<thr?0:Math.min(1,Math.pow(rms/ref,.6));
      const [o,w,te]=targets(lv,f1?f1*binHz:1875,f2?f2*binHz:1875,hi/tot);
      const k=ms=>1-Math.exp(-dt/ms);
      so+=(o-so)*(o>so?k(35):k(75));sw+=(w-sw)*k(70);st+=(te-st)*k(55);sl+=(lv-sl)*k(120);
      const p=live.pose;p.open=so<.02?0:so;p.wide=sw;p.teeth=st;p.loud=sl;
    };
  }

  function fmt(s){return Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0')}

  async function start(){
    if(!(navigator.mediaDevices&&navigator.mediaDevices.getUserMedia&&window.MediaRecorder)){
      msg('Microphone recording is not available in this browser. It needs HTTPS and a recent browser.');return}
    if(playing&&audio){audio.pause();playing=false;if(typeof updateBtnStates==='function')updateBtnStates()}
    demoMode=false;
    try{stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}})}
    catch(err){msg(err&&err.name==='NotFoundError'?'No microphone was found.':'Microphone access was blocked. Allow it in the browser address bar, then try again.');return}
    actx=new AudioContext();await actx.resume();
    an=actx.createAnalyser();an.fftSize=2048;an.smoothingTimeConstant=0;
    actx.createMediaStreamSource(stream).connect(an);                  // analysis only: nothing is played back, so no echo
    const mime=['audio/webm;codecs=opus','audio/ogg;codecs=opus','audio/mp4'].find(t=>MediaRecorder.isTypeSupported(t));
    lastName='recording.'+(mime&&mime.startsWith('audio/mp4')?'m4a':mime&&mime.startsWith('audio/ogg')?'ogg':'webm');
    chunks=[];rec=new MediaRecorder(stream,mime?{mimeType:mime}:undefined);
    rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
    rec.onstop=finish;rec.start(250);
    const step=makeStepper();live.on=true;btns(false);
    tAccum=0;tResume=performance.now();paused=false;
    if($('pauserec')){$('pauserec').hidden=false;$('pauserec').textContent='⏸ Pause';$('pauserec').setAttribute('aria-pressed','false')}
    $('rec').textContent='■ Stop recording';$('rec').classList.add('on');$('saverec').hidden=true;
    msg('Recording… speak and the avatar follows your voice. Press Stop when you are done.');
    timer=setInterval(()=>{const s=elapsedSecs();$('rect').textContent=fmt(s);if(s>=MAX_SEC)stop()},250);
    const tick=()=>{if(!live.on)return;step();raf=requestAnimationFrame(tick)};tick();
  }

  function stop(){
    if(!live.on)return;live.on=false;cancelAnimationFrame(raf);clearInterval(timer);
    paused=false;
    if($('pauserec')){$('pauserec').hidden=true;$('pauserec').textContent='⏸ Pause';$('pauserec').setAttribute('aria-pressed','false')}
    try{rec.stop()}catch(e){}
    stream.getTracks().forEach(t=>t.stop());try{actx.close()}catch(e){}
    live.pose.open=0;live.pose.loud=0;
    $('rec').textContent='Record from microphone';$('rec').classList.remove('on');
  }

  async function finish(){
    const secs=elapsedSecs();
    const blob=new Blob(chunks,{type:(rec.mimeType||'audio/webm').split(';')[0]});
    if(secs<.7||!blob.size){msg('That recording was too short. Please try again.');btns(!!(env||env2));return}
    lastBlob=blob;$('saverec').hidden=false;
    const file=new File([blob],lastName,{type:blob.type});
    await $('file').onchange({target:{files:[file]}});               // load it exactly like an uploaded file
  }

  $('rec').onclick=()=>live.on?stop():start();
  if($('pauserec'))$('pauserec').onclick=togglePause;
  $('saverec').onclick=()=>{if(lastBlob)save(lastBlob,lastName)};
})();
