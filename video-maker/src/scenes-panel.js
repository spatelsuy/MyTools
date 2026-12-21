// The Scenes step: scene cards, point-box controls and hit-testing.
import { state } from './state.js';
import { $, cv, mk, status } from './dom.js';
import { loadMedia } from './media.js';
import { startAudio, stopAudio } from './playback.js';
import { CARDSC, draw, gproxy } from './render.js';
import { numIn, setEnd, setStart } from './script.js';
import { bulletTime } from './util.js';

export function pbGet(s, i) {
  s.pb = s.pb || [];
  return (s.pb[i] = s.pb[i] || { x: 0, y: 0, r: 0, w: 0, scale: 1 });
}

export function pbGetItem(s, item) {
  var type = typeof item === 'string' ? item : (item && item.type) || 'box';
  if (type === 'brand') {
    return {
      get x() { return s.brandX || 0; },
      set x(v) { s.brandX = v; },
      get y() { return s.brandY || 0; },
      set y(v) { s.brandY = v; },
      get r() { return s.brandR || 0; },
      set r(v) { s.brandR = v; },
      get scale() { return s.brandScale || 1; },
      set scale(v) { s.brandScale = v; },
      get color() { return s.brandColor || '#6c7a9c'; },
      set color(v) { s.brandColor = v; },
      type: 'brand',
    };
  }
  if (type === 'heading') {
    return {
      get x() { return s.headX || 0; },
      set x(v) { s.headX = v; },
      get y() { return s.headY || 0; },
      set y(v) { s.headY = v; },
      get r() { return s.headR || 0; },
      set r(v) { s.headR = v; },
      get scale() { return s.headScale || 1; },
      set scale(v) { s.headScale = v; },
      get color() { return s.headColor || '#e5a823'; },
      set color(v) { s.headColor = v; },
      type: 'heading',
    };
  }
  if (type === 'title') {
    return {
      get x() { return s.titleX || 0; },
      set x(v) { s.titleX = v; },
      get y() { return s.titleY || 0; },
      set y(v) { s.titleY = v; },
      get r() { return s.titleR || 0; },
      set r(v) { s.titleR = v; },
      get scale() { return s.titleScale || 1; },
      set scale(v) { s.titleScale = v; },
      get color() { return s.titleColor || '#0b1740'; },
      set color(v) { s.titleColor = v; },
      type: 'title',
    };
  }
  if (type === 'line') {
    s.lines = s.lines || [];
    var li = typeof item === 'object' && item.i !== undefined ? item.i : 0;
    var ln = (s.lines[li] = s.lines[li] || { x: 0, y: 0, w: 400, h: 4, r: 0, color: '#e5a823' });
    return {
      get x() { return ln.x || 0; },
      set x(v) { ln.x = v; },
      get y() { return ln.y || 0; },
      set y(v) { ln.y = v; },
      get r() { return ln.r || 0; },
      set r(v) { ln.r = v; },
      get w() { return ln.w || 400; },
      set w(v) { ln.w = v; },
      get h() { return ln.h || 4; },
      set h(v) { ln.h = v; },
      get scale() { return (ln.w || 400) / 400; },
      set scale(v) { ln.w = Math.round(v * 400); },
      get color() { return ln.color || '#e5a823'; },
      set color(v) { ln.color = v; },
      type: 'line',
      i: li,
    };
  }
  var idx = typeof item === 'number' ? item : item && item.i !== undefined ? item.i : 0;
  var pb = pbGet(s, idx);
  if (!pb.color) pb.color = '#0b1740';
  return pb;
}

export function setPsel(v) {
  state.PSEL = v;
  if (v) {
    cv.style.touchAction = 'none';
    cv.style.cursor = 'move';
  } else if (!state.MSEL) {
    cv.style.touchAction = '';
    cv.style.cursor = '';
  }
}

export function normDeg(a) {
  a = ((a % 360) + 360) % 360;
  return a > 180 ? a - 360 : a;
}

/* Which element / point box (or the round rotate handle of the selected item) is under the preview point q? Items may be rotated. */
export function pbHit(q) {
  if (!state.PBR || state.STEP !== 5 || state.playing || state.recording || state.editOn)
    return null;
  var s = state.PBR.s,
    items = state.PBR.items ? state.PBR.items.slice(0) : [];
  if (!items.length && state.PBR.r) {
    state.PBR.r.forEach(function (r, i) {
      if (r) items.push({ type: 'box', i: i, cx: r.cx, cy: r.cy, w: r.w, h: r.h });
    });
  }

  var order = [];
  if (state.PSEL && state.PSEL.s === s) {
    for (var k = 0; k < items.length; k++) {
      var it = items[k];
      if (
        (state.PSEL.type && it.type === state.PSEL.type && (it.type !== 'box' || it.i === state.PSEL.i)) ||
        (!state.PSEL.type && it.type === 'box' && it.i === state.PSEL.i)
      ) {
        order.push(it);
        break;
      }
    }
  }
  for (var k = items.length - 1; k >= 0; k--) {
    if (order.indexOf(items[k]) < 0) order.push(items[k]);
  }

  for (var n = 0; n < order.length; n++) {
    var it = order[n],
      o = pbGetItem(s, it),
      a = ((o.r || 0) * Math.PI) / 180,
      centerCX = it.type === 'box' ? it.cx + (o.x || 0) : it.cx,
      centerCY = it.type === 'box' ? it.cy + (o.y || 0) : it.cy,
      /* Everything except lines is drawn enlarged by its Scale %, handles included. Undo that here. */
      zs = it.type === 'line' ? 1 : o.scale || 1,
      dx = q[0] - centerCX,
      dy = q[1] - centerCY,
      lx = (dx * Math.cos(a) + dy * Math.sin(a)) / zs,
      ly = (-dx * Math.sin(a) + dy * Math.cos(a)) / zs;

    var isCurSel =
      state.PSEL &&
      state.PSEL.s === s &&
      ((state.PSEL.type && it.type === state.PSEL.type && (it.type !== 'box' || it.i === state.PSEL.i)) ||
        (!state.PSEL.type && it.type === 'box' && it.i === state.PSEL.i));

    if (isCurSel && Math.hypot(lx, ly + it.h / 2 + 36) < 32) {
      return { item: it, i: it.i !== undefined ? it.i : 0, h: 'rot' };
    }
    /* render.js sets rsOk when the selected item can be resized from its side handles. */
    var canRs = isCurSel && state.PBR.rsOk === true;
    if (canRs && Math.hypot(lx - (it.w / 2 + 8), ly) < 24) {
      return { item: it, i: it.i !== undefined ? it.i : 0, h: 'rs-e' };
    }
    if (canRs && Math.hypot(lx + (it.w / 2 + 8), ly) < 24) {
      return { item: it, i: it.i !== undefined ? it.i : 0, h: 'rs-w' };
    }
    if (Math.abs(lx) <= it.w / 2 + 10 && Math.abs(ly) <= it.h / 2 + 10) {
      return { item: it, i: it.i !== undefined ? it.i : 0, h: false };
    }
  }
  return null;
}

/* Scenes whose "More options" section the user has opened, so it stays open when the list is redrawn. */
var moreOpen = new WeakSet();


/* The "Move or rotate" chooser goes on the same line (line) as the other point box settings.
   What is returned is the hint, or the position fields of the chosen element, to go underneath. */
function boxCtl(s, i, line) {
  var nb = (/key takeaway/i.test(s.label) || s.kind === 'a') && s.bullets.length ? 1 : s.bullets.length,
    w = mk('div', '', 'pbctl'),
    top = line;
  top.appendChild(mk('span', 'Move or rotate'));
  var ps = document.createElement('select');
  ps.setAttribute('aria-label', 'Choose an element to move or rotate in scene ' + (i + 1));
  var o0 = mk('option', 'Choose an element…');
  o0.value = '';
  ps.appendChild(o0);

  var opT = mk('option', 'Scene Title ("' + (s.label || 'Title') + '")');
  opT.value = 'title';
  ps.appendChild(opT);

  var hdText = (s.hd !== undefined && s.hd !== '') ? s.hd : ($('hd') ? $('hd').value : '');
  if (hdText) {
    var opH = mk('option', 'Top Heading ("' + hdText + '")');
    opH.value = 'heading';
    ps.appendChild(opH);
  }

  var brandText = (s && s.brand !== undefined && s.brand !== '') ? s.brand : (state.LAY && state.LAY.theme && state.LAY.theme.brand) || '';
  if (brandText) {
    var opB = mk('option', 'Brand / Subject ("' + brandText + '")');
    opB.value = 'brand';
    ps.appendChild(opB);
  }

  for (var n = 0; n < nb; n++) {
    var op = mk('option', 'Point Box ' + (n + 1));
    op.value = 'box:' + n;
    ps.appendChild(op);
  }

  if (s.lines && s.lines.length) {
    for (var li = 0; li < s.lines.length; li++) {
      var ln = s.lines[li];
      var deg = Math.round(normDeg(ln.r || 0));
      var opL = mk('option', 'Line ' + (li + 1) + ' (' + deg + '°)');
      opL.value = 'line:' + li;
      ps.appendChild(opL);
    }
  }

  var curSel = state.PSEL && state.PSEL.s === s ? state.PSEL : null;
  var selVal = '';
  if (curSel) {
    if (curSel.type === 'title') selVal = 'title';
    else if (curSel.type === 'heading') selVal = 'heading';
    else if (curSel.type === 'brand') selVal = 'brand';
    else if (curSel.type === 'line' && curSel.i !== undefined) selVal = 'line:' + curSel.i;
    else if (curSel.i !== undefined) selVal = 'box:' + curSel.i;
  }
  ps.value = selVal;
  ps.onchange = function () {
    state.playing = false;
    stopAudio();
    $('play').textContent = 'Play';
    if (ps.value === '') setPsel(null);
    else if (ps.value === 'title') {
      state.MSEL = null;
      setPsel({ s: s, type: 'title' });
      state.tpos = revealT(i);
    } else if (ps.value === 'heading') {
      state.MSEL = null;
      setPsel({ s: s, type: 'heading' });
      state.tpos = revealT(i);
    } else if (ps.value === 'brand') {
      state.MSEL = null;
      setPsel({ s: s, type: 'brand' });
      state.tpos = revealT(i);
    } else if (ps.value.indexOf('box:') === 0) {
      state.MSEL = null;
      var bi = +ps.value.slice(4);
      setPsel({ s: s, type: 'box', i: bi });
      state.tpos = revealT(i);
    } else if (ps.value.indexOf('line:') === 0) {
      state.MSEL = null;
      var lidx = +ps.value.slice(5);
      setPsel({ s: s, type: 'line', i: lidx });
      state.tpos = revealT(i);
    }
    renderScenes();
    draw(state.tpos);
  };
  top.appendChild(ps);

  if (!curSel) {
    var h = mk('span', 'Choose an element here or click it on the preview. Drag to move, or drag the round handle to rotate.');
    h.style.cssText = 'font-size:12px;color:var(--muted)';
    w.appendChild(h);
    return w;
  }

  var o = pbGetItem(s, curSel),
    r = mk('div', '', 'row'),
    ins = {};
  r.style.alignItems = 'center';
  r.style.gap = '6px';
  function sync() {
    ins.x.value = o.x || 0;
    ins.y.value = o.y || 0;
    ins.r.value = o.r || 0;
    if (ins.w) ins.w.value = o.w || 0;
    ins.scale.value = Math.round((o.scale || 1) * 100);
  }
  function ni(lab, key, aria) {
    var l = mk('label', lab, 'f'),
      x = document.createElement('input');
    l.style.cssText = 'flex-direction:row;align-items:center;gap:4px;white-space:nowrap;font-size:13px';
    x.type = 'number';
    x.value = o[key] || 0;
    x.style.width = '64px';
    x.style.padding = '4px 6px';
    x.setAttribute('aria-label', aria);
    x.oninput = function () {
      o[key] = parseFloat(x.value) || 0;
      draw(state.tpos);
    };
    l.appendChild(x);
    ins[key] = x;
    return l;
  }
  r.appendChild(ni('X', 'x', 'Horizontal offset'));
  r.appendChild(ni('Y', 'y', 'Vertical offset'));
  r.appendChild(ni('Angle', 'r', 'Angle in degrees'));
  if (curSel.type === 'box' || !curSel.type) {
    r.appendChild(ni('Width ±', 'w', 'Width adjustment in pixels'));
  }
  if (curSel.type === 'line') {
    r.appendChild(ni('Length', 'w', 'Line length in pixels'));
    r.appendChild(ni('Thick', 'h', 'Line thickness in pixels'));
  } else {
    var sl = mk('label', 'Scale %', 'f');
    sl.style.cssText = 'flex-direction:row;align-items:center;gap:4px;white-space:nowrap;font-size:13px';
    var sx = document.createElement('input');
    sx.type = 'number';
    sx.min = '40';
    sx.max = '200';
    sx.step = '5';
    sx.value = String(Math.round((o.scale || 1) * 100));
    sx.style.width = '64px';
    sx.style.padding = '4px 6px';
    sx.setAttribute('aria-label', 'Scale in percent');
    sx.oninput = function () {
      o.scale = Math.max(0.2, (parseFloat(sx.value) || 100) / 100);
      draw(state.tpos);
    };
    sl.appendChild(sx);
    ins.scale = sx;
    r.appendChild(sl);
  }

  // Font Color / Line Color
  var clabel = mk('label', curSel.type === 'line' ? 'Line Color' : 'Font Color', 'f');
  clabel.style.cssText = 'flex-direction:row;align-items:center;gap:4px;white-space:nowrap;font-size:13px';
  var cin = document.createElement('input');
  cin.type = 'color';
  cin.value = o.color || (curSel.type === 'brand' ? '#6c7a9c' : (curSel.type === 'heading' ? '#e5a823' : '#0b1740'));
  cin.style.cssText = 'width:32px;height:28px;padding:0;border:1px solid var(--line);border-radius:4px;cursor:pointer';
  cin.setAttribute('aria-label', 'Color of selected element');
  cin.oninput = function () {
    o.color = cin.value;
    draw(state.tpos);
  };
  clabel.appendChild(cin);
  r.appendChild(clabel);

  // Box background color (if point box)
  if (curSel.type === 'box' || !curSel.type) {
    var bgclabel = mk('label', 'Box BG', 'f');
    bgclabel.style.cssText = 'flex-direction:row;align-items:center;gap:4px;white-space:nowrap;font-size:13px';
    var bgcin = document.createElement('input');
    bgcin.type = 'color';
    bgcin.value = o.bgc || '#ffffff';
    bgcin.style.cssText = 'width:32px;height:28px;padding:0;border:1px solid var(--line);border-radius:4px;cursor:pointer';
    bgcin.setAttribute('aria-label', 'Box background color');
    bgcin.oninput = function () {
      o.bgc = bgcin.value;
      draw(state.tpos);
    };
    bgclabel.appendChild(bgcin);
    r.appendChild(bgclabel);
  }

  // Delete button for line
  if (curSel.type === 'line') {
    var delBtn = mk('button', 'Delete Line');
    delBtn.type = 'button';
    delBtn.style.cssText = 'color:#e11d48;padding:2px 8px;font-size:12px;cursor:pointer';
    delBtn.onclick = function () {
      if (s.lines && curSel.i !== undefined) {
        s.lines.splice(curSel.i, 1);
        setPsel(null);
        renderScenes();
        draw(state.tpos);
      }
    };
    r.appendChild(delBtn);
  }
  [
    ['←', -10, 0, 0, 0, 0, 'Move left 10px'],
    ['→', 10, 0, 0, 0, 0, 'Move right 10px'],
    ['↑', 0, -10, 0, 0, 0, 'Move up 10px'],
    ['↓', 0, 10, 0, 0, 0, 'Move down 10px'],
    ['⟲', 0, 0, -5, 0, 0, 'Rotate 5° anticlockwise'],
    ['⟳', 0, 0, 5, 0, 0, 'Rotate 5° clockwise'],
    ['＋', 0, 0, 0, 0, 0.05, 'Scale up 5%'],
    ['－', 0, 0, 0, 0, -0.05, 'Scale down 5%'],
  ].forEach(function (a) {
    var b = mk('button', a[0]);
    b.type = 'button';
    b.title = a[6];
    b.setAttribute('aria-label', a[6]);
    b.style.padding = '2px 7px';
    b.onclick = function () {
      o.x = (o.x || 0) + a[1];
      o.y = (o.y || 0) + a[2];
      o.r = Math.round(normDeg((o.r || 0) + a[3]));
      if (ins.w) o.w = (o.w || 0) + a[4];
      o.scale = Math.max(0.2, Math.round(((o.scale || 1) + a[5]) * 100) / 100);
      sync();
      draw(state.tpos);
    };
    r.appendChild(b);
  });
  var rs = mk('button', 'Reset');
  rs.type = 'button';
  rs.title = 'Put this element back in its automatic position and size';
  rs.onclick = function () {
    o.x = 0;
    o.y = 0;
    o.r = 0;
    if (ins.w) o.w = 0;
    o.scale = 1;
    sync();
    draw(state.tpos);
  };
  r.appendChild(rs);
  w.appendChild(r);
  return w;
}

function selMedia(s, o) {
  setPsel(null);
  state.playing = false;
  stopAudio();
  $('play').textContent = 'Play';
  state.MSEL = state.MSEL && state.MSEL.o === o ? null : { s: s, o: o };
  cv.style.touchAction = state.MSEL ? 'none' : '';
  cv.style.cursor = state.MSEL ? 'move' : '';
  if (state.MSEL) {
    var i = state.SC.indexOf(s),
      us = Math.max(s.t0, +$('st').value || 4),
      ne = state.SC[i + 1] ? state.SC[i + 1].t0 : state.TOT,
      d = Math.max(0.5, ne - us),
      n = s.imgs.length,
      k = s.imgs.indexOf(o),
      mid = us + ((k + 0.5) * d) / n,
      end = us + ((k + 1) * d) / n - 0.05;
    /* Show the moment when all the boxes have appeared (so none is still sliding in), as long as this picture is still on screen. */
    state.tpos = Math.min(state.TOT - 0.1, Math.max(mid, Math.min(revealT(i), end)));
  }
  renderScenes();
  draw(state.tpos);
  /* The Size slider is at the bottom of a long scene card, so bring it into view. */
  var sz = state.MSEL && document.querySelector('[aria-label="Size of the selected background in percent"]');
  if (sz) sz.scrollIntoView({ block: 'nearest' });
}

export function revealT(i) {
  var s = state.SC[i],
    S = +$('st').value || 4,
    us = Math.max(s.t0, S),
    ne = state.SC[i + 1] ? state.SC[i + 1].t0 : state.TOT,
    d = Math.max(0.5, ne - us),
    u = 0.3;
  if (/key takeaway/i.test(s.label) && s.bullets.length) {
    var n = s.bullets[0].split(' ').length;
    u = 0.9 + Math.max(1.5, Math.min(d * 0.6, n * 0.3)) + 0.2;
  } else
    s.bullets.forEach(function (_, j) {
      u = Math.max(u, Math.max(0.45, bulletTime(s, j) - 0.4 - us) + 0.6);
    });
  return Math.min(state.TOT - 0.1, us + Math.max(0.1, Math.min(u, d - 0.35)));
}

/* A small preview picture (or paused video frame) of a media object. */
function mediaThumb(o, alt) {
  var im = document.createElement(o.v ? 'video' : 'img');
  im.style.cssText = 'width:56px;height:40px;object-fit:cover;border-radius:4px';
  if (o.v) {
    im.src = o.url + '#t=0.1';
    im.muted = true;
    im.preload = 'metadata';
    im.playsInline = true;
    im.style.pointerEvents = 'none';
  } else {
    im.src = o.url;
    im.alt = alt;
  }
  return im;
}

function clearMsel() {
  state.MSEL = null;
  cv.style.touchAction = '';
  cv.style.cursor = '';
}

/* Select the shared picture or video in scene s, so its Size slider shows and it can be dragged on the preview. */
function selShared(s) {
  setPsel(null);
  state.playing = false;
  stopAudio();
  $('play').textContent = 'Play';
  var o = gproxy(s);
  /* The scene is about to be edited: give it its own copy of the Design step's size and place. */
  if (!s.gp && state.GBG.gp) s.gp = { cx: state.GBG.gp.cx, cy: state.GBG.gp.cy, z: state.GBG.gp.z };
  state.MSEL = state.MSEL && state.MSEL.o === o ? null : { s: s, o: o };
  cv.style.touchAction = state.MSEL ? 'none' : '';
  cv.style.cursor = state.MSEL ? 'move' : '';
  if (state.MSEL) state.tpos = revealT(state.SC.indexOf(s));
  renderScenes();
  draw(state.tpos);
  var sz =
    state.MSEL &&
    document.querySelector('[aria-label="Size of the shared picture or video in percent"]');
  if (sz) sz.scrollIntoView({ block: 'nearest' });
}

/* Design step: select the video behind the card, so its Size slider shows and it can be dragged on the preview. */
function selCard() {
  var o = gproxy(CARDSC);
  state.MSEL = state.MSEL && state.MSEL.o === o ? null : { s: CARDSC, o: o };
  renderScenes();
  draw(state.tpos);
}

/* Design step: the video that came with the voice-over. Its size and place here are the default for every scene
   (a scene can set its own on the Scenes step), and it can be dragged on the preview. */
function renderCardVideo() {
  var box = $('gbg'),
    g = state.GBG;
  box.textContent = '';
  box.hidden = !g;
  if (!g) return;
  var sel = !!(state.MSEL && state.MSEL.s === CARDSC),
    hd = document.createElement('h2');
  hd.textContent = 'Video behind the card and every scene';
  hd.style.fontSize = '15px';
  box.appendChild(hd);
  var t = document.createElement('div');
  t.className = 'row';
  t.style.alignItems = 'center';
  var b = document.createElement('button');
  b.style.cssText =
    'padding:0;line-height:0;background:none;border-radius:6px;border:2px solid ' + (sel ? '#2d7bff' : 'transparent');
  b.title = 'Click to move or resize it on the preview.';
  b.setAttribute('aria-label', 'Move or resize the video on the preview');
  b.setAttribute('aria-pressed', sel);
  b.appendChild(mediaThumb(g.o, 'Video'));
  b.onclick = selCard;
  var nm = document.createElement('span');
  nm.textContent = g.o.file ? g.o.file.name : 'Video';
  nm.style.cssText = 'font-size:13px;color:var(--muted)';
  t.appendChild(b);
  t.appendChild(nm);
  box.appendChild(t);
  var ol = document.createElement('label');
  ol.className = 'f';
  ol.style.cssText = 'flex-direction:row;align-items:center;gap:8px;flex-wrap:wrap';
  ol.appendChild(document.createTextNode('Video opacity'));
  var orr = document.createElement('input');
  orr.type = 'range';
  orr.min = 10;
  orr.max = 100;
  orr.value = g.op || 30;
  orr.style.cssText = 'flex:1 1 140px;width:auto';
  orr.setAttribute('aria-label', 'Video opacity in percent');
  var ov = document.createElement('span');
  ov.textContent = orr.value + '%';
  ov.style.cssText = 'min-width:3em;font-size:13px';
  orr.oninput = function () {
    g.op = +orr.value;
    ov.textContent = orr.value + '%';
    draw(state.tpos);
  };
  ol.appendChild(orr);
  ol.appendChild(ov);
  box.appendChild(ol);
  if (sel) {
    var cr = document.createElement('div');
    cr.className = 'row';
    cr.style.alignItems = 'center';
    var zl = document.createElement('span');
    zl.textContent = 'Size';
    zl.style.cssText = 'font-size:13px;color:var(--muted)';
    var zr = document.createElement('input');
    zr.type = 'range';
    zr.min = 10;
    zr.max = 300;
    zr.value = Math.round((g.gp ? g.gp.z : 1) * 100);
    zr.setAttribute('aria-label', 'Size of the video in percent');
    zr.style.flex = '1 1 120px';
    var zv = document.createElement('span');
    zv.textContent = zr.value + '%';
    zv.style.cssText = 'font-size:13px;min-width:3em';
    zr.oninput = function () {
      if (!g.gp) g.gp = { cx: 0.5, cy: 0.5, z: 1 };
      g.gp.z = zr.value / 100;
      zv.textContent = zr.value + '%';
      draw(state.tpos);
    };
    var rs = document.createElement('button');
    rs.textContent = 'Reset';
    rs.title = 'Fill the frame again';
    rs.onclick = function () {
      g.gp = undefined;
      renderScenes();
      draw(state.tpos);
    };
    var ap = document.createElement('button');
    ap.textContent = 'Use this size and place in all scenes';
    ap.title = 'Replaces any size and place set on the Scenes step.';
    ap.onclick = function () {
      state.SC.forEach(function (x) {
        x.gp = undefined;
      });
      status('Every scene now uses this size and place.');
      draw(state.tpos);
    };
    var zh = document.createElement('span');
    zh.textContent = '100% fills the frame. Drag the video on the preview to move it.';
    zh.style.cssText = 'font-size:12px;color:var(--muted)';
    [zl, zr, zv, rs, ap, zh].forEach(function (x) {
      cr.appendChild(x);
    });
    box.appendChild(cr);
  } else {
    var sh = document.createElement('span');
    sh.textContent = 'Click the picture above to move or resize it on the preview. Each scene can still set its own on the Scenes step.';
    sh.style.cssText = 'font-size:12px;color:var(--muted)';
    box.appendChild(sh);
  }
}

/* The shared picture or video's controls inside scene card s: show or hide it, then size and place it on the preview. */
function sharedRow(s, i) {
  var g = state.GBG;
  if (!g) return null;
  var shown = !g.off.has(s),
    sel = shown && !!(state.MSEL && state.MSEL.s === s && state.MSEL.o.gx),
    w = document.createElement('div');
  w.style.cssText = 'display:flex;flex-direction:column;gap:6px';
  var t = document.createElement('div');
  t.className = 'row';
  t.style.alignItems = 'center';
  var l = document.createElement('label');
  l.style.cssText = 'display:inline-flex;gap:4px;align-items:center;font-size:13px';
  var c = document.createElement('input');
  c.type = 'checkbox';
  c.checked = !g.off.has(s);
  c.setAttribute('aria-label', 'Show the shared picture or video in scene ' + (i + 1));
  c.onchange = function () {
    if (c.checked) g.off.delete(s);
    else {
      g.off.add(s);
      if (state.MSEL && state.MSEL.s === s && state.MSEL.o.gx) clearMsel();
    }
    renderScenes();
    draw(state.tpos);
  };
  l.appendChild(c);
  l.appendChild(document.createTextNode('Show the shared picture or video in this scene'));
  t.appendChild(l);
  if (shown) {
    var b = document.createElement('button');
    b.style.cssText =
      'padding:0;line-height:0;background:none;border-radius:6px;border:2px solid ' +
      (sel ? '#2d7bff' : 'transparent');
    b.title = 'Click to move or resize it on the preview.';
    b.setAttribute('aria-label', 'Move or resize the shared picture or video in scene ' + (i + 1) + ' on the preview');
    b.setAttribute('aria-pressed', sel);
    b.appendChild(mediaThumb(g.o, 'Shared picture'));
    b.onclick = function () {
      selShared(s);
    };
    t.appendChild(b);
  }
  w.appendChild(t);
  if (shown) {
    var ol = document.createElement('label');
    ol.className = 'f';
    ol.style.cssText = 'flex-direction:row;align-items:center;gap:8px;flex-wrap:wrap';
    ol.appendChild(document.createTextNode('Shared picture or video opacity'));
    var orr = document.createElement('input');
    orr.type = 'range';
    orr.min = 10;
    orr.max = 100;
    orr.value = s.gop || g.op || 30;
    orr.style.cssText = 'flex:1 1 140px;width:auto';
    orr.setAttribute('aria-label', 'Shared picture or video opacity for scene ' + (i + 1) + ' in percent');
    var ov = document.createElement('span');
    ov.textContent = orr.value + '%';
    ov.style.cssText = 'min-width:3em;font-size:13px';
    orr.oninput = function () {
      s.gop = +orr.value;
      ov.textContent = orr.value + '%';
      draw(state.tpos);
    };
    ol.appendChild(orr);
    ol.appendChild(ov);
    w.appendChild(ol);
  }
  if (sel) {
    var cr = document.createElement('div');
    cr.className = 'row';
    cr.style.alignItems = 'center';
    var zl = document.createElement('span');
    zl.textContent = 'Size';
    zl.style.cssText = 'font-size:13px;color:var(--muted)';
    var zr = document.createElement('input');
    zr.type = 'range';
    zr.min = 10;
    zr.max = 300;
    zr.value = Math.round((s.gp ? s.gp.z : 1) * 100);
    zr.setAttribute('aria-label', 'Size of the shared picture or video in percent');
    zr.style.flex = '1 1 120px';
    var zv = document.createElement('span');
    zv.textContent = zr.value + '%';
    zv.style.cssText = 'font-size:13px;min-width:3em';
    zr.oninput = function () {
      if (!s.gp) s.gp = { cx: 0.5, cy: 0.5, z: 1 };
      s.gp.z = zr.value / 100;
      zv.textContent = zr.value + '%';
      draw(state.tpos);
    };
    var rs = document.createElement('button');
    rs.textContent = 'Reset';
    rs.title = 'Fill the frame again';
    rs.onclick = function () {
      s.gp = { cx: 0.5, cy: 0.5, z: 1 };
      renderScenes();
      draw(state.tpos);
    };
    var ap = document.createElement('button');
    ap.textContent = 'Use this size and place in all scenes';
    ap.onclick = function () {
      state.SC.forEach(function (x) {
        x.gp = s.gp ? { cx: s.gp.cx, cy: s.gp.cy, z: s.gp.z } : undefined;
      });
      status('This size and place is now used in every scene.');
      draw(state.tpos);
    };
    var zh = document.createElement('span');
    zh.textContent = '100% fills the frame. Drag it on the preview to move it.';
    zh.style.cssText = 'font-size:12px;color:var(--muted)';
    [zl, zr, zv, rs, ap, zh].forEach(function (x) {
      cr.appendChild(x);
    });
    w.appendChild(cr);
  } else if (shown) {
    var sh = document.createElement('span');
    sh.textContent = 'Click the picture above to move or resize it on the preview.';
    sh.style.cssText = 'font-size:12px;color:var(--muted)';
    w.appendChild(sh);
  }
  return w;
}

function fontAndSizeControls(s) {
  var frow = mk('div', '', 'row');
  frow.style.cssText = 'align-items:center;gap:12px;margin:2px 0 6px;flex-wrap:wrap';

  function slider(label, min, max, val, onval) {
    var l = mk('label', '', 'f');
    l.style.cssText = 'flex-direction:row;align-items:center;gap:6px;font-size:13px;white-space:nowrap';
    l.appendChild(mk('span', label));
    var inp = document.createElement('input');
    inp.type = 'range';
    inp.min = String(min);
    inp.max = String(max);
    inp.step = '5';
    inp.value = String(val);
    inp.style.width = '88px';
    var vspan = mk('span', val + '%');
    vspan.style.minWidth = '36px';
    inp.oninput = function () {
      vspan.textContent = inp.value + '%';
      onval(+inp.value / 100);
      draw(state.tpos);
    };
    l.appendChild(inp);
    l.appendChild(vspan);
    return l;
  }

  frow.appendChild(
    slider('Title size:', 50, 200, Math.round((s.titleScale || 1) * 100), function (v) {
      s.titleScale = v;
    })
  );
  frow.appendChild(
    slider('Points text size:', 50, 200, Math.round((s.fontScale || 1) * 100), function (v) {
      s.fontScale = v;
    })
  );
  frow.appendChild(
    slider('Box width:', 50, 160, Math.round((s.boxScale || 1) * 100), function (v) {
      s.boxScale = v;
    })
  );
  frow.appendChild(
    slider('Heading size:', 50, 200, Math.round((s.headScale || 1) * 100), function (v) {
      s.headScale = v;
    })
  );

  var bgRow = mk('label', '', 'f');
  bgRow.style.cssText = 'flex-direction:row;align-items:center;gap:6px;font-size:13px;white-space:nowrap';
  bgRow.appendChild(mk('span', 'Scene BG:'));
  var bgIn = document.createElement('input');
  bgIn.type = 'color';
  bgIn.value = s.bgc || state.LAY.bg || '#ffffff';
  bgIn.style.cssText = 'width:32px;height:28px;padding:0;border:1px solid var(--line);border-radius:4px;cursor:pointer';
  bgIn.oninput = function () {
    s.bgc = bgIn.value;
    draw(state.tpos);
  };
  bgRow.appendChild(bgIn);
  var rstBg = mk('button', 'Reset');
  rstBg.type = 'button';
  rstBg.style.padding = '2px 6px';
  rstBg.onclick = function () {
    delete s.bgc;
    bgIn.value = state.LAY.bg || '#ffffff';
    draw(state.tpos);
  };
  bgRow.appendChild(rstBg);
  frow.appendChild(bgRow);

  return frow;
}

var globalSettingsOpen = true;
/* The gold underline checkbox (#stl) lives in index.html; keep its label so it survives re-renders. */
var stlLabel = null;
/* Scenes whose body is collapsed (shown as "+"). */
var collapsedScenes = new WeakSet();

function renderGlobalSceneHeaders() {
  var f = $('scf');
  if (!f) return;
  if (!stlLabel && $('stl')) stlLabel = $('stl').parentNode;
  f.textContent = '';

  var det = document.createElement('details');
  det.className = 'sc-global-details';
  det.open = globalSettingsOpen;
  det.style.cssText =
    'width:100%;background:var(--surface);border:1px solid var(--line);border-radius:10px;margin:8px 0;overflow:hidden';
  det.ontoggle = function () {
    globalSettingsOpen = det.open;
  };

  var sum = document.createElement('summary');
  sum.style.cssText =
    'padding:10px 14px;cursor:pointer;font-weight:600;font-size:13px;display:flex;align-items:center;justify-content:space-between;user-select:none;color:var(--text)';
  var stitle = mk('span', 'Global Scene Settings (Brand, Top Heading, Page Color, Gold Underline)');
  var shint = mk('span', 'Collapse / Expand');
  shint.style.cssText = 'font-size:11px;color:var(--muted);font-weight:normal';
  sum.appendChild(stitle);
  sum.appendChild(shint);
  det.appendChild(sum);

  var gwrap = mk('div', '', 'row');
  gwrap.style.cssText = 'align-items:center;gap:16px;padding:6px 14px 12px;flex-wrap:wrap';

  var bl = mk('label', '', 'f');
  bl.style.cssText = 'flex:1 1 200px;font-size:13px;gap:3px';
  var bspan = mk('span', 'Subject / Brand name (top of scenes & card):');
  bspan.style.cssText = 'font-size:12px;color:var(--muted);font-weight:600';
  bl.appendChild(bspan);
  var bin = document.createElement('input');
  bin.type = 'text';
  bin.value = (state.LAY && state.LAY.theme && state.LAY.theme.brand) || '';
  bin.placeholder = 'e.g. SPBASIC LESSONS';
  bin.setAttribute('aria-label', 'Subject or brand name');
  bin.oninput = function () {
    if (state.LAY && state.LAY.theme) {
      state.LAY.theme.brand = bin.value;
      draw(state.tpos);
    }
  };
  bl.appendChild(bin);

  var hl = mk('label', '', 'f');
  hl.style.cssText = 'flex:1 1 240px;font-size:13px;gap:3px';
  var hspan = mk('span', 'Global Top Heading (shown on every scene):');
  hspan.style.cssText = 'font-size:12px;color:var(--muted);font-weight:600';
  hl.appendChild(hspan);
  var hin = document.createElement('input');
  hin.type = 'text';
  hin.value = $('hd') ? $('hd').value : '';
  hin.placeholder = 'e.g. LESSON 1 · FRACTIONS';
  hin.setAttribute('aria-label', 'Global top heading');
  hin.oninput = function () {
    if ($('hd')) $('hd').value = hin.value;
    draw(state.tpos);
  };
  hl.appendChild(hin);

  var pgl = mk('label', '', 'f');
  pgl.style.cssText = 'flex:0 0 auto;font-size:13px;gap:3px';
  var pgspan = mk('span', 'Global Page Color:');
  pgspan.style.cssText = 'font-size:12px;color:var(--muted);font-weight:600';
  pgl.appendChild(pgspan);
  var pgin = document.createElement('input');
  pgin.type = 'color';
  pgin.value = state.LAY.bg || '#ffffff';
  pgin.style.cssText = 'width:36px;height:32px;padding:0;border:1px solid var(--line);border-radius:4px;cursor:pointer';
  pgin.setAttribute('aria-label', 'Global page background color');
  pgin.oninput = function () {
    state.LAY.bg = pgin.value;
    draw(state.tpos);
  };
  pgl.appendChild(pgin);

  gwrap.appendChild(bl);
  gwrap.appendChild(hl);
  gwrap.appendChild(pgl);
  if (stlLabel) gwrap.appendChild(stlLabel);
  det.appendChild(gwrap);
  f.appendChild(det);
}

export function renderScenes() {
  var box = $('sc');
  box.textContent = '';
  if (state.PSEL && state.SC.indexOf(state.PSEL.s) < 0) setPsel(null);
  if (
    state.MSEL &&
    (state.MSEL.s === CARDSC
      ? !state.GBG
      : state.SC.indexOf(state.MSEL.s) < 0 ||
        (state.MSEL.o.gx
          ? !state.GBG || state.GBG.off.has(state.MSEL.s)
          : (state.MSEL.s.imgs || []).indexOf(state.MSEL.o) < 0))
  ) {
    state.MSEL = null;
    cv.style.touchAction = '';
    cv.style.cursor = '';
  }
  renderGlobalSceneHeaders();
  renderCardVideo();
  state.SC.forEach(function (s, i) {
    var d = document.createElement('div');
    d.className = 'sc';
    var body = document.createElement('div');
    body.style.cssText = 'display:flex;flex-direction:column;gap:6px';
    var collapsed = collapsedScenes.has(s);
    body.style.display = collapsed ? 'none' : 'flex';
    var tg = document.createElement('button');
    tg.type = 'button';
    tg.textContent = collapsed ? '+' : '−';
    tg.title = 'Collapse or expand this scene';
    tg.setAttribute('aria-label', 'Collapse or expand scene ' + (i + 1));
    tg.setAttribute('aria-expanded', String(!collapsed));
    tg.style.cssText = 'min-width:26px;font-weight:700';
    tg.onclick = function () {
      collapsed = !collapsed;
      body.style.display = collapsed ? 'none' : 'flex';
      if (collapsed) collapsedScenes.add(s);
      else collapsedScenes.delete(s);
      tg.textContent = collapsed ? '+' : '−';
      tg.setAttribute('aria-expanded', String(!collapsed));
    };
    var h = document.createElement('div');
    h.className = 'h';
    h.style.flexWrap = 'wrap';
    var li = document.createElement('input');
    li.type = 'text';
    li.value = s.label;
    li.placeholder = 'Scene ' + (i + 1) + ' Title';
    li.style.flex = '0 1 150px';
    li.style.minWidth = '0';
    li.setAttribute('aria-label', 'Scene ' + (i + 1) + ' title');
    li.oninput = function () {
      s.label = li.value;
      draw(state.tpos);
    };
    var a = document.createElement('span');
    a.textContent = 'Start';
    var b = document.createElement('span');
    b.textContent = 'End';
    var ts = numIn(
      s.t0,
      false,
      i === 0
        ? 'Start time in seconds. The opening card stays on screen until then.'
        : 'Start time in seconds. The previous scene is not changed.',
      'Start time of scene ' + (i + 1) + ' in seconds',
      function (v) {
        setStart(i, v);
      }
    );
    var te = numIn(
      s.t1,
      false,
      'End time in seconds. The next scene starts here.',
      'End time of scene ' + (i + 1) + ' in seconds',
      function (v) {
        setEnd(i, v);
      }
    );
    var pv = document.createElement('button');
    pv.textContent = '▶';
    pv.title = 'Preview from this scene';
    pv.setAttribute('aria-label', 'Preview scene ' + (i + 1));
    pv.onclick = function () {
      state.tpos = state.playing
        ? Math.min(state.TOT - 0.1, Math.max(s.t0, +$('st').value || 4) + 0.05)
        : revealT(i);
      if (state.playing) {
        state.t0 = performance.now() - state.tpos * 1000;
        startAudio(state.tpos);
      }
      draw(state.tpos);
    };
    var rm = document.createElement('button');
    rm.textContent = '✕';
    rm.title = 'Remove scene';
    rm.setAttribute('aria-label', 'Remove scene ' + (i + 1));
    rm.onclick = function () {
      var r = state.SC.splice(i, 1)[0];
      if (i > 0) state.SC[i - 1].t1 = r.t1;
      else if (state.SC[0]) state.SC[0].t0 = 0;
      renderScenes();
      draw(state.tpos);
    };
    [tg, li, a, ts, b, te, pv, rm].forEach(function (x) {
      h.appendChild(x);
    });

    var hdRow = document.createElement('div');
    hdRow.className = 'row';
    hdRow.style.cssText = 'align-items:center;gap:8px;margin:2px 0';
    var hdLbl = document.createElement('span');
    hdLbl.textContent = 'Top Heading:';
    hdLbl.style.cssText = 'font-size:12px;color:var(--muted);white-space:nowrap';
    var hdi = document.createElement('input');
    hdi.type = 'text';
    hdi.value = s.hd !== undefined ? s.hd : '';
    hdi.placeholder = 'Default: ' + (($('hd') && $('hd').value) || 'Lesson Heading');
    hdi.title = 'Custom top heading for this scene (leave blank to use the global heading)';
    hdi.style.cssText = 'flex:1 1 180px;max-width:75%;font-size:13px;padding:4px 8px';
    hdi.oninput = function () {
      s.hd = hdi.value;
      draw(state.tpos);
    };
    hdRow.appendChild(hdLbl);
    hdRow.appendChild(hdi);

    var ta = document.createElement('textarea');
    ta.rows = Math.min(7, s.bullets.length + 1);
    ta.value = s.bullets.join('\n');
    ta.setAttribute(
      'aria-label',
      (s.kind === 'q' ? 'Question and options for scene ' : s.kind === 'a' ? 'Answer and explanation for scene ' : 'Key points for scene ') + (i + 1)
    );
    ta.oninput = function () {
      var nb = ta.value
        .split('\n')
        .map(function (x) {
          return x.trim();
        })
        .filter(Boolean);
      s.bullets = nb;
      s.f = nb.map(function (_, k) {
        return k / nb.length;
      });
      s.sT = null;
      draw(state.tpos);
    };
    var qh = null;
    if (s.kind === 'q' || s.kind === 'a') {
      qh = document.createElement('span');
      qh.textContent =
        s.kind === 'q'
          ? 'One line each: line 1 is the question, then the options A, B, C … (up to F). Add or remove a line to change the number of options.'
          : 'One line each: line 1 is the answer (for example “B: one quarter”), line 2 is the explanation.';
      qh.style.cssText = 'font-size:12px;color:var(--muted)';
    }
    var op = document.createElement('div');
    op.className = 'row pbline';
    op.style.alignItems = 'center';
    var bl = document.createElement('span');
    bl.textContent = 'Point box';
    var bsel = document.createElement('select');
    bsel.setAttribute('aria-label', 'Point box style for scene ' + (i + 1));
    [
      ['white', 'White'],
      ['color', 'Colour'],
      ['none', 'Transparent'],
    ].forEach(function (o) {
      var e = document.createElement('option');
      e.value = o[0];
      e.textContent = o[1];
      bsel.appendChild(e);
    });
    bsel.value = s.box || 'white';
    var bc = document.createElement('input');
    bc.type = 'color';
    bc.value = s.boxc || '#ffffff';
    bc.setAttribute('aria-label', 'Point box colour for scene ' + (i + 1));
    bc.style.display = bsel.value === 'color' ? '' : 'none';
    bsel.onchange = function () {
      s.box = bsel.value;
      bc.style.display = bsel.value === 'color' ? '' : 'none';
      draw(state.tpos);
    };
    bc.oninput = function () {
      s.boxc = bc.value;
      draw(state.tpos);
    };
    var nl = document.createElement('label');
    nl.style.cssText = 'display:inline-flex;gap:4px;align-items:center;font-size:13px';
    var nc = document.createElement('input');
    nc.type = 'checkbox';
    nc.checked = s.num !== false;
    nc.onchange = function () {
      s.num = nc.checked;
      draw(state.tpos);
    };
    nl.appendChild(nc);
    nl.appendChild(document.createTextNode('Numbers'));
    if (qh) nl.style.display = 'none';
    [bl, bsel, bc, nl].forEach(function (x) {
      op.appendChild(x);
    });

    var addLineBtn = mk('button', '+ Line');
    addLineBtn.type = 'button';
    addLineBtn.title = 'Add a line to scene ' + (i + 1) + ' (drag on preview to move or rotate)';
    addLineBtn.style.padding = '2px 9px';
    addLineBtn.onclick = function () {
      s.lines = s.lines || [];
      s.lines.push({ x: 0, y: 0, w: 400, h: 4, r: 0, color: state.GOLD || '#e5a823' });
      setPsel({ s: s, type: 'line', i: s.lines.length - 1 });
      state.tpos = revealT(i);
      renderScenes();
      draw(state.tpos);
    };
    op.appendChild(addLineBtn);

    var bctl = boxCtl(s, i, op);
    var lab = document.createElement('label');
    lab.className = 'f';
    lab.textContent = 'Background images or videos (optional)';
    lab.title =
      'Background images, animated GIFs or videos. Each gets an equal share of this scene’s time. GIFs and videos play (videos muted) and repeat.';
    var fi = document.createElement('input');
    fi.type = 'file';
    fi.accept = 'image/*,video/*,.mp4,.m4v,.mp4v,.webm,.mov,.ogv';
    fi.multiple = true;
    fi.setAttribute('aria-label', 'Background images or videos for scene ' + (i + 1));
    fi.onchange = function (e) {
      var fs = Array.prototype.slice.call(e.target.files);
      Promise.all(fs.map(loadMedia)).then(function (r) {
        var bad = r
          .filter(function (x) {
            return x.err;
          })
          .map(function (x) {
            return x.err;
          });
        var added = r.filter(function (x) {
          return !x.err;
        });
        s.imgs = (s.imgs || []).concat(added);
        renderScenes();
        draw(state.tpos);
        /* Select the new picture so its Size slider shows and it can be dragged on the preview. */
        if (added.length) selMedia(s, added[added.length - 1]);
        var still = added.filter(function (x) {
          return x.note;
        });
        if (bad.length)
          status(
            'This browser couldn’t open: ' +
              bad.join(', ') +
              '. Try an MP4 (H.264) or WebM video, or a JPG or PNG image.'
          );
        else if (still.length)
          status(
            still
              .map(function (x) {
                return x.note;
              })
              .join(', ') + ' is too large to animate, so its first frame is used.'
          );
        else if (
          added.some(function (x) {
            return /\.gif$/i.test(x.file.name) && !x.g;
          })
        )
          status(
            'This GIF isn’t animated, or this browser can’t play GIFs. Only its first frame is used. Chrome and Edge play GIFs.'
          );
      });
    };
    lab.appendChild(fi);
    var th = document.createElement('div');
    th.className = 'row';
    (s.imgs || []).forEach(function (o, k) {
      var sel = !!(state.MSEL && state.MSEL.o === o),
        w = document.createElement('button');
      w.style.cssText =
        'padding:0;line-height:0;background:none;border-radius:6px;border:2px solid ' +
        (sel ? '#2d7bff' : 'transparent');
      w.title =
        (o.v ? 'Video' : 'Image') + ' ' + (k + 1) + '. Click to move or resize it on the preview.';
      w.setAttribute('aria-label', 'Move or resize background ' + (k + 1) + ' on the preview');
      w.setAttribute('aria-pressed', sel);
      var im = document.createElement(o.v ? 'video' : 'img');
      im.style.cssText = 'width:56px;height:40px;object-fit:cover;border-radius:4px';
      if (o.v) {
        im.src = o.url + '#t=0.1';
        im.muted = true;
        im.preload = 'metadata';
        im.playsInline = true;
        im.style.pointerEvents = 'none';
      } else {
        im.src = o.url;
        im.alt = 'Background ' + (k + 1);
      }
      w.appendChild(im);
      w.onclick = function () {
        selMedia(s, o);
      };
      var x = document.createElement('button');
      x.textContent = '✕';
      x.title = 'Remove';
      x.setAttribute('aria-label', 'Remove background ' + (k + 1));
      x.onclick = function () {
        s.imgs.splice(k, 1);
        renderScenes();
        draw(state.tpos);
      };
      var g = document.createElement('span');
      g.style.cssText = 'display:inline-flex;align-items:center;gap:4px';
      g.appendChild(w);
      g.appendChild(x);
      th.appendChild(g);
    });
    /* Point box and background settings sit in a collapsible section, closed until the user opens it
       (kept open while one of this scene's boxes or pictures is selected). */
    var det = document.createElement('details');
    det.style.cssText = 'display:flex;flex-direction:column;gap:6px';
    det.open = moreOpen.has(s) || !!(state.PSEL && state.PSEL.s === s) || !!(state.MSEL && state.MSEL.s === s);
    det.ontoggle = function () {
      if (det.open) moreOpen.add(s);
      else moreOpen.delete(s);
    };
    var sm = document.createElement('summary');
    sm.textContent = 'More options: point boxes and background';
    sm.style.cssText = 'cursor:pointer;font-size:13px;color:var(--muted);margin-bottom:6px';
    det.appendChild(sm);
    var inner = document.createElement('div');
    inner.style.cssText = 'display:flex;flex-direction:column;gap:6px';
    det.appendChild(inner);
    d.appendChild(h);
    d.appendChild(body);
    body.appendChild(hdRow);
    if (qh) body.appendChild(qh);
    body.appendChild(ta);
    body.appendChild(det);
    inner.appendChild(fontAndSizeControls(s));
    inner.appendChild(op);
    inner.appendChild(bctl);
    var shr = sharedRow(s, i);
    if (shr) inner.appendChild(shr);
    inner.appendChild(lab);
    if (s.imgs && s.imgs.length) {
      inner.appendChild(th);
      var mh = document.createElement('span');
      mh.textContent = 'Click a picture to select it, drag it on the preview to move it, and use Size to resize it.';
      mh.style.cssText = 'font-size:12px;color:var(--muted)';
      inner.appendChild(mh);
    }
    if (s.imgs && s.imgs.length) {
      var ol = document.createElement('label');
      ol.className = 'f';
      ol.style.cssText = 'flex-direction:row;align-items:center;gap:8px;flex-wrap:wrap';
      ol.appendChild(document.createTextNode('Background opacity'));
      var orr = document.createElement('input');
      orr.type = 'range';
      orr.min = 10;
      orr.max = 100;
      orr.value = s.op || 30;
      orr.style.cssText = 'flex:1 1 140px;width:auto';
      orr.setAttribute('aria-label', 'Background opacity for scene ' + (i + 1) + ' in percent');
      var ov = document.createElement('span');
      ov.textContent = orr.value + '%';
      ov.style.cssText = 'min-width:3em;font-size:13px';
      orr.oninput = function () {
        s.op = +orr.value;
        ov.textContent = orr.value + '%';
        draw(state.tpos);
      };
      ol.appendChild(orr);
      ol.appendChild(ov);
      inner.appendChild(ol);
    }
    if (state.MSEL && state.MSEL.s === s && !state.MSEL.o.gx) {
      var o = state.MSEL.o,
        cr = document.createElement('div');
      cr.className = 'row';
      cr.style.alignItems = 'center';
      var zl = document.createElement('span');
      zl.textContent = 'Size';
      zl.style.cssText = 'font-size:13px;color:var(--muted)';
      var zr = document.createElement('input');
      zr.type = 'range';
      zr.min = 10;
      zr.max = 300;
      zr.value = Math.round((o.p ? o.p.z : 1) * 100);
      zr.setAttribute('aria-label', 'Size of the selected background in percent');
      zr.style.flex = '1 1 120px';
      var zv = document.createElement('span');
      zv.textContent = zr.value + '%';
      zv.style.cssText = 'font-size:13px;min-width:3em';
      zr.oninput = function () {
        if (!o.p) o.p = { cx: 0.5, cy: 0.5, z: 1 };
        o.p.z = zr.value / 100;
        zv.textContent = zr.value + '%';
        draw(state.tpos);
      };
      var rs = document.createElement('button');
      rs.textContent = 'Reset';
      rs.title = 'Fill the frame again';
      rs.onclick = function () {
        o.p = undefined;
        renderScenes();
        draw(state.tpos);
      };
      var ht = document.createElement('span');
      ht.textContent = '100% fills the frame.';
      ht.style.cssText = 'font-size:12px;color:var(--muted)';
      [zl, zr, zv, rs, ht].forEach(function (x) {
        cr.appendChild(x);
      });
      inner.appendChild(cr);
    }
    box.appendChild(d);
  });
}
