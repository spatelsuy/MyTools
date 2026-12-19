// Design step: theme panel and toolbar.
import { state } from './state.js';
import { RC, TX, applyTheme } from './card-render.js';
import { $, cv, mk } from './dom.js';
import { dlFile } from './download.js';
import { saveCardImage } from './export.js';
import { addEl, addImg } from './layout-editor.js';
import { draw } from './render.js';
import { startTextEdit } from './text-edit.js';

export function renderTheme() {
  var pg = $('pgc'),
    pf = $('pgf'),
    sf = $('scf');
  pg.textContent = '';
  pf.textContent = '';
  sf.textContent = '';
  function inline(l) {
    l.style.flexDirection = 'row';
    l.style.alignItems = 'center';
    l.style.gap = '6px';
    l.style.whiteSpace = 'nowrap';
    l.querySelectorAll('select').forEach(function (s) {
      s.style.width = 'auto';
      s.style.padding = '4px 6px';
    });
  }
  var pl = mk('label', 'Bg', 'railbtn'),
    pc = document.createElement('input');
  pc.type = 'color';
  pc.value = state.LAY.bg;
  pc.title = 'Change the page colour';
  pc.setAttribute('aria-label', 'Page colour');
  pc.oninput = function () {
    state.LAY.bg = pc.value;
    applyTheme();
    draw(state.tpos);
  };
  pl.appendChild(pc);
  pg.appendChild(pl);
  var fl = mk('label', 'Font', 'f'),
    fs = fontSelect(),
    fl2 = mk('label', 'Change font', 'f'),
    fs2 = fontSelect();
  [fs, fs2].forEach(function (s) {
    s.value = state.LAY.theme.font;
    s.onchange = function () {
      state.LAY.theme.font = s.value;
      fs.value = s.value;
      fs2.value = s.value;
      applyTheme();
      draw(state.tpos);
    };
  });
  fl.appendChild(fs);
  pf.appendChild(fl);
  fl2.appendChild(fs2);
  inline(fl2);
  sf.appendChild(fl2);
}

function fontSelect() {
  var fs = document.createElement('select');
  [
    ['Arial,Helvetica,sans-serif', 'Arial'],
    ['Verdana,sans-serif', 'Verdana'],
    ['"Trebuchet MS",sans-serif', 'Trebuchet'],
    ['Georgia,serif', 'Georgia'],
    ['"Times New Roman",serif', 'Times'],
    ['"Courier New",monospace', 'Courier'],
  ].forEach(function (o) {
    var op = mk('option', o[1]);
    op.value = o[0];
    fs.appendChild(op);
  });
  return fs;
}

export function buildToolbar() {
  var tb = $('tb'),
    sv = [$('sv1'), $('sv2')],
    add = mk('button', 'Text');
  add.onclick = function () {
    /* Centre it on the card, whatever the video size. */
    var tw = Math.round(state.W * 0.74),
      th = Math.round(Math.min(state.H * 0.14, 140)),
      t = TX('Your text', Math.round((state.W - tw) / 2), Math.round((state.H - th) / 2), tw, th, 56, 'navy');
    t.name = 'Text';
    addEl(t);
    startTextEdit(t);
  };
  tb.appendChild(add);
  var fa = document.createElement('input');
  fa.type = 'file';
  fa.accept = 'image/*';
  fa.onchange = function () {
    if (fa.files[0]) addImg(fa.files[0]);
    fa.value = '';
  };
  [
    [
      'Shape',
      function () {
        /* Centre it on the card, whatever the video size. */
        var sw = Math.round(Math.min(state.W * 0.5, state.H * 0.5)),
          sh = Math.round(sw / 3);
        addEl(
          RC(Math.round((state.W - sw) / 2), Math.round((state.H - sh) / 2), sw, sh, 'gold', 30)
        );
      },
    ],
    [
      'Image',
      function () {
        fa.click();
      },
    ],
  ].forEach(function (b) {
    var bt = mk('button', b[0]);
    bt.onclick = b[1];
    tb.appendChild(bt);
  });
  [
    [
      'Save layout',
      function () {
        dlFile(
          new Blob(
            [
              JSON.stringify(
                state.LAY,
                function (k, v) {
                  return k.charAt(0) === '_' ? undefined : v;
                },
                1
              ),
            ],
            { type: 'application/json' }
          ),
          'card-layout.json'
        );
      },
    ],
    ['Save card as image', saveCardImage],
  ].forEach(function (b, i) {
    var bt = mk('button', b[0]);
    bt.onclick = b[1];
    bt.style.padding = '4px 10px';
    bt.style.fontSize = '14px';
    sv[i].appendChild(bt);
  });
}

export function setEdit(on) {
  state.editOn = on;
  cv.style.touchAction = on ? 'none' : '';
  cv.style.cursor = on ? 'move' : '';
  draw(state.tpos);
}
