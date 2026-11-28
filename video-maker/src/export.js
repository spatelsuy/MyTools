// Export: MP4 encoding and Save card as image.
import { state } from './state.js';
import { $, cv, status } from './dom.js';
import { saveBlob } from './download.js';
import { draw } from './render.js';
import { build } from './script.js';

export function saveCardImage() {
  state.playing = false;
  var eo = state.editOn;
  state.editOn = false;
  draw(0);
  cv.toBlob(function (b) {
    var name = 'card.png',
      c = window.claude,
      p = c && typeof c.use === 'function' ? c.use('downloads') : Promise.resolve(null);
    function show() {
      var u = URL.createObjectURL(b),
        o = $('out');
      o.textContent = '';
      var im = document.createElement('img');
      im.src = u;
      im.style.cssText = 'max-width:240px;border-radius:6px';
      var a = document.createElement('a');
      a.href = u;
      a.download = name;
      a.textContent = 'Download ' + name;
      a.style.cssText = 'display:block;margin-top:6px;color:inherit';
      o.appendChild(im);
      o.appendChild(a);
      status(
        'Card image ready. Right-click the image and choose Save image as if the link doesn’t download.'
      );
    }
    Promise.resolve(p)
      .then(function (d) {
        if (!d) {
          show();
          return;
        }
        return d.save({ filename: name, data: b }).then(function () {
          status('Saved ' + name + '.');
        }, show);
      })
      .catch(show);
  }, 'image/png');
  state.editOn = eo;
  draw(state.tpos);
}

function tryMp4(drawFn, dur, name) {
  if (state.MP4FAIL || !window.VideoEncoder || !window.VideoFrame || !window.Mp4Muxer) return false;
  state.playing = false;
  state.recording = true;
  var ex = $('export'),
    pl = $('play'),
    pbEl = $('pb') || $('bar'),
    pg = $('prog');
  ex.disabled = pl.disabled = true;
  pg.style.display = 'block';
  pbEl.style.width = '0';
  status(
    'Encoding a PowerPoint-compatible MP4. This is faster than real time. Keep this tab open.'
  );
  (async function () {
    var fps = 30,
      w = cv.width,
      h = cv.height,
      cfg = null,
      cs = ['avc1.640028', 'avc1.4D0028', 'avc1.42E028'],
      i;
    for (i = 0; i < cs.length && !cfg; i++) {
      var s = await VideoEncoder.isConfigSupported({
        codec: cs[i],
        width: w,
        height: h,
        bitrate: Math.round(w * h * fps * 0.12),
        framerate: fps,
      });
      if (s.supported) cfg = s.config;
    }
    if (!cfg) throw new Error('H.264 not supported');
    var sr = 0,
      L = null,
      R = null,
      f = state.VOICE;
    if (f && window.AudioEncoder) {
      try {
        var ab = f;
        sr = ab.sampleRate;
        var ok = await AudioEncoder.isConfigSupported({
          codec: 'mp4a.40.2',
          sampleRate: sr,
          numberOfChannels: 2,
          bitrate: 128000,
        });
        if (ok.supported) {
          var N = Math.ceil(dur * sr),
            c0 = ab.getChannelData(0),
            c1 = ab.numberOfChannels > 1 ? ab.getChannelData(1) : c0;
          L = new Float32Array(N);
          R = new Float32Array(N);
          for (var k = 0; k < N; k++) {
            var j = k < ab.length ? k : -1;
            L[k] = j < 0 ? 0 : c0[j];
            R[k] = j < 0 ? 0 : c1[j];
          }
        } else sr = 0;
      } catch (e) {
        sr = 0;
        L = null;
      }
    }
    var mux = new Mp4Muxer.Muxer({
      target: new Mp4Muxer.ArrayBufferTarget(),
      video: { codec: 'avc', width: w, height: h },
      audio: L ? { codec: 'aac', numberOfChannels: 2, sampleRate: sr } : undefined,
      fastStart: 'in-memory',
      firstTimestampBehavior: 'offset',
    });
    var err = null,
      ve = new VideoEncoder({
        output: function (c, m) {
          mux.addVideoChunk(c, m);
        },
        error: function (e) {
          err = e;
        },
      });
    ve.configure(cfg);
    var n = Math.round(dur * fps);
    for (var fi = 0; fi < n; fi++) {
      if (err) throw err;
      state.VP = [];
      drawFn(fi / fps);
      if (state.VP.length) {
        await Promise.all(state.VP);
        drawFn(fi / fps);
      }
      var fr = new VideoFrame(cv, {
        timestamp: Math.round((fi * 1e6) / fps),
        duration: Math.round(1e6 / fps),
      });
      ve.encode(fr, { keyFrame: fi % 60 === 0 });
      fr.close();
      while (ve.encodeQueueSize > 6)
        await new Promise(function (r) {
          setTimeout(r, 4);
        });
      if (fi % 6 === 0) {
        pbEl.style.width = (fi / n) * 92 + '%';
        await new Promise(function (r) {
          setTimeout(r, 0);
        });
      }
    }
    await ve.flush();
    if (L) {
      var ae = new AudioEncoder({
        output: function (c, m) {
          mux.addAudioChunk(c, m);
        },
        error: function (e) {
          err = e;
        },
      });
      ae.configure({ codec: 'mp4a.40.2', sampleRate: sr, numberOfChannels: 2, bitrate: 128000 });
      for (var p = 0; p < L.length; p += 4096) {
        var m2 = Math.min(4096, L.length - p),
          d = new Float32Array(m2 * 2);
        d.set(L.subarray(p, p + m2), 0);
        d.set(R.subarray(p, p + m2), m2);
        var ad = new AudioData({
          format: 'f32-planar',
          sampleRate: sr,
          numberOfFrames: m2,
          numberOfChannels: 2,
          timestamp: Math.round((p / sr) * 1e6),
          data: d,
        });
        ae.encode(ad);
        ad.close();
        if ((p / 4096) % 32 === 0)
          await new Promise(function (r) {
            setTimeout(r, 0);
          });
      }
      await ae.flush();
    }
    if (err) throw err;
    mux.finalize();
    return new Blob([mux.target.buffer], { type: 'video/mp4' });
  })()
    .then(function (blob) {
      state.recording = false;
      pg.style.display = 'none';
      ex.disabled = pl.disabled = false;
      drawFn(0);
      saveBlob(blob, name);
    })
    .catch(function (e) {
      state.MP4FAIL = true;
      state.recording = false;
      pg.style.display = 'none';
      ex.disabled = pl.disabled = false;
      status(
        'The MP4 encoder isn’t available here (' +
          ((e && e.message) || e) +
          '). Using the standard recorder instead.'
      );
      ex.click();
    });
  return true;
}

/** Attach the event handlers for this part of the page. Called once from main.js. */
export function bindExport() {
  $('png').onclick = saveCardImage;
  $('export').onclick = function () {
    if (!state.SC.length) build();
    var name =
      ($('hd').value || 'video')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') + '.mp4';
    if (!state.VOICE)
      status('No voice-over added, so the video will be silent and about 1 minute long.');
    if (tryMp4(draw, state.TOT, name)) return;
    status('This browser can’t create an MP4 here. Use desktop Chrome or Edge.');
  };
}
