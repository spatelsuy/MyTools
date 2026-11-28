// Canvas text helpers: rounded rectangles, wrapping and fitting.
import { state } from './state.js';
import { ctx } from './dom.js';

export function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function txt(s, x, y, size, col, a, wt) {
  ctx.save();
  ctx.globalAlpha *= a == null ? 1 : a;
  ctx.font = (wt || 'bold') + ' ' + size + 'px ' + state.FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = col;
  ctx.fillText(s, x, y);
  ctx.restore();
}

export function fitTxt(s, x, y, maxW, size, col, a) {
  ctx.save();
  ctx.font = 'bold ' + size + 'px ' + state.FONT;
  while (ctx.measureText(s).width > maxW && size > 28) {
    size -= 2;
    ctx.font = 'bold ' + size + 'px ' + state.FONT;
  }
  ctx.restore();
  txt(s, x, y, size, col, a);
}

export function wrap(s, mw) {
  var w = String(s).split(/\s+/),
    L = [],
    c = '';
  w.forEach(function (x) {
    var t = c ? c + ' ' + x : x;
    if (ctx.measureText(t).width > mw && c) {
      L.push(c);
      c = x;
    } else c = t;
  });
  if (c) L.push(c);
  return L;
}

export function wrapFit(s, mw, mh, size, minS, k) {
  var L;
  for (;;) {
    ctx.font = 'bold ' + size + 'px ' + state.FONT;
    L = wrap(s, mw);
    if (L.length * size * k <= mh || size <= minS) break;
    size -= 2;
  }
  return { L: L, fs: size, lh: size * k };
}
