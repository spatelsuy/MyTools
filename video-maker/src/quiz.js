// Quick quiz scenes: "Question N: ... A, ... B, ... C, ... D, ..." (up to F) and "Answer N: B, ... explanation".
const PREFIX = /^(question|answer)\s*(\d+)?\s*:\s*/i;

/** The scene title for a paragraph that starts "Question 1:" or "Answer 1:", or '' if it does not. */
export function quizLabel(p) {
  var m = p.match(PREFIX);
  if (!m) return '';
  return m[1].charAt(0).toUpperCase() + m[1].slice(1).toLowerCase() + (m[2] ? ' ' + m[2] : '');
}

function words(s) {
  return s.split(/\s+/).filter(Boolean).length;
}

function parseQuestion(p, m) {
  var body = p.slice(m[0].length),
    base = m[0].length,
    re = /(^|\s)([A-F])[,:.)]\s+/g,
    want = 'A',
    hits = [],
    x;
  while ((x = re.exec(body))) {
    if (x[2] !== want) continue;
    hits.push({ i: x.index + x[1].length, end: re.lastIndex });
    want = String.fromCharCode(want.charCodeAt(0) + 1);
    if (want > 'F') break;
  }
  var q = hits.length >= 2 ? body.slice(0, hits[0].i).trim() : '';
  if (!q) return null;
  var b = [q],
    off = [0];
  hits.forEach(function (h, k) {
    var t = body.slice(h.end, k + 1 < hits.length ? hits[k + 1].i : body.length);
    b.push(t.trim().replace(/[.\s]+$/, ''));
    off.push(base + h.i);
  });
  return { kind: 'q', b: b, off: off };
}

function parseAnswer(p, m) {
  var body = p.slice(m[0].length),
    base = m[0].length,
    lm = body.match(/^(?:[Tt]he (?:correct )?answer is\s+)?([A-F])(?=[,.:)]|\s*$)([,.:)]?)[\s]*/),
    letter = lm ? lm[1] : '',
    skip = lm ? lm[0].length : 0,
    rest = body.slice(skip).trim(),
    ss = rest.split(/(?<=[.?!])\s+/).filter(Boolean),
    first = ss[0] || '',
    ans,
    explFrom = 1;
  if (!letter && !rest) return null;
  /* "B, one quarter." or "B: one quarter." names the option; "B." alone is just the letter. */
  if (letter && lm[2] !== '.' && first && words(first) <= 12) {
    ans = letter + ': ' + first.replace(/[.!?]+$/, '');
  } else if (letter) {
    ans = letter;
    explFrom = 0;
  } else {
    ans = first.replace(/[.!?]+$/, '');
  }
  var b = [ans],
    off = [0],
    expl = ss.slice(explFrom).join(' ');
  if (expl) {
    b.push(expl);
    off.push(base + skip + Math.max(0, rest.indexOf(ss[explFrom])));
  }
  return { kind: 'a', b: b, off: off };
}

/** For a "Question N:" or "Answer N:" paragraph, the scene kind, its lines and where each line starts in the paragraph; otherwise null. */
export function quizParse(p) {
  var m = p.match(PREFIX);
  if (!m) return null;
  return /^question/i.test(m[1]) ? parseQuestion(p, m) : parseAnswer(p, m);
}
