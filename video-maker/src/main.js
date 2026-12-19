// Entry point: wires every module together and starts the app.
import { state } from './state.js';
import { bindCanvasInput } from './canvas-input.js';
import { applyTheme } from './card-render.js';
import { $ } from './dom.js';
import { bindExport } from './export.js';
import { renderProps } from './layout-editor.js';
import { bindPlayback } from './playback.js';
import { bindProject } from './project.js';
import { bindRecorder } from './recorder.js';
import { draw } from './render.js';
import { build } from './script.js';
import { bindTextEdit } from './text-edit.js';
import { buildToolbar, renderTheme } from './toolbar.js';
import { bindWizard, go } from './wizard.js';

function init() {
  bindPlayback();
  bindRecorder();
  bindCanvasInput();
  bindTextEdit();
  state.LAY = {
    bg: '#ffffff',
    size: [1080, 1920],
    theme: {
      navy: '#0b1740',
      gold: '#d4971a',
      grey: '#5b6478',
      yel: '#f5c24a',
      font: 'Arial,Helvetica,sans-serif',
      brand: '',
    },
    scene: { bars: false, brand: false, network: false },
    els: [],
  };
  applyTheme();
  renderTheme();
  buildToolbar();
  renderProps();
  $('build').onclick = build;
  ['st'].forEach(function (id) {
    $(id).oninput = function () {
      draw(state.tpos);
    };
  });
  $('stl').onchange = function () {
    draw(state.tpos);
  };
  $('hd').oninput = function () {
    state.hdTouched = true;
    draw(state.tpos);
  };
  bindExport();
  bindWizard();
  bindProject();
  build();
  go(0);
}

init();
