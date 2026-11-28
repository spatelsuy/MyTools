// The guided steps, video size and layout loading.
import { state } from './state.js';
import { applyTheme } from './card-render.js';
import { $, cv, mk, status } from './dom.js';
import { initImgs, renderProps } from './layout-editor.js';
import { stopAudio } from './playback.js';
import { draw } from './render.js';
import { revealT, setPsel } from './scenes-panel.js';
import { build } from './script.js';
import { renderTheme, setEdit } from './toolbar.js';

/* ---------- Sizes, layouts and the guided steps ---------- */
function scaleLayout(j, fr, to) {
  var c = JSON.parse(
      JSON.stringify(j, function (k, v) {
        return k.charAt(0) === '_' ? undefined : v;
      })
    ),
    sx = to[0] / fr[0],
    sy = to[1] / fr[1],
    k = Math.min(sx, sy);
  c.els.forEach(function (e) {
    e.x *= sx;
    e.w *= sx;
    e.y *= sy;
    e.h *= sy;
    if (e.size) e.size *= k;
    if (e.r) e.r *= k;
    if (e.sw) e.sw *= k;
    ['x', 'y', 'w', 'h', 'size', 'r', 'sw'].forEach(function (p) {
      if (e[p] != null) e[p] = Math.round(e[p]);
    });
  });
  c.size = to.slice();
  return c;
}

/* Layouts live in layouts/. layouts/index.json lists the ready-made ones (id, name, description).
   Each has one file per shape: <id>-portrait.json, <id>-landscape.json and <id>-square.json.
   "blank" is a single file. */
export const DEFAULT_LAYOUT = 'ai-knowledge-term';

function layoutFile(id) {
  var a = state.W / state.H;
  return id === 'blank' ? 'blank' : id + '-' + (a > 1.3 ? 'landscape' : a > 0.8 ? 'square' : 'portrait');
}

export function getLayout(id) {
  return fetch(new URL('../layouts/' + layoutFile(id) + '.json', import.meta.url))
    .then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    })
    .then(function (j) {
      if (!j || !Array.isArray(j.els) || !j.theme) throw new Error('Not a layout file');
      var fr = j.size || [state.W, state.H],
        l = fr[0] !== state.W || fr[1] !== state.H ? scaleLayout(j, fr, [state.W, state.H]) : j;
      l.size = [state.W, state.H];
      l.bg = l.bg || '#ffffff';
      return l;
    });
}

export function layoutErr(e) {
  status(
    'Couldn’t load the layout file (' +
      ((e && e.message) || e) +
      '). Open this page through a web server, not as a local file.'
  );
}

export function setLayout(j) {
  if (!j || !Array.isArray(j.els) || !j.theme) throw 0;
  var fr = j.size || [state.W, state.H];
  state.LAY = fr[0] !== state.W || fr[1] !== state.H ? scaleLayout(j, fr, [state.W, state.H]) : j;
  state.LAY.size = [state.W, state.H];
  state.LAY.bg = state.LAY.bg || '#ffffff';
  state.SEL = -1;
  initImgs();
  applyTheme();
  renderTheme();
  renderProps();
  updateFields();
  draw(state.tpos);
}

export function updateFields() {}

export function setSize(w, h) {
  var old = state.LAY && state.LAY.size ? state.LAY.size : null;
  state.W = w;
  state.H = h;
  cv.width = w;
  cv.height = h;
  if (old && (old[0] !== w || old[1] !== h)) {
    state.LAY = scaleLayout(state.LAY, old, [w, h]);
    initImgs();
  }
  var a = w / h;
  $('work').style.setProperty('--pw', (a > 1.3 ? 560 : a > 0.8 ? 440 : 360) + 'px');
  state.SEL = -1;
  renderProps();
  draw(state.tpos);
}

const STEPN = ['Size', 'Layout', 'Design', 'Script and voice', 'Scenes', 'Export'];

function renderSteps() {
  var b = $('steps');
  b.textContent = '';
  if (state.STEP === 0) return;
  STEPN.forEach(function (n, i) {
    var t = mk('button', i + 1 + '. ' + n, 'pill' + (i + 1 === state.STEP ? ' on' : ''));
    t.disabled = i + 1 > state.MAXS;
    t.onclick = function () {
      go(i + 1);
    };
    b.appendChild(t);
  });
}

export function go(n) {
  state.MSEL = null;
  setPsel(null);
  state.STEP = Math.max(0, Math.min(6, n));
  state.MAXS = Math.max(state.MAXS, state.STEP);
  state.playing = false;
  stopAudio();
  $('play').textContent = 'Play';
  for (var i = 0; i <= 6; i++) $('s' + i).classList.toggle('on', i === state.STEP);
  $('work').style.display = state.STEP >= 3 ? 'grid' : 'none';
  $('nav').style.display = state.STEP >= 1 ? 'flex' : 'none';
  $('next').style.display = $('nexttop').style.display =
    state.STEP >= 3 && state.STEP < 6 ? '' : 'none';
  $('stepn').textContent = state.STEP ? 'Step ' + state.STEP + ' of 6' : '';
  if (state.STEP >= 5 && !state.SC.length) build();
  state.tpos = state.STEP === 5 ? (state.SC.length ? revealT(0) : (+$('st').value || 4) + 0.1) : 0;
  setEdit(state.STEP === 3);
  renderSteps();
  window.scrollTo(0, 0);
}

var LAYOUTS = [];

/* Put the layout's sample heading and script on the Script step. Text you typed or pasted yourself is kept:
   only an empty box, or the previous layout's sample, is replaced. */
export function applySample(id) {
  var it = LAYOUTS.filter(function (x) {
      return x.id === id;
    })[0],
    sm = (it && it.sample) || {},
    scr = $('scr'),
    hd = $('hd'),
    text = (sm.script || []).join('\n\n'),
    changed = false;
  if (!scr.value.trim() || scr.value === state.sampleScr) {
    changed = scr.value !== text;
    scr.value = text;
    state.sampleScr = text;
  }
  if (!hd.value.trim() || hd.value === state.sampleHd) {
    hd.value = sm.heading || '';
    state.sampleHd = hd.value;
    state.hdTouched = false;
  }
  if (changed) build();
}

function startLayout(l, hint, id) {
  applySample(id);
  state.LAY = l;
  state.SEL = -1;
  initImgs();
  applyTheme();
  renderTheme();
  renderProps();
  updateFields();
  $('dhint').hidden = !hint;
  go(3);
}

/* Build one card per ready-made layout, in the order listed in layouts/index.json. */
function loadLayoutCards() {
  fetch(new URL('../layouts/index.json', import.meta.url))
    .then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    })
    .then(function (list) {
      LAYOUTS = list;
      var box = $('lcards'),
        first = $('lblank');
      list.forEach(function (it) {
        var b = mk('button', '', 'opt');
        b.id = 'l-' + it.id;
        b.appendChild(mk('strong', it.name));
        b.appendChild(mk('span', it.description));
        b.onclick = function () {
          getLayout(it.id)
            .then(function (l) {
              startLayout(l, true, it.id);
            })
            .catch(layoutErr);
        };
        box.insertBefore(b, first);
      });
    })
    .catch(layoutErr);
}

/** Attach the event handlers for this part of the page. Called once from main.js. */
export function bindWizard() {
  $('start').onclick = function () {
    go(1);
  };
  Array.prototype.forEach.call(document.querySelectorAll('[data-size]'), function (b) {
    b.onclick = function () {
      var p = b.getAttribute('data-size').split('x');
      setSize(+p[0], +p[1]);
      go(2);
    };
  });
  $('oset').onclick = function () {
    var w = Math.round(+$('ow').value / 2) * 2,
      h = Math.round(+$('oh').value / 2) * 2;
    if (!(w >= 320 && w <= 2560 && h >= 320 && h <= 2560)) {
      status('Use a width and height between 320 and 2560 pixels.');
      return;
    }
    if (Math.max(w, h) > 1920) status('Large sizes export more slowly and need more memory.');
    setSize(w, h);
    go(2);
  };
  loadLayoutCards();
  $('lblank').onclick = function () {
    getLayout('blank')
      .then(function (l) {
        startLayout(l, false, 'blank');
      })
      .catch(layoutErr);
  };
  $('back').onclick = function () {
    go(state.STEP - 1);
  };
  $('next').onclick = $('nexttop').onclick = function () {
    go(state.STEP + 1);
  };
}
