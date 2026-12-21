// Script to scenes: labels, key points, timing and pause detection.
import { state } from './state.js';
import { $, status } from './dom.js';
import { draw } from './render.js';
import { renderScenes } from './scenes-panel.js';
import { matchPieces } from './timing.js';
import { quizLabel, quizParse } from './quiz.js';

/* ---------- Script to scenes ---------- */
const LBL = [
  [/key takeaway/i, 'Key Takeaway'],
  [/^want to go deeper|^explore /i, 'Go Deeper'],
  [/^all \d+|google play/i, 'Get the Book'],
  [/^but there are|^challenges/i, 'Challenges'],
  [/^the advantages|^advantages/i, 'Advantages'],
  [/^you.?ll find|^where /i, 'Where It’s Used'],
  [/^why use|^why /i, 'Why Use It?'],
  [/^so how does|^how does/i, 'How It Works'],
  [/^think of it|^it.?s like/i, 'The Analogy'],
];

function label(p, i) {
  var ql = quizLabel(p);
  if (ql) return ql;
  for (var k = 0; k < LBL.length; k++) if (LBL[k][0].test(p.slice(0, 90))) return LBL[k][1];
  if (i === 0) return 'The Hook';
  if (/\bis (a|an|the)\b/i.test(p.slice(0, 120))) return 'What It Is';
  /* One or two words followed by a colon at the start, e.g. "Swarna: eating sprout" */
  var m = p.match(/^([^\s:]+(?:\s+[^\s:]+)?):(?:\s|$)/);
  return m ? m[1] : 'Point ' + (i + 1);
}

function cs(t) {
  return t
    .split(/,\s*(?:and\s+)?/)
    .map(function (x) {
      return x.trim();
    })
    .filter(Boolean);
}

function cap(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function sentencesOf(p) {
  return p.split(/(?<=[.?!])\s+/);
}

/* A quiz scene's lines (question, options A to F; or answer, explanation), each tied to the sentence it starts in. */
function quizBullets(p) {
  var qz = quizParse(p);
  if (!qz) return null;
  var ss = sentencesOf(p),
    starts = [],
    pos = 0;
  ss.forEach(function (s) {
    var at = p.indexOf(s, pos);
    starts.push(at);
    pos = at + s.length;
  });
  var si = [],
    sf = [];
  qz.off.forEach(function (o) {
    var j = 0;
    while (j + 1 < ss.length && starts[j + 1] <= o) j++;
    si.push(j);
    sf.push(Math.max(0, Math.min(0.95, (o - starts[j]) / Math.max(1, ss[j].length))));
  });
  var tw = Math.max(1, p.length);
  return {
    kind: qz.kind,
    r: {
      b: qz.b,
      f: qz.off.map(function (o) {
        return o / tw;
      }),
      si: si,
      sf: sf,
    },
  };
}

/* Each key point remembers which sentence of the paragraph it came from (si) and how far into that
   sentence it starts (sf, 0 to 1), so it can be timed to the audio. */
function bulletsOf(lbl, p) {
  if (/key takeaway/i.test(lbl)) {
    var m0 = p.match(/key takeaway:?\s*([\s\S]+)$/i);
    return { b: [(m0 ? m0[1] : p).replace(/[.\s]+$/, '')], f: [0], si: [0], sf: [0] };
  }
  var ss = sentencesOf(p),
    tw = p.split(/\s+/).length,
    cum = 0,
    b = [],
    f = [],
    si = [],
    sf = [];
  ss.forEach(function (o, idx) {
    var s = o.replace(/[.?!]+$/, ''),
      wc = o.split(/\s+/).length,
      st = cum / tw,
      m,
      it;
    cum += wc;
    if (/\?$/.test(o) && wc < 8) return;
    if ((m = s.match(/^([^,]+?)\s+(?:includes?|including)\s+(.+)$/i)))
      s = m[1] + ': ' + cs(m[2]).join(' · ');
    else if ((m = s.match(/^you.?ll find it in\s+(.+)$/i))) s = 'Used in: ' + cs(m[1]).join(' · ');
    else if ((m = s.match(/^explore\s+(.+)$/i)) && /,/.test(s))
      s = 'Explore: ' + cs(m[1]).join(' · ');
    else if (
      (m = s.match(/^(?:it|they)\s+(.+)$/i)) &&
      (it = cs(m[1])).length >= 3 &&
      it.every(function (x) {
        return x.split(' ').length >= 3;
      })
    ) {
      it.forEach(function (x, k) {
        b.push(cap(x));
        f.push(st + ((wc / tw) * k) / it.length);
        si.push(idx);
        sf.push(k / it.length);
      });
      return;
    }
    b.push(s);
    f.push(st);
    si.push(idx);
    sf.push(0);
  });
  return { b: b.slice(0, 6), f: f.slice(0, 6), si: si.slice(0, 6), sf: sf.slice(0, 6) };
}

/* The script split into its title line (a short first line with no full stop) and its paragraphs. */
function scriptParts() {
  var paras = $('scr')
      .value.split(/\n\s*\n/)
      .map(function (x) {
        return x.trim();
      })
      .filter(Boolean),
    title = '';
  if (paras.length && paras[0].split(/\s+/).length <= 6 && !/[.?!:]$/.test(paras[0]))
    title = paras.shift();
  return { title: title, paras: paras };
}

export function build() {
  var parts = scriptParts();
  if (parts.title && !state.hdTouched) $('hd').value = parts.title.toUpperCase();
  state.SC = parts.paras.map(function (p, i) {
    var l = label(p, i),
      qb = quizBullets(p),
      r = qb ? qb.r : bulletsOf(l, p);
    if (/key takeaway/i.test(l) && r.b[0]) state.TAKE = r.b[0] + '.';
    return {
      kind: qb ? qb.kind : undefined,
      label: l,
      bullets: r.b,
      f: r.f,
      si: r.si,
      sf: r.sf,
      sents: sentencesOf(p),
      wc: p.split(/\s+/).length,
      t0: 0,
      t1: 1,
    };
  });
  var how = '';
  if (state.VOICE) how = timeScenes();
  else bounds();
  renderScenes();
  draw(state.tpos);
  if (how) status(how);
}

export function findPauses(buf) {
  var ch = buf.getChannelData(0),
    win = Math.round(buf.sampleRate * 0.04),
    n = Math.floor(ch.length / win),
    e = new Float32Array(n),
    i,
    j,
    out = [],
    st = -1;
  for (i = 0; i < n; i++) {
    var s = 0;
    for (j = 0; j < win; j += 4) {
      var v = ch[i * win + j];
      s += v * v;
    }
    e[i] = Math.sqrt(s / (win / 4));
  }
  var so = Array.prototype.slice.call(e).sort(function (a, b) {
      return a - b;
    }),
    thr = Math.max(0.004, (so[Math.floor(n * 0.95)] || 0.1) * 0.06);
  for (i = 0; i <= n; i++) {
    var q = i < n && e[i] < thr;
    if (q && st < 0) st = i;
    if (!q && st >= 0) {
      var len = (i - st) * 0.04;
      if (len >= 0.3) out.push({ t: ((st + i) / 2) * 0.04, d: len });
      st = -1;
    }
  }
  return out;
}

/* How far the sentences may be from their expected lengths before the match is not trusted. */
const MAX_FIT = 0.45;

/* Time the scenes to the voice-over. Returns a sentence saying which method was used.
   1. Sentence matching: each sentence of the script is matched to the pauses in the audio, so a scene
      starts where its first sentence is spoken and each key point appears as its sentence is spoken.
   2. Fallback (bounds): each scene gets a share of the audio by its word count, snapped to a pause. */
export function timeScenes() {
  var SC = state.SC,
    n = SC.length;
  if (!n) return '';
  function fallback(why) {
    bounds();
    return 'Scenes are timed by paragraph length and pauses (' + why + ').';
  }
  if (
    !SC.every(function (s) {
      return s.sents && s.sents.length;
    })
  )
    return fallback('rebuild the scenes from the script to match sentences');
  var texts = [];
  SC.forEach(function (s) {
    s.sents.forEach(function (x) {
      texts.push(x);
    });
  });
  var title = scriptParts().title,
    plain = matchPieces(texts, state.pauses, state.D),
    titled = title ? matchPieces([title].concat(texts), state.pauses, state.D) : null,
    best = plain,
    skip = 0;
  if (titled && titled.speech && (!plain.speech || titled.fit < plain.fit)) {
    best = titled;
    skip = 1;
  }
  if (!best.speech) return fallback(best.why);
  if (best.fit > MAX_FIT)
    return fallback('the sentences did not line up with the pauses in the audio');
  var idx = skip,
    prev = 0;
  SC.forEach(function (s, i) {
    var first = idx,
      start = i === 0 ? 0 : Math.max(best.cuts[first].c, best.cuts[first].b - 0.08);
    s.sT =
      s.si && s.sf && s.si.length === s.bullets.length
        ? s.si.map(function (si, k) {
            var sp = best.speech[first + si];
            return sp.a + (s.sf[k] || 0) * (sp.b - sp.a);
          })
        : null;
    /* Scene 1 must still be on screen after the opening card, so scene 2 cannot start before the card ends plus a second. */
    var floor = i === 1 ? Math.max(prev + 0.5, (+$('st').value || 4) + 1) : prev + 0.5;
    start = i === 0 ? 0 : Math.min(state.TOT - 0.6 * (n - i), Math.max(floor, start));
    s.t0 = start;
    prev = start;
    idx += s.sents.length;
  });
  SC.forEach(function (s, i) {
    s.t1 = i < n - 1 ? SC[i + 1].t0 : state.TOT;
  });
  return (
    'Scenes are timed by matching each sentence to the pauses in your audio (' +
    texts.length +
    ' sentences, ' +
    best.rate.toFixed(1) +
    ' syllables a second). Press Play to check, and adjust any start time.'
  );
}

export function bounds() {
  var n = state.SC.length;
  if (!n) return;
  state.SC.forEach(function (s) {
    s.sT = null;
  });
  var tw = state.SC.reduce(function (s, x) {
      return s + x.wc;
    }, 0),
    cum = 0,
    b = [0];
  for (var i = 0; i < n - 1; i++) {
    cum += state.SC[i].wc;
    var te = (state.D * cum) / tw,
      best = te,
      bd = 0,
      win = Math.max(2, state.D * 0.1),
      lo = b[b.length - 1] + 1;
    state.pauses.forEach(function (p) {
      if (Math.abs(p.t - te) < win && p.t > lo && p.d > bd) {
        bd = p.d;
        best = p.t;
      }
    });
    b.push(best);
  }
  b.push(state.TOT);
  /* Scene 1 must still be on screen after the opening card: scene 2 starts at least a second after the card ends. */
  for (var k = 1; k < n; k++)
    b[k] = Math.max(b[k], k === 1 ? Math.max(b[0] + 0.5, (+$('st').value || 4) + 1) : b[k - 1] + 0.5);
  for (var m = n - 1; m >= 1; m--) b[m] = Math.min(b[m], state.TOT - 0.5 * (n - m));
  state.SC.forEach(function (s, i) {
    s.t0 = b[i];
    s.t1 = b[i + 1];
  });
}

export function setStart(i, v) {
  v = Math.max(i ? state.SC[i - 1].t0 + 0.5 : 0, Math.min(state.SC[i].t1 - 0.5, v));
  state.SC[i].t0 = v;
  return v;
}

export function setEnd(i, v) {
  var n = state.SC.length;
  v = Math.max(state.SC[i].t0 + 0.5, Math.min(state.TOT - 0.5 * (n - 1 - i), v));
  state.SC[i].t1 = v;
  for (var k = i + 1; k < n; k++) {
    state.SC[k].t0 = v;
    if (state.SC[k].t1 >= v + 0.5) break;
    state.SC[k].t1 = v + 0.5;
    v = state.SC[k].t1;
  }
  return state.SC[i].t1;
}

export function numIn(val, dis, tip, aria, fn) {
  var x = document.createElement('input');
  x.type = 'number';
  x.step = '0.1';
  x.min = '0';
  x.style.width = '47px';
  x.style.padding = '4px 6px';
  x.value = val.toFixed(1);
  x.disabled = dis;
  x.title = tip;
  x.setAttribute('aria-label', aria);
  x.onchange = function () {
    fn(parseFloat(x.value) || 0);
    renderScenes();
    draw(state.tpos);
  };
  return x;
}
