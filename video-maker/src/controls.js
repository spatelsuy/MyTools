// Reusable form controls for the Design step.
import { state } from './state.js';
import { rc } from './card-render.js';
import { mk } from './dom.js';
import { renderProps } from './layout-editor.js';
import { draw } from './render.js';

export function numCtl(lab, get, set) {
  var l = mk('label', lab, 'f'),
    i = document.createElement('input');
  i.type = 'number';
  i.value = get();
  i.oninput = function () {
    set(parseFloat(i.value) || 0);
    draw(state.tpos);
  };
  l.appendChild(i);
  return l;
}

export function selCtl(lab, opts, get, set) {
  var l = mk('label', lab, 'f'),
    sl = document.createElement('select');
  opts.forEach(function (o) {
    var op = mk('option', o[1]);
    op.value = o[0];
    sl.appendChild(op);
  });
  sl.value = get();
  sl.onchange = function () {
    set(sl.value);
    renderProps();
    draw(state.tpos);
  };
  l.appendChild(sl);
  return l;
}

export function hex6(v) {
  return /^#[0-9a-f]{6}$/i.test(v) ? v : '#ffffff';
}

export function colorCtl(lab, cur, set, none) {
  var l = mk('label', lab, 'f'),
    c = document.createElement('input'),
    n = null;
  c.type = 'color';
  c.value = hex6(rc(cur));
  c.oninput = function () {
    if (n) n.checked = false;
    set(c.value);
    draw(state.tpos);
  };
  l.appendChild(c);
  if (!none) return l;
  var w = mk('div', '', 'row'),
    nl = mk('label', 'None');
  n = document.createElement('input');
  n.type = 'checkbox';
  n.checked = !cur;
  n.onchange = function () {
    set(n.checked ? '' : c.value);
    draw(state.tpos);
  };
  nl.insertBefore(n, nl.firstChild);
  nl.style.cssText = 'display:flex;gap:4px;align-items:flex-end;font-size:14px;color:var(--muted)';
  w.style.alignItems = 'flex-end';
  w.appendChild(l);
  w.appendChild(nl);
  return w;
}
