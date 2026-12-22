/* Rendering: avatar drawing, blinking, mouth shapes and head movement. */
const $=id=>document.getElementById(id);
const stage=$('stage'),sc=stage.getContext('2d',{willReadFrequently:true});
const K=1.2,T=Math.PI*2,fps=50;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const ss=(a,b,x)=>{const u=clamp((x-a)/(b-a),0,1);return u*u*(3-2*u)};
const CROP={x:17,y:40,s:340};           // square crop of the portrait (close-up)
/* Photo size choices: a square window on the 374x502 portrait. Parts outside the picture stay transparent. */
const FRAMES={close:CROP,medium:{x:-44,y:40,s:462},full:{x:-64,y:0,s:502}};
let frame='close';
function loadAvatars(){AV.forEach(a=>{a.img=new Image();a.img.onload=()=>{prep(a);renderThumbs()};a.img.src=a.src})}

// find the dominant skin colour in a box (ignores lines, whites, tongue)
function skinIn(d,W,x0,y0,x1,y1){
  const m=new Map();x0=Math.max(0,x0|0);y0=Math.max(0,y0|0);x1=Math.min(W-1,x1|0);y1=y1|0;
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){const i=(y*W+x)*4,r=d[i],g=d[i+1],b=d[i+2];
    if(r>140&&r-b>35&&g/r>.58&&g/r<.9){const k=(r>>4)<<8|(g>>4)<<4|(b>>4);const e=m.get(k)||[0,0,0,0];e[0]+=r;e[1]+=g;e[2]+=b;e[3]++;m.set(k,e)}}
  let best=null;m.forEach(e=>{if(!best||e[3]>best[3])best=e});
  return best?`rgb(${Math.round(best[0]/best[3])},${Math.round(best[1]/best[3])},${Math.round(best[2]/best[3])})`:'#fcc18a';
}
// average colour of the reddish lip pixels around the mouth (photo avatars: lower-lip rim); null if none found
function lipIn(d,W,x0,y0,x1,y1){
  let r=0,g=0,b=0,n=0;x0=Math.max(0,x0|0);y0=Math.max(0,y0|0);x1=Math.min(W-1,x1|0);y1=y1|0;
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){const i=(y*W+x)*4;
    if(d[i+3]>200&&d[i]>110&&d[i]-d[i+1]>90&&d[i]-d[i+2]>50){r+=d[i];g+=d[i+1];b+=d[i+2];n++}}
  return n>20?[r/n|0,g/n|0,b/n|0]:null;
}
function prep(a){
  const W=a.img.naturalWidth,H=a.img.naturalHeight,c=document.createElement('canvas');c.width=W;c.height=H;
  const x=c.getContext('2d');x.drawImage(a.img,0,0);const d=x.getImageData(0,0,W,H).data;
  a.eyes.forEach(e=>e.skin=skinIn(d,W,e.x-e.rx*1.5,e.y-e.ry*1.6,e.x+e.rx*1.5,e.y+e.ry*1.6));
  const m=a.mouth;m.skin=skinIn(d,W,m.x-m.w*.8,m.y-m.h*.9,m.x+m.w*.8,m.y+m.h*.9);m.photo=!!a.photo;
  m.lip=m.photo?lipIn(d,W,m.x-m.w*.7,m.y-m.h*1.6,m.x+m.w*.7,m.y+m.h*1.6):null;
  m.tilt=(a.tilt||0)*Math.PI/180;a.ready=true;                 // optional "tilt" in degrees: negative = right side higher
}

/* ---------- natural blinking: random gaps, occasional double blink ---------- */
const blinks=[];(()=>{let s=7;const r=()=>(s=(s*16807)%2147483647)/2147483647;let t=1.2+r();
  while(t<4000){blinks.push(t);if(r()<.22)blinks.push(t+.3);t+=2.2+r()*3.2}})();
const MAX_AUDIO=3600,MIN_AUDIO=.1;     // audio length limits in seconds (blink times below cover 4000 s)
function lidAt(t){
  t%=MAX_AUDIO;                        // idle blinking on a page left open for hours keeps blinking
  let i=-1,lo=0,hi=blinks.length-1;while(lo<=hi){const m=(lo+hi)>>1;if(blinks[m]<=t){i=m;lo=m+1}else hi=m-1}
  if(i<0)return 0;const d=t-blinks[i];if(d>.24)return 0;
  return d<.07?ss(0,.07,d):d<.11?1:1-ss(.11,.24,d);   // quick close, slower open
}

/* ---------- eyes ---------- */
function drawLid(c,e,L){
  if(L<.02)return;
  const ex=e.rx*1.12,ey=e.ry*1.18,top=e.y-ey,yl=top+L*2*ey;
  c.save();c.beginPath();c.ellipse(e.x,e.y,ex,ey,0,0,T);c.clip();
  c.fillStyle=e.skin;c.beginPath();c.moveTo(e.x-ex-3,top-4);c.lineTo(e.x+ex+3,top-4);c.lineTo(e.x+ex+3,yl);
  c.quadraticCurveTo(e.x,yl+e.ry*.5*Math.sin(L*Math.PI*.5),e.x-ex-3,yl);c.closePath();c.fill();
  c.strokeStyle='rgba(30,14,16,'+(.85*(1-ss(.55,.9,L)))+')';c.lineWidth=1.6;c.lineCap='round';
  c.beginPath();c.moveTo(e.x-ex,yl);c.quadraticCurveTo(e.x,yl+e.ry*.5*Math.sin(L*Math.PI*.5),e.x+ex,yl);c.stroke();
  c.restore();
  const a=ss(.5,.9,L);if(a>0){            // closed-eye lash line, curved like a happy eye
    const ly=e.y+e.ry*.12;c.strokeStyle='rgba(24,12,15,'+a+')';c.lineWidth=e.ry*.16+1.2;c.lineCap='round';
    c.beginPath();c.moveTo(e.x-e.rx*.98,ly-e.ry*.05);c.quadraticCurveTo(e.x,ly+e.ry*.5,e.x+e.rx*.98,ly-e.ry*.05);c.stroke();
    c.lineWidth=e.ry*.1+.8;c.beginPath();c.moveTo(e.x+e.rx*.9,ly);c.lineTo(e.x+e.rx*1.12,ly-e.ry*.2);c.stroke();}
}

/* ---------- mouth: open (0-1 jaw), wide (-1 rounded .. +1 spread), teeth (0-1) ---------- */
/* Real-photo mouth: nothing is painted over the lips. Closed = the photo as it is. Open = a soft dark opening
   with teeth and tongue drawn on top, so the picture's own skin and lips stay visible around it. */
function drawMouthPhoto(c,m,P){
  const open=clamp(P.open,0,1),wide=clamp(P.wide,-1,1),tv=P.teeth,u=m.w/65;
  const hw=(m.w/2)*(.92+.1*wide)*(1-.12*open),yl=open*m.h*1.7;
  if(yl<1.2)return;
  c.save();c.translate(m.x,m.y);c.rotate(m.tilt||0);c.translate(0,-m.h*.12);
  const path=()=>{c.beginPath();c.moveTo(-hw,0);c.quadraticCurveTo(0,-m.h*.1,hw,0);c.bezierCurveTo(hw*.8,yl*1.3,-hw*.8,yl*1.3,-hw,0);c.closePath()};
  if(m.lip){                                                   // lower-lip rim, so the opening sits between two lips
    const th=m.h*.55,[lr,lg,lb]=m.lip,lc=`rgb(${lr},${lg},${lb})`;
    const gr=c.createLinearGradient(0,yl*.9,0,yl*1.1+th);gr.addColorStop(0,`rgb(${lr*.78|0},${lg*.7|0},${lb*.72|0})`);gr.addColorStop(.5,lc);gr.addColorStop(1,`rgb(${Math.min(255,lr*1.05)|0},${Math.min(255,lg*1.25)|0},${Math.min(255,lb*1.2)|0})`);
    c.fillStyle=gr;c.beginPath();c.moveTo(-hw*1.04,-m.h*.04);c.bezierCurveTo(-hw*.85,yl*1.3+th*1.5,hw*.85,yl*1.3+th*1.5,hw*1.04,-m.h*.04);c.closePath();c.fill();
  }
  c.shadowColor='rgba(25,5,8,.75)';c.shadowBlur=2.5*u;c.fillStyle='rgba(40,9,13,.92)';path();c.fill();c.shadowBlur=0;
  c.save();path();c.clip();
  const tu=Math.min(yl*(.4+.3*tv),m.h*(.5+.2*tv));            // upper teeth
  c.fillStyle='rgba(247,243,236,.95)';c.beginPath();c.moveTo(-hw-2,-4);c.lineTo(hw+2,-4);c.lineTo(hw+2,tu);
  c.quadraticCurveTo(0,tu+m.h*.12,-hw-2,tu);c.closePath();c.fill();
  if(yl>m.h*.55){const tr=ss(.55,1.2,yl/m.h);                  // tongue
    c.fillStyle='rgba(196,84,96,.88)';c.beginPath();c.ellipse(0,yl*.85,hw*(.45+.1*tr),yl*.26,0,0,T);c.fill()}
  c.restore();c.restore();
}
function drawMouth(c,m,P){
  if(m.photo)return drawMouthPhoto(c,m,P);
  const rx=m.w*.62+6,ry=m.h*.78+7;
  const g=c.createRadialGradient(m.x,m.y,0,m.x,m.y,1);   // feathered skin patch hides the painted mouth
  c.save();c.translate(m.x,m.y);c.rotate(m.tilt||0);c.scale(rx,ry);
  const gr=c.createRadialGradient(0,0,0,0,0,1);gr.addColorStop(0,m.skin);gr.addColorStop(.82,m.skin);
  gr.addColorStop(1,m.skin.replace('rgb','rgba').replace(')',',0)'));
  c.fillStyle=gr;c.beginPath();c.arc(0,0,1,0,T);c.fill();c.restore();

  const u=m.w/65,open=clamp(P.open,0,1),wide=clamp(P.wide,-1,1);
  const hw=(m.w/2)*(.8+.2*wide)*(1-.1*open)*.98;
  const smile=.95*(1-.6*Math.max(0,-wide)*Math.min(1,open*2));
  const lift=m.h*.24*smile,H=m.h*1.25,yl=open*H*(wide<-.4?1.12:1);
  const sw=2.7*u,ink='#2b0e12';
  c.save();c.translate(m.x,m.y);c.rotate(m.tilt||0);c.translate(0,-m.h*.22);c.lineJoin='round';c.lineCap='round';
  if(yl<1.3){                                   // closed, happy smile
    c.strokeStyle=ink;c.lineWidth=sw;c.beginPath();c.moveTo(-hw,-lift);c.quadraticCurveTo(0,lift*1.1,hw,-lift);c.stroke();
    c.lineWidth=1.4*u;c.strokeStyle='rgba(60,25,25,.55)';
    [-1,1].forEach(d=>{c.beginPath();c.moveTo(d*(hw+1.5*u),-lift-3*u);c.quadraticCurveTo(d*(hw+4*u),-lift,d*(hw+2*u),-lift+4*u);c.stroke()});
  }else{
    const cc=(8*yl+2*lift)/6;
    const path=()=>{c.beginPath();c.moveTo(-hw,-lift);c.quadraticCurveTo(0,lift,hw,-lift);c.bezierCurveTo(hw*.8,cc,-hw*.8,cc,-hw,-lift);c.closePath()};
    path();c.fillStyle='#3a0f16';c.fill();
    c.save();path();c.clip();
    const tv=P.teeth,tu=Math.min(yl*(.5+.4*tv),m.h*(.5+.25*tv));
    c.fillStyle='#fff';c.beginPath();c.moveTo(-hw-2,-lift-4);c.lineTo(hw+2,-lift-4);c.lineTo(hw+2,-lift+tu);
    c.quadraticCurveTo(0,lift+tu,-hw-2,-lift+tu);c.closePath();c.fill();
    if(tv>.55&&yl<m.h*.75){                      // lower teeth for "ee / s / f" shapes
      const lt=Math.min(yl*.5,m.h*.4);c.beginPath();c.moveTo(-hw-2,yl+4);c.lineTo(hw+2,yl+4);c.lineTo(hw+2,yl-lt);
      c.bezierCurveTo(hw*.5,yl-lt+2,-hw*.5,yl-lt+2,-hw-2,yl-lt);c.closePath();c.fill();
      c.strokeStyle='rgba(90,50,50,.45)';c.lineWidth=.9*u;c.beginPath();c.moveTo(-hw,yl*.5);c.lineTo(hw,yl*.5);c.stroke();
    }
    if(yl>m.h*.4){const tr=ss(.4,.9,yl/H);
      c.fillStyle='#e8707b';c.beginPath();c.ellipse(0,yl*.82,hw*(.45+.12*tr),yl*.3,0,0,T);c.fill();
      c.fillStyle='rgba(255,170,175,.55)';c.beginPath();c.ellipse(0,yl*.74,hw*.2,yl*.09,0,0,T);c.fill()}
    c.restore();
    path();c.strokeStyle=ink;c.lineWidth=sw;c.stroke();
    c.lineWidth=1.3*u;c.strokeStyle='rgba(60,25,25,.5)';
    [-1,1].forEach(d=>{c.beginPath();c.moveTo(d*(hw+1.5*u),-lift-3*u);c.quadraticCurveTo(d*(hw+4*u),-lift,d*(hw+2*u),-lift+4*u);c.stroke()});
  }
  c.restore();
}



/* head motion: left/right, up/down and a gentle tilt; livelier while speech is loud */
function headMotion(t,loud){
  const amp=.4+.6*clamp(loud*2,0,1);
  return{dx:amp*(18*Math.sin(.65*t)+9*Math.sin(1.7*t+1.3)),
         dy:amp*(10*Math.sin(1.1*t+.4)+6*Math.sin(2.3*t))-12*loud,
         phi:amp*(.02*Math.sin(.8*t+.7)+.01*Math.sin(2.1*t))};
}
let BG=null,lastP=null,lastL=0,lastT=0,packing=false,forceT=false;   // BG null = transparent

/* ---------- head turn: the head swings left / right (yaw) and nods up / down (pitch) ----------
   The avatars are flat pictures, so there is no real 3D. The finished avatar (picture, eyelids and mouth together) is
   drawn to a hidden canvas and then redrawn in narrow strips whose positions follow a cylinder: the middle of the face
   moves most and the sides squeeze, which reads as a turn. Keep the angles small: past about 20 degrees it stops looking real. */
let turnMode='gentle';                                   // 'off' | 'gentle'
const TURN={off:0,gentle:.6};
const RES=2,TS=480,STRIP=2;                               // hidden canvas = 2 x the 240 drawing size; strips are 2 units wide
const t1=document.createElement('canvas'),t2=document.createElement('canvas');
t1.width=t1.height=t2.width=t2.height=TS;
const x1=t1.getContext('2d'),x2=t2.getContext('2d');
/* angles in radians; both are 0 at t=0 so thumbnails and the first frame face the front */
function turnAt(t,loud){
  const m=TURN[turnMode]||0;if(!m)return{yaw:0,pitch:0};
  const amp=(.4+.6*clamp(loud*2,0,1))*m,d=Math.PI/180;
  return{yaw:amp*d*(10*Math.sin(.55*t)+3*Math.sin(1.45*t)),pitch:amp*d*(5*Math.sin(.9*t)+2*Math.sin(2.1*t))};
}
/* cylinder map: where a point at distance s from the centre (radius r) lands after turning by th. Past 90% of the radius
   the map continues in a straight line, so the hair and the background do not stretch without limit.
   en / ep = distance from the centre to the frame edge on the negative / positive side. The shift fades to zero before the
   edge, so the picture's own border (hair and shoulders run off the frame) is never pulled into view. */
function cyl(s,r,th,en,ep){
  const e=.9,f=v=>r*Math.sin(Math.asin(v)+th),u=s/r;let m;
  if(Math.abs(u)<=e)m=f(u);
  else{const sg=u<0?-1:1,fb=f(sg*e),sl=clamp((f(sg*e)-f(sg*(e-.05)))/(sg*.05*r),.25,1.2);m=fb+(s-sg*e*r)*sl}
  const E=s<0?en:ep,w=1-ss(e*r,Math.max(E,e*r+1),Math.abs(s));
  return s+(m-s)*w;
}
function drawAvatar(c,a,P,lid,mo,R,pv,k){
  c.save();c.scale(240/R.s,240/R.s);c.translate(-R.x,-R.y);
  c.translate(pv[0]+mo.dx*k,pv[1]);c.rotate(mo.phi*.8);c.translate(-pv[0],-pv[1]+mo.dy*k);
  c.drawImage(a.img,0,0);a.eyes.forEach(e=>drawLid(c,e,lid));drawMouth(c,a.mouth,P);
  c.restore();
}
function draw(c,a,P,lid,t){
  c.clearRect(0,0,240,240);const bgc=forceT?null:BG;if(bgc){c.fillStyle=bgc;c.fillRect(0,0,240,240)}
  if(!(a.img.complete&&a.img.naturalWidth&&a.ready))return;
  const mo=headMotion(t,P.loud||0),R=frame==='close'?(a.crop||CROP):FRAMES[frame],pv=a.pivot||[187,380],k=.37;
  const tn=turnAt(t,P.loud||0),doYaw=Math.abs(tn.yaw)>.004,doPitch=Math.abs(tn.pitch)>.004;
  if(!doYaw&&!doPitch){drawAvatar(c,a,P,lid,mo,R,pv,k);return}
  x1.setTransform(RES,0,0,RES,0,0);x1.clearRect(0,0,240,240);drawAvatar(x1,a,P,lid,mo,R,pv,k);
  const sc=240/R.s,e0=a.eyes[0],e1=a.eyes[1],es=Math.abs(e1.x-e0.x)*sc,
        cx=((e0.x+e1.x)/2-R.x)*sc+mo.dx*k*sc,cy=(((e0.y+e1.y)/2+a.mouth.y)/2-R.y)*sc+mo.dy*k*sc,
        rx=1.2*es,ry=1.6*es,step=STRIP*RES;
  let src=t1;
  if(doYaw){                                              // pass 1: left / right
    x2.setTransform(RES,0,0,RES,0,0);x2.clearRect(0,0,240,240);
    for(let i=0;i<240/STRIP;i++){const s0=i*STRIP,d0=cx+cyl(s0-cx,rx,tn.yaw,cx,240-cx),d1=cx+cyl(s0+STRIP-cx,rx,tn.yaw,cx,240-cx);
      x2.drawImage(t1,i*step,0,step,TS,d0,0,Math.max(d1-d0+.4,.5),240)}
    src=t2;
  }
  if(doPitch){                                            // pass 2: up / down
    for(let j=0;j<240/STRIP;j++){const s0=j*STRIP,d0=cy+cyl(s0-cy,ry,tn.pitch,cy,240-cy),d1=cy+cyl(s0+STRIP-cy,ry,tn.pitch,cy,240-cy);
      c.drawImage(src,0,j*step,TS,step,0,d0,240,Math.max(d1-d0+.4,.5))}
  }else c.drawImage(src,0,0,TS,TS,0,0,240,240);
}
const REST={open:0,wide:.4,teeth:0,loud:0};
