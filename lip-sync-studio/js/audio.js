/* Audio analysis: turns speech into mouth shapes (FFT formants: F1 = jaw, F2 = lip spread/round). */
function fft(re,im){const n=re.length;
  for(let i=1,j=0;i<n;i++){let b=n>>1;for(;j&b;b>>=1)j^=b;j^=b;if(i<j){[re[i],re[j]]=[re[j],re[i]];[im[i],im[j]]=[im[j],im[i]]}}
  for(let len=2;len<=n;len<<=1){const ang=-T/len,wr=Math.cos(ang),wi=Math.sin(ang);
    for(let i=0;i<n;i+=len){let cr=1,ci=0;for(let k=0;k<len/2;k++){
      const a=i+k,b=a+len/2,tr=re[b]*cr-im[b]*ci,ti=re[b]*ci+im[b]*cr;
      re[b]=re[a]-tr;im[b]=im[a]-ti;re[a]+=tr;im[a]+=ti;const nr=cr*wr-ci*wi;ci=cr*wi+ci*wr;cr=nr}}}}
async function analyse(buf){
  const SR=16000,off=new OfflineAudioContext(1,Math.ceil(buf.duration*SR),SR),s=off.createBufferSource();
  s.buffer=buf;s.connect(off.destination);s.start();const d=(await off.startRendering()).getChannelData(0);
  const hop=SR/fps,N=512,n=Math.floor(d.length/hop),win=new Float32Array(N).map((_,i)=>.5-.5*Math.cos(T*i/(N-1)));
  const F=[];
  for(let f=0;f<n;f++){
    const re=new Float32Array(N),im=new Float32Array(N);let e=0;const st=f*hop|0;
    for(let i=0;i<N;i++){const v=(d[st+i]||0);e+=v*v;re[i]=v*win[i]}
    fft(re,im);const mag=new Float32Array(N/2);for(let k=0;k<N/2;k++)mag[k]=Math.hypot(re[k],im[k]);
    const sm=new Float32Array(N/2);for(let k=2;k<N/2-2;k++)sm[k]=(mag[k-2]+mag[k-1]+mag[k]+mag[k+1]+mag[k+2])/5;
    let f1=0,v1=0;for(let k=8;k<=32;k++)if(sm[k]>v1){v1=sm[k];f1=k}
    let f2=0,v2=0;for(let k=Math.max(29,f1+8);k<=90;k++)if(sm[k]>v2){v2=sm[k];f2=k}
    let hi=0,tot=1e-9;for(let k=6;k<N/2;k++){const p=mag[k]*mag[k];tot+=p;if(k>=128)hi+=p}
    F.push({rms:Math.sqrt(e/N),f1:f1*31.25,f2:(f2||60)*31.25,hi:hi/tot});
  }
  const med=k=>F.map((_,i)=>{const a=[F[Math.max(0,i-1)][k],F[i][k],F[Math.min(n-1,i+1)][k]].sort((p,q)=>p-q);return a[1]});
  const f1s=med('f1'),f2s=med('f2');
  const rs=F.map(x=>x.rms).sort((p,q)=>p-q),ref=rs[Math.floor(n*.92)]||1e-3,thr=ref*.07;
  const O=[],W=[],TE=[],L=[];let so=0,sw=.4,st=0,sl=0;
  const k=(ms,up)=>1-Math.exp(-1/(fps*ms/1000));
  F.forEach((x,i)=>{
    const lv=x.rms<thr?0:Math.min(1,Math.pow(x.rms/ref,.6));
    let o=0,w=.4,te=0;
    if(lv>0){
      if(x.hi>.5){o=.1+.12*lv;w=.6;te=1}                       // s, sh, f: teeth together
      else{const vow=clamp((f1s[i]-300)/500,0,1);               // F1: low = closed (ee, oo), high = open (aa)
        o=lv*(.3+.7*vow);w=clamp((f2s[i]-1250)/650,-1,1);       // F2: high = spread (ee), low = round (oo)
        if(w<-.3)o=Math.max(o,lv*.38);
        te=(o<.45&&w>.25)?1:.35*o}
    }
    so+=(o-so)*(o>so?k(35):k(75));sw+=(w-sw)*k(70);st+=(te-st)*k(55);sl+=(lv-sl)*k(120);
    O.push(so<.02?0:so);W.push(sw);TE.push(st);L.push(sl);
  });
  return{O,W,TE,L};
}
let env=null;
function poseAt(t){
  if(!env||!env.O.length)return REST;t=Math.max(0,t+.035);             // mouth leads the sound slightly, like real speech
  const p=clamp(t*fps,0,env.O.length-1),i=Math.floor(p),j=Math.min(env.O.length-1,i+1),f=p-i,m=a=>a[i]*(1-f)+a[j]*f;
  return{open:m(env.O),wide:m(env.W),teeth:m(env.TE),loud:m(env.L)};
}
function demoPose(t){            // synthetic vowels cycling a-e-o-m so Test Talking shows every shape
  const s=[[.9,0,0],[.35,1,1],[.55,-1,0],[0,.4,0],[.7,.2,0],[.12,.6,1]],q=t*3.2,i=Math.floor(q)%s.length,j=(i+1)%s.length,f=ss(.55,1,q%1);
  const lerp=(a,b)=>a+(b-a)*f;return{open:lerp(s[i][0],s[j][0]),wide:lerp(s[i][1],s[j][1]),teeth:lerp(s[i][2],s[j][2]),loud:.6};
}


