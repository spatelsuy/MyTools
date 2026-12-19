// Drawing the static card from the layout (text, shapes, images).
import { state } from './state.js';
import { ctx } from './dom.js';
import { rr, wrap } from './text.js';

/* ---------- Card layout editor ---------- */
const THK = ['navy', 'gold', 'grey', 'yel'];

export function TX(t, x, y, w, h, size, color, wt) {
  return {
    t: 'text',
    text: t,
    x: x,
    y: y,
    w: w,
    h: h,
    size: size,
    color: color,
    weight: wt || 'bold',
    align: 'center',
    fit: true,
  };
}

export function RC(x, y, w, h, fill, r, stroke, sw) {
  return {
    t: 'rect',
    x: x,
    y: y,
    w: w,
    h: h,
    fill: fill || '',
    r: r || 0,
    stroke: stroke || '',
    sw: sw || 0,
  };
}

export function applyTheme() {
  var t = state.LAY.theme;
  state.NAVY = t.navy;
  state.GOLD = t.gold;
  state.GREY = t.grey;
  state.YEL = t.yel;
  state.FONT = t.font;
}

export function rc(c) {
  return THK.indexOf(c) >= 0 ? state.LAY.theme[c] : c;
}

function fillT(s) {
  return s.replace(/\{brand\}/g, state.LAY.theme.brand);
}

function wrapN(s, mw) {
  var o = [];
  String(s)
    .split('\n')
    .forEach(function (p) {
      wrap(p, mw).forEach(function (x) {
        o.push(x);
      });
    });
  return o;
}

export function drawEl(e) {
  if (e.t === 'rect') {
    ctx.save();
    if (e.fill) {
      ctx.fillStyle = rc(e.fill);
      rr(e.x, e.y, e.w, e.h, e.r || 0);
      ctx.fill();
    }
    if (e.stroke) {
      ctx.strokeStyle = rc(e.stroke);
      ctx.lineWidth = e.sw || 2;
      rr(e.x, e.y, e.w, e.h, e.r || 0);
      ctx.stroke();
    }
    ctx.restore();
  } else if (e.t === 'image') {
    var im = e._img;
    if (im && im.width) {
      var k = Math.min(e.w / im.width, e.h / im.height);
      ctx.drawImage(
        im,
        e.x + (e.w - im.width * k) / 2,
        e.y + (e.h - im.height * k) / 2,
        im.width * k,
        im.height * k
      );
    }
  } else {
    if (state.TEDIT === e) return; // being typed into on the card: the text field shows it instead
    var lt = layoutText(e),
      size = lt.size,
      L = lt.lines,
      lh = 1.25;
    ctx.save();
    ctx.fillStyle = rc(e.color);
    ctx.textBaseline = 'middle';
    ctx.textAlign = e.align || 'center';
    ctx.font = (e.weight || 'bold') + ' ' + size + 'px ' + state.FONT;
    var tot = L.length * size * lh,
      x = e.align === 'left' ? e.x : e.align === 'right' ? e.x + e.w : e.x + e.w / 2;
    L.forEach(function (l, k) {
      ctx.fillText(l, x, e.y + (e.h - tot) / 2 + size * lh * (k + 0.5));
    });
    ctx.restore();
  }
}

/* The font size (after shrink-to-fit) and the wrapped lines a text item is drawn with. */
export function layoutText(e) {
  var str = fillT(e.text || ''),
    size = e.size || 40,
    wt = e.weight || 'bold',
    lh = 1.25,
    L;
  ctx.save();
  for (;;) {
    ctx.font = wt + ' ' + size + 'px ' + state.FONT;
    L = wrapN(str, e.w);
    var ok =
      L.length * size * lh <= e.h &&
      L.every(function (l) {
        return ctx.measureText(l).width <= e.w + 1;
      });
    if (!e.fit || ok || size <= 16) break;
    size -= 2;
  }
  ctx.restore();
  return { size: size, lines: L };
}

export function handles(e) {
  return [
    [e.x, e.y, 'nw'],
    [e.x + e.w, e.y, 'ne'],
    [e.x, e.y + e.h, 'sw'],
    [e.x + e.w, e.y + e.h, 'se'],
    [e.x + e.w / 2, e.y, 'n'],
    [e.x + e.w / 2, e.y + e.h, 's'],
    [e.x, e.y + e.h / 2, 'w'],
    [e.x + e.w, e.y + e.h / 2, 'e'],
  ];
}

export function editOverlay() {
  ctx.save();
  state.LAY.els.forEach(function (e, i) {
    ctx.setLineDash([10, 8]);
    ctx.strokeStyle = i === state.SEL ? '#2d7bff' : 'rgba(45,123,255,.35)';
    ctx.lineWidth = i === state.SEL ? 4 : 2;
    ctx.strokeRect(e.x, e.y, e.w, e.h);
  });
  if (state.SEL >= 0 && state.LAY.els[state.SEL]) {
    var se = state.LAY.els[state.SEL];
    ctx.setLineDash([]);
    ctx.fillStyle = '#2d7bff';
    handles(se).forEach(function (h) {
      var hs = Math.max(26, state.W / 36);
      ctx.fillRect(h[0] - hs / 2, h[1] - hs / 2, hs, hs);
    });
    var lb = se.w + ' × ' + se.h + '   at ' + se.x + ', ' + se.y;
    ctx.font = 'bold 28px Arial,sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    var lw = ctx.measureText(lb).width + 24,
      ly = se.y > 60 ? se.y - 36 : se.y + se.h + 36,
      lx = Math.max(0, Math.min(state.W - lw, se.x));
    ctx.fillStyle = '#2d7bff';
    ctx.fillRect(lx, ly - 20, lw, 40);
    ctx.fillStyle = '#fff';
    ctx.fillText(lb, lx + 12, ly);
  }
  if (state.GUIDE) {
    ctx.setLineDash([6, 6]);
    ctx.strokeStyle = '#ff3b81';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(state.W / 2, 0);
    ctx.lineTo(state.W / 2, state.H);
    ctx.stroke();
  }
  ctx.restore();
}
