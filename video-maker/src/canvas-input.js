// Pointer and keyboard input on the preview canvas.
import { state } from './state.js';
import { handles } from './card-render.js';
import { cv } from './dom.js';
import { renderProps } from './layout-editor.js';
import { CARDSC, draw, mrect } from './render.js';
import { normDeg, pbGet, pbGetItem, pbHit, renderScenes, setPsel } from './scenes-panel.js';

/* Keep an item of this size inside 0..limit. An item larger than the card is centred instead. */
function inside(pos, size, limit) {
  return size >= limit ? (limit - size) / 2 : Math.max(0, Math.min(limit - size, pos));
}

/* Scene page: keep the dragged item on the card, as the Design page does.
   An item may not stick out further than it did before the drag step (so one already out can be pulled back in). */
var PB_KEYS = ['x', 'y', 'r', 'w', 'scale'];
function pbSnap(o) {
  var s = {};
  PB_KEYS.forEach(function (k) {
    /* a line's scale is just its length (w) over 400, so only w is tracked for lines */
    if (typeof o[k] === 'number' && !(k === 'scale' && o.type === 'line')) s[k] = o[k];
  });
  return s;
}
function pbBlend(o, a, b, t) {
  PB_KEYS.forEach(function (k) {
    if (!(k in a)) return;
    var v = a[k] + (b[k] - a[k]) * t;
    o[k] = k === 'scale' ? Math.round(v * 100) / 100 : Math.round(v);
  });
}
/* How far (in pixels) the item, as drawn in the latest frame, sticks out of the card. 0 = fully inside. */
function pbOverflow(it, o) {
  var P = state.PBR,
    m = null,
    j;
  if (!P) return 0;
  for (j = 0; P.items && j < P.items.length; j++) {
    var c = P.items[j];
    if (c.type === it.type && (c.i === it.i || (c.type !== 'box' && c.type !== 'line'))) {
      m = c;
      break;
    }
  }
  if (!m && P.r && P.r[it.i]) m = P.r[it.i];
  if (!m) return 0;
  var zs = it.type === 'line' ? 1 : o.scale || 1,
    a = ((o.r || 0) * Math.PI) / 180,
    cx = it.type === 'box' ? m.cx + (o.x || 0) : m.cx,
    cy = it.type === 'box' ? m.cy + (o.y || 0) : m.cy,
    /* include the outline and side handle (17px), so the handles stay fully on the card and can be grabbed to shrink the item */
    hw = (m.w / 2 + 17) * zs,
    hh = (m.h / 2 + 8) * zs,
    ex = Math.abs(Math.cos(a)) * hw + Math.abs(Math.sin(a)) * hh,
    ey = Math.abs(Math.sin(a)) * hw + Math.abs(Math.cos(a)) * hh;
  return (
    Math.max(0, ex - cx) +
    Math.max(0, cx + ex - state.W) +
    Math.max(0, ey - cy) +
    Math.max(0, cy + ey - state.H)
  );
}
/* Draw the drag step; if it pushes the item further off the card, keep the largest part of the step that does not. */
function pbDrawLimited(d) {
  var o = d.o,
    it = d.it,
    target = pbSnap(o);
  draw(state.tpos);
  var ov = pbOverflow(it, o);
  if (ov > d.ov + 0.5) {
    var lo = 0,
      hi = 1,
      mid,
      i;
    for (i = 0; i < 6; i++) {
      mid = (lo + hi) / 2;
      pbBlend(o, d.last, target, mid);
      draw(state.tpos);
      if (pbOverflow(it, o) <= d.ov + 0.5) lo = mid;
      else hi = mid;
    }
    pbBlend(o, d.last, target, lo);
    draw(state.tpos);
    ov = pbOverflow(it, o);
  }
  d.last = pbSnap(o);
  d.ov = ov;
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
    if (!state.drag) {
      /* Design page: show a two-sided arrow while the pointer is on a resize handle of the selected element. */
      if (state.editOn && !state.playing && !state.recording) {
        var cur = 'move',
          se = state.SEL >= 0 ? state.LAY.els[state.SEL] : null;
        if (se) {
          var p0 = pt(ev),
            rad = Math.max(30, state.W / 30);
          handles(se).forEach(function (h) {
            if (cur === 'move' && Math.abs(p0[0] - h[0]) < rad && Math.abs(p0[1] - h[1]) < rad)
              cur = { n: 'ns', s: 'ns', e: 'ew', w: 'ew', nw: 'nwse', se: 'nwse', ne: 'nesw', sw: 'nesw' }[h[2]] + '-resize';
          });
        }
        cv.style.cursor = cur;
      }
      return;
    }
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
  /* Point boxes and scene text elements on the preview: drag to move, drag the round handle above to rotate */
  cv.addEventListener('pointerdown', function (ev) {
    var q0 = pt(ev),
      h0 = pbHit(q0);
    if (h0) {
      var ps = state.PBR.s;
      state.MSEL = null;
      var it = h0.item || { type: 'box', i: h0.i };
      if (
        !state.PSEL ||
        state.PSEL.s !== ps ||
        state.PSEL.type !== it.type ||
        (it.type === 'box' && state.PSEL.i !== it.i)
      ) {
        setPsel({ s: ps, type: it.type, i: it.i });
        renderScenes();
      }
      var po = pbGetItem(ps, it),
        cx = it.type === 'box' ? it.cx + (po.x || 0) : it.cx,
        cy = it.type === 'box' ? it.cy + (po.y || 0) : it.cy,
        rad = ((po.r || 0) * Math.PI) / 180;
      if (h0.h === 'rot' || h0.h === true) {
        state.pdrag = { m: 'rot', o: po, cx: cx, cy: cy, it: it };
      } else if (h0.h === 'rs-e' || h0.h === 'rs-w') {
        state.pdrag = {
          m: h0.h,
          o: po,
          ox: q0[0],
          oy: q0[1],
          rad: rad,
          it: it,
          origW: it.w,
          origBoxW: po.w || 0,
          origScale: po.scale || 1,
        };
      } else {
        state.pdrag = { m: 'mv', o: po, ox: q0[0], oy: q0[1], sx: po.x, sy: po.y, it: it };
      }
      state.pdrag.last = pbSnap(po);
      state.pdrag.ov = pbOverflow(it, po);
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
    if (!state.pdrag) {
      /* Hovering: a two-sided arrow over a side handle of the selected item, the move cursor otherwise. */
      if (state.PSEL && !state.MSEL && !state.drag) {
        var hv = pbHit(pt(ev));
        cv.style.cursor = hv && (hv.h === 'rs-e' || hv.h === 'rs-w') ? 'ew-resize' : 'move';
      }
      return;
    }
    var q = pt(ev),
      o = state.pdrag.o;
    if (state.pdrag.m === 'mv') {
      o.x = Math.round(state.pdrag.sx + q[0] - state.pdrag.ox);
      o.y = Math.round(state.pdrag.sy + q[1] - state.pdrag.oy);
    } else if (state.pdrag.m === 'rot') {
      var a = Math.round(
        normDeg((Math.atan2(q[1] - state.pdrag.cy, q[0] - state.pdrag.cx) * 180) / Math.PI + 90)
      );
      o.r = Math.abs(a) < 4 ? 0 : a;
    } else if (state.pdrag.m === 'rs-e' || state.pdrag.m === 'rs-w') {
      var dx = q[0] - state.pdrag.ox,
        dy = q[1] - state.pdrag.oy,
        ldx = dx * Math.cos(state.pdrag.rad) + dy * Math.sin(state.pdrag.rad),
        dir = state.pdrag.m === 'rs-e' ? 1 : -1;
      if (state.pdrag.it.type === 'box') {
        o.w = Math.round(state.pdrag.origBoxW + (ldx * 2 * dir) / state.pdrag.origScale);
      } else {
        var baseHalfW = Math.max(50, state.pdrag.origW / 2);
        var scVal = Math.max(0.4, Math.min(2.5, state.pdrag.origScale * (1 + (ldx * dir) / baseHalfW)));
        o.scale = Math.round(scVal * 100) / 100;
      }
    }
    pbDrawLimited(state.pdrag);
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
