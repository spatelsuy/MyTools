// audio-sync: match the sentences of a script to the pauses in a voice recording.
// No browser calls except reading an AudioBuffer, so it can be tested on its own.
// Shared by video-maker (scene timing) and lip-sync-studio (script text timing).
//
//   import { findPauses, alignSentences } from '/shared/audio-sync.js';
//   var pauses = findPauses(audioBuffer);
//   var r = alignSentences(sentences, pauses, audioBuffer.duration);
//   // r.speech[i] = { a, b }: when sentence i starts and stops being spoken (seconds)

/** How far the sentences may be from their expected lengths before a match is not trusted. */
export var MAX_FIT = 0.45;

/** A rough count of the syllables a person speaks when reading this text aloud. */
export function syllables(text) {
  var total = 0;
  text.split(/\s+/).forEach(function (token) {
    token.split('-').forEach(function (part) {
      var w = part.replace(/[^A-Za-z0-9]/g, '');
      if (!w) return;
      if (/\d/.test(w)) total += 3; // "150" is read as "one hundred fifty"
      else if (/^[A-Z]{2,5}$/.test(w)) total += w.length; // "SVM" is read letter by letter
      else total += wordSyllables(w.toLowerCase());
    });
  });
  return total;
}

function wordSyllables(w) {
  if (w.length <= 3) return 1;
  w = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '');
  var m = w.match(/[aeiouy]{1,2}/g);
  return Math.max(1, m ? m.length : 1);
}

/** The gaps of 0.3 s or more in an AudioBuffer: [{t: middle of the pause, d: its length}] in seconds. */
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

/* Work out which of the pauses separate the pieces of text.
   texts   the pieces of text in the order they are spoken (a title, then each sentence)
   pauses  [{t: middle of the pause, d: its length}] in seconds, in time order
   total   length of the audio in seconds

   The pieces are read at about the same speed, so a piece with more syllables should take longer.
   This picks the pauses so that each piece's length is as close as it can be to its expected length
   (syllables divided by the speaking speed), with a small preference for longer pauses. The speed
   is estimated from the result and the search is repeated a few times.

   Returns { why } if it cannot be done, otherwise
     speech  [{a, b}] when each piece starts and stops being spoken
     cuts    [{c, b}] for each piece after the first: the middle and the end of the pause before it
     fit     how far the pieces are from their expected lengths (0 is perfect; 0.15 is typical)
     rate    syllables per second
     why     a short reason when it fails */
export function matchPieces(texts, pauses, total) {
  var N = texts.length,
    K = N - 1,
    P = pauses.map(function (p) {
      return { c: p.t, a: p.t - p.d / 2, b: p.t + p.d / 2, d: p.d };
    }),
    n = P.length;
  if (N < 2) return { why: 'there is only one sentence' };
  if (n < K) return { why: 'the audio has ' + n + ' pauses for ' + N + ' sentences' };
  if (K * n * n > 6e7) return { why: 'the script is too long to match' };
  var S = texts.map(syllables),
    tot = S.reduce(function (a, b) {
      return a + b;
    }, 0),
    INF = 1e18,
    PAUSE_WEIGHT = 0.25,
    rate = tot / (total * 0.85),
    pick = null,
    it,
    i,
    j,
    k;
  function seg(idx, a, b) {
    var r = Math.log(Math.max(0.05, b - a) / (Math.max(1, S[idx]) / rate));
    return r * r;
  }
  for (it = 0; it < 4; it++) {
    var dp = [],
      bk = [];
    for (i = 0; i < K; i++) {
      dp.push(new Float64Array(n).fill(INF));
      bk.push(new Int32Array(n).fill(-1));
    }
    for (j = 0; j < n; j++) dp[0][j] = seg(0, 0, P[j].a) - PAUSE_WEIGHT * Math.min(P[j].d, 1.2);
    for (i = 1; i < K; i++)
      for (j = i; j < n; j++)
        for (k = i - 1; k < j; k++) {
          if (dp[i - 1][k] >= INF) continue;
          var v = dp[i - 1][k] + seg(i, P[k].b, P[j].a) - PAUSE_WEIGHT * Math.min(P[j].d, 1.2);
          if (v < dp[i][j]) {
            dp[i][j] = v;
            bk[i][j] = k;
          }
        }
    var bj = -1,
      bv = INF;
    for (j = 0; j < n; j++) {
      var e = dp[K - 1][j] + seg(K, P[j].b, total);
      if (e < bv) {
        bv = e;
        bj = j;
      }
    }
    if (bj < 0) return { why: 'no way to fit the sentences between the pauses' };
    pick = new Array(K);
    for (i = K - 1, j = bj; i >= 0; i--) {
      pick[i] = j;
      j = bk[i][j];
    }
    var spoken = 0;
    for (i = 0; i < N; i++) spoken += (i === K ? total : P[pick[i]].a) - (i ? P[pick[i - 1]].b : 0);
    rate = tot / spoken;
  }
  var speech = [],
    cuts = [null],
    sq = 0;
  for (i = 0; i < N; i++) {
    var a = i ? P[pick[i - 1]].b : 0,
      b = i === K ? total : P[pick[i]].a;
    speech.push({ a: a, b: b });
    if (i) cuts.push({ c: P[pick[i - 1]].c, b: P[pick[i - 1]].b });
    sq += seg(i, a, b);
  }
  return { speech: speech, cuts: cuts, fit: Math.sqrt(sq / N), rate: rate };
}

/** matchPieces, but a poor fit (over MAX_FIT) counts as a failure: returns { speech, rate, fit } or { why }. */
export function alignSentences(texts, pauses, total) {
  var r = matchPieces(texts, pauses, total);
  if (!r.speech) return r;
  if (r.fit > MAX_FIT) return { why: 'the sentences did not line up with the pauses in the audio' };
  return r;
}
