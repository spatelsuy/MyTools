// Drawing the scenes: backgrounds, point boxes, the preview frame (draw).
import { state } from './state.js';
import { drawEl, editOverlay } from './card-render.js';
import { $, ctx } from './dom.js';
import { drawQuiz } from './quiz-render.js';
import { fitTxt, rr, txt, wrap, wrapFit } from './text.js';
import { bulletTime, cl, fmt, ob, oc } from './util.js';

function sceneBox() {
  var r =
    state.W / state.H > 1.3
      ? {
          rw: 1280,
          rh: 720,
          bs: 24,
          ts: 28,
          ls: 64,
          by: 34,
          ty: 68,
          ly: 116,
          uy: 150,
          top: 178,
          bot: 692,
          cols: 2,
          x0: 40,
          cw: 580,
          f0: 34,
        }
      : state.W / state.H > 0.8
        ? {
            rw: 1080,
            rh: 1080,
            bs: 30,
            ts: 34,
            ls: 80,
            by: 56,
            ty: 104,
            ly: 182,
            uy: 236,
            top: 290,
            bot: 1040,
            cols: 1,
            x0: 70,
            cw: 940,
            f0: 46,
          }
        : {
            rw: 1080,
            rh: 1920,
            bs: 36,
            ts: 40,
            ls: 96,
            by: 97,
            ty: 185,
            ly: 330,
            uy: 400,
            top: 520,
            bot: 1720,
            cols: 1,
            x0: 70,
            cw: 940,
            f0: 54,
          };
  var sx = state.W / r.rw,
    sy = state.H / r.rh,
    k = Math.min(sx, sy);
  return {
    k: k,
    sx: sx,
    sy: sy,
    bs: r.bs * k,
    ts: r.ts * k,
    ls: r.ls * k,
    by: r.by * sy,
    ty: r.ty * sy,
    ly: r.ly * sy,
    uy: r.uy * sy,
    top: r.top * sy,
    bot: r.bot * sy,
    cols: r.cols,
    x0: r.x0 * sx,
    cw: r.cw * sx,
    f0: r.f0 * k,
  };
}

function bars() {
  var k = Math.min(state.W, state.H) / 1080;
  ctx.fillStyle = state.GOLD;
  ctx.fillRect(0, 0, state.W, 14 * k);
  ctx.fillRect(0, state.H - 10 * k, state.W, 10 * k);
}

function head(B) {
  txt(state.LAY.theme.brand, state.W / 2, B.by, B.bs, state.GREY);
  ctx.fillStyle = state.GOLD;
  var w = 486 * B.k;
  ctx.fillRect(state.W / 2 - w / 2, B.by + 38 * B.k, w, 4 * B.k);
}

/* ---------- The static card (your template, filled in) ---------- */
function card() {
  state.LAY.els.forEach(drawEl);
}

/* ---------- Key point scenes ---------- */
/* ---------- Scene backgrounds: drifting network (default) or optional images ---------- */
const NODES = [];

for (var q = 0; q < 30; q++)
  NODES.push([
    ((q * 7919) % 1000) / 1000,
    ((q * 104729) % 1000) / 1000,
    0.6 + ((q * 37) % 10) / 10,
    ((q * 53) % 628) / 100,
    q % 5 === 0,
  ]);

function net(t) {
  var P = NODES.map(function (n) {
    return [
      (n[0] + Math.sin(t * 0.15 * n[2] + n[3]) * 0.06) * state.W,
      (n[1] + Math.cos(t * 0.12 * n[2] + n[3]) * 0.05) * state.H,
      n[4],
    ];
  });
  ctx.save();
  ctx.lineWidth = 2;
  for (var i = 0; i < P.length; i++)
    for (var j = i + 1; j < P.length; j++) {
      var dx = P[i][0] - P[j][0],
        dy = P[i][1] - P[j][1],
        d = Math.sqrt(dx * dx + dy * dy);
      if (d < 360) {
        ctx.strokeStyle = 'rgba(11,23,64,' + 0.14 * (1 - d / 360) + ')';
        ctx.beginPath();
        ctx.moveTo(P[i][0], P[i][1]);
        ctx.lineTo(P[j][0], P[j][1]);
        ctx.stroke();
      }
    }
  P.forEach(function (p) {
    ctx.fillStyle = p[2] ? 'rgba(212,151,26,.4)' : 'rgba(11,23,64,.2)';
    ctx.beginPath();
    ctx.arc(p[0], p[1], p[2] ? 9 : 6, 0, 7);
    ctx.fill();
  });
  ctx.restore();
}

export function mrect(o, f) {
  var m = o.img,
    iw = m.videoWidth || m.width,
    ih = m.videoHeight || m.height,
    p = o.p,
    dr = !p && !o.v && f != null,
    r = Math.max(state.W / iw, state.H / ih) * (p ? p.z : 1) * (dr ? 1 + 0.08 * f : 1),
    w = iw * r,
    h = ih * r,
    cx = p ? p.cx * state.W : state.W / 2 + (dr ? (f - 0.5) * 40 : 0),
    cy = p ? p.cy * state.H : state.H / 2;
  return [cx - w / 2, cy - h / 2, w, h];
}

/* Paint the GIF frame that is showing at time lt (seconds into this picture's share of the scene). */
function gifSync(o, lt) {
  var g = o.g,
    t = (Math.max(0, lt) * 1000) % g.total,
    i = 0;
  while (i < g.ends.length - 1 && t >= g.ends[i]) i++;
  if (g.at === i && g.drawn) return;
  g.at = i;
  g.drawn = true;
  var c = o.img.getContext('2d');
  c.clearRect(0, 0, o.img.width, o.img.height);
  c.drawImage(g.frames[i], 0, 0);
}

function cov(o, f, a) {
  var q = mrect(o, f);
  ctx.globalAlpha = a;
  ctx.drawImage(o.img, q[0], q[1], q[2], q[3]);
}

function vsync(o, lt) {
  var v = o.img,
    du = v.duration || 0,
    vt = du ? lt % du : 0;
  if (state.playing && !state.recording) {
    o.sk = undefined;
    if (v.paused) {
      var pr = v.play();
      if (pr && pr.catch) pr.catch(function () {});
    }
    if (Math.abs(v.currentTime - vt) > 0.4) v.currentTime = vt;
  } else {
    if (!v.paused) v.pause();
    if (
      Math.abs(v.currentTime - vt) > 0.02 &&
      (o.sk === undefined || Math.abs(o.sk - vt) > 0.001)
    ) {
      o.sk = vt;
      v.currentTime = vt;
      if (state.recording)
        state.VP.push(
          new Promise(function (res) {
            var dn = false,
              fin = function () {
                if (!dn) {
                  dn = true;
                  res();
                }
              };
            v.addEventListener('seeked', fin, { once: true });
            setTimeout(fin, 2500);
          })
        );
    }
  }
}

function vidIdle() {
  state.SC.forEach(function (s) {
    (s.imgs || []).forEach(function (o) {
      if (o.v && state.VCUR.indexOf(o.img) < 0 && !o.img.paused) o.img.pause();
    });
  });
  var g = state.GBG;
  if (g && g.o && g.o.v && state.VCUR.indexOf(g.o.img) < 0 && !g.o.img.paused) g.o.img.pause();
}

/* The shared picture, GIF or video (chosen on the Design step) shows in every scene unless it has been switched
   off in that scene's card. A scene's own backgrounds are drawn on top of it. */
export function gbgFor(sc) {
  var g = state.GBG;
  if (!g || !g.o || g.off.has(sc)) return null;
  return g;
}

/* Stands for the opening card / Design step when the video's size and place are set there. That setting
   (state.GBG.gp, {cx,cy,z}) is the default for every scene; a scene keeps its own (scene.gp) once it is changed there. */
export const CARDSC = {};

/* This stand-in lets the drag and Size code treat the shared video like a scene background: it has img, v, g and a
   p that reads and writes scene.gp (or the Design step's default, state.GBG.gp). */
const GPROX = new WeakMap();
export function gproxy(sc) {
  var o = GPROX.get(sc);
  if (!o) {
    o = {
      gx: true,
      get img() {
        return state.GBG.o.img;
      },
      get v() {
        return state.GBG.o.v;
      },
      get g() {
        return state.GBG.o.g;
      },
      get p() {
        return sc === CARDSC ? state.GBG.gp : sc.gp || state.GBG.gp;
      },
      set p(v) {
        if (sc === CARDSC) state.GBG.gp = v;
        else sc.gp = v;
      },
    };
    GPROX.set(sc, o);
  }
  return o;
}

/* Play the shared video at time lt. lt counts from the very start of the video (0:00), so it begins with the
   opening card and carries on unbroken through every scene. Its sound is the voice-over. */
function gbgVideo(g, lt) {
  g.o.img.muted = true; // its sound is the voice-over, played through the audio context
  vsync(g.o, lt);
  state.VCUR.push(g.o.img);
}

/* Drawn outside the scene fade, so it carries on unbroken from one scene to the next. */
function gbgDraw(g, sc, lt) {
  ctx.save();
  if (g.o.g) gifSync(g.o, lt);
  if (g.o.v) gbgVideo(g, lt);
  cov(gproxy(sc), null, (sc.gop || g.op || 30) / 100);
  ctx.restore();
}

/* The video behind the opening card (and the Design step's preview). */
function gbgCard(t) {
  var g = state.GBG;
  if (g && g.o) gbgDraw(g, CARDSC, t);
}

function bgDraw(sc, u, d, tt) {
  var im = sc.imgs;
  if (!im || !im.length) {
    if (gbgFor(sc)) return;
    if (!state.LAY.scene || state.LAY.scene.network !== false) net(tt);
    return;
  }
  var E = ctx.globalAlpha,
    op = (sc.op || 30) / 100,
    n = im.length,
    seg = d / n,
    k = Math.min(n - 1, Math.floor(u / seg)),
    ul = u - k * seg,
    p = k > 0 ? cl(ul / 0.6) : 1,
    q = [];
  if (k > 0 && p < 1) q.push({ o: im[k - 1], lt: ul + seg, a: 1 - p, f: cl((ul + seg) / seg) });
  q.push({ o: im[k], lt: ul, a: p, f: cl(ul / seg) });
  ctx.save();
  q.forEach(function (x) {
    if (x.o.g) gifSync(x.o, x.lt);
    if (x.o.v) {
      vsync(x.o, x.lt);
      state.VCUR.push(x.o.img);
    }
    cov(
      x.o,
      state.MSEL && state.MSEL.o === x.o && !state.playing && !state.recording ? null : x.f,
      E * op * x.a
    );
  });
  ctx.restore();
}

function mediaOutline(s) {
  if (
    state.MSEL &&
    state.MSEL.o.gx &&
    state.MSEL.s === s &&
    gbgFor(s) &&
    !state.playing &&
    !state.recording &&
    (state.STEP === 5 || (state.STEP === 3 && s === CARDSC))
  ) {
    var gq = mrect(state.MSEL.o);
    ctx.save();
    ctx.setLineDash([10, 8]);
    ctx.strokeStyle = '#2d7bff';
    ctx.lineWidth = 4;
    ctx.strokeRect(gq[0], gq[1], gq[2], gq[3]);
    ctx.restore();
    return;
  }
  if (
    !state.MSEL ||
    state.MSEL.s !== s ||
    state.playing ||
    state.recording ||
    state.STEP !== 5 ||
    (s.imgs || []).indexOf(state.MSEL.o) < 0
  )
    return;
  var q = mrect(state.MSEL.o);
  ctx.save();
  ctx.setLineDash([10, 8]);
  ctx.strokeStyle = '#2d7bff';
  ctx.lineWidth = 4;
  ctx.strokeRect(q[0], q[1], q[2], q[3]);
  ctx.restore();
}

/* Point boxes can be moved and rotated: each box has an offset {x,y,r} (pixels, degrees) from its automatic position. */
function pbT(o, cx, cy) {
  if (o && (o.x || o.y || o.r)) {
    ctx.translate(cx + (o.x || 0), cy + (o.y || 0));
    ctx.rotate(((o.r || 0) * Math.PI) / 180);
    ctx.translate(-cx, -cy);
  }
}

function pbOutline(sc, i, cx, cy, w, h) {
  if (
    state.PSEL &&
    state.PSEL.s === sc &&
    state.PSEL.i === i &&
    !state.playing &&
    !state.recording &&
    state.STEP === 5
  ) {
    ctx.save();
    ctx.setLineDash([10, 8]);
    ctx.strokeStyle = '#2d7bff';
    ctx.lineWidth = 4;
    ctx.strokeRect(cx - w / 2 - 8, cy - h / 2 - 8, w + 16, h + 16);
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(cx, cy - h / 2 - 8);
    ctx.lineTo(cx, cy - h / 2 - 40);
    ctx.stroke();
    ctx.fillStyle = '#2d7bff';
    ctx.beginPath();
    ctx.arc(cx, cy - h / 2 - 40, 22, 0, 7);
    ctx.fill();
    ctx.restore();
  }
}

function scene(sc, u, d, us) {
  state.PBR = { s: sc, r: [] };
  var B = sceneBox(),
    k = B.k;
  ctx.save();
  ctx.globalAlpha = cl(u / 0.3) * cl((d - u) / 0.3);
  bgDraw(sc, u, d, us + u);
  ctx.translate((1 - oc(cl(u / 0.4))) * 40 * k, 0);
  var SO = state.LAY.scene || {};
  if (SO.bars !== false) bars();
  if (SO.brand !== false) head(B);
  fitTxt($('hd').value, state.W / 2, B.ty, state.W * 0.9, B.ts, state.GOLD);
  fitTxt(sc.label, state.W / 2, B.ly, state.W * 0.85, B.ls, state.NAVY);
  if ($('stl').checked) {
    ctx.fillStyle = state.GOLD;
    var uw = 300 * k * oc(cl((u - 0.1) / 0.6));
    ctx.fillRect(state.W / 2 - uw / 2, B.uy, uw, 6 * k);
  }
  var bs = sc.bullets;
  if (sc.kind === 'q' || sc.kind === 'a') {
    drawQuiz(sc, u, d, us, B, { pbT: pbT, pbOutline: pbOutline });
  } else if (/key takeaway/i.test(sc.label) && bs.length) {
    var msg = bs[0],
      BW = Math.min(state.W * 0.86, 900 * B.sx),
      f = wrapFit(msg, BW - 120 * k, B.bot - B.top - 260 * k, 76 * k, 36 * k, 1.3),
      bh = f.L.length * f.lh + 260 * k,
      cy = (B.top + B.bot) / 2,
      bp = ob(cl(u / 0.7)),
      o0 = sc.pb && sc.pb[0];
    state.PBR.r[0] = { cx: state.W / 2, cy: cy, w: BW, h: bh };
    ctx.save();
    pbT(o0, state.W / 2, cy);
    ctx.save();
    ctx.translate(state.W / 2, cy);
    ctx.scale(0.85 + 0.15 * bp, 0.85 + 0.15 * bp);
    ctx.shadowColor = 'rgba(11,23,64,.3)';
    ctx.shadowBlur = 50 * k;
    ctx.shadowOffsetY = 24 * k;
    ctx.fillStyle = state.NAVY;
    rr(-BW / 2, -bh / 2, BW, bh, 60 * k);
    ctx.fill();
    ctx.restore();
    txt('KEY TAKEAWAY', state.W / 2, cy - bh / 2 + 95 * k, 48 * k, state.YEL, cl((u - 0.6) / 0.4));
    var n = msg.split(' ').length,
      shown = Math.ceil(n * cl((u - 0.9) / Math.max(1.5, Math.min(d * 0.6, n * 0.3)))),
      cnt = 0;
    ctx.save();
    ctx.font = 'bold ' + f.fs + 'px ' + state.FONT;
    ctx.fillStyle = '#fff';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    f.L.forEach(function (l, i) {
      var ws = l.split(' '),
        v = ws.slice(0, Math.max(0, shown - cnt)).join(' ');
      cnt += ws.length;
      if (v)
        ctx.fillText(
          v,
          state.W / 2 - ctx.measureText(l).width / 2,
          cy - bh / 2 + 190 * k + i * f.lh
        );
    });
    ctx.restore();
    pbOutline(sc, 0, state.W / 2, cy, BW, bh);
    ctx.restore();
  } else {
    var cols = B.cols === 2 && bs.length > 3 ? 2 : 1,
      gap = 24 * k,
      CW = cols === 2 ? B.cw : Math.min(state.W - 2 * B.x0, B.cw * (B.cols === 2 ? 1.6 : 1)),
      X0 = cols === 2 ? B.x0 : (state.W - CW) / 2,
      fs = B.f0,
      lay,
      pad = 27 * k,
      AH = B.bot - B.top,
      per = Math.ceil(bs.length / cols),
      colX = 40 * B.sx;
    for (;;) {
      ctx.font = 'bold ' + fs + 'px ' + state.FONT;
      lay = bs.map(function (b) {
        var L = wrap(b, CW - (sc.num === false ? 100 : 190) * k);
        return { L: L, h: L.length * fs * 1.28 + pad * 2 };
      });
      var ch = [0, 0];
      lay.forEach(function (l, i) {
        ch[Math.floor(i / per)] += l.h + gap;
      });
      if (Math.max(ch[0], ch[1]) - gap <= AH || fs <= 14 * k) break;
      fs -= 2;
    }
    var ys = [B.top, B.top];
    bs.forEach(function (b, i) {
      var l = lay[i],
        ci = Math.floor(i / per),
        x = X0 + ci * (CW + colX),
        y = ys[ci],
        st = Math.max(0.45, bulletTime(sc, i) - 0.4 - us),
        p = ob(cl((u - st) / 0.5)),
        o1 = sc.pb && sc.pb[i],
        cx1 = x + CW / 2,
        cy1 = y + l.h / 2;
      state.PBR.r[i] = { cx: cx1, cy: cy1, w: CW, h: l.h };
      if (p > 0) {
        ctx.save();
        ctx.globalAlpha *= cl((u - st) / 0.25);
        ctx.translate(0, (1 - p) * 40 * k);
        pbT(o1, cx1, cy1);
        if (sc.box !== 'none') {
          ctx.save();
          ctx.shadowColor = 'rgba(11,23,64,.14)';
          ctx.shadowBlur = 24 * k;
          ctx.shadowOffsetY = 10 * k;
          ctx.fillStyle = sc.box === 'color' ? sc.boxc || '#ffffff' : '#fff';
          rr(x, y, CW, l.h, 36 * k);
          ctx.fill();
          ctx.restore();
        }
        if (!sc.box || sc.box === 'white') {
          ctx.strokeStyle = '#e3e6ec';
          ctx.lineWidth = 3 * k;
          rr(x, y, CW, l.h, 36 * k);
          ctx.stroke();
        }
        if (sc.num !== false) {
          ctx.fillStyle = state.GOLD;
          ctx.beginPath();
          ctx.arc(x + 70 * k, y + l.h / 2, 34 * k, 0, 7);
          ctx.fill();
          txt(
            String(ci * per + (i - ci * per) + 1),
            x + 70 * k,
            y + l.h / 2 + 2 * k,
            38 * k,
            '#fff'
          );
        }
        ctx.font = 'bold ' + fs + 'px ' + state.FONT;
        ctx.fillStyle = state.NAVY;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        l.L.forEach(function (t, j) {
          ctx.fillText(
            t,
            x + (sc.num === false ? 50 : 130) * k,
            y + pad + fs * 0.64 + j * fs * 1.28
          );
        });
        pbOutline(sc, i, cx1, cy1, CW, l.h);
        ctx.restore();
      }
      ys[ci] += l.h + gap;
    });
  }
  ctx.restore();
}

export function draw(t) {
  state.VCUR = [];
  state.PBR = null;
  draw0(t);
  vidIdle();
}

function draw0(t) {
  t = Math.min(Math.max(t, 0), state.TOT - 0.001);
  var S = +$('st').value || 4;
  ctx.fillStyle = state.LAY.bg;
  ctx.fillRect(0, 0, state.W, state.H);
  if (state.editOn && !state.playing && !state.recording) {
    gbgCard(t);
    card();
    mediaOutline(CARDSC);
    editOverlay();
    return;
  }
  if (!state.SC.length || t < Math.max(S, state.SC[0].t0)) {
    gbgCard(t);
    card();
  } else {
    var i = 0;
    while (i < state.SC.length - 1 && t >= state.SC[i + 1].t0) i++;
    var s = state.SC[i],
      us = Math.max(s.t0, S),
      ne = state.SC[i + 1] ? state.SC[i + 1].t0 : state.TOT;
    var gb = gbgFor(s);
    if (gb) gbgDraw(gb, s, t);
    scene(s, t - us, Math.max(0.5, ne - us), us);
    mediaOutline(s);
    ctx.fillStyle = state.GOLD;
    ctx.globalAlpha = 0.8;
    ctx.fillRect(0, state.H - 30, (state.W * t) / state.TOT, 6);
    ctx.globalAlpha = 1;
  }
  $('time').textContent = fmt(t) + ' / ' + fmt(state.TOT);
  $('seek').value = Math.round((t / state.TOT) * 1000);
}
