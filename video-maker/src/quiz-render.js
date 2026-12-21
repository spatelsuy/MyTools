// Drawing a quiz scene: a question with its options (A to F), or the answer with its explanation.
import { state } from './state.js';
import { ctx } from './dom.js';
import { rr, txt, wrap, wrapFit } from './text.js';
import { bulletTime, cl, ob } from './util.js';

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

/* Draws the body of scene sc (sc.kind is 'q' or 'a'). u is the time into the scene, d its length, us its start,
   B the scene box from render.js, and H the point-box helpers from render.js (pbT moves/rotates a box,
   pbOutline draws the selection outline). Box 0 is the question (or the whole answer panel); boxes 1 to 6 are the options. */
export function drawQuiz(sc, u, d, us, B, H) {
  var k = B.k,
    bs = sc.bullets,
    AH = B.bot - B.top;
  function st(i) {
    return Math.max(0.45, bulletTime(sc, i) - 0.4 - us);
  }
  function fade(i, len) {
    return cl((u - st(i)) / (len || 0.3));
  }
  if (!bs.length) return;
  ctx.save();
  if (sc.kind === 'q') question();
  else answer();
  ctx.restore();

  function question() {
    var cols = B.cols === 2 ? 2 : 1,
      gap = 20 * k,
      fontScale = sc.fontScale || 1,
      boxScale = sc.boxScale || 1,
      TW = Math.min(state.W - 40 * k, (state.W - 2 * B.x0) * boxScale),
      qh = AH * (cols === 2 ? 0.3 : 0.24),
      qf = wrapFit(bs[0], TW - 40 * k, qh, 64 * k * fontScale, 28 * k * fontScale, 1.25),
      qy = B.top + qh / 2 - ((qf.L.length - 1) * qf.lh) / 2;
    var qcy = B.top + qh / 2,
      qbh = qf.L.length * qf.lh + 30 * k;
    state.PBR.r[0] = { cx: state.W / 2, cy: qcy, w: TW, h: qbh };
    ctx.save();
    ctx.globalAlpha *= fade(0);
    ctx.translate(0, (1 - ob(cl((u - st(0)) / 0.5))) * 30 * k);
    H.pbT(sc.pb && sc.pb[0], state.W / 2, qcy);
    ctx.font = 'bold ' + qf.fs + 'px ' + state.FONT;
    ctx.fillStyle = state.NAVY;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    qf.L.forEach(function (l, i) {
      ctx.fillText(l, state.W / 2, qy + i * qf.lh);
    });
    H.pbOutline(sc, 0, state.W / 2, qcy, TW, qbh);
    ctx.restore();
    var opts = bs.slice(1, 7);
    if (!opts.length) return;
    var rowsN = Math.ceil(opts.length / cols),
      oy = B.top + qh + gap,
      rh = Math.min(200 * k, (B.bot - oy - gap * (rowsN - 1)) / rowsN),
      cw = (TW - gap * (cols - 1)) / cols,
      pad = 14 * k,
      r = Math.min(40 * k, rh / 2 - 10 * k),
      tx = 30 * k + 2 * r + 24 * k,
      fs = 44 * k,
      lay;
    for (;;) {
      ctx.font = 'bold ' + fs + 'px ' + state.FONT;
      lay = opts.map(function (o) {
        return wrap(o, cw - tx - 30 * k);
      });
      var fits = lay.every(function (L) {
        return L.length * fs * 1.25 <= rh - 2 * pad;
      });
      if (fits || fs <= 18 * k) break;
      fs -= 2;
    }
    opts.forEach(function (o, i) {
      var x = B.x0 + (i % cols) * (cw + gap),
        y = oy + Math.floor(i / cols) * (rh + gap),
        p = ob(cl((u - st(i + 1)) / 0.5));
      state.PBR.r[i + 1] = { cx: x + cw / 2, cy: y + rh / 2, w: cw, h: rh };
      if (p <= 0) return;
      ctx.save();
      ctx.globalAlpha *= fade(i + 1, 0.25);
      ctx.translate(0, (1 - p) * 40 * k);
      H.pbT(sc.pb && sc.pb[i + 1], x + cw / 2, y + rh / 2);
      if (sc.box !== 'none') {
        ctx.save();
        ctx.shadowColor = 'rgba(11,23,64,.14)';
        ctx.shadowBlur = 24 * k;
        ctx.shadowOffsetY = 10 * k;
        ctx.fillStyle = sc.box === 'color' ? sc.boxc || '#ffffff' : '#fff';
        rr(x, y, cw, rh, 36 * k);
        ctx.fill();
        ctx.restore();
      }
      if (!sc.box || sc.box === 'white') {
        ctx.strokeStyle = '#e3e6ec';
        ctx.lineWidth = 3 * k;
        rr(x, y, cw, rh, 36 * k);
        ctx.stroke();
      }
      var cx = x + 30 * k + r,
        cy = y + rh / 2;
      ctx.fillStyle = state.GOLD;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, 7);
      ctx.fill();
      txt(LETTERS[i], cx, cy + 2 * k, r * 1.1, '#fff');
      ctx.font = 'bold ' + fs + 'px ' + state.FONT;
      ctx.fillStyle = state.NAVY;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      var L = lay[i],
        ly = cy - ((L.length - 1) * fs * 1.25) / 2;
      L.forEach(function (t, j) {
        ctx.fillText(t, x + tx, ly + j * fs * 1.25);
      });
      H.pbOutline(sc, i + 1, x + cw / 2, y + rh / 2, cw, rh);
      ctx.restore();
    });
  }

  function answer() {
    var ans = bs[0] || '',
      ex = bs[1] || '',
      m = ans.match(/^([A-F]):\s*([\s\S]*)$/),
      letter = m ? m[1] : '',
      at = m ? m[2] : ans,
      fontScale = sc.fontScale || 1,
      boxScale = sc.boxScale || 1,
      BW = Math.min(state.W * 0.94, Math.max(200 * k, 900 * B.sx * boxScale)),
      r = 52 * k,
      aw = BW - 120 * k - (letter ? 2 * r + 30 * k : 0),
      af = wrapFit(at, aw, AH * 0.26, 76 * k * fontScale, 34 * k * fontScale, 1.25),
      ah = Math.max(af.L.length * af.lh, letter ? 2 * r : 0),
      ef = ex ? wrapFit(ex, BW - 120 * k, AH * 0.28, 44 * k * fontScale, 24 * k * fontScale, 1.35) : null,
      eh = ef ? ef.L.length * ef.lh : 0,
      bh = Math.min(AH, 150 * k + ah + (ef ? 60 * k + eh : 0) + 60 * k),
      cy = (B.top + B.bot) / 2,
      top = cy - bh / 2,
      p = ob(cl(u / 0.7));
    state.PBR.r[0] = { cx: state.W / 2, cy: cy, w: BW, h: bh };
    H.pbT(sc.pb && sc.pb[0], state.W / 2, cy);
    ctx.save();
    ctx.translate(state.W / 2, cy);
    ctx.scale(0.85 + 0.15 * p, 0.85 + 0.15 * p);
    ctx.shadowColor = 'rgba(11,23,64,.3)';
    ctx.shadowBlur = 50 * k;
    ctx.shadowOffsetY = 24 * k;
    ctx.fillStyle = state.NAVY;
    rr(-BW / 2, -bh / 2, BW, bh, 60 * k);
    ctx.fill();
    ctx.restore();
    txt('CORRECT ANSWER', state.W / 2, top + 80 * k, 44 * k, state.YEL, cl((u - 0.5) / 0.4));
    var ra = fade(0, 0.4),
      ay = top + 150 * k + ah / 2,
      lx = state.W / 2 - BW / 2 + 60 * k;
    if (letter) {
      ctx.save();
      ctx.globalAlpha *= ra;
      ctx.fillStyle = state.GOLD;
      ctx.beginPath();
      ctx.arc(lx + r, ay, r, 0, 7);
      ctx.fill();
      ctx.restore();
      txt(letter, lx + r, ay + 2 * k, r * 1.1, '#fff', ra);
    }
    ctx.save();
    ctx.globalAlpha *= ra;
    ctx.font = 'bold ' + af.fs + 'px ' + state.FONT;
    ctx.fillStyle = '#fff';
    ctx.textBaseline = 'middle';
    ctx.textAlign = letter ? 'left' : 'center';
    var tx = letter ? lx + 2 * r + 30 * k : state.W / 2;
    af.L.forEach(function (l, i) {
      ctx.fillText(l, tx, ay - ((af.L.length - 1) * af.lh) / 2 + i * af.lh);
    });
    ctx.restore();
    if (ef) {
      var re = fade(1, 0.5),
        ey = top + 150 * k + ah + 60 * k;
      ctx.save();
      ctx.globalAlpha *= re;
      ctx.fillStyle = state.YEL;
      ctx.fillRect(state.W / 2 - 60 * k, ey - 30 * k, 120 * k, 4 * k);
      ctx.font = 'bold ' + ef.fs + 'px ' + state.FONT;
      ctx.fillStyle = '#dfe6f2';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ef.L.forEach(function (l, i) {
        ctx.fillText(l, state.W / 2, ey + ef.lh / 2 + i * ef.lh);
      });
      ctx.restore();
    }
    H.pbOutline(sc, 0, state.W / 2, cy, BW, bh);
  }
}
