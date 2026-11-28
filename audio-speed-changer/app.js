const fileInput = document.getElementById("audioFile");
const speedSlider = document.getElementById("speedSlider");
const speedValue = document.getElementById("speedValue");
const processBtn = document.getElementById("processBtn");
const downloadBtn = document.getElementById("downloadBtn");
const statusText = document.getElementById("status");
const previewPlayer = document.getElementById("previewPlayer");

const durationsBox = document.getElementById("durations");
const origDuration = document.getElementById("origDuration");
const newDuration = document.getElementById("newDuration");

let originalFileName = "audio";
let originalSeconds = 0;
const formatSelect = document.getElementById("formatSelect");
const formatHint = document.getElementById("formatHint");

const WEBM_TYPE = ["audio/webm;codecs=opus", "audio/webm"].find(
  (t) => window.MediaRecorder && MediaRecorder.isTypeSupported(t),
);

if (!WEBM_TYPE) {
  formatSelect.querySelector("option[value=webm]").disabled = true;
  formatHint.textContent = "WebM is not supported in this browser, so WAV is used.";
  formatHint.hidden = false;
}

function updateFormatUi() {
  const webm = formatSelect.value === "webm";
  downloadBtn.textContent = `Download ${webm ? "WebM" : "WAV"}`;
  if (!WEBM_TYPE) return;
  formatHint.textContent = webm
    ? "WebM is encoded in real time when you download, so it takes as long as the new duration."
    : "";
  formatHint.hidden = !webm;
}

formatSelect.addEventListener("change", updateFormatUi);
updateFormatUi();

function formatDuration(totalSeconds) {
  const s = Math.round(totalSeconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

const MIN_SPEED = parseFloat(speedSlider.min);
const MAX_SPEED = parseFloat(speedSlider.max);
let speed = parseFloat(speedSlider.value);

function updateDurations() {
  origDuration.textContent = formatDuration(originalSeconds);
  newDuration.value = formatDuration(originalSeconds / speed);
}

// The processed result (rendered buffer + WAV preview) that belongs to one speed
let result = null;

function resetResult() {
  if (!result) return;
  URL.revokeObjectURL(result.url);
  result = null;
  previewPlayer.pause();
  previewPlayer.removeAttribute("src");
  previewPlayer.style.display = "none";
  downloadBtn.hidden = true;
}

function setSpeed(value) {
  speed = Math.min(MAX_SPEED, Math.max(MIN_SPEED, value));
  if (result && result.speed !== speed) {
    resetResult();
    statusText.textContent = "Speed changed. Process again to listen.";
  }
  speedSlider.value = speed;
  speedValue.textContent = speed.toFixed(2);
}

// Accepts "m:ss" or plain seconds. Returns seconds, or NaN if not valid.
function parseDuration(text) {
  const t = text.trim();
  const m = t.match(/^(\d+):([0-5]?\d)$/);
  if (m) return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
  return /^\d+$/.test(t) ? parseInt(t, 10) : NaN;
}

speedSlider.addEventListener("input", () => {
  setSpeed(parseFloat(speedSlider.value));
  if (originalSeconds) updateDurations();
});

newDuration.addEventListener("input", () => {
  const seconds = parseDuration(newDuration.value);
  if (originalSeconds && seconds > 0) setSpeed(originalSeconds / seconds);
});

// On leaving the field (or Enter), show the duration that the speed really gives (limited to 0.5x-2x).
newDuration.addEventListener("change", () => originalSeconds && updateDurations());
newDuration.addEventListener("keydown", (e) => {
  if (e.key === "Enter") newDuration.blur();
});

fileInput.addEventListener("change", () => {
  resetResult();
  durationsBox.hidden = true;
  originalSeconds = 0;
  if (fileInput.files.length > 0) {
    processBtn.disabled = false;
    originalFileName = fileInput.files[0].name.replace(/\.[^/.]+$/, "");
    statusText.textContent = "Ready to process.";

    const url = URL.createObjectURL(fileInput.files[0]);
    const probe = new Audio();
    probe.preload = "metadata";
    probe.addEventListener("loadedmetadata", () => {
      URL.revokeObjectURL(url);
      if (isFinite(probe.duration) && probe.duration > 0) {
        originalSeconds = probe.duration;
        updateDurations();
        durationsBox.hidden = false;
      }
    });
    probe.addEventListener("error", () => URL.revokeObjectURL(url));
    probe.src = url;
  }
});

const dropZone = document.getElementById("dropZone");
const AUDIO_EXT = /\.(mp3|wav|m4a|aac|ogg|oga|opus|flac|weba|webm|mp4)$/i;

["dragenter", "dragover"].forEach((type) =>
  dropZone.addEventListener(type, (e) => {
    e.preventDefault();
    dropZone.classList.add("over");
  }),
);

["dragleave", "drop"].forEach((type) =>
  dropZone.addEventListener(type, (e) => {
    e.preventDefault();
    dropZone.classList.remove("over");
  }),
);

dropZone.addEventListener("drop", (e) => {
  const file = e.dataTransfer.files[0];
  if (!file) return;
  if (!file.type.startsWith("audio/") && !AUDIO_EXT.test(file.name)) {
    statusText.textContent = "That doesn't look like an audio file.";
    return;
  }
  const dt = new DataTransfer();
  dt.items.add(file);
  fileInput.files = dt.files;
  fileInput.dispatchEvent(new Event("change"));
});

processBtn.addEventListener("click", async () => {
  const file = fileInput.files[0];
  if (!file) return;

  resetResult();
  processBtn.disabled = true;
  statusText.textContent = "Decoding and rendering audio...";

  try {
    // 1. Read and decode the uploaded audio file
    const arrayBuffer = await file.arrayBuffer();
    const tempCtx = new (window.AudioContext || window.webkitAudioContext)();
    const audioBuffer = await tempCtx.decodeAudioData(arrayBuffer);
    tempCtx.close();

    // 2. Calculate the new shortened length based on playback speed
    const useSpeed = speed;
    const newLength = Math.ceil(audioBuffer.length / useSpeed);

    // 3. Create an OfflineAudioContext to render faster than real-time
    const offlineCtx = new OfflineAudioContext(audioBuffer.numberOfChannels, newLength, audioBuffer.sampleRate);

    // 4. Set up buffer source with new playbackRate
    const source = offlineCtx.createBufferSource();
    source.buffer = audioBuffer;
    source.playbackRate.value = useSpeed;
    source.connect(offlineCtx.destination);
    source.start(0);

    // 5. Render the new audio buffer
    const renderedBuffer = await offlineCtx.startRendering();

    // 6. Keep a WAV copy for listening (instant); the chosen format is made when downloading
    const wavBlob = audioBufferToWav(renderedBuffer);
    const url = URL.createObjectURL(wavBlob);
    result = { buffer: renderedBuffer, wavBlob, url, speed: useSpeed };

    // 7. Show preview player and the download button
    previewPlayer.src = url;
    previewPlayer.style.display = "block";
    downloadBtn.hidden = false;

    statusText.textContent = `Ready. New duration: ${formatDuration(renderedBuffer.duration)}. Listen, then download.`;
  } catch (err) {
    console.error(err);
    statusText.textContent = "Error processing audio: " + err.message;
  } finally {
    processBtn.disabled = false;
  }
});

downloadBtn.addEventListener("click", async () => {
  if (!result) return;

  const ext = formatSelect.value === "webm" && WEBM_TYPE ? "webm" : "wav";
  let blob = result.wavBlob;
  downloadBtn.disabled = true;

  try {
    if (ext === "webm") {
      statusText.textContent = "Encoding WebM in real time...";
      blob = await audioBufferToWebm(result.buffer);
    }

    const href = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = href;
    a.download = `${originalFileName}_${result.speed.toFixed(2)}x.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(href), 10000);

    statusText.textContent = "Downloaded.";
  } catch (err) {
    console.error(err);
    statusText.textContent = "Error creating file: " + err.message;
  } finally {
    downloadBtn.disabled = false;
  }
});

// Helper function: Records an AudioBuffer to WebM/Opus with MediaRecorder (plays in real time)
async function audioBufferToWebm(buffer) {
  const ctx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: buffer.sampleRate });
  try {
    await ctx.resume();
    const dest = ctx.createMediaStreamDestination();
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(dest);

    const recorder = new MediaRecorder(dest.stream, { mimeType: WEBM_TYPE });
    const chunks = [];
    recorder.addEventListener("dataavailable", (e) => e.data.size && chunks.push(e.data));
    const done = new Promise((resolve, reject) => {
      recorder.addEventListener("stop", () => resolve(new Blob(chunks, { type: "audio/webm" })));
      recorder.addEventListener("error", (e) => reject(e.error || new Error("WebM recording failed")));
    });

    source.addEventListener("ended", () => recorder.stop());
    recorder.start();
    source.start();
    return await done;
  } finally {
    ctx.close();
  }
}

// Helper function: Encodes an AudioBuffer into a standard 16-bit PCM WAV file
function audioBufferToWav(buffer) {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const format = 1; // PCM
  const bitDepth = 16;

  const result = interleaveChannels(buffer);
  const dataLength = result.length * (bitDepth / 8);
  const headerLength = 44;
  const totalLength = headerLength + dataLength;

  const arrayBuffer = new ArrayBuffer(totalLength);
  const view = new DataView(arrayBuffer);

  // RIFF chunk descriptor
  writeString(view, 0, "RIFF");
  view.setUint32(4, 36 + dataLength, true);
  writeString(view, 8, "WAVE");

  // fmt sub-chunk
  writeString(view, 12, "fmt ");
  view.setUint32(16, 16, true); // Subchunk1Size (16 for PCM)
  view.setUint16(20, format, true); // AudioFormat
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * (bitDepth / 8), true); // ByteRate
  view.setUint16(32, numChannels * (bitDepth / 8), true); // BlockAlign
  view.setUint16(34, bitDepth, true);

  // data sub-chunk
  writeString(view, 36, "data");
  view.setUint32(40, dataLength, true);

  // Write PCM samples
  let offset = 44;
  for (let i = 0; i < result.length; i++, offset += 2) {
    const sample = Math.max(-1, Math.min(1, result[i]));
    view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
  }

  return new Blob([arrayBuffer], { type: "audio/wav" });
}

function interleaveChannels(buffer) {
  const numChannels = buffer.numberOfChannels;
  const length = buffer.length * numChannels;
  const result = new Float32Array(length);

  let index = 0;
  for (let i = 0; i < buffer.length; i++) {
    for (let channel = 0; channel < numChannels; channel++) {
      result[index++] = buffer.getChannelData(channel)[i];
    }
  }
  return result;
}

function writeString(view, offset, string) {
  for (let i = 0; i < string.length; i++) {
    view.setUint8(offset + i, string.charCodeAt(i));
  }
}
