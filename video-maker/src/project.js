// Save and load a whole project (size, layout, script, audio, scenes).
import { state } from './state.js';
import { applyTheme } from './card-render.js';
import { $, status } from './dom.js';
import { dlFile } from './download.js';
import { initImgs, renderProps } from './layout-editor.js';
import { loadMedia } from './media.js';
import { showVoice, stopAudio } from './playback.js';
import { renderScenes } from './scenes-panel.js';
import { findPauses } from './script.js';
import { renderTheme } from './toolbar.js';
import { fmt } from './util.js';
import { go, setLayout, setSize } from './wizard.js';

/* ---------- Save and load a whole project: size, layout, script, voice-over and scenes ---------- */
const PROJ = 'video-maker-project';

function toDataURL(b) {
  return new Promise(function (res, rej) {
    var r = new FileReader();
    r.onload = function () {
      res(r.result);
    };
    r.onerror = function () {
      rej(r.error);
    };
    r.readAsDataURL(b);
  });
}

function fromDataURL(u, name, type) {
  return fetch(u)
    .then(function (r) {
      return r.blob();
    })
    .then(function (b) {
      return new File([b], name, { type: type || b.type });
    });
}

async function saveProject() {
  try {
    status('Preparing the project file…');
    var lay = JSON.parse(
        JSON.stringify(state.LAY, function (k, v) {
          return k.charAt(0) === '_' ? undefined : v;
        })
      ),
      scenes = [],
      i,
      j;
    for (i = 0; i < state.SC.length; i++) {
      var s = state.SC[i],
        imgs = [];
      for (j = 0; j < (s.imgs || []).length; j++) {
        var o = s.imgs[j];
        if (!o.file) continue;
        var m = {
          name: o.file.name || 'media',
          type: o.file.type || '',
          data: await toDataURL(o.file),
        };
        if (o.p) m.p = o.p;
        imgs.push(m);
      }
      scenes.push({
        kind: s.kind,
        label: s.label,
        hd: s.hd,
        brand: s.brand,
        brandScale: s.brandScale,
        titleScale: s.titleScale,
        fontScale: s.fontScale,
        headScale: s.headScale,
        boxScale: s.boxScale,
        titleColor: s.titleColor,
        headColor: s.headColor,
        brandColor: s.brandColor,
        textColor: s.textColor,
        bgc: s.bgc,
        titleX: s.titleX,
        titleY: s.titleY,
        titleR: s.titleR,
        headX: s.headX,
        headY: s.headY,
        headR: s.headR,
        brandX: s.brandX,
        brandY: s.brandY,
        brandR: s.brandR,
        lines: s.lines,
        bullets: s.bullets,
        f: s.f,
        si: s.si,
        sf: s.sf,
        sT: s.sT,
        sents: s.sents,
        wc: s.wc,
        t0: s.t0,
        t1: s.t1,
        box: s.box,
        boxc: s.boxc,
        num: s.num,
        op: s.op || 30,
        pb: s.pb,
        gp: s.gp,
        gop: s.gop,
        imgs: imgs,
      });
    }
    var audio = null;
    if (state.VOICE && state.VOICEFILE)
      audio = {
        name: state.VOICEFILE.name || 'voice-over',
        type: state.VOICEFILE.type || '',
        duration: state.VOICE.duration,
        data: await toDataURL(state.VOICEFILE),
      };
    /* The shared video is the voice-over file itself, so only its settings are saved here. */
    var gbg = null,
      G = state.GBG;
    if (G && G.o && audio)
      gbg = {
        off: state.SC.reduce(function (a, s, n) {
          if (G.off.has(s)) a.push(n);
          return a;
        }, []),
        op: G.op || 30,
        gp: G.gp,
      };
    var proj = {
      format: PROJ,
      version: 1,
      savedAt: new Date().toISOString(),
      size: [state.W, state.H],
      layout: lay,
      script: { heading: $('hd').value, text: $('scr').value },
      settings: { cardSeconds: +$('st').value || 4, sceneUnderline: $('stl').checked },
      audio: audio,
      gbg: gbg,
      scenes: scenes,
    };
    var name =
      (($('hd').value || 'video')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'video') + '-project.json';
    dlFile(new Blob([JSON.stringify(proj, null, 1)], { type: 'application/json' }), name);
  } catch (e) {
    status('Couldn’t save the project (' + ((e && e.message) || e) + ').');
  }
}

async function loadProject(j) {
  if (j.version > 1) throw new Error('it was saved by a newer version of this app');
  var sz = j.size,
    L0 = j.layout;
  if (!Array.isArray(sz) || !(sz[0] >= 320 && sz[0] <= 2560 && sz[1] >= 320 && sz[1] <= 2560))
    throw new Error('the video size is missing');
  if (!L0 || !Array.isArray(L0.els) || !L0.theme) throw new Error('the layout is missing');
  status('Loading the project…');
  var scs = [],
    skipped = 0,
    i,
    k;
  for (i = 0; i < (j.scenes || []).length; i++) {
    var s = j.scenes[i],
      imgs = [],
      bl = Array.isArray(s.bullets) ? s.bullets.map(String) : [];
    for (k = 0; k < (s.imgs || []).length; k++) {
      var m = s.imgs[k],
        o = await loadMedia(await fromDataURL(m.data, m.name, m.type));
      if (o.err) {
        skipped++;
        continue;
      }
      if (m.p) o.p = m.p;
      imgs.push(o);
    }
    scs.push({
      kind: s.kind === 'q' || s.kind === 'a' ? s.kind : undefined,
      label: String(s.label || ''),
      hd: s.hd,
      brand: s.brand,
      brandScale: +s.brandScale > 0 ? +s.brandScale : undefined,
      titleScale: +s.titleScale > 0 ? +s.titleScale : undefined,
      fontScale: +s.fontScale > 0 ? +s.fontScale : undefined,
      headScale: +s.headScale > 0 ? +s.headScale : undefined,
      boxScale: +s.boxScale > 0 ? +s.boxScale : undefined,
      titleColor: s.titleColor,
      headColor: s.headColor,
      brandColor: s.brandColor,
      textColor: s.textColor,
      bgc: s.bgc,
      titleX: +s.titleX || undefined,
      titleY: +s.titleY || undefined,
      titleR: +s.titleR || undefined,
      headX: +s.headX || undefined,
      headY: +s.headY || undefined,
      headR: +s.headR || undefined,
      brandX: +s.brandX || undefined,
      brandY: +s.brandY || undefined,
      brandR: +s.brandR || undefined,
      lines: Array.isArray(s.lines)
        ? s.lines.map(function (l) {
            return l ? { x: +l.x || 0, y: +l.y || 0, w: +l.w || 400, h: +l.h || 4, r: +l.r || 0, color: l.color || '#e5a823' } : null;
          }).filter(Boolean)
        : undefined,
      bullets: bl,
      f:
        Array.isArray(s.f) && s.f.length === bl.length
          ? s.f
          : bl.map(function (_, n) {
              return n / bl.length;
            }),
      si: Array.isArray(s.si) && s.si.length === bl.length ? s.si.map(Number) : undefined,
      sf: Array.isArray(s.sf) && s.sf.length === bl.length ? s.sf.map(Number) : undefined,
      sT: Array.isArray(s.sT) && s.sT.length === bl.length ? s.sT.map(Number) : null,
      sents: Array.isArray(s.sents) ? s.sents.map(String) : undefined,
      wc: s.wc || bl.join(' ').split(/\s+/).length,
      t0: +s.t0 || 0,
      t1: +s.t1 || 1,
      box: s.box,
      boxc: s.boxc,
      num: s.num,
      op: +s.op || +(j.settings && j.settings.backgroundOpacity) || 30,
      pb: Array.isArray(s.pb)
        ? s.pb.map(function (p) {
            return p ? { x: +p.x || 0, y: +p.y || 0, r: +p.r || 0, w: +p.w || 0, scale: +p.scale || 1, color: p.color, bgc: p.bgc } : null;
          })
        : undefined,
      gp: s.gp && +s.gp.z > 0 ? { cx: +s.gp.cx || 0.5, cy: +s.gp.cy || 0.5, z: +s.gp.z } : undefined,
      gop: +s.gop > 0 ? +s.gop : undefined,
      imgs: imgs,
    });
  }
  var gb = null,
    buf = null,
    af = null;
  if (j.audio && j.audio.data) {
    state.AC = state.AC || new (window.AudioContext || window.webkitAudioContext)();
    af = await fromDataURL(j.audio.data, j.audio.name || 'voice-over', j.audio.type);
    buf = await state.AC.decodeAudioData(await af.arrayBuffer());
    /* A video voice-over: the picture plays behind the card and the scenes. */
    if (j.gbg && /^video\//.test(af.type || '')) {
      var go0 = await loadMedia(af);
      if (go0.err) skipped++;
      else
        gb = {
          o: go0,
          off: new Set(
            (Array.isArray(j.gbg.off) ? j.gbg.off : [])
              .map(function (n) {
                return scs[n];
              })
              .filter(Boolean)
          ),
          op: +j.gbg.op || 30,
          gp: j.gbg.gp && +j.gbg.gp.z > 0 ? { cx: +j.gbg.gp.cx || 0.5, cy: +j.gbg.gp.cy || 0.5, z: +j.gbg.gp.z } : undefined,
        };
    }
  }
  state.playing = false;
  stopAudio();
  $('play').textContent = 'Play';
  setSize(sz[0], sz[1]);
  state.LAY = L0;
  state.LAY.size = [state.W, state.H];
  state.LAY.bg = state.LAY.bg || '#ffffff';
  state.SEL = -1;
  state.MSEL = null;
  initImgs();
  applyTheme();
  renderTheme();
  renderProps();
  var sc = j.script || {},
    se = j.settings || {};
  $('scr').value = sc.text || '';
  $('hd').value = sc.heading || '';
  state.hdTouched = true;
  $('st').value = se.cardSeconds || 4;
  $('stl').checked = se.sceneUnderline !== false;
  if (buf) {
    state.VOICE = buf;
    state.VOICEFILE = af;
    state.D = buf.duration;
    state.TOT = state.D + 1;
    state.pauses = findPauses(buf);
  } else {
    state.VOICE = null;
    state.VOICEFILE = null;
    state.D = 60;
    state.TOT = 61;
    state.pauses = [];
  }
  state.SC = scs;
  state.GBG = gb;
  showVoice();
  renderScenes();
  $('dhint').hidden = true;
  state.MAXS = 6;
  go(3);
  status(
    'Project loaded: ' +
      scs.length +
      ' scene' +
      (scs.length === 1 ? '' : 's') +
      (buf ? ', voice-over (' + fmt(state.D) + ')' : ', no voice-over') +
      '.' +
      (skipped ? ' ' + skipped + ' background file(s) could not be opened.' : '')
  );
}

export function openLayoutFile(f, onLayout) {
  return f
    .text()
    .then(function (t) {
      var j = JSON.parse(t);
      if (j && j.format === PROJ) return loadProject(j);
      setLayout(j);
      onLayout();
      status('Layout loaded.');
    })
    .catch(function (e) {
      status(
        e && typeof e === 'object' && !(e instanceof SyntaxError)
          ? 'Couldn’t load that project: ' + e.message + '.'
          : 'That file isn’t a layout or project saved from this app.'
      );
    });
}

/** Attach the event handlers for this part of the page. Called once from main.js. */
export function bindProject() {
  $('lfile').onchange = function (ev) {
    var f = ev.target.files[0];
    if (f)
      openLayoutFile(f, function () {
        $('dhint').hidden = true;
        go(3);
      });
    ev.target.value = '';
  };
  $('saveproj').onclick = saveProject;
  /* "Load saved project" on the welcome page opens the same file chooser as step 2. */
  $('loadproj').onclick = function () {
    $('lfile').click();
  };
}
