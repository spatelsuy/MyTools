/* GIF encoder (palette + LZW) and small helpers. */
function lzw(idx){
  const out=[];let cur=0,bits=0,size=9,next=258;const dict=new Map();
  const emit=c=>{cur|=c<<bits;bits+=size;while(bits>=8){out.push(cur&255);cur>>=8;bits-=8}};
  emit(256);let pre=idx[0];
  for(let i=1;i<idx.length;i++){
    const k=idx[i],key=pre*256+k,v=dict.get(key);
    if(v!==undefined){pre=v;continue}
    emit(pre);
    if(next===4096){emit(256);dict.clear();next=258;size=9}
    else{if(next>=(1<<size))size++;dict.set(key,next++)}
    pre=k;
  }
  emit(pre);emit(257);if(bits>0)out.push(cur&255);
  return out;
}
function medianCut(px){
  const boxes=[px];
  while(boxes.length<256){
    let bi=-1,bs=0,bc=0;
    boxes.forEach((b,i)=>{if(b.length<2)return;const mn=[255,255,255],mx=[0,0,0];
      for(const p of b)for(let k=0;k<3;k++){if(p[k]<mn[k])mn[k]=p[k];if(p[k]>mx[k])mx[k]=p[k]}
      const r=[mx[0]-mn[0],mx[1]-mn[1],mx[2]-mn[2]],m=Math.max(...r),s=m*Math.sqrt(b.length);
      if(s>bs){bs=s;bi=i;bc=r.indexOf(m)}});
    if(bi<0)break;
    const b=boxes[bi].sort((p,q)=>p[bc]-q[bc]),mid=b.length>>1;
    boxes.splice(bi,1,b.slice(0,mid),b.slice(mid));
  }
  const pal=boxes.map(b=>{const s=[0,0,0];for(const p of b)for(let k=0;k<3;k++)s[k]+=p[k];return s.map(v=>Math.round(v/b.length))});
  while(pal.length<256)pal.push([0,0,0]);return pal;
}
function gifBlob(frames,w,h,delay,pal,tr){
  const b=[];const p=(...a)=>{for(const x of a)b.push(x)};
  p(71,73,70,56,57,97,w&255,w>>8,h&255,h>>8,0xF7,0,0);
  for(const c of pal)p(c[0],c[1],c[2]);
  p(0x21,0xFF,11,...'NETSCAPE2.0'.split('').map(c=>c.charCodeAt(0)),3,1,0,0,0);
  for(const f of frames){
    p(0x21,0xF9,4,tr?9:0,delay&255,delay>>8,tr?255:0,0);
    p(0x2C,0,0,0,0,w&255,w>>8,h&255,h>>8,0,8);
    const d=lzw(f);
    for(let i=0;i<d.length;i+=255){const s=d.slice(i,i+255);p(s.length);for(const x of s)b.push(x)}
    p(0);
  }
  p(0x3B);return new Blob([new Uint8Array(b)],{type:'image/gif'});
}
const tick=()=>new Promise(r=>setTimeout(r,0));
function save(blob,name){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),4000)}