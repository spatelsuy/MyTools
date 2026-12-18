// Recording a voice-over from the microphone.
import { state } from './state.js';
import { $, status } from './dom.js';
import { dropShared, stopAudio, useVoice } from './playback.js';
import { fmt } from './util.js';

/** Attach the event handlers for this part of the page. Called once from main.js. */
export function bindRecorder() {
  $('rec').onclick = async function () {
    if (state.mrec && state.mrec.state === 'recording') {
      state.mrec.stop();
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) {
      status(
        'Voice recording isn’t available in this browser. Try Chrome, Edge or Safari, or upload an audio file instead.'
      );
      return;
    }
    try {
      state.mstream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      status(
        err && err.name === 'NotFoundError'
          ? 'No microphone was found.'
          : 'Microphone access was blocked. Allow it in the browser’s address bar and try again.'
      );
      return;
    }
    if (state.playing) {
      state.playing = false;
      stopAudio();
      $('play').textContent = 'Play';
    }
    var mt = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].filter(function (t) {
      return MediaRecorder.isTypeSupported(t);
    })[0];
    state.mchunks = [];
    state.mrec = mt
      ? new MediaRecorder(state.mstream, { mimeType: mt })
      : new MediaRecorder(state.mstream);
    state.mrec.ondataavailable = function (e) {
      if (e.data && e.data.size) state.mchunks.push(e.data);
    };
    state.mrec.onstop = async function () {
      clearInterval(state.mtimer);
      state.mstream.getTracks().forEach(function (t) {
        t.stop();
      });
      $('rec').textContent = 'Record voice';
      $('rec').classList.remove('primary');
      $('rect').textContent = '';
      var blob = new Blob(state.mchunks, { type: state.mrec.mimeType || mt || 'audio/webm' });
      if (!blob.size) {
        status('Nothing was recorded. Please try again.');
        return;
      }
      status('Reading your recording…');
      try {
        state.AC = state.AC || new (window.AudioContext || window.webkitAudioContext)();
        var buf = await state.AC.decodeAudioData(await blob.arrayBuffer());
        state.VOICEFILE = blob;
        dropShared();
        useVoice(
          buf,
          'Recording added (' + fmt(buf.duration) + ').'
        );
      } catch (err) {
        status(
          'Couldn’t read the recording (' +
            ((err && err.message) || 'error') +
            '). Please try again.'
        );
      }
    };
    state.mrec.start();
    state.mstart = performance.now();
    $('rec').textContent = 'Stop recording';
    $('rec').classList.add('primary');
    $('rect').textContent = 'Recording… 0:00';
    state.mtimer = setInterval(function () {
      $('rect').textContent = 'Recording… ' + fmt((performance.now() - state.mstart) / 1000);
    }, 250);
    status('Recording. Read the script and pause briefly between sentences, then press Stop.');
  };
}
