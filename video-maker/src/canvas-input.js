// Pointer and keyboard input on the preview canvas.
import { state } from './state.js';
import { handles } from './card-render.js';
import { cv } from './dom.js';
import { renderProps } from './layout-editor.js';
import { CARDSC, draw, mrect } from './render.js';
import { normDeg, pbGet, pbHit, renderScenes, setPsel } from './scenes-panel.js';

/* Keep an item of this size inside 0..limit. An item larger than the card is centred instead. */
function inside(pos, size, limit) {
  return size >= limit ? (limit - size) / 2 : Math.max(0, Math.min(limit - size, pos));
}

function pt(ev) {
  var r = cv.getBoundingClientRect();
  return [((ev.clientX - r.left) * state.W) / r.width, ((ev.clientY - r.top) * state.H) / r.height];
}

/** Attach the event handlers for this part of the page. Called once from main.js. */
export function bindCanvasInput() {
  cv.addEventListener('pointerdown', function (ev) {
    if (!state.editOn || state.playing || state.recording) return;
    var q = pt(ev),
      x = q[0],
      y = q[1],
      hit = -1,
      i,
      e;
    state.drag = null;
    if (state.SEL >= 0 && state.LAY.els[state.SEL]) {
      e = state.LAY.els[state.SEL];
      handles(e).forEach(function (h) {
        if (
          !state.drag &&
          Math.abs(x - h[0]) < Math.max(30, state.W / 30) &&
          Math.abs(y - h[1]) < Math.max(30, state.W / 30)
        )
          state.drag = {
            m: 'rs',
            c: h[2],
            e: e,
            ox: x,
            oy: y,
            o: { x: e.x, y: e.y, w: e.w, h: e.h },
          };
      });
    }
    if (!state.drag) {
      for (i = state.LAY.els.length - 1; i >= 0; i--) {
        var el = state.LAY.els[i],
          px = Math.max(0, (24 - el.w) / 2),
          py = Math.max(0, (24 - el.h) / 2);
        if (x >= el.x - px && x <= el.x + el.w + px && y >= el.y - py && y <= el.y + el.h + py) {
          hit = i;
          break;
        }
      }
      state.SEL = hit;
      if (hit >= 0) {
        e = state.LAY.els[hit];
        state.drag = { m: 'mv', e: e, ox: x, oy: y, o: { x: e.x, y: e.y, w: e.w, h: e.h } };
      }
      renderProps();
    }
    if (state.drag) {
      try {
        cv.setPointerCapture(ev.pointerId);
      } catch (err) {
        void err; // the pointer may already be gone; dragging still works without capture
      }
      ev.preventDefault();
    }
    draw(state.tpos);
  });
  cv.addEventListener('pointermove', function (ev) {
    if (!state.drag) return;
    var q = pt(ev),
      dx = q[0] - state.drag.ox,
      dy = q[1] - state.drag.oy,
      e = state.drag.e,
      o = state.drag.o;
    if (state.drag.m === 'mv') {
      e.x = Math.round(inside(o.x + dx, e.w, state.W));
      e.y = Math.round(inside(o.y + dy, e.h, state.H));
      state.GUIDE = false;
      if (Math.abs(e.x + e.w / 2 - state.W / 2) < 14) {
        e.x = Math.round(state.W / 2 - e.w / 2);
        state.GUIDE = true;
      }
    } else {
      var c = state.drag.c,
        nx = o.x,
        ny = o.y,
        nw = o.w,
        nh = o.h;
      if (c.indexOf('e') >= 0) nw = Math.max(20, o.w + dx);
      if (c.indexOf('w') >= 0) {
        nw = Math.max(20, o.w - dx);
        nx = o.x + o.w - nw;
      }
      if (c.indexOf('s') >= 0) nh = Math.max(10, o.h + dy);
      if (c.indexOf('n') >= 0) {
        nh = Math.max(10, o.h - dy);
        ny = o.y + o.h - nh;
      }
      /* Resizing cannot push an edge past the card. */
      if (nx < 0) {
        nw += nx;
        nx = 0;
      }
      if (ny < 0) {
        nh += ny;
        ny = 0;
      }
      nw = Math.min(nw, state.W - nx);
      nh = Math.min(nh, state.H - ny);
      e.x = Math.round(nx);
      e.y = Math.round(ny);
      e.w = Math.round(nw);
      e.h = Math.round(nh);
    }
    draw(state.tpos);
  });
  cv.addEventListener('pointerup', function () {
    if (state.drag) {
      state.drag = null;
      state.GUIDE = false;
      renderProps();
      draw(state.tpos);
    }
  });
  /* Point boxes on the preview: drag a box to move it, drag the round handle above it to rotate it */
  cv.addEventListener('pointerdown', function (ev) {
    var q0 = pt(ev),
      h0 = pbHit(q0);
    if (h0) {
      var ps = state.PBR.s;
      state.MSEL = null;
      if (!state.PSEL || state.PSEL.s !== ps || state.PSEL.i !== h0.i) {
        setPsel({ s: ps, i: h0.i });
        renderScenes();
      }
      var po = pbGet(ps, h0.i),
        pr = state.PBR.r[h0.i];
      state.pdrag = h0.h
        ? { m: 'rot', o: po, cx: pr.cx + po.x, cy: pr.cy + po.y }
        : { m: 'mv', o: po, ox: q0[0], oy: q0[1], sx: po.x, sy: po.y };
      try {
        cv.setPointerCapture(ev.pointerId);
      } catch (err) {
        void err; // the pointer may already be gone; dragging still works without capture
      }
      ev.preventDefault();
      draw(state.tpos);
      return;
    }
    if (
      state.PSEL &&
      state.STEP === 5 &&
      !state.playing &&
      !state.recording &&
      !state.editOn &&
      !state.MSEL
    ) {
      setPsel(null);
      renderScenes();
      draw(state.tpos);
    }
  });
  cv.addEventListener('pointermove', function (ev) {
    if (!state.pdrag) return;
    var q = pt(ev),
      o = state.pdrag.o;
    if (state.pdrag.m === 'mv') {
      o.x = Math.round(state.pdrag.sx + q[0] - state.pdrag.ox);
      o.y = Math.round(state.pdrag.sy + q[1] - state.pdrag.oy);
    } else {
      var a = Math.round(
        normDeg((Math.atan2(q[1] - state.pdrag.cy, q[0] - state.pdrag.cx) * 180) / Math.PI + 90)
      );
      o.r = Math.abs(a) < 4 ? 0 : a;
    }
    draw(state.tpos);
  });
  ['pointerup', 'pointercancel'].forEach(function (t) {
    cv.addEventListener(t, function () {
      if (state.pdrag) {
        state.pdrag = null;
        renderScenes();
        draw(state.tpos);
      }
    });
  });
  cv.addEventListener('pointerdown', function (ev) {
    var onCard = state.MSEL && state.MSEL.s === CARDSC && state.STEP === 3;
    if (!state.MSEL || state.playing || state.recording || state.drag) return;
    if (onCard ? !state.editOn : state.STEP !== 5 || state.editOn) return;
    var q = pt(ev),
      r = mrect(state.MSEL.o);
    if (q[0] < r[0] || q[0] > r[0] + r[2] || q[1] < r[1] || q[1] > r[1] + r[3]) return;
    var p = state.MSEL.o.p;
    state.mdrag = { o: state.MSEL.o, ox: q[0], oy: q[1], cx: p ? p.cx : 0.5, cy: p ? p.cy : 0.5 };
    try {
      cv.setPointerCapture(ev.pointerId);
    } catch (err) {
      void err; // the pointer may already be gone; dragging still works without capture
    }
    ev.preventDefault();
  });
  cv.addEventListener('pointermove', function (ev) {
    if (!state.mdrag) return;
    var q = pt(ev),
      o = state.mdrag.o,
      nx = state.mdrag.cx + (q[0] - state.mdrag.ox) / state.W,
      ny = state.mdrag.cy + (q[1] - state.mdrag.oy) / state.H;
    if (!o.p) o.p = { cx: 0.5, cy: 0.5, z: 1 };
    if (Math.abs(nx - 0.5) * state.W < 14) nx = 0.5;
    if (Math.abs(ny - 0.5) * state.H < 14) ny = 0.5;
    o.p.cx = nx;
    o.p.cy = ny;
    draw(state.tpos);
  });
  ['pointerup', 'pointercancel'].forEach(function (t) {
    cv.addEventListener(t, function () {
      state.mdrag = null;
    });
  });
  document.addEventListener('keydown', function (ev) {
    if (!state.editOn || state.SEL < 0 || !state.LAY.els[state.SEL]) return;
    var tg = ev.target && ev.target.tagName;
    if (tg === 'INPUT' || tg === 'TEXTAREA' || tg === 'SELECT') return;
    var st = ev.shiftKey ? 10 : 2,
      m = { ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, -st], ArrowDown: [0, st] }[
        ev.key
      ];
    if (!m) return;
    ev.preventDefault();
    var ke = state.LAY.els[state.SEL];
    ke.x = Math.round(inside(ke.x + m[0], ke.w, state.W));
    ke.y = Math.round(inside(ke.y + m[1], ke.h, state.H));
    draw(state.tpos);
  });
}
