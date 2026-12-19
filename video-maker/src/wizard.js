// The guided steps, video size and layout loading.
import { state } from './state.js';
import { applyTheme } from './card-render.js';
import { $, cv, mk, status } from './dom.js';
import { initImgs, renderProps } from './layout-editor.js';
import { stopAudio } from './playback.js';
import { draw } from './render.js';
import { renderScenes, revealT, setPsel } from './scenes-panel.js';
import { build } from './script.js';
import { endTextEdit } from './text-edit.js';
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

/* ---------- Step 1: choosing the video size ---------- */
var sizeKey = '1280x720';

function markSize(key) {
  sizeKey = key;
  Array.prototype.forEach.call(document.querySelectorAll('#sizecards [data-size]'), function (b) {
    var on = b.getAttribute('data-size') === key;
    b.classList.toggle('sel', on);
    if (b.tagName === 'BUTTON') b.setAttribute('aria-pressed', on);
  });
}

/* Make the chosen card match the size already in use (after loading a project or coming back). On a first visit nothing has been chosen yet, so keep the default. */
function showChosenSize() {
  var k = state.W + 'x' + state.H,
    known = ['1280x720', '1080x1920', '1080x1080'].indexOf(k) >= 0;
  if (state.MAXS > 1 && state.LAY && state.LAY.size) {
    if (!known) {
      $('ow').value = state.W;
      $('oh').value = state.H;
    }
    markSize(known ? k : 'custom');
  } else markSize(sizeKey);
}

/* Apply the chosen size. Returns false (and says why) when the custom size is not allowed. */
function applyChosenSize() {
  var w, h;
  if (sizeKey === 'custom') {
    w = Math.round(+$('ow').value / 2) * 2;
    h = Math.round(+$('oh').value / 2) * 2;
    if (!(w >= 320 && w <= 2560 && h >= 320 && h <= 2560)) {
      status('Use a width and height between 320 and 2560 pixels.');
      return false;
    }
    status(Math.max(w, h) > 1920 ? 'Large sizes export more slowly and need more memory.' : '');
  } else {
    var p = sizeKey.split('x');
    w = +p[0];
    h = +p[1];
  }
  if (w !== state.W || h !== state.H || !state.LAY.size) setSize(w, h);
  return true;
}

const STEPN = ['Size', 'Layout', 'Design', 'Script and voice', 'Scenes', 'Export'];

function renderSteps() {
  var b = $('steps');
  b.textContent = '';
  if (state.STEP === 0) return;
  STEPN.forEach(function (n, i) {
    var t = mk('button', '', 'pill' + (i + 1 === state.STEP ? ' on' : i + 1 < state.STEP ? ' dn' : ''));
    t.appendChild(mk('span', i + 1 < state.STEP ? '✓' : String(i + 1), 'n'));
    t.appendChild(document.createTextNode(n));
    t.disabled = i + 1 > state.MAXS;
    t.onclick = function () {
      go(i + 1);
    };
    b.appendChild(t);
  });
}

export function go(n) {
  endTextEdit();
  state.MSEL = null;
  setPsel(null);
  state.STEP = Math.max(0, Math.min(6, n));
  state.MAXS = Math.max(state.MAXS, state.STEP);
  state.playing = false;
  stopAudio();
  $('play').textContent = 'Play';
  for (var i = 0; i <= 6; i++) $('s' + i).classList.toggle('on', i === state.STEP);
  $('work').style.display = state.STEP >= 3 ? 'grid' : 'none';
  $('work').classList.toggle('design', state.STEP === 3);
  $('nav').style.display = state.STEP >= 1 ? 'flex' : 'none';
  $('next').style.display = $('nexttop').style.display =
    state.STEP === 1 || (state.STEP >= 3 && state.STEP < 6) ? '' : 'none';
  if (state.STEP === 1) showChosenSize();
  if (state.STEP === 2) sizeLayoutFrames();
  $('stepn').textContent = state.STEP ? 'Step ' + state.STEP + ' of 6' : '';
  if (state.STEP >= 5 && !state.SC.length) build();
  state.tpos = state.STEP === 5 ? (state.SC.length ? revealT(0) : (+$('st').value || 4) + 0.1) : 0;
  renderScenes();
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

/* Small wireframes for the layout cards: [x, y, width, height, kind] in percent. w = text, g = gold accent, p = panel. */
var WIRES = {
  'ai-knowledge-term': [[8, 10, 34, 80, 'p'], [48, 12, 44, 8, 'g'], [48, 26, 44, 12, 'w'], [48, 44, 36, 5, 'w'], [48, 58, 44, 32, 'p']],
  'lesson-intro': [[10, 14, 50, 6, 'g'], [10, 28, 80, 12, 'w'], [10, 46, 60, 5, 'w'], [10, 62, 80, 28, 'p']],
  'learning-objectives': [[10, 12, 60, 10, 'w'], [10, 34, 80, 14, 'p'], [10, 54, 80, 14, 'p'], [10, 74, 80, 14, 'p']],
  'concept-explainer': [[10, 12, 60, 10, 'w'], [10, 32, 38, 56, 'p'], [52, 32, 38, 56, 'p']],
  'quick-quiz': [[10, 12, 80, 12, 'w'], [10, 32, 80, 9, 'p'], [10, 46, 80, 9, 'p'], [10, 60, 80, 9, 'p'], [10, 74, 80, 9, 'p']],
  'step-by-step': [[10, 12, 60, 10, 'w'], [10, 32, 12, 12, 'g'], [28, 34, 60, 8, 'w'], [10, 52, 12, 12, 'g'], [28, 54, 60, 8, 'w'], [10, 72, 12, 12, 'g'], [28, 74, 60, 8, 'w']],
};
var WIRE_DEFAULT = [[10, 14, 60, 10, 'w'], [10, 34, 80, 50, 'p']];

function layoutFrame(id) {
  var f = mk('span', '', 'size-frame'),
    i = mk('i', ''),
    html = '';
  (WIRES[id] || WIRE_DEFAULT).forEach(function (b) {
    html +=
      '<b class="' + b[4] + '" style="left:' + b[0] + '%;top:' + b[1] + '%;width:' + b[2] + '%;height:' + b[3] + '%"></b>';
  });
  i.innerHTML = html;
  f.appendChild(i);
  return f;
}

/* Draw the previews in the shape of the size chosen on step 1. */
function sizeLayoutFrames() {
  var a = state.W / state.H,
    box = $('lcards');
  box.style.setProperty('--fw', Math.round(a >= 1 ? 120 : 106 * a) + 'px');
  box.style.setProperty('--fh', Math.round(a >= 1 ? 120 / a : 106) + 'px');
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
        var b = mk('button', '', 'size-card');
        b.type = 'button';
        b.id = 'l-' + it.id;
        b.appendChild(layoutFrame(it.id));
        b.appendChild(mk('strong', it.name));
        b.appendChild(mk('span', it.description, 'size-spec'));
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
  /* Step 1: choose a size card, then Next. The custom card reads its width and height boxes. */
  Array.prototype.forEach.call(document.querySelectorAll('#sizecards [data-size]'), function (b) {
    b.onclick = function () {
      markSize(b.getAttribute('data-size'));
    };
  });
  [$('ow'), $('oh')].forEach(function (i) {
    i.onfocus = i.oninput = function () {
      markSize('custom');
    };
  });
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
    if (state.STEP === 1 && !applyChosenSize()) return;
    go(state.STEP + 1);
  };
}
