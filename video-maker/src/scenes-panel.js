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
  return (s.pb[i] = s.pb[i] || { x: 0, y: 0, r: 0 });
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

/* Which point box (or the round rotate handle of the selected box) is under the preview point q? Boxes may be rotated. */
export function pbHit(q) {
  if (!state.PBR || state.STEP !== 5 || state.playing || state.recording || state.editOn)
    return null;
  var s = state.PBR.s,
    rs = state.PBR.r,
    order = [],
    i;
  if (state.PSEL && state.PSEL.s === s && rs[state.PSEL.i]) order.push(state.PSEL.i);
  for (i = rs.length - 1; i >= 0; i--)
    if (rs[i] && i !== (state.PSEL && state.PSEL.s === s ? state.PSEL.i : -1)) order.push(i);
  for (var n = 0; n < order.length; n++) {
    i = order[n];
    var r = rs[i],
      o = (s.pb && s.pb[i]) || {},
      a = ((o.r || 0) * Math.PI) / 180,
      dx = q[0] - (r.cx + (o.x || 0)),
      dy = q[1] - (r.cy + (o.y || 0)),
      lx = dx * Math.cos(a) + dy * Math.sin(a),
      ly = -dx * Math.sin(a) + dy * Math.cos(a);
    if (
      state.PSEL &&
      state.PSEL.s === s &&
      state.PSEL.i === i &&
      Math.hypot(lx, ly + r.h / 2 + 40) < 36
    )
      return { i: i, h: true };
    if (Math.abs(lx) <= r.w / 2 && Math.abs(ly) <= r.h / 2) return { i: i };
  }
  return null;
}

/* Scenes whose "More options" section the user has opened, so it stays open when the list is redrawn. */
var moreOpen = new WeakSet();


/* The "Move or rotate a box" chooser goes on the same line (line) as the other point box settings.
   What is returned is the hint, or the position fields of the chosen box, to go underneath. */
function boxCtl(s, i, line) {
  var nb = (/key takeaway/i.test(s.label) || s.kind === 'a') && s.bullets.length ? 1 : s.bullets.length,
    w = mk('div', '', 'pbctl'),
    top = line;
  top.appendChild(mk('span', 'Move or rotate'));
  var ps = document.createElement('select');
  ps.setAttribute('aria-label', 'Choose a point box to move or rotate in scene ' + (i + 1));
  var o0 = mk('option', 'Choose a box…');
  o0.value = '';
  ps.appendChild(o0);
  for (var n = 0; n < nb; n++) {
    var op = mk('option', 'Box ' + (n + 1));
    op.value = n;
    ps.appendChild(op);
  }
  var on = !!(state.PSEL && state.PSEL.s === s && state.PSEL.i < nb);
  ps.value = on ? String(state.PSEL.i) : '';
  ps.onchange = function () {
    state.playing = false;
    stopAudio();
    $('play').textContent = 'Play';
    if (ps.value === '') setPsel(null);
    else {
      state.MSEL = null;
      setPsel({ s: s, i: +ps.value });
      state.tpos = revealT(i);
    }
    renderScenes();
    draw(state.tpos);
  };
  top.appendChild(ps);
  if (!on) {
    var h = mk('span', 'Choose a box here or click it on the preview. Drag to move it, or drag the round handle to rotate it.');
    h.style.cssText = 'font-size:12px;color:var(--muted)';
    w.appendChild(h);
    return w;
  }
  var o = pbGet(s, state.PSEL.i),
    r = mk('div', '', 'row'),
    ins = {};
  r.style.alignItems = 'center';
  r.style.gap = '6px';
  function sync() {
    ins.x.value = o.x;
    ins.y.value = o.y;
    ins.r.value = o.r;
  }
  function ni(lab, key, aria) {
    var l = mk('label', lab, 'f'),
      x = document.createElement('input');
    l.style.cssText = 'flex-direction:row;align-items:center;gap:4px;white-space:nowrap;font-size:13px';
    x.type = 'number';
    x.value = o[key];
    x.style.width = '64px';
    x.style.padding = '4px 6px';
    x.setAttribute('aria-label', aria + ' of box ' + (state.PSEL.i + 1));
    x.oninput = function () {
      o[key] = parseFloat(x.value) || 0;
      draw(state.tpos);
    };
    l.appendChild(x);
    ins[key] = x;
    return l;
  }
  [
    ni('X', 'x', 'Horizontal offset'),
    ni('Y', 'y', 'Vertical offset'),
    ni('Angle', 'r', 'Angle'),
  ].forEach(function (x) {
    r.appendChild(x);
  });
  [
    ['←', -10, 0, 0, 'Move left'],
    ['→', 10, 0, 0, 'Move right'],
    ['↑', 0, -10, 0, 'Move up'],
    ['↓', 0, 10, 0, 'Move down'],
    ['⟲', 0, 0, -5, 'Rotate 5° anticlockwise'],
    ['⟳', 0, 0, 5, 'Rotate 5° clockwise'],
  ].forEach(function (a) {
    var b = mk('button', a[0]);
    b.type = 'button';
    b.title = a[4];
    b.setAttribute('aria-label', a[4]);
    b.style.padding = '2px 7px';
    b.onclick = function () {
      o.x += a[1];
      o.y += a[2];
      o.r = Math.round(normDeg(o.r + a[3]));
      sync();
      draw(state.tpos);
    };
    r.appendChild(b);
  });
  var rs = mk('button', 'Reset');
  rs.type = 'button';
  rs.title = 'Put this box back in its automatic position';
  rs.onclick = function () {
    o.x = 0;
    o.y = 0;
    o.r = 0;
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
  renderCardVideo();
  state.SC.forEach(function (s, i) {
    var d = document.createElement('div');
    d.className = 'sc';
    var h = document.createElement('div');
    h.className = 'h';
    h.style.flexWrap = 'wrap';
    var li = document.createElement('input');
    li.type = 'text';
    li.value = s.label;
    li.style.flex = '1 1 150px';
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
    [li, a, ts, b, te, pv, rm].forEach(function (x) {
      h.appendChild(x);
    });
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
    if (qh) d.appendChild(qh);
    d.appendChild(ta);
    d.appendChild(det);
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
