/* Audio analysis v2 (the "New" lip-sync method). Same output as audio.js, different maths:
   1. LPC (linear predictive coding, Levinson-Durbin) gives a smooth vocal-tract spectrum, so the first two
      formants F1/F2 are real resonances, not the loudest FFT bin (which can be a pitch harmonic).
   2. The vowel is a weighted blend of six vowel targets, chosen by distance in log-formant space.
   3. Fricatives (s, sh, f) are found from the high-frequency share of the signal (first-difference energy).
   4. A short dip in loudness between louder sounds is treated as lips pressed together (m, b, p).
   5. Loudness uses decibels against the speaker's own level, not a power curve.
   Needs render.js (clamp, fps) and audio.js to be loaded first. Names here start with V2 or end in V2. */
const V2_SR=16000,V2_N=400,V2_ORDER=14,V2_NF=160,V2_DF=31.25;   // 25 ms frame, 14 poles, 160 bins x 31.25 Hz = 0-5 kHz
const V2_VOW=[            // F1 Hz, F2 Hz, jaw open, lip spread (-1 round .. +1 wide), teeth
  [750,1250,.95, .15,.1],   // "aa" as in father
  [600,1350,.70, .10,.1],   // "uh" as in but
  [550,1800,.60, .70,.5],   // "eh" as in bed
  [300,2300,.22,1.00,1 ],   // "ee" as in see
  [450,1000,.55,-.60,0 ],   // "oh" as in go
  [320, 800,.25,-1.0,0 ],   // "oo" as in moon
];
let V2_TAB=null;          // cos/sin of each LPC term at each frequency, built once
function v2Tab(){
  if(V2_TAB)return V2_TAB;
  const c=[],s=[];
  for(let j=0;j<=V2_ORDER;j++){c.push(new Float32Array(V2_NF));s.push(new Float32Array(V2_NF))}
  for(let f=0;f<V2_NF;f++){const w=2*Math.PI*f*V2_DF/V2_SR;for(let j=0;j<=V2_ORDER;j++){c[j][f]=Math.cos(j*w);s[j][f]=Math.sin(j*w)}}
  return V2_TAB={c,s};
}
/* Levinson-Durbin: autocorrelation r[0..p] -> predictor a[0..p] (a[0]=1) */
function v2Lpc(r){
  const p=V2_ORDER,a=new Float64Array(p+1),t=new Float64Array(p+1);a[0]=1;let err=r[0];
  for(let i=1;i<=p;i++){
    let acc=r[i];for(let j=1;j<i;j++)acc+=a[j]*r[i-j];
    const k=-acc/err;t.set(a);for(let j=1;j<i;j++)a[j]=t[j]+k*t[i-j];a[i]=k;err*=1-k*k;if(err<=0)break;
  }
  return a;
}
/* The first two peaks of the LPC spectrum are F1 and F2. Returns [f1,f2] in Hz, or null if none found. */
function v2Formants(a){
  const {c,s}=v2Tab(),P=new Float32Array(V2_NF);
  for(let f=0;f<V2_NF;f++){let re=0,im=0;for(let j=0;j<=V2_ORDER;j++){re+=a[j]*c[j][f];im-=a[j]*s[j][f]}P[f]=1/(re*re+im*im+1e-12)}
  const pk=[];
  for(let f=1;f<V2_NF-1;f++)if(P[f]>P[f-1]&&P[f]>=P[f+1]){
    const d=P[f-1]-2*P[f]+P[f+1],sh=d?.5*(P[f-1]-P[f+1])/d:0;   // parabolic refinement between bins
    pk.push((f+sh)*V2_DF)}
  const f1=pk.find(x=>x>=200&&x<=1000);if(!f1)return null;
  const f2=pk.find(x=>x>=Math.max(700,f1+250)&&x<=3000);
  return[f1,f2||Math.min(2800,f1+700)];
}
const v2Med=(a,w)=>a.map((_,i)=>{const b=[];for(let j=Math.max(0,i-w);j<=Math.min(a.length-1,i+w);j++)b.push(a[j]);b.sort((p,q)=>p-q);return b[b.length>>1]});
const v2Pct=(a,q)=>{const b=Array.from(a).sort((p,q2)=>p-q2);return b[Math.floor((b.length-1)*q)]||0};

async function analyseV2(buf){
  const off=new OfflineAudioContext(1,Math.ceil(buf.duration*V2_SR),V2_SR),src=off.createBufferSource();
  src.buffer=buf;src.connect(off.destination);src.start();const d=(await off.startRendering()).getChannelData(0);
  const hop=V2_SR/fps,n=Math.max(1,Math.floor(d.length/hop)),win=new Float32Array(V2_N).map((_,i)=>.54-.46*Math.cos(2*Math.PI*i/(V2_N-1)));
  const rms=new Float32Array(n),hf=new Float32Array(n),f1=new Float32Array(n),f2=new Float32Array(n);
  const x=new Float32Array(V2_N),r=new Float64Array(V2_ORDER+1);let p1=500,p2=1500;
  for(let f=0;f<n;f++){
    const st=f*hop|0;let e=0,de=0;
    for(let i=0;i<V2_N;i++){const v=d[st+i]||0,pv=i?(d[st+i-1]||0):0;e+=v*v;de+=(v-pv)*(v-pv);x[i]=(v-.97*pv)*win[i]}   // pre-emphasis
    rms[f]=Math.sqrt(e/V2_N);hf[f]=e>1e-12?de/(4*e):0;
    for(let k=0;k<=V2_ORDER;k++){let s=0;for(let i=0;i+k<V2_N;i++)s+=x[i]*x[i+k];r[k]=s}
    r[0]=r[0]*1.0001+1e-9;                                   // white-noise correction keeps the filter stable
    const fm=rms[f]>1e-4?v2Formants(v2Lpc(r)):null;
    if(fm){p1=fm[0];p2=fm[1]}f1[f]=p1;f2[f]=p2;               // keep the last formants through failed frames
  }
  const F1=v2Med(Array.from(f1),2),F2=v2Med(Array.from(f2),2);
  const ref=v2Pct(rms,.92)||1e-3,thr=Math.max(v2Pct(rms,.1)*2,ref*.04);
  const mx=Array.from(rms).map((_,i)=>{let m=0;for(let j=Math.max(0,i-8);j<=Math.min(n-1,i+8);j++)m=Math.max(m,rms[j]);return m});
  const kf=ms=>1-Math.exp(-1/(fps*ms/1000));
  const O=[],W=[],TE=[],L=[];let so=0,sw=.4,st=0,sl=0;
  for(let i=0;i<n;i++){
    const db=20*Math.log10((rms[i]+1e-9)/ref),lv=rms[i]<thr?0:clamp((db+32)/32,0,1);
    let o=0,w=.4,te=0;
    if(lv>0){
      if(hf[i]>.22){o=.12+.1*lv;w=.6;te=1}                    // s, sh, f: teeth together
      else if(rms[i]<.3*mx[i]){o=0;w=.3;te=0}                 // lips pressed: m, b, p
      else{                                                   // vowel: blend of targets by log-formant distance
        let sum=0,a=0,b=0,c=0;
        V2_VOW.forEach(v=>{const d1=Math.log(F1[i]/v[0])/.25,d2=Math.log(F2[i]/v[1])/.2,q=d1*d1+d2*d2+.05,wt=1/(q*q);
          sum+=wt;a+=wt*v[2];b+=wt*v[3];c+=wt*v[4]});
        o=(a/sum)*(.45+.55*lv);w=b/sum;te=c/sum;
      }
    }
    so+=(o-so)*(o>so?kf(30):kf(70));sw+=(w-sw)*kf(65);st+=(te-st)*kf(50);sl+=(lv-sl)*kf(110);
    O.push(so<.02?0:so);W.push(sw);TE.push(st);L.push(sl);
  }
  return{O,W,TE,L};
}
let env2=null;
function poseAtV2(t){
  if(!env2||!env2.O.length)return REST;t=Math.max(0,t+.04);                    // mouth leads the sound slightly
  const p=clamp(t*fps,0,env2.O.length-1),i=Math.floor(p),j=Math.min(env2.O.length-1,i+1),f=p-i,m=a=>a[i]*(1-f)+a[j]*f;
  return{open:m(env2.O),wide:m(env2.W),teeth:m(env2.TE),loud:m(env2.L)};
}
