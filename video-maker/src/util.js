// Small math and formatting helpers.

export const cl = function (x) {
  return Math.max(0, Math.min(1, x));
};

export const oc = function (p) {
  return 1 - Math.pow(1 - p, 3);
};

export const ob = function (p) {
  var c = 1.70158;
  return 1 + (c + 1) * Math.pow(p - 1, 3) + c * Math.pow(p - 1, 2);
};

export function fmt(s) {
  s = Math.floor(s);
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}

/** The time (in seconds) at which key point i of scene sc is spoken: the time matched to the audio if there is one, otherwise an even share of the scene. */
export function bulletTime(sc, i) {
  if (sc.sT && sc.sT.length === sc.bullets.length) return sc.sT[i];
  var fr = sc.f.length === sc.bullets.length ? sc.f[i] : i / sc.bullets.length;
  return sc.t0 + fr * (sc.t1 - sc.t0);
}
