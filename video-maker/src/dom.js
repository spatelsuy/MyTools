// DOM helpers and the preview canvas.

export const $ = function (i) {
  return document.getElementById(i);
};

export const cv = $('cv');

export const ctx = cv.getContext('2d');

export function status(m) {
  $('status').textContent = m;
}

export function mk(tag, t, cls) {
  var e = document.createElement(tag);
  if (t) e.textContent = t;
  if (cls) e.className = cls;
  return e;
}
