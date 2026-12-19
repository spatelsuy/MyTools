// Design step: type straight into a text item on the card.
// A transparent text field is laid over the item; the canvas skips drawing that item while you type (state.TEDIT).
import { state } from './state.js';
import { layoutText, rc } from './card-render.js';
import { cv } from './dom.js';
import { draw } from './render.js';

var ta = null;

/* Size and place the field over the item, using the same shrink-to-fit size the canvas would draw. */
function place() {
  var e = state.TEDIT;
  if (!ta || !e) return;
  var k = cv.getBoundingClientRect().width / state.W,
    lt = layoutText(e),
    tot = lt.lines.length * lt.size * 1.25;
  ta.style.left = (e.x / state.W) * 100 + '%';
  ta.style.top = (e.y / state.H) * 100 + '%';
  ta.style.width = (e.w / state.W) * 100 + '%';
  ta.style.height = (e.h / state.H) * 100 + '%';
  ta.style.fontSize = lt.size * k + 'px';
  ta.style.lineHeight = lt.size * 1.25 * k + 'px';
  ta.style.paddingTop = Math.max(0, (e.h - tot) / 2) * k + 'px';
}

/* Keep the matching field in the panel on the right in step with what is typed on the card. */
function syncPanel(e) {
  var i = state.LAY.els.indexOf(e),
    lab = document.querySelector('#texts [data-i="' + i + '"]'),
    f = lab && lab.querySelector('input,textarea');
  if (f) f.value = e.text;
  if (e.name === 'Series name') state.LAY.theme.brand = e.text;
}

export function endTextEdit() {
  if (!state.TEDIT) return;
  var e = state.TEDIT;
  state.TEDIT = null;
  if (ta) {
    ta.remove();
    ta = null;
  }
  syncPanel(e);
  draw(state.tpos);
}

export function startTextEdit(e) {
  if (!state.editOn || !e || e.t !== 'text') return;
  endTextEdit();
  state.TEDIT = e;
  ta = document.createElement('textarea');
  ta.className = 'cardtext';
  ta.value = e.text || '';
  ta.setAttribute('aria-label', 'Type the text for this item');
  ta.style.color = rc(e.color);
  ta.style.fontFamily = state.FONT;
  ta.style.fontWeight = e.weight || 'bold';
  ta.style.textAlign = e.align || 'center';
  ta.oninput = function () {
    e.text = ta.value;
    syncPanel(e);
    place();
  };
  ta.onblur = endTextEdit;
  ta.onkeydown = function (ev) {
    if (ev.key === 'Escape') endTextEdit();
  };
  cv.parentNode.appendChild(ta);
  place();
  draw(state.tpos);
  ta.focus({ preventScroll: true });
  cv.parentNode.scrollTop = 0;
  ta.setSelectionRange(ta.value.length, ta.value.length);
}

/** Attach the event handlers for this part of the page. Called once from main.js. */
export function bindTextEdit() {
  var down = null;
  cv.addEventListener('pointerdown', function (ev) {
    endTextEdit();
    var e = state.LAY && state.LAY.els[state.SEL];
    down =
      state.editOn && e && e.t === 'text' && !(state.drag && state.drag.m === 'rs')
        ? { x: ev.clientX, y: ev.clientY, e: e }
        : null;
  });
  /* A click on a text item (not a drag, not a resize) starts typing in it. */
  cv.addEventListener('pointerup', function (ev) {
    var d = down;
    down = null;
    if (!d || !state.editOn || state.playing || state.recording) return;
    if (Math.abs(ev.clientX - d.x) > 5 || Math.abs(ev.clientY - d.y) > 5) return;
    if (state.LAY.els[state.SEL] === d.e) startTextEdit(d.e);
  });
  window.addEventListener('resize', place);
}
