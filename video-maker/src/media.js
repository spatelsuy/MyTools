// Loading scene background images, animated GIFs and videos.
import { state } from './state.js';
import { draw } from './render.js';

/* Memory the decoded frames of one GIF may use, and the longest side they are drawn at (the video is 1080 wide at most). */
const GIF_MAX_BYTES = 300 * 1024 * 1024;
const GIF_MAX_SIDE = 1080;

const isGif = function (f) {
  return f.type === 'image/gif' || /\.gif$/i.test(f.name);
};

/* Decode every frame of an animated GIF. Returns {img, g} or null (not animated, or this browser cannot do it).
   img is a canvas that render.js paints the right frame onto; g holds the frames and when each one ends. */
async function loadGif(f) {
  if (typeof ImageDecoder === 'undefined') return null;
  var dec = new ImageDecoder({ data: await f.arrayBuffer(), type: 'image/gif' });
  try {
    await dec.tracks.ready;
    var n = dec.tracks.selectedTrack.frameCount;
    if (n < 2) return null;
    var first = await dec.decode({ frameIndex: 0 }),
      w = first.image.displayWidth,
      h = first.image.displayHeight,
      k = Math.min(1, GIF_MAX_SIDE / Math.max(w, h)),
      rw = Math.max(1, Math.round(w * k)),
      rh = Math.max(1, Math.round(h * k));
    first.image.close();
    if (n * rw * rh * 4 > GIF_MAX_BYTES) return { tooBig: true };
    var frames = [],
      ends = [],
      total = 0;
    for (var i = 0; i < n; i++) {
      var r = await dec.decode({ frameIndex: i }),
        ms = (r.image.duration || 0) / 1000;
      if (ms < 20) ms = 100; // browsers show a 0 or tiny delay as 100 ms
      frames.push(
        await createImageBitmap(r.image, k < 1 ? { resizeWidth: rw, resizeHeight: rh } : undefined)
      );
      r.image.close();
      total += ms;
      ends.push(total);
    }
    var c = document.createElement('canvas');
    c.width = rw;
    c.height = rh;
    c.getContext('2d').drawImage(frames[0], 0, 0);
    return { img: c, g: { frames: frames, ends: ends, total: total, at: 0 } };
  } finally {
    dec.close();
  }
}

export function loadMedia(f) {
  return new Promise(function (res) {
    var u = URL.createObjectURL(f),
      isv = /^video\//.test(f.type) || /\.(mp4|m4v|mp4v|webm|mov|ogv|mkv)$/i.test(f.name);
    if (!isv && isGif(f)) {
      loadGif(f)
        .catch(function () {
          return null;
        })
        .then(function (r) {
          if (r && r.g) return res({ img: r.img, g: r.g, url: u, file: f });
          loadImage(f, u, res, r && r.tooBig ? { note: f.name } : null);
        });
      return;
    }
    if (isv) {
      var v = document.createElement('video');
      v.muted = true;
      v.loop = true;
      v.playsInline = true;
      v.setAttribute('playsinline', '');
      v.preload = 'auto';
      v.onloadedmetadata = function () {
        v.onloadedmetadata = null;
        v.onseeked = function () {
          if (!state.playing && !state.recording) draw(state.tpos);
        };
        v.currentTime = 0.01;
        res({ img: v, url: u, v: true, file: f });
      };
      v.onerror = function () {
        res({ err: f.name });
      };
      v.src = u;
    } else {
      loadImage(f, u, res, null);
    }
  });
}

function loadImage(f, u, res, extra) {
  var im = new Image();
  im.onload = function () {
    var o = { img: im, url: u, file: f };
    if (extra) o.note = extra.note;
    res(o);
  };
  im.onerror = function () {
    res({ err: f.name });
  };
  im.src = u;
}
