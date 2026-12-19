// Design step: item list, properties and the text formatting bar.
import { state } from './state.js';
import { rc } from './card-render.js';
import { colorCtl, hex6, numCtl, selCtl } from './controls.js';
import { $, mk } from './dom.js';
import { draw } from './render.js';
import { updateFields } from './wizard.js';

const ILLUS = 'images/illustration.png';

export function addEl(e) {
  state.LAY.els.push(e);
  state.SEL = state.LAY.els.length - 1;
  renderProps();
  draw(state.tpos);
}

export function addImg(f, e) {
  var rd = new FileReader();
  rd.onload = function () {
    var el = e || { t: 'image', x: 0, y: 0, w: 480, h: 480 };
    el.src = rd.result;
    el._img = new Image();
    el._img.onload = function () {
      if (!e) {
        /* A new image fits inside half the card, keeps its shape and sits in the middle. */
        var k = Math.min(
          (state.W * 0.5) / el._img.width,
          (state.H * 0.5) / el._img.height
        );
        el.w = Math.max(20, Math.round(el._img.width * k));
        el.h = Math.max(10, Math.round(el._img.height * k));
        el.x = Math.round((state.W - el.w) / 2);
        el.y = Math.round((state.H - el.h) / 2);
        addEl(el);
      } else {
        draw(state.tpos);
      }
    };
    el._img.src = rd.result;
    if (e) renderProps();
  };
  rd.readAsDataURL(f);
}

/* Images in a layout are loaded from their src (a path or a data: URL). The old keyword "illus" means the built-in illustration file. Paths are relative to the video-maker folder. */
function loadImg(e) {
  if (e.src === 'illus') e.src = ILLUS;
  e._img = new Image();
  e._img.onload = function () {
    draw(state.tpos);
  };
  e._img.src = /^(data:|blob:|https?:|\/)/.test(e.src)
    ? e.src
    : new URL('../' + e.src, import.meta.url).href;
}

export function initImgs() {
  state.LAY.els.forEach(function (e) {
    if (e.t === 'image' && e.src) loadImg(e);
  });
}

function renderTexts() {
  var box = $('texts'),
    els = state.LAY.els,
    same =
      state.lastEls &&
      state.lastEls.length === els.length &&
      els.every(function (e, i) {
        return e === state.lastEls[i];
      });
  if (!same) {
    state.lastEls = els.slice();
    box.textContent = '';
    var n = 0;
    els.forEach(function (e, i) {
      if (e.t === 'text') {
        n++;
        var l = mk('label', e.name || 'Text ' + n, 'f');
        l.setAttribute('data-i', i);
        var lg = (e.text || '').length > 45 || /\n/.test(e.text || ''),
          f = document.createElement(lg ? 'textarea' : 'input');
        if (lg) f.rows = 2;
        else f.type = 'text';
        f.value = e.text || '';
        f.oninput = function () {
          e.text = f.value;
          if (e.name === 'Series name') state.LAY.theme.brand = f.value;
          draw(state.tpos);
        };
        f.onfocus = function () {
          state.SEL = i;
          renderProps();
          draw(state.tpos);
        };
        l.appendChild(f);
        box.appendChild(l);
      }
    });
    if (!els.length)
      box.appendChild(mk('p', 'The card is empty. Use Text, Shape or Image on the left to add to it.'));
  }
  Array.prototype.forEach.call(box.children, function (r) {
    var i = r.getAttribute('data-i');
    r.style.outline = i !== null && +i === state.SEL ? '2px solid var(--accent)' : '';
    r.style.borderRadius = '6px';
  });
}

/* Text formatting bar: size stepper, bold toggle, alignment and shrink-to-fit toggle, with icons */
const ICO = {
  left: '<path d="M3 5h18M3 10h12M3 15h18M3 20h10"/>',
  center: '<path d="M3 5h18M6 10h12M3 15h18M8 20h8"/>',
  right: '<path d="M3 5h18M9 10h12M3 15h18M11 20h10"/>',
  fit: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5M9 10h6M12 10v6"/>',
};

function iconBtn(label, svg, on, fn) {
  var b = document.createElement('button');
  b.type = 'button';
  b.title = label;
  b.setAttribute('aria-label', label);
  b.setAttribute('aria-pressed', on ? 'true' : 'false');
  if (on) b.className = 'on';
  if (svg.charAt(0) === '<')
    b.innerHTML =
      '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      svg +
      '</svg>';
  else {
    b.textContent = svg;
    b.style.fontWeight = '800';
  }
  b.onclick = fn;
  return b;
}

function fmtGroup(caption, kids) {
  var g = mk('div', '', 'fgroup'),
    c = mk('span', caption, 'fcap'),
    s = mk('div', '', 'seg');
  kids.forEach(function (k) {
    s.appendChild(k);
  });
  g.appendChild(c);
  g.appendChild(s);
  return g;
}

function textFormat(e) {
  var bar = mk('div', '', 'wide fmt'),
    sz = document.createElement('input');
  sz.type = 'number';
  sz.min = '8';
  sz.value = e.size;
  sz.title = 'Font size. With Shrink to fit on, this is the largest size used.';
  sz.setAttribute('aria-label', 'Font size');
  sz.oninput = function () {
    e.size = Math.max(8, parseFloat(sz.value) || 0);
    draw(state.tpos);
  };
  function step(d) {
    return function () {
      e.size = Math.max(8, Math.round((+e.size || 40) + d));
      sz.value = e.size;
      draw(state.tpos);
    };
  }
  bar.appendChild(
    fmtGroup('Size', [
      iconBtn('Smaller', '−', false, step(-2)),
      sz,
      iconBtn('Larger', '+', false, step(2)),
    ])
  );
  bar.appendChild(
    fmtGroup('Style', [
      iconBtn('Bold', 'B', (e.weight || 'bold') === 'bold', function () {
        e.weight = (e.weight || 'bold') === 'bold' ? 'normal' : 'bold';
        renderProps();
        draw(state.tpos);
      }),
    ])
  );
  var al = e.align || 'center';
  bar.appendChild(
    fmtGroup(
      'Align',
      ['left', 'center', 'right'].map(function (a) {
        return iconBtn('Align ' + a, ICO[a], al === a, function () {
          e.align = a;
          renderProps();
          draw(state.tpos);
        });
      })
    )
  );
  var tc = document.createElement('input');
  tc.type = 'color';
  tc.value = hex6(rc(e.color));
  tc.title = 'Changes the colour of the selected text';
  tc.setAttribute('aria-label', 'Text color');
  tc.oninput = function () {
    e.color = tc.value;
    draw(state.tpos);
  };
  bar.appendChild(fmtGroup('Text color', [tc]));
  bar.appendChild(
    fmtGroup('Long text', [
      iconBtn('Shrink to fit the box', ICO.fit, !!e.fit, function () {
        e.fit = !e.fit;
        renderProps();
        draw(state.tpos);
      }),
    ])
  );
  return bar;
}

export function renderProps() {
  renderTexts();
  var box = $('props'),
    lay = $('layers');
  box.textContent = '';
  lay.textContent = '';
  state.LAY.els.forEach(function (e, k) {
    var b = mk('button', k + 1 + '. ' + (e.name || (e.t === 'text' ? e.text.slice(0, 14) : e.t)));
    if (k === state.SEL) b.className = 'primary';
    b.onclick = function () {
      state.SEL = k;
      renderProps();
      draw(state.tpos);
    };
    lay.appendChild(b);
  });
  var e = state.LAY.els[state.SEL];
  if (!e) {
    if (state.LAY.els.length)
      box.appendChild(
        mk('p', 'Click an item on the card, or pick it from the list above, to edit it.')
      );
    return;
  }

  if (e.t === 'text') {
    box.appendChild(textFormat(e));
  } else if (e.t === 'rect') {
    var sh = mk('div', '', 'wide row');
    sh.style.alignItems = 'flex-end';
    sh.style.gap = '16px';
    sh.appendChild(
      colorCtl(
        'Fill',
        e.fill,
        function (v) {
          e.fill = v;
        },
        true
      )
    );
    sh.appendChild(
      colorCtl(
        'Outline',
        e.stroke,
        function (v) {
          e.stroke = v;
        },
        true
      )
    );
    sh.appendChild(
      numCtl(
        'Outline width',
        function () {
          return e.sw || 0;
        },
        function (v) {
          e.sw = v;
        }
      )
    );
    sh.appendChild(
      numCtl(
        'Corner radius',
        function () {
          return e.r || 0;
        },
        function (v) {
          e.r = v;
        }
      )
    );
    sh.querySelectorAll('input[type=number]').forEach(function (n) {
      n.style.width = '64px';
    });
    box.appendChild(sh);
  } else {
    box.appendChild(
      selCtl(
        'Picture',
        [
          ['illus', 'The illustration'],
          ['custom', 'My own image'],
        ],
        function () {
          return e.src === ILLUS ? 'illus' : 'custom';
        },
        function (v) {
          if (v === 'illus') {
            e.src = ILLUS;
            loadImg(e);
          }
        }
      )
    );
    var fl = mk('label', 'Upload image', 'f'),
      fi = document.createElement('input');
    fi.type = 'file';
    fi.accept = 'image/*';
    fi.onchange = function () {
      if (fi.files[0]) addImg(fi.files[0], e);
    };
    fl.appendChild(fi);
    box.appendChild(fl);
  }
  var row = mk('div', '', 'row wide');
  [
    ['Bring forward', 1],
    ['Send back', -1],
    ['Duplicate', 2],
    ['Delete', 0],
  ].forEach(function (a) {
    var b = mk('button', a[0]);
    b.onclick = function () {
      var j = state.SEL;
      if (a[1] === 0) {
        state.LAY.els.splice(j, 1);
        state.SEL = -1;
      } else if (a[1] === 2) {
        state.LAY.els.splice(j + 1, 0, Object.assign({}, e, { x: e.x + 30, y: e.y + 30 }));
        state.SEL = j + 1;
      } else {
        var n = j + a[1];
        if (n >= 0 && n < state.LAY.els.length) {
          var t = state.LAY.els[j];
          state.LAY.els[j] = state.LAY.els[n];
          state.LAY.els[n] = t;
          state.SEL = n;
        }
      }
      renderProps();
      draw(state.tpos);
    };
    row.appendChild(b);
  });
  box.appendChild(row);
  updateFields();
}
