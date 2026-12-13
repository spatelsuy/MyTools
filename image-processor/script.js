  let compressionTimeout = null;
const securityToggle = document.getElementById('securityToggle');
const privacyPanel = document.getElementById('privacyPanel');
const dropZone = document.getElementById('dropZone');
const imageInput = document.getElementById('imageInput');
const formatSelect = document.getElementById('formatSelect');
const optOriginal = document.getElementById('optOriginal');
const qualitySlider = document.getElementById('qualitySlider');
const qualityValue = document.getElementById('qualityValue');
const originalSizeText = document.getElementById('originalSize');
const compressedSizeText = document.getElementById('compressedSize');
const previewContainer = document.getElementById('previewContainer');
const layout = document.getElementById('layout');
const dzTitle = document.getElementById('dzTitle');
const dzSub = document.getElementById('dzSub');
const outDimsText = document.getElementById('outDims');
const savedPctText = document.getElementById('savedPct');
const cropWrap = document.getElementById('cropWrap');
const stageTitle = document.getElementById('stageTitle');
const stageHint = document.getElementById('stageHint');
const modeSeg = document.getElementById('modeSeg');
const downloadBtn = document.getElementById('downloadBtn');
const copyBtn = document.getElementById('copyBtn');

const optJpeg = document.getElementById('optJpeg');
const optPng = document.getElementById('optPng');
const optWebp = document.getElementById('optWebp');
const optBmp = document.getElementById('optBmp');
const bgFill = document.getElementById('bgFill');
const bgColor = document.getElementById('bgColor');
const bgHint = document.getElementById('bgHint');
const cropStage = document.getElementById('cropStage');
const opacitySlider = document.getElementById('opacitySlider');
const opacityValue = document.getElementById('opacityValue');
const keyOpts = document.getElementById('keyOpts');
const keyChips = document.getElementById('keyChips');
const keyTol = document.getElementById('keyTol');
const keyTolValue = document.getElementById('keyTolValue');
const keySoft = document.getElementById('keySoft');
const keyEdge = document.getElementById('keyEdge');
const pickWrap = document.getElementById('pickWrap');
const pickCanvas = document.getElementById('pickCanvas');
const pickMsg = document.getElementById('pickMsg');
const transHint = document.getElementById('transHint');
let picking = false;   // true while the picture is open for choosing colours
let keys = [];         // colours to make transparent: { rgb:[r,g,b], tol:0..0.5, soft:bool, edgeOnly:bool }
let keySel = -1;       // which of them the Tolerance controls edit
let editCanvas = null, editUrl = null;   // colours made transparent and kept with Done, full size
let hist = [], hpos = 0;   // undo history (JSON snapshots of keys)
let bgPref = false;   // what the user chose; JPEG and BMP force the fill on, so this remembers the choice
let currentFile = null;
let processedBlob = null;
let targetExtension = 'jpg';

// Interactive Privacy Panel click trigger
securityToggle.addEventListener('click', () => {
  if (privacyPanel.style.display === 'block') {
    privacyPanel.style.display = 'none';
  } else {
    privacyPanel.style.display = 'block';
  }
});

function formatSize(bytes) {
  if (!bytes) return '-';
  return (bytes / 1024).toFixed(2) + ' KB';
}

dropZone.addEventListener('dragover', (e) => { e.preventDefault(); dropZone.classList.add('drag-over'); });
dropZone.addEventListener('dragleave', () => { dropZone.classList.remove('drag-over'); });

dropZone.addEventListener('drop', (e) => {
  e.preventDefault();
  dropZone.classList.remove('drag-over');
  if (e.dataTransfer.files.length > 0) { 
    currentFile = e.dataTransfer.files[0]; 
    handleNewFile();
  }
});

dropZone.addEventListener('click', () => imageInput.click());

imageInput.addEventListener('change', (e) => {
  if (e.target.files.length > 0) { 
    currentFile = e.target.files[0]; 
    handleNewFile();
  }
});

function getCleanFormatName(mimeType, fileName) {
  const type = mimeType ? mimeType.toLowerCase() : '';
  if (type === 'image/jpeg' || type === 'image/jpg') return 'JPEG';
  if (type === 'image/png') return 'PNG';
  if (type === 'image/webp') return 'WebP';
  if (type === 'image/gif') return 'GIF';
  if (type === 'image/bmp' || fileName.toLowerCase().endsWith('.bmp')) return 'BMP';
  return 'Unknown';
}

async function handleNewFile() {
  optJpeg.style.display = 'block'; optPng.style.display = 'block';
  optWebp.style.display = 'block'; optBmp.style.display = 'block';

  const formatName = getCleanFormatName(currentFile.type, currentFile.name);
  const saveAsOwn = ['JPEG', 'PNG', 'WebP', 'BMP'].includes(formatName);
  optOriginal.textContent = saveAsOwn ? 'Keep Original (' + formatName + ')'
    : 'Keep Original (' + (formatName === 'Unknown' ? 'saved as PNG' : formatName + ' \u2013 saved as PNG') + ')';

  if (formatName === 'JPEG') optJpeg.style.display = 'none';
  else if (formatName === 'PNG') optPng.style.display = 'none';
  else if (formatName === 'WebP') optWebp.style.display = 'none';
  else if (formatName === 'BMP') optBmp.style.display = 'none';

  resetSettings();
  try {
    await loadDims(currentFile);
  } catch (err) {
    dzTitle.textContent = 'Unable to read this image';
    dzSub.textContent = 'Try another file';
    console.error(err);
    return;
  }
  dzTitle.textContent = currentFile.name;
  dzSub.textContent = 'Click or drop to replace';
  layout.classList.remove('empty');
  runExifCheck(currentFile);
  initSizeControls();
  processImage();
}

function getExtension(mimeType) {
  if (mimeType === 'image/png') return 'png';
  if (mimeType === 'image/webp') return 'webp';
  if (mimeType === 'image/bmp') return 'bmp';
  return 'jpg';
}

// Browsers cannot write BMP, so this builds a real 24-bit BMP file by hand.
// BMP has no transparency; callers fill the canvas with a solid colour first.
function encodeBmp(canvas) {
  const w = canvas.width, h = canvas.height;
  const px = canvas.getContext('2d').getImageData(0, 0, w, h).data;
  const rowSize = (w * 3 + 3) & ~3;                 // each row is padded to a multiple of 4 bytes
  const dataSize = rowSize * h;
  const buf = new ArrayBuffer(54 + dataSize);
  const dv = new DataView(buf);
  const out = new Uint8Array(buf);
  dv.setUint8(0, 0x42); dv.setUint8(1, 0x4D);       // "BM"
  dv.setUint32(2, 54 + dataSize, true);             // file size
  dv.setUint32(10, 54, true);                       // where the pixels start
  dv.setUint32(14, 40, true);                       // info header size
  dv.setInt32(18, w, true); dv.setInt32(22, h, true);
  dv.setUint16(26, 1, true);                        // colour planes
  dv.setUint16(28, 24, true);                       // bits per pixel
  dv.setUint32(34, dataSize, true);
  dv.setInt32(38, 2835, true); dv.setInt32(42, 2835, true);   // 72 DPI
  for (let y = 0; y < h; y++) {                     // BMP stores rows bottom-up, pixels as B,G,R
    let o = 54 + (h - 1 - y) * rowSize;
    let i = y * w * 4;
    for (let x = 0; x < w; x++, i += 4, o += 3) {
      out[o] = px[i + 2]; out[o + 1] = px[i + 1]; out[o + 2] = px[i];
    }
  }
  return new Blob([buf], { type: 'image/bmp' });
}

// Make each chosen colour transparent. Every colour is compared with the ORIGINAL pixel, so the
// order of the picks does not matter. A pixel takes the strongest removal of any pick.
function applyKeys(d, w, h, list) {
  const n = w * h;
  const src = new Uint8ClampedArray(d);        // untouched copy
  const fmin = new Float32Array(n).fill(1);    // 0 = fully removed, 1 = untouched
  for (const key of list) {
    const kr = key.rgb[0], kg = key.rgb[1], kb = key.rgb[2];
    const T = key.tol, F = key.soft ? 0.1 : 0;
    // 0 = fully the chosen colour (becomes transparent), 1 = not close to it, in between = soft edge
    const fac = (p) => {
      const dr = src[p] - kr, dg = src[p + 1] - kg, db = src[p + 2] - kb;
      const dist = Math.sqrt(dr * dr + dg * dg + db * db) / 441.673;
      if (dist <= T) return 0;
      return (F > 0 && dist < T + F) ? (dist - T) / F : 1;
    };
    let region = null;
    if (key.edgeOnly) {   // only pixels connected to the picture border through matching or already-transparent pixels
      region = new Uint8Array(n);
      const st = new Int32Array(n);
      let sp = 0;
      const push = (x, y) => { const q = y * w + x; if (!region[q] && (fmin[q] === 0 || src[q * 4 + 3] === 0 || fac(q * 4) < 1)) { region[q] = 1; st[sp++] = q; } };
      for (let x = 0; x < w; x++) { push(x, 0); push(x, h - 1); }
      for (let y = 0; y < h; y++) { push(0, y); push(w - 1, y); }
      while (sp) {
        const q = st[--sp], x = q % w, y = (q - x) / w;
        if (x > 0) push(x - 1, y);
        if (x < w - 1) push(x + 1, y);
        if (y > 0) push(x, y - 1);
        if (y < h - 1) push(x, y + 1);
      }
    }
    for (let q = 0, p = 0; q < n; q++, p += 4) {
      if (src[p + 3] === 0 || (region && !region[q])) continue;
      const f = fac(p);
      if (f >= fmin[q]) continue;
      fmin[q] = f;
      if (f > 0) {   // soft edge: remove the chosen colour that is mixed into the pixel, so no halo is left
        const inv = 1 - f;
        for (let c = 0; c < 3; c++) d[p + c] = Math.min(255, Math.max(0, Math.round((src[p + c] - inv * key.rgb[c]) / f)));
      }
      d[p + 3] = Math.round(src[p + 3] * f);
    }
  }
}
// Pixel effects, in this order: colours made transparent, black & white, opacity.
// fx = { opacity: 0..1, keys: [...] }
function applyEffects(ctx, w, h, grayscale, fx) {
  const list = (fx && fx.keys) || [];
  const op = fx ? fx.opacity : 1;
  if (!grayscale && !list.length && op >= 1) return;
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  if (list.length) applyKeys(d, w, h, list);
  if (grayscale || op < 1) {
    for (let p = 0; p < d.length; p += 4) {
      if (grayscale) d[p] = d[p + 1] = d[p + 2] = Math.round(0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2]);
      d[p + 3] = Math.round(d[p + 3] * op);
    }
  }
  ctx.putImageData(img, 0, 0);
}
async function compressImage(file, quality, outputType, plan, grayscale, bg, fx) {      const fromCanvas = file instanceof HTMLCanvasElement;
  const imageBitmap = fromCanvas ? file : await createImageBitmap(file);
  plan = plan || { sx: 0, sy: 0, sw: imageBitmap.width, sh: imageBitmap.height, dw: imageBitmap.width, dh: imageBitmap.height };
  const canvas = document.createElement('canvas');
  canvas.width = plan.dw;
  canvas.height = plan.dh;
  const ctx = canvas.getContext('2d');
  

  
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(imageBitmap, plan.sx, plan.sy, plan.sw, plan.sh, 0, 0, plan.dw, plan.dh);
  if (!fromCanvas) imageBitmap.close();

  applyEffects(ctx, canvas.width, canvas.height, grayscale, fx);
  if (bg) {   // colour goes behind everything that is transparent
    ctx.globalCompositeOperation = 'destination-over';
    if (grayscale) { const c = hexToRgb(bg); const g = Math.round(0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]); ctx.fillStyle = 'rgb(' + g + ',' + g + ',' + g + ')'; }
    else ctx.fillStyle = bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = 'source-over';
  }
  
  if (outputType === 'image/bmp') return encodeBmp(canvas);
  return new Promise((resolve) => {
    canvas.toBlob((blob) => { resolve(blob); }, outputType, quality);
  });
}

async function processImage() {
  if (!currentFile) return;

  originalSizeText.textContent = formatSize(currentFile.size);
  compressedSizeText.textContent = 'Processing...';
  outDimsText.textContent = '-';
  savedPctText.textContent = '-';
  savedPctText.classList.remove('good');
  downloadBtn.style.display = 'none';
  copyBtn.style.display = 'none';

  try {
const qualityDecimal = parseInt(qualitySlider.value) / 100;
let outputMimeType = currentFile.type;

if (formatSelect.value !== 'original') {
  outputMimeType = formatSelect.value;
}

if (!outputMimeType || outputMimeType === '') {
  if (currentFile.name.toLowerCase().endsWith('.bmp')) outputMimeType = 'image/bmp';
  else outputMimeType = 'image/jpeg';
}
if (outputMimeType === 'image/jpg') outputMimeType = 'image/jpeg';
if (!['image/jpeg', 'image/png', 'image/webp', 'image/bmp'].includes(outputMimeType)) outputMimeType = 'image/png';   // e.g. GIF: saved as PNG

// Transparency effects
const op = parseInt(opacitySlider.value) / 100;
const fx = { opacity: op, keys: keys };
const transOn = op < 1 || keys.length > 0 || !!editCanvas;
const noAlphaType = outputMimeType === 'image/jpeg' || outputMimeType === 'image/bmp';
const autoPng = transOn && noAlphaType && formatSelect.value === 'original';
if (autoPng) outputMimeType = 'image/png';   // JPEG and BMP cannot hold transparency

// Transparent areas: JPEG and BMP cannot be transparent, so they always get a colour.
const noAlpha = outputMimeType === 'image/jpeg' || outputMimeType === 'image/bmp';
bgFill.disabled = noAlpha;
bgFill.checked = noAlpha ? true : bgPref;
bgColor.disabled = !bgFill.checked;
bgHint.textContent = noAlpha
  ? 'JPEG and BMP cannot be transparent, so transparent areas always get this colour.'
  : (bgFill.checked ? 'Transparent areas are filled with this colour.' : 'Off keeps transparent areas transparent.');
const bg = bgFill.checked ? bgColor.value : null;
if (!transOn) transHint.textContent = DEFAULT_TRANS_HINT;
else if (autoPng) transHint.textContent = 'Saved as PNG, because JPEG and BMP cannot be transparent.';
else if (noAlpha || bg) transHint.textContent = '';   // the note under Transparent areas already explains it
else transHint.textContent = 'The checkerboard behind the preview shows the transparent parts.';
cropStage.style.background = pickCanvas.style.background = bg || '';
if (picking && pickSrcUrl !== cropImg.src) renderPick();   // the picture changed (e.g. rotated) while picking
cropImg.classList.toggle('bw', document.getElementById('bwCheck').checked);


// Handle slider accessibility states for lossless formats
if (outputMimeType === 'image/png' || outputMimeType === 'image/bmp') {
  qualitySlider.disabled = true;
  qualitySlider.style.opacity = "0.4";
  qualityValue.textContent = "N/A (Lossless)";
} else {
  qualitySlider.disabled = false;
  qualitySlider.style.opacity = "1";
  qualityValue.textContent = qualitySlider.value + '%';
}

targetExtension = getExtension(outputMimeType);
updateSummaries();
const plan = getPlan();
updateDimInfo(plan);
processedBlob = await compressImage(currentSource(), qualityDecimal, outputMimeType, plan, document.getElementById('bwCheck').checked, bg, fx);
compressedSizeText.textContent = formatSize(processedBlob.size);
verifyOutput(processedBlob);
outDimsText.textContent = plan.dw + ' × ' + plan.dh;
if (modeSelect.value === 'none') {
  const pct = Math.round((1 - processedBlob.size / currentFile.size) * 100);
  savedPctText.textContent = pct >= 0 ? pct + '% smaller' : Math.abs(pct) + '% larger';
  savedPctText.classList.toggle('good', pct > 0);
} else {
  savedPctText.textContent = '-';
}

const imgUrl = URL.createObjectURL(processedBlob);

// Look for an existing preview image on the page
let existingImg = previewContainer.querySelector('img');

if (existingImg) {
  // Clean up the browser memory allocated for the old image URL
  const oldUrl = existingImg.src;
  
  // Update the source in-place to prevent screen flickering
  existingImg.src = imgUrl;
  
  // Safely revoke the old object URL after the image switches
  existingImg.onload = () => {
    if (oldUrl.startsWith('blob:')) {
      URL.revokeObjectURL(oldUrl);
    }
  };
} else {
  // Create the image element for the first time if it doesn't exist yet
  const img = document.createElement('img');
  img.src = imgUrl;
  previewContainer.appendChild(img);
}

if (window.showSaveFilePicker) downloadBtn.textContent = "Save Image As...";
else downloadBtn.textContent = "Download Image";
downloadBtn.style.display = 'block';
if (canCopy) copyBtn.style.display = 'block';

  } catch (error) {
compressedSizeText.textContent = 'Error';
console.error(error);
  }
}



function triggerNormalDownload(suggestedName) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(processedBlob);
  link.download = suggestedName;
  link.click();
}

async function saveFileAs() {
  if (!processedBlob) return;
  const lastDot = currentFile.name.lastIndexOf('.');
  const baseName = lastDot !== -1 ? currentFile.name.substring(0, lastDot) : 'image';
  const suffix = { none: '-processed', resize: '-resized', crop: '-cropped' }[modeSelect.value];
  const suggestedName = baseName + suffix + '.' + targetExtension;

  if (window.showSaveFilePicker) {
    try {
      const typeKey = processedBlob.type || 'image/jpeg';
      const options = {
        suggestedName: suggestedName,
        types: [{ description: 'Image', accept: { [typeKey]: ['.' + targetExtension] } }]
      };
      const handle = await window.showSaveFilePicker(options);
      const writable = await handle.createWritable();
      await writable.write(processedBlob);
      await writable.close();
    } catch (err) {
      if (err.name !== 'AbortError') triggerNormalDownload(suggestedName);
    }
  } else {
    triggerNormalDownload(suggestedName);
  }
}

// Copy the result to the clipboard. Browsers only accept PNG there, so other formats are converted first.
const canCopy = !!(navigator.clipboard && window.ClipboardItem);
let copyTimer = null;
function toPngBlob(blob) {
  if (blob.type === 'image/png') return Promise.resolve(blob);
  return createImageBitmap(blob).then((bmp) => {
    const c = document.createElement('canvas');
    c.width = bmp.width; c.height = bmp.height;
    c.getContext('2d').drawImage(bmp, 0, 0);
    bmp.close();
    return new Promise((resolve, reject) => c.toBlob((b) => b ? resolve(b) : reject(new Error('PNG conversion failed')), 'image/png'));
  });
}
async function copyImage() {
  if (!processedBlob) return;
  let label = 'Copied!';
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': toPngBlob(processedBlob) })]);
  } catch (err) {
    console.error(err);
    label = 'Copy not allowed';
  }
  copyBtn.textContent = label;
  clearTimeout(copyTimer);
  copyTimer = setTimeout(() => { copyBtn.textContent = 'Copy Image'; }, 1800);
}
copyBtn.addEventListener('click', copyImage);

// Put every setting back to its starting value when a new image is loaded.
function resetSettings() {
  formatSelect.value = 'original';
  document.getElementById('bwCheck').checked = false;
  bgPref = false;
  bgFill.checked = false;
  bgColor.value = '#ffffff';
  rotFill.checked = true;
  qualitySlider.value = 80;
  qualityValue.textContent = '80%';
  presetExact.checked = true;
  presetWarn.textContent = '';
  opacitySlider.value = 100; opacityValue.textContent = '100%';
  keyTol.value = 25; keyTolValue.textContent = '25%';
  keySoft.checked = true; keyEdge.checked = false;
  picking = false; pickMsg.textContent = '';
  resetKeys();
        copyBtn.textContent = 'Copy Image';
}

downloadBtn.addEventListener('click', saveFileAs);
formatSelect.addEventListener('change', processImage);
bgFill.addEventListener('change', () => { bgPref = bgFill.checked; processImage(); });
bgColor.addEventListener('input', () => scheduleProcess(200));
// ---------- Resize / Crop ----------
const MAX_DIM = 16384;
const sizeGroup = document.getElementById('sizeGroup');
const modeSelect = document.getElementById('modeSelect');
const dimInfo = document.getElementById('dimInfo');
const resizePanel = document.getElementById('resizePanel');
const resizeUnit = document.getElementById('resizeUnit');
const resizeW = document.getElementById('resizeW');
const resizeH = document.getElementById('resizeH');
const resizeLock = document.getElementById('resizeLock');
const cropPanel = document.getElementById('cropPanel');
const cropRatio = document.getElementById('cropRatio');
const cropImg = document.getElementById('cropImg');
const cropBox = document.getElementById('cropBox');
const cropW = document.getElementById('cropW');
const cropH = document.getElementById('cropH');

let nw = 0, nh = 0, srcUrl = null;
let origW = 0, origH = 0;
let lastUnit = 'px';
let ratio = 0; // 0 = free crop
const crop = { x: 0, y: 0, w: 0, h: 0 };
let drag = null;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

function scheduleProcess(delay) {
  clearTimeout(compressionTimeout);
  compressionTimeout = setTimeout(processImage, delay);
}

function loadDims(file) {
  return new Promise((resolve, reject) => {
    if (srcUrl) URL.revokeObjectURL(srcUrl);
    srcUrl = URL.createObjectURL(file);
    cropImg.onload = () => { nw = origW = cropImg.naturalWidth; nh = origH = cropImg.naturalHeight; resolve(); };
    cropImg.onerror = () => reject(new Error('Unable to read image'));
    cropImg.src = srcUrl;
  });
}

function getResizeDims(unit) {
  unit = unit || resizeUnit.value;
  const vw = parseFloat(resizeW.value), vh = parseFloat(resizeH.value);
  let w, h;
  if (unit === '%') {
    w = nw * (vw > 0 ? vw : 100) / 100;
    h = nh * (vh > 0 ? vh : 100) / 100;
  } else {
    w = vw > 0 ? vw : nw;
    h = vh > 0 ? vh : nh;
  }
  return { w: clamp(Math.round(w), 1, MAX_DIM), h: clamp(Math.round(h), 1, MAX_DIM) };
}

function setResizeInputs(w, h) {
  if (resizeUnit.value === '%') {
    resizeW.value = +(w / nw * 100).toFixed(1);
    resizeH.value = +(h / nh * 100).toFixed(1);
  } else {
    resizeW.value = w;
    resizeH.value = h;
  }
}

// Preset output sizes in pixels (print sizes at 300 DPI)
const mm = (v) => Math.round(v / 25.4 * 300);
const PRESETS = {
  'in-pass': [mm(35), mm(45)], 'uk-pass': [mm(35), mm(45)], 'us-2x2': [600, 600], 'in-visa': [600, 600],
  'cn-pass': [mm(33), mm(48)], 'ca-pass': [mm(50), mm(70)], 'sa-visa': [mm(40), mm(60)],
  'pan': [mm(25), mm(35)], 'stamp': [mm(20), mm(25)], 'id-35': [mm(30), mm(40)],
  '4x6': [1200, 1800], '5x7': [1500, 2100], '8x10': [2400, 3000],
  'ig-sq': [1080, 1080], 'ig-pt': [1080, 1350], 'story': [1080, 1920], 'yt': [1280, 720],
  'fb-cover': [820, 312], 'x-header': [1500, 500], 'li-banner': [1584, 396], 'profile': [400, 400]
};
const presetOpts = document.getElementById('presetOpts');
const presetExact = document.getElementById('presetExact');
const presetExactLabel = document.getElementById('presetExactLabel');
const presetWarn = document.getElementById('presetWarn');

function getPreset() {
  return cropRatio.value.startsWith('p:') ? PRESETS[cropRatio.value.slice(2)] : null;
}

function getPlan() {
  const mode = modeSelect.value;
  if (mode === 'crop') {
    const p = getPreset();
    const exact = p && presetExact.checked;
    return { sx: crop.x, sy: crop.y, sw: crop.w, sh: crop.h, dw: exact ? p[0] : crop.w, dh: exact ? p[1] : crop.h };
  }
  if (mode === 'resize') { const d = getResizeDims(); return { sx: 0, sy: 0, sw: nw, sh: nh, dw: d.w, dh: d.h }; }
  return { sx: 0, sy: 0, sw: nw, sh: nh, dw: nw, dh: nh };
}

function updateDimInfo(plan) {
  dimInfo.textContent = 'Original ' + origW + ' × ' + origH + ' px  →  Output ' + plan.dw + ' × ' + plan.dh + ' px';
  const p = getPreset();
  presetWarn.textContent = (modeSelect.value === 'crop' && p && presetExact.checked && (crop.w < p[0] || crop.h < p[1]))
    ? 'Selected area (' + crop.w + ' × ' + crop.h + ' px) is smaller than ' + p[0] + ' × ' + p[1] + ' px, so the photo will be enlarged and may look soft.'
    : '';
}

function setCrop(x, y, w, h) {
  w = clamp(Math.round(w), 1, nw);
  h = clamp(Math.round(h), 1, nh);
  crop.w = w; crop.h = h;
  crop.x = clamp(Math.round(x), 0, nw - w);
  crop.y = clamp(Math.round(y), 0, nh - h);
}

function cropScale() { return cropImg.clientWidth / nw; }

function renderCrop(skipInputs) {
  const s = cropScale();
  if (!s) return;
  cropBox.style.left = (crop.x * s) + 'px';
  cropBox.style.top = (crop.y * s) + 'px';
  cropBox.style.width = (crop.w * s) + 'px';
  cropBox.style.height = (crop.h * s) + 'px';
  if (!skipInputs) { cropW.value = crop.w; cropH.value = crop.h; }
}

function defaultCrop() {
  setCrop(nw * 0.1, nh * 0.1, nw * 0.8, nh * 0.8);
}

function applyRatio() {
  const v = cropRatio.value;
  const preset = getPreset();
  presetOpts.style.display = preset ? 'block' : 'none';
  if (preset) presetExactLabel.textContent = 'Save at exact size (' + preset[0] + ' × ' + preset[1] + ' px)';
  if (v === 'free') ratio = 0;
  else if (v === 'original') ratio = nw / nh;
  else if (preset) ratio = preset[0] / preset[1];
  else { const p = v.split(':').map(Number); ratio = p[0] / p[1]; }
  cropBox.classList.toggle('locked', !!ratio);
  if (ratio) {
    const cx = crop.x + crop.w / 2, cy = crop.y + crop.h / 2;
    const w = Math.min(nw, nh * ratio) * 0.8;
    const h = w / ratio;
    setCrop(cx - w / 2, cy - h / 2, w, h);
  }
  renderCrop();
}

function applyMode() {
  const mode = modeSelect.value;
  resizePanel.style.display = mode === 'resize' ? 'block' : 'none';
  cropPanel.style.display = mode === 'crop' ? 'block' : 'none';
  previewContainer.style.display = (mode === 'crop' || picking) ? 'none' : 'block';
  cropWrap.style.display = (mode === 'crop' && !picking) ? 'block' : 'none';
  pickWrap.style.display = picking ? 'block' : 'none';
  stageTitle.textContent = picking ? 'Remove colours' : (mode === 'crop' ? 'Crop' : 'Preview');
  stageHint.textContent = picking ? 'Click a colour to make it transparent. Click as many as you like.' : (mode === 'crop' ? 'Drag the box to move, drag corners to resize. The darkened area is removed.' : 'Output preview');
  modeSeg.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.mode === mode));
  if (mode === 'crop' && !picking) requestAnimationFrame(() => renderCrop());
}

function initSizeControls() {
  resetRotation();
  modeSelect.value = 'none';
  cropRatio.value = 'free';
  presetOpts.style.display = 'none';
  resizeUnit.value = 'px';
  lastUnit = 'px';
  resizeLock.checked = true;
  setResizeInputs(nw, nh);
  ratio = 0;
  cropBox.classList.remove('locked');
  defaultCrop();
  sizeGroup.style.display = 'block';
  applyMode();
}

modeSelect.addEventListener('change', () => { applyMode(); processImage(); });
modeSeg.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-mode]');
  if (!b || b.dataset.mode === modeSelect.value) return;
  modeSelect.value = b.dataset.mode;
  modeSelect.dispatchEvent(new Event('change'));
});

resizeUnit.addEventListener('change', () => {
  const d = getResizeDims(lastUnit);
  lastUnit = resizeUnit.value;
  setResizeInputs(d.w, d.h);
  scheduleProcess(250);
});

function onResizeInput(changed) {
  const v = parseFloat(changed.value);
  if (v > 0 && resizeLock.checked) {
    if (resizeUnit.value === '%') {
      (changed === resizeW ? resizeH : resizeW).value = v;
    } else if (changed === resizeW) {
      resizeH.value = Math.max(1, Math.round(v * nh / nw));
    } else {
      resizeW.value = Math.max(1, Math.round(v * nw / nh));
    }
  }
  scheduleProcess(300);
}
resizeW.addEventListener('input', () => onResizeInput(resizeW));
resizeH.addEventListener('input', () => onResizeInput(resizeH));
resizeLock.addEventListener('change', () => { if (resizeLock.checked) onResizeInput(resizeW); });

cropRatio.addEventListener('change', () => { cropRatio.title = cropRatio.options[cropRatio.selectedIndex].text; applyRatio(); processImage(); });
presetExact.addEventListener('change', processImage);
document.getElementById('bwCheck').addEventListener('change', () => { cropImg.classList.toggle('bw', document.getElementById('bwCheck').checked); processImage(); });

function onCropInput(changed) {
  let w = crop.w, h = crop.h;
  const v = Math.round(parseFloat(changed.value));
  if (!(v > 0)) return;
  if (changed === cropW) {
    w = clamp(v, 1, nw);
    if (ratio) h = Math.round(w / ratio);
    if (h > nh) { h = nh; w = Math.round(h * ratio); }
  } else {
    h = clamp(v, 1, nh);
    if (ratio) w = Math.round(h * ratio);
    if (w > nw) { w = nw; h = Math.round(w / ratio); }
  }
  setCrop(crop.x, crop.y, w, h);
  renderCrop();
  if (changed === cropW) cropH.value = crop.h; else cropW.value = crop.w;
  scheduleProcess(300);
}
cropW.addEventListener('input', () => onCropInput(cropW));
cropH.addEventListener('input', () => onCropInput(cropH));

function dragResize(handle, o, dx, dy) {
  const hasN = handle.includes('n'), hasS = handle.includes('s');
  const hasW = handle.includes('w'), hasE = handle.includes('e');
  const minS = Math.min(Math.max(1, Math.ceil(24 / cropScale())), nw, nh);
  if (!ratio) {
    let l = o.x, r = o.x + o.w, t = o.y, b = o.y + o.h;
    if (hasW) l = clamp(o.x + dx, 0, r - minS);
    if (hasE) r = clamp(o.x + o.w + dx, l + minS, nw);
    if (hasN) t = clamp(o.y + dy, 0, b - minS);
    if (hasS) b = clamp(o.y + o.h + dy, t + minS, nh);
    setCrop(l, t, r - l, b - t);
    return;
  }
  const ax = hasE ? o.x : o.x + o.w, ay = hasS ? o.y : o.y + o.h;
  const px = (hasE ? o.x + o.w : o.x) + dx, py = (hasS ? o.y + o.h : o.y) + dy;
  let w = Math.max((px - ax) * (hasE ? 1 : -1), (py - ay) * (hasS ? 1 : -1) * ratio);
  const limW = Math.min(hasE ? nw - ax : ax, (hasS ? nh - ay : ay) * ratio);
  w = Math.min(limW, Math.max(w, minS * Math.max(1, ratio)));
  const h = w / ratio;
  setCrop(hasE ? ax : ax - w, hasS ? ay : ay - h, w, h);
}

cropBox.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  cropBox.setPointerCapture(e.pointerId);
  drag = { handle: e.target.dataset.h || 'move', sx: e.clientX, sy: e.clientY, o: { ...crop } };
});
cropBox.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const s = cropScale();
  const dx = (e.clientX - drag.sx) / s, dy = (e.clientY - drag.sy) / s;
  if (drag.handle === 'move') setCrop(drag.o.x + dx, drag.o.y + dy, drag.o.w, drag.o.h);
  else dragResize(drag.handle, drag.o, dx, dy);
  renderCrop();
  scheduleProcess(200);
});
const endDrag = () => { if (drag) { drag = null; scheduleProcess(0); } };
cropBox.addEventListener('pointerup', endDrag);
cropBox.addEventListener('pointercancel', endDrag);
window.addEventListener('resize', () => { if (modeSelect.value === 'crop') renderCrop(true); });
// ---------- Transparency ----------
const DEFAULT_TRANS_HINT = 'Pick a colour to make it see-through, and pick as many as you need. Press Done to keep the changes and carry on editing. Works best on a plain background such as white paper.';
const pickSrc = document.createElement('canvas');   // the picture as it is, used to read the colour you click
let pickSrcUrl = '';

function rgbToHex(c) { return '#' + [c[0], c[1], c[2]].map((v) => v.toString(16).padStart(2, '0')).join(''); }
function hexToRgb(h) { return [parseInt(h.substr(1, 2), 16), parseInt(h.substr(3, 2), 16), parseInt(h.substr(5, 2), 16)]; }

// undo / redo
const snap = () => JSON.stringify({ keys: keys, sel: keySel });
function record() { const s = snap(); if (s === hist[hpos]) return; hist.length = hpos + 1; hist.push(s); hpos = hist.length - 1; }
function clearEdit() { editCanvas = null; if (editUrl) { URL.revokeObjectURL(editUrl); editUrl = null; } }
function resetKeys() { clearEdit(); keys = []; keySel = -1; hist = [snap()]; hpos = 0; renderKeyUI(); }

function renderKeyUI() {
  updateSummaries();
  keyChips.textContent = '';
  keys.forEach((k, i) => {
    const chip = document.createElement('div');
    chip.className = 'key-chip' + (i === keySel ? ' sel' : '');
    chip.dataset.i = i;
    const sw = document.createElement('span'); sw.className = 'sw'; sw.style.background = rgbToHex(k.rgb);
    const t = document.createElement('span'); t.textContent = rgbToHex(k.rgb);
    const x = document.createElement('button'); x.type = 'button'; x.className = 'x'; x.dataset.del = i;
    x.textContent = '\u00d7'; x.setAttribute('aria-label', 'Remove this colour');
    chip.append(sw, t, x);
    keyChips.appendChild(chip);
  });
  const sel = keys[keySel];
  keyOpts.disabled = !sel;
  if (sel) {
    keyTol.value = Math.round(sel.tol / 0.5 * 100); keyTolValue.textContent = keyTol.value + '%';
    keySoft.checked = sel.soft; keyEdge.checked = sel.edgeOnly;
  }
  document.querySelectorAll('[data-key-act]').forEach((b) => {
    const a = b.dataset.keyAct;
    if (a === 'undo') b.disabled = hpos <= 0;
    else if (a === 'redo') b.disabled = hpos >= hist.length - 1;
    else if (a === 'clear') b.disabled = !keys.length;
    else if (a === 'restore') b.disabled = !editCanvas;
  });
}

// draw the picture with the chosen colours removed, in the picking view
function renderPick() {
  if (!picking) return;
  const iw = cropImg.naturalWidth, ih = cropImg.naturalHeight;
  if (!iw) return;
  const k = Math.min(1, 1200 / Math.max(iw, ih));
  const w = Math.max(1, Math.round(iw * k)), h = Math.max(1, Math.round(ih * k));
  if (pickSrcUrl !== cropImg.src || pickSrc.width !== w || pickSrc.height !== h) {
    pickSrc.width = w; pickSrc.height = h;
    pickSrc.getContext('2d', { willReadFrequently: true }).drawImage(cropImg, 0, 0, w, h);
    pickSrcUrl = cropImg.src;
  }
  pickCanvas.width = w; pickCanvas.height = h;
  const ctx = pickCanvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(pickSrc, 0, 0);
  if (keys.length) {
    const im = ctx.getImageData(0, 0, w, h);
    applyKeys(im.data, w, h, keys);
    ctx.putImageData(im, 0, 0);
  }
}

// The short line on each collapsed header says what is switched on inside it.
function updateSummaries() {
  const ts = document.getElementById('transSum'), fs = document.getElementById('fmtSum'), rs = document.getElementById('rotSum');
  if (rs) {
    const a = (typeof rotTotal === 'number') ? rotTotal : 0;
    rs.textContent = a === 0 ? 'Off' : (Math.abs(a) + '\u00b0 ' + (a > 0 ? 'right' : 'left') + (rotFill.checked ? '' : ' \u00b7 whole photo'));
  }
  if (ts) {
    const parts = [];
    const o = parseInt(opacitySlider.value);
    if (o < 100) parts.push('Opacity ' + o + '%');
    if (keys.length) parts.push(keys.length + (keys.length === 1 ? ' colour' : ' colours') + ' picked');
    if (editCanvas) parts.push('edits kept');
    if (bgFill.checked && !bgFill.disabled) parts.push('Fill on');
    ts.textContent = parts.length ? parts.join(' \u00b7 ') : 'Off';
  }
  if (fs && typeof targetExtension === 'string' && targetExtension) {
    fs.textContent = targetExtension.toUpperCase() + ' \u00b7 ' + (qualitySlider.disabled ? 'lossless' : qualitySlider.value + '%');
  }
}

function keysChanged() { renderKeyUI(); renderPick(); scheduleProcess(150); }

function setPicking(on) {
  picking = on;
  pickMsg.textContent = '';
  applyMode();
  if (on) { renderPick(); pickWrap.scrollIntoView({ block: 'nearest' }); }
}

// Done: bake the chosen colours, and the fill colour if the user turned it on, into the full-size
// picture and keep it as the new starting point. (JPEG/BMP force the fill on only when saving; that is not baked.)
async function commitKeys() {
  const fillOn = bgFill.checked && !bgFill.disabled;
  if (!keys.length && !fillOn) return;
  const src = baseSource();
  const bmp = src instanceof HTMLCanvasElement ? src : await createImageBitmap(src);
  const c = document.createElement('canvas');
  c.width = bmp.width; c.height = bmp.height;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0);
  if (bmp !== src) bmp.close();
  const im = ctx.getImageData(0, 0, c.width, c.height);
  if (keys.length) applyKeys(im.data, c.width, c.height, keys);
  let hasAlpha = false;
  if (fillOn) { for (let p = 3; p < im.data.length; p += 4) { if (im.data[p] < 255) { hasAlpha = true; break; } } }
  if (!keys.length && !hasAlpha) return;   // nothing to keep: no colours picked and nothing transparent to fill
  ctx.putImageData(im, 0, 0);
  if (fillOn) {
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = bgColor.value;
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.globalCompositeOperation = 'source-over';
  }
  const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
  if (!blob) throw new Error('Could not keep the changes');
  const oldUrl = editUrl;
  editCanvas = c; editUrl = URL.createObjectURL(blob);
  if (fillOn) { bgPref = false; bgFill.checked = false; }   // the colour is now part of the picture
  keys = []; keySel = -1; hist = [snap()]; hpos = 0;
  await showEdited(oldUrl);
}

// show the new starting picture again, keeping any rotation the user has set
async function showEdited(oldUrl) {
  rotToken++; clearTimeout(rotTimer);
  if (baseBitmap) { baseBitmap.close(); baseBitmap = null; }
  renderKeyUI();
  if (rotTotal !== 0) await applyRotation();
  else { workCanvas = null; await showWorkImage(baseUrl(), origW, origH); await processImage(); }
  if (oldUrl && oldUrl !== editUrl) URL.revokeObjectURL(oldUrl);
  if (picking) renderPick();
}

async function restoreOriginal() {
  if (!editCanvas) return;
  clearEdit();
  keys = []; keySel = -1; hist = [snap()]; hpos = 0;
  await showEdited(null);
}

async function doKeyAct(a) {
  if (a === 'pick') setPicking(true);
  else if (a === 'done') {
    setPicking(false); clearTimeout(compressionTimeout);
    try {
      const before = editUrl;
      await commitKeys();
      if (editUrl === before) processImage();   // nothing was kept
    }
    catch (err) { console.error(err); pickMsg.textContent = 'Could not keep the changes. The picture may be too large for this browser.'; processImage(); }
  }
  else if (a === 'restore') { await restoreOriginal(); }
  else if (a === 'undo' && hpos > 0) { const o = JSON.parse(hist[--hpos]); keys = o.keys; keySel = o.sel; keysChanged(); }
  else if (a === 'redo' && hpos < hist.length - 1) { const o = JSON.parse(hist[++hpos]); keys = o.keys; keySel = o.sel; keysChanged(); }
  else if (a === 'clear' && keys.length) { keys = []; keySel = -1; record(); keysChanged(); }
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-key-act]');
  if (b && !b.disabled) doKeyAct(b.dataset.keyAct);
});
document.addEventListener('keydown', (e) => {
  if (!picking || !(e.ctrlKey || e.metaKey)) return;
  const k = e.key.toLowerCase();
  if (k === 'z' && !e.shiftKey) { e.preventDefault(); doKeyAct('undo'); }
  else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); doKeyAct('redo'); }
});

pickCanvas.addEventListener('click', (e) => {
  const r = pickCanvas.getBoundingClientRect();
  const x = clamp(Math.floor((e.clientX - r.left) / r.width * pickCanvas.width), 0, pickCanvas.width - 1);
  const y = clamp(Math.floor((e.clientY - r.top) / r.height * pickCanvas.height), 0, pickCanvas.height - 1);
  const shown = pickCanvas.getContext('2d').getImageData(x, y, 1, 1).data;
  if (shown[3] < 10) { pickMsg.textContent = 'That spot is already transparent. Click a coloured part of the picture.'; return; }
  const c = pickSrc.getContext('2d').getImageData(x, y, 1, 1).data;
  keys.push({ rgb: [c[0], c[1], c[2]], tol: parseInt(keyTol.value) / 100 * 0.5, soft: keySoft.checked, edgeOnly: keyEdge.checked });
  keySel = keys.length - 1;
  pickMsg.textContent = '';
  record();
  keysChanged();
});

keyChips.addEventListener('click', (e) => {
  const del = e.target.closest('[data-del]');
  if (del) { keys.splice(+del.dataset.del, 1); keySel = keys.length - 1; record(); keysChanged(); return; }
  const chip = e.target.closest('.key-chip');
  if (chip) { keySel = +chip.dataset.i; renderKeyUI(); }
});
keyTol.addEventListener('input', () => {
  keyTolValue.textContent = keyTol.value + '%';
  const k = keys[keySel];
  if (!k) return;
  k.tol = parseInt(keyTol.value) / 100 * 0.5;
  renderPick(); scheduleProcess(120);
});
keyTol.addEventListener('change', () => { if (keys[keySel]) { record(); renderKeyUI(); } });
keySoft.addEventListener('change', () => { const k = keys[keySel]; if (k) { k.soft = keySoft.checked; record(); keysChanged(); } });
keyEdge.addEventListener('change', () => { const k = keys[keySel]; if (k) { k.edgeOnly = keyEdge.checked; record(); keysChanged(); } });

opacitySlider.addEventListener('input', () => {
  opacityValue.textContent = opacitySlider.value + '%';
  scheduleProcess(120);
});
// ---------- Rotate (any angle from -180 to +180) ----------
// The angle is split into whole quarter turns plus a remainder of at most 45 degrees.
// Quarter turns are exact (no blur). The photo is rotated into a working canvas;
// crop, resize and save all read from that canvas.
const rotReset = document.getElementById('rotReset');
const rotSlider = document.getElementById('rotSlider');
const rotNum = document.getElementById('rotNum');
const rotFill = document.getElementById('rotFill');
const rotMsg = document.getElementById('rotMsg');
let rotTotal = 0;                         // degrees, positive = clockwise (Right)
let baseBitmap = null, workCanvas = null, rotPreviewUrl = null;
let rotBusy = false, rotQueued = false, rotToken = 0, rotTimer = null;

function currentSource() { return workCanvas || editCanvas || currentFile; }
function baseSource() { return editCanvas || currentFile; }     // the picture before rotation
function baseUrl() { return editUrl || srcUrl; }

// any number -> an equivalent angle in (-180, 180], one decimal place
function normAngle(a) {
  a = ((a % 360) + 360) % 360;
  if (a > 180) a -= 360;
  return Math.round(a * 10) / 10;
}

function showAngle(skipNum) {
  rotSlider.value = Math.round(rotTotal);
  if (!skipNum) rotNum.value = rotTotal;
  updateSummaries();
}

function resetRotation() {
  rotToken++;
  clearTimeout(rotTimer);
  rotTotal = 0; workCanvas = null;
  if (baseBitmap) { baseBitmap.close(); baseBitmap = null; }
  rotMsg.textContent = '';
  showAngle(false);
}

function showWorkImage(url, w, h) {
  return new Promise((resolve) => {
    if (cropImg.getAttribute('src') === url) { nw = w; nh = h; resolve(); return; }
    cropImg.onload = () => { cropImg.onload = null; nw = w; nh = h; resolve(); };
    cropImg.onerror = () => { cropImg.onerror = null; resolve(); };
    cropImg.src = url;
  });
}

async function applyRotation() {
  if (!currentFile) return;
  if (rotBusy) { rotQueued = true; return; }
  rotBusy = true;
  const token = rotToken;
  const file = currentFile;
  const prevW = nw, prevH = nh;
  try {
    do {
      rotQueued = false;
      const total = rotTotal;
      if (total === 0) {
        workCanvas = null;
        await showWorkImage(baseUrl(), origW, origH);
        if (rotPreviewUrl) { URL.revokeObjectURL(rotPreviewUrl); rotPreviewUrl = null; }
      } else {
        if (!baseBitmap) {
          const bmp = await createImageBitmap(baseSource());
          if (token !== rotToken) { bmp.close(); return; }
          baseBitmap = bmp;
        }
        const bw = baseBitmap.width, bh = baseBitmap.height;
        const q = Math.round(total / 90);                 // whole quarter turns
        const resid = total - q * 90;                     // what is left, -45..+45 degrees
        const swap = Math.abs(q) % 2 === 1;
        const th = resid * Math.PI / 180;
        let cs = Math.cos(q * Math.PI / 2 + th), sn = Math.sin(q * Math.PI / 2 + th);
        if (resid === 0) { cs = Math.round(cs); sn = Math.round(sn); }
        const fit = rotFill.checked || resid === 0;       // true: keep the frame size, zoom in; false: grow the canvas
        let W, H, s = 1;
        if (fit) {
          W = swap ? bh : bw; H = swap ? bw : bh;
          if (resid !== 0) { const a = Math.abs(th); s = Math.cos(a) + Math.sin(a) * Math.max(W / H, H / W); }
        } else {
          W = Math.max(1, Math.round(Math.abs(bw * cs) + Math.abs(bh * sn)));
          H = Math.max(1, Math.round(Math.abs(bw * sn) + Math.abs(bh * cs)));
        }
        const c = document.createElement('canvas');
        c.width = W; c.height = H;
        const ctx = c.getContext('2d');
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.setTransform(s * cs, s * sn, -s * sn, s * cs, W / 2, H / 2);
        ctx.drawImage(baseBitmap, -bw / 2, -bh / 2);

        const k = Math.min(1, 1600 / Math.max(W, H));
        let pc = c;
        if (k < 1) {
          pc = document.createElement('canvas');
          pc.width = Math.max(1, Math.round(W * k)); pc.height = Math.max(1, Math.round(H * k));
          const pctx = pc.getContext('2d');
          pctx.imageSmoothingQuality = 'high';
          pctx.drawImage(c, 0, 0, pc.width, pc.height);
        }
        const blob = await new Promise((r) => pc.toBlob(r, fit && !editCanvas ? 'image/jpeg' : 'image/png', 0.9));
        if (token !== rotToken) return;
        if (!blob) throw new Error('Could not build the rotated image');
        workCanvas = c;
        const url = URL.createObjectURL(blob);
        await showWorkImage(url, W, H);
        if (rotPreviewUrl) URL.revokeObjectURL(rotPreviewUrl);
        rotPreviewUrl = url;
      }
      if (token !== rotToken) return;
    } while (rotQueued);

    rotMsg.textContent = '';
    if (nw !== prevW || nh !== prevH) {   // the shape changed, so start the crop box fresh
      setResizeInputs(nw, nh);
      defaultCrop();
      applyRatio();
    }
    processImage();
  } catch (err) {
    console.error(err);
    resetRotation();
    rotMsg.textContent = 'This photo is too large to rotate in your browser. Try a smaller photo.';
    document.getElementById('rotPanel').open = true;   // the message must not stay hidden
    await showWorkImage(baseUrl(), origW, origH);
    setResizeInputs(nw, nh);
    defaultCrop();
    applyRatio();
    processImage();
  } finally {
    rotBusy = false;
    if (rotQueued) { rotQueued = false; applyRotation(); }   // a request that arrived while an older one was cancelled
  }
}

function rotateTo(a) { rotTotal = normAngle(a); showAngle(false); applyRotation(); }

rotReset.addEventListener('click', () => { resetRotation(); applyRotation(); });
rotFill.addEventListener('change', () => { if (rotTotal !== 0) applyRotation(); });
rotSlider.addEventListener('input', () => {
  rotTotal = parseFloat(rotSlider.value) || 0;
  rotNum.value = rotTotal;
  clearTimeout(rotTimer);
  rotTimer = setTimeout(applyRotation, 120);
});
rotNum.addEventListener('input', () => {
  const v = parseFloat(rotNum.value);
  if (!isFinite(v)) return;
  rotTotal = normAngle(v);
  showAngle(true);                                  // leave the typed text alone while typing
  clearTimeout(rotTimer);
  rotTimer = setTimeout(applyRotation, 200);
});
rotNum.addEventListener('change', () => { rotNum.value = rotTotal; });   // tidy up, e.g. 270 becomes -90
	// Smart Split-Engine Listener for Mobile and Desktop
	function isMobileDevice() {
	  return ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
	}

	if (isMobileDevice()) {
	  // MOBILE BEHAVIOR: Updates number instantly, but ONLY runs compression when finger lifts up
	  qualitySlider.addEventListener('input', (e) => {
		qualityValue.textContent = e.target.value + '%';
	  });
	  
	  qualitySlider.addEventListener('change', () => {
		processImage(); // Fires exactly once when thumb leaves the screen
	  });
	} else {
	  // DESKTOP BEHAVIOR: Continuous processing for smooth real-time tracking with a mouse
	  qualitySlider.addEventListener('input', (e) => {
		qualityValue.textContent = e.target.value + '%';
		processImage(); 
	  });
	}
	

// ---------- GPS / EXIF checker (uses exif.js, native code only) ----------
const exifBadge = document.getElementById('exifBadge');
const exifMsg = document.getElementById('exifMsg');
const exifList = document.getElementById('exifList');
const exifStripBtn = document.getElementById('exifStripBtn');
const exifPanel = document.getElementById('exifPanel');
let exifToken = 0;
let exifBuffer = null;

function setExif(kind, badge, msg) {
  exifBadge.className = 'privacy-badge ' + kind;
  exifBadge.textContent = badge;
  exifMsg.textContent = msg;
}

function addExifRow(label, value) {
  const dt = document.createElement('dt');
  dt.textContent = label;
  const dd = document.createElement('dd');
  dd.textContent = value;
  exifList.appendChild(dt);
  exifList.appendChild(dd);
}

async function runExifCheck(file) {
  const token = ++exifToken;
  exifBuffer = null;
  exifList.textContent = '';
  exifStripBtn.hidden = true;
  exifPanel.open = false;
  setExif('neutral', 'Checking...', '');

  let buf;
  try {
    buf = await file.arrayBuffer();
  } catch (err) {
    if (token === exifToken) setExif('neutral', 'Not checked', 'This file could not be read.');
    return;
  }
  if (token !== exifToken) return;

  const r = ExifTool.inspect(buf);
  const i = r.info;
  const cameraRows = () => {
    const cam = [i.make, i.model].filter(Boolean).join(' ');
    if (cam) addExifRow('Camera', cam);
    if (i.dateTaken || i.dateTime) addExifRow('Taken', i.dateTaken || i.dateTime);
    if (i.lens) addExifRow('Lens', i.lens);
    if (i.serial) addExifRow('Serial no.', i.serial);
    if (i.owner) addExifRow('Owner', i.owner);
    if (i.software) addExifRow('Software', i.software);
  };

  if (r.format === 'other') {
    setExif('neutral', 'Not checked', 'Only JPEG, PNG and WebP files are checked for location data.');
    return;
  }

  if (r.gps.found) {
    setExif('warn', 'Location found', 'This photo records where it was taken. Anyone you send this original file to can see it.');
    exifPanel.open = true;   // a privacy warning should never stay hidden
    addExifRow('Latitude', fmtCoord(r.gps.lat, 'N', 'S'));
    addExifRow('Longitude', fmtCoord(r.gps.lon, 'E', 'W'));
    if (r.gps.alt != null) addExifRow('Altitude', Math.round(r.gps.alt) + ' m');
    addExifRow('Stored in', r.gps.source);
    cameraRows();
  } else if (r.hasExif || r.hasXmp) {
    const extra = exifList.children.length;
    cameraRows();
    setExif('ok', 'No location',
      (r.gps.hasFields ? 'GPS fields exist but hold no coordinates.' : 'This photo has no GPS location.') +
      (exifList.children.length > extra ? ' It does carry camera details, listed below.' : ''));
  } else {
    setExif('ok', 'No metadata', 'This file has no EXIF or GPS data.');
  }

  if (r.gps.hasFields) {
    exifBuffer = buf;
    exifStripBtn.hidden = false;
  }
}

// Look inside the exact file that Save will write and report whether any location or camera data is left.
let verifyToken = 0;
async function verifyOutput(blob) {
  const privCheck = document.getElementById('privCheck');
  const badge = document.getElementById('privBadge');
  const msg = document.getElementById('privMsg');
  const token = ++verifyToken;
  privCheck.hidden = false;
  badge.className = 'privacy-badge neutral'; badge.textContent = 'Checking...'; msg.textContent = '';
  let r;
  try {
    r = ExifTool.inspect(await blob.arrayBuffer());
  } catch (err) {
    if (token === verifyToken) { badge.textContent = 'Not checked'; msg.textContent = 'The result could not be re-checked.'; }
    return;
  }
  if (token !== verifyToken) return;   // a newer result has replaced this one
  if (r.format === 'other') {
    badge.className = 'privacy-badge ok'; badge.textContent = 'Rechecked';
    msg.textContent = blob.type === 'image/bmp' ? 'BMP files cannot hold GPS or camera data.' : 'No GPS or camera data found in the file to be saved.';
  } else if (r.gps.found || r.gps.hasFields || r.hasExif || r.hasXmp) {
    badge.className = 'privacy-badge warn'; badge.textContent = 'Data found';
    msg.textContent = 'This result still carries ' + (r.gps.found || r.gps.hasFields ? 'location' : 'camera') + ' data. Do not share it.';
  } else {
    badge.className = 'privacy-badge ok'; badge.textContent = 'Rechecked';
    msg.textContent = 'No GPS or EXIF data in the file to be saved.';
  }
}

function fmtCoord(v, pos, neg) {
  return Math.abs(v).toFixed(6) + '\u00B0 ' + (v >= 0 ? pos : neg);
}

exifStripBtn.addEventListener('click', () => {
  if (!exifBuffer || !currentFile) return;
  const out = ExifTool.stripGps(exifBuffer);
  const dot = currentFile.name.lastIndexOf('.');
  const base = dot !== -1 ? currentFile.name.substring(0, dot) : 'image';
  const ext = dot !== -1 ? currentFile.name.substring(dot) : '';
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([out.data], { type: currentFile.type || 'application/octet-stream' }));
  link.download = base + '-no-gps' + ext;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
});

