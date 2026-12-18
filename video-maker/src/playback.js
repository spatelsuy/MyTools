// Playback of the preview and the voice-over.
import { state } from './state.js';
import { $, cv, status } from './dom.js';
import { loadMedia } from './media.js';
import { draw } from './render.js';
import { renderScenes } from './scenes-panel.js';
import { bounds, findPauses, timeScenes } from './script.js';
import { fmt } from './util.js';

/* ---------- Playback, audio, export ---------- */
export function stopAudio() {
  /* The shared video may have sound, so it stops with the voice-over. */
  if (state.GBG && state.GBG.o.v) state.GBG.o.img.pause();
  if (state.srcNode) {
    try {
      state.srcNode.stop();
    } catch (e) {
      void e; // the audio source may already be stopped
    }
    state.srcNode = null;
  }
}

export function startAudio(at) {
  stopAudio();
  if (!state.VOICE) return;
  state.AC.resume();
  state.srcNode = state.AC.createBufferSource();
  state.srcNode.buffer = state.VOICE;
  state.srcNode.connect(state.AC.destination);
  state.srcNode.start(0, Math.min(at, state.VOICE.duration - 0.01));
}

function loop(now) {
  if (!state.playing) return;
  state.tpos = (now - state.t0) / 1000;
  if (state.tpos >= state.TOT) {
    state.tpos = 0;
    state.playing = false;
    stopAudio();
    $('play').textContent = 'Play';
    draw(0);
    return;
  }
  draw(state.tpos);
  requestAnimationFrame(loop);
}

/* Time the scenes to the current voice-over and say how it was done in the status line. */
export function retime(intro) {
  var how = timeScenes();
  renderScenes();
  draw(state.tpos);
  status((intro ? intro + ' ' : '') + how);
}

/* Show the current voice-over (uploaded, recorded or loaded from a project) on the Script step, with a
   player, or hide the box when there is none. */
export function showVoice() {
  var box = $('vbox'),
    a = $('vplay'),
    f = state.VOICEFILE;
  if (a.dataset.url) {
    URL.revokeObjectURL(a.dataset.url);
    a.removeAttribute('src');
    delete a.dataset.url;
  }
  if (!(state.mrec && state.mrec.state === 'recording'))
    $('rec').textContent = state.VOICE ? 'Record again' : 'Record voice';
  if (!state.VOICE || !f) {
    box.hidden = true;
    return;
  }
  a.dataset.url = URL.createObjectURL(f);
  a.src = a.dataset.url;
  $('vinfo').textContent = (f.name || 'Your recording') + ' (' + fmt(state.D) + ')';
  box.hidden = false;
}

/* The shared picture/video is the video the voice-over came from. It goes when the voice-over is replaced or removed. */
export function dropShared() {
  var g = state.GBG;
  if (!g) return;
  if (g.o.v) g.o.img.pause();
  if (state.MSEL && state.MSEL.o.gx) {
    state.MSEL = null;
    cv.style.touchAction = '';
    cv.style.cursor = '';
  }
  state.GBG = null;
}

function removeVoice() {
  state.playing = false;
  stopAudio();
  dropShared();
  $('play').textContent = 'Play';
  state.VOICE = null;
  state.VOICEFILE = null;
  state.D = 60;
  state.TOT = 61;
  state.pauses = [];
  state.tpos = 0;
  $('aud').value = '';
  if (state.SC.length) bounds();
  renderScenes();
  draw(0);
  showVoice();
  status(
    'Voice-over removed. Scenes are spread evenly over a default 60 seconds until you add or record one.'
  );
}

/* ---------- Record your own voice ---------- */
export function useVoice(buf, msg) {
  state.VOICE = buf;
  state.D = buf.duration;
  state.TOT = state.D + 1;
  state.pauses = findPauses(buf);
  showVoice();
  retime(msg);
}

/** Attach the event handlers for this part of the page. Called once from main.js. */
export function bindPlayback() {
  $('play').onclick = function () {
    if (state.playing) {
      state.playing = false;
      stopAudio();
      $('play').textContent = 'Play';
      return;
    }
    if (state.tpos >= state.TOT - 0.05) state.tpos = 0;
    state.playing = true;
    state.t0 = performance.now() - state.tpos * 1000;
    $('play').textContent = 'Pause';
    startAudio(state.tpos);
    requestAnimationFrame(loop);
  };
  $('seek').oninput = function () {
    state.tpos = ($('seek').value / 1000) * state.TOT;
    if (state.playing) {
      state.t0 = performance.now() - state.tpos * 1000;
      startAudio(state.tpos);
    }
    draw(state.tpos);
  };
  $('aud').onchange = async function (e) {
    var f = e.target.files[0];
    if (!f) return;
    status('Reading the audio…');
    try {
      state.AC = state.AC || new (window.AudioContext || window.webkitAudioContext)();
      state.VOICE = await state.AC.decodeAudioData(await f.arrayBuffer());
      state.VOICEFILE = f;
      state.D = state.VOICE.duration;
      state.TOT = state.D + 1;
      state.pauses = findPauses(state.VOICE);
      /* A video: its sound is the voice-over and the picture plays behind the card and every scene. */
      var pg = state.GBG,
        isv = /^video\//.test(f.type) || /\.(mp4|m4v|mp4v|webm|mov|ogv|mkv)$/i.test(f.name),
        m = isv ? await loadMedia(f) : null;
      dropShared();
      if (m && !m.err && m.v && m.img.videoWidth > 0) state.GBG = { o: m, off: pg ? pg.off : new Set(), op: pg ? pg.op : 30 };
      showVoice();
      retime(
        (state.GBG ? 'Video loaded (' : 'Audio loaded (') +
          fmt(state.D) +
          ').' +
          (state.GBG ? ' Its sound is the voice-over and it plays behind every page.' : '')
      );
    } catch (err) {
      status(
        'Couldn’t read that audio file (' +
          ((err && err.message) || 'error') +
          '). Try Chrome or Edge.'
      );
    }
  };
  $('vdel').onclick = function () {
    if (window.confirm('Remove the voice-over? A recording cannot be brought back.')) removeVoice();
  };
  $('retime').onclick = function () {
    if (!state.VOICE) {
      status('Add a voice-over first (upload a file or record your voice).');
      return;
    }
    if (!state.SC.length) {
      status('There are no scenes yet. Add a script and choose Rebuild scenes from script.');
      return;
    }
    retime('');
  };
}
