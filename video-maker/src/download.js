// Saving files for the user (download links).
import { $, status } from './dom.js';

export function dlFile(b, name) {
  var c = window.claude,
    p = c && typeof c.use === 'function' ? c.use('downloads') : Promise.resolve(null);
  function show() {
    var u = URL.createObjectURL(b),
      o = $('out');
    o.textContent = '';
    var a = document.createElement('a');
    a.href = u;
    a.download = name;
    a.textContent = 'Download ' + name;
    a.style.color = 'inherit';
    o.appendChild(a);
    status('Ready. Use the link if it didn’t download automatically.');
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
}

export function saveBlob(blob, name) {
  var out = $('out');
  function show(msg, quiet) {
    var u = URL.createObjectURL(blob);
    out.textContent = '';
    var v = document.createElement('video');
    v.src = u;
    v.controls = true;
    v.playsInline = true;
    v.style.cssText =
      'width:100%;max-height:50vh;margin-top:10px;border-radius:6px;background:#000';
    var a = document.createElement('a');
    a.href = u;
    a.download = name;
    a.textContent = 'Download ' + name;
    a.style.cssText = 'display:inline-block;margin-top:8px;color:inherit';
    out.appendChild(v);
    out.appendChild(a);
    status(
      msg +
        (quiet
          ? ''
          : ' If the link doesn’t start a download, use the ⋮ menu on the video and choose Download, or right-click it and choose Save video as.')
    );
  }
  var c = window.claude,
    p = c && typeof c.use === 'function' ? c.use('downloads') : Promise.resolve(null);
  Promise.resolve(p)
    .then(function (d) {
      if (!d) {
        show('Your video is ready (' + name + ').');
        return;
      }
      return d.save({ filename: name, data: blob }).then(
        function () {
          show('Saved ' + name + '.', true);
        },
        function (err) {
          if (err && err.code === 'declined')
            show('Save cancelled, but your video is ready below.');
          else show('Couldn’t save automatically (' + ((err && err.code) || 'error') + ').');
        }
      );
    })
    .catch(function () {
      show('Your video is ready (' + name + ').');
    });
}
