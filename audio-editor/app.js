const fileInput = document.getElementById("fileInput");
const uploadLabel = document.getElementById("uploadLabel");
const audioPlayer = document.getElementById("audioPlayer");
const statusBar = document.getElementById("statusBar");
const modeHint = document.getElementById("modeHint");
const addRangeBtn = document.getElementById("addRangeBtn");
const rangeList = document.getElementById("rangeList");
const compileBtn = document.getElementById("compileBtn");

let audioContext = null;
let decodedAudioBuffer = null;
let trackDuration = 0;

const MODE_HINTS = {
  keep: "Only the ranges below are kept and joined together.",
  discard: "The ranges below are removed; everything else is kept.",
};

function isDiscardMode() {
  return document.querySelector('input[name="mode"]:checked').value === "discard";
}

document.querySelectorAll('input[name="mode"]').forEach((radio) =>
  radio.addEventListener("change", () => {
    modeHint.textContent = MODE_HINTS[radio.value];
  }),
);

fileInput.addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file) return;

  uploadLabel.textContent = file.name;
  statusBar.textContent = "Decoding: connecting track to web audio...";
  rangeList.innerHTML = "";

  // Link the selected file blob directly to the visual media player element
  const objectURL = URL.createObjectURL(file);
  audioPlayer.src = objectURL;

  try {
    audioContext = new (window.AudioContext || window.webkitAudioContext)();
    const arrayBuffer = await file.arrayBuffer();
    decodedAudioBuffer = await audioContext.decodeAudioData(arrayBuffer);
    trackDuration = decodedAudioBuffer.duration;

    statusBar.textContent = `Track loaded: total duration is ${trackDuration.toFixed(2)} seconds.`;

    addRangeBtn.disabled = false;
    compileBtn.disabled = false;

    // Load an initial timestamp entry row right away
    addTimelineRow(0, Math.min(30, trackDuration));
  } catch (err) {
    statusBar.textContent = "Error: incompatible file structure. Please try a standard track.";
    console.error(err);
  }
});

function timeCell(kind, label, value) {
  return `
    <div class="time-cell">
      <span class="cell-label">${label}</span>
      <input type="number" class="time-input ${kind}-time" value="${value.toFixed(1)}" step="0.1" min="0" max="${trackDuration}" aria-label="${label} time in seconds">
      <button type="button" class="btn-small" data-capture="${kind}">Use current</button>
    </div>`;
}

function addTimelineRow(startVal = 0, endVal = 10) {
  const row = document.createElement("div");
  row.className = "range-row";
  row.innerHTML = `
    ${timeCell("start", "Start", startVal)}
    ${timeCell("end", "End", endVal)}
    <button type="button" class="btn-small btn-del" data-remove>Remove</button>`;
  rangeList.appendChild(row);
}

// Row buttons: grab the exact player timestamp (1 decimal place) or remove the row
rangeList.addEventListener("click", (e) => {
  const capture = e.target.closest("[data-capture]");
  if (capture) {
    if (!audioPlayer.src) return;
    capture.closest(".time-cell").querySelector(".time-input").value = audioPlayer.currentTime.toFixed(1);
    return;
  }
  if (e.target.closest("[data-remove]")) e.target.closest(".range-row").remove();
});

addRangeBtn.addEventListener("click", () => {
  addTimelineRow(audioPlayer.currentTime, Math.min(audioPlayer.currentTime + 10, trackDuration));
});

compileBtn.addEventListener("click", () => {
  if (!decodedAudioBuffer) return;

  statusBar.textContent = "Calculating timelines and compiling audio frames...";

  const sampleRate = decodedAudioBuffer.sampleRate;
  const channels = decodedAudioBuffer.numberOfChannels;
  const totalFrames = decodedAudioBuffer.length;

  const inputRanges = [];
  rangeList.querySelectorAll(".range-row").forEach((row) => {
    const start = Math.max(0, Math.min(trackDuration, parseFloat(row.querySelector(".start-time").value) || 0));
    const end = Math.max(0, Math.min(trackDuration, parseFloat(row.querySelector(".end-time").value) || 0));
    if (start < end) {
      inputRanges.push({ start, end });
    }
  });

  inputRanges.sort((a, b) => a.start - b.start);

  let finalKeepRanges = [];

  if (!isDiscardMode()) {
    finalKeepRanges = inputRanges;
  } else {
    let currentPos = 0;
    inputRanges.forEach((range) => {
      if (range.start > currentPos) {
        finalKeepRanges.push({ start: currentPos, end: range.start });
      }
      currentPos = Math.max(currentPos, range.end);
    });
    if (currentPos < trackDuration) {
      finalKeepRanges.push({ start: currentPos, end: trackDuration });
    }
  }

  let targetTotalFrames = 0;
  const frameSegments = finalKeepRanges
    .map((range) => {
      const startFrame = Math.floor(range.start * sampleRate);
      const endFrame = Math.min(totalFrames, Math.floor(range.end * sampleRate));
      const length = endFrame - startFrame;
      if (length > 0) targetTotalFrames += length;
      return { startFrame, endFrame, length };
    })
    .filter((seg) => seg.length > 0);

  if (targetTotalFrames === 0) {
    alert("Processing failed: The calculated timeline results in an empty track.");
    statusBar.textContent = "Error: output track length is zero.";
    return;
  }

  const outputBuffer = audioContext.createBuffer(channels, targetTotalFrames, sampleRate);

  for (let ch = 0; ch < channels; ch++) {
    const sourceData = decodedAudioBuffer.getChannelData(ch);
    let writeOffset = 0;

    frameSegments.forEach((seg) => {
      const sampleSegment = sourceData.subarray(seg.startFrame, seg.endFrame);
      outputBuffer.copyToChannel(sampleSegment, ch, writeOffset);
      writeOffset += seg.length;
    });
  }

  statusBar.textContent = "Encoding: generating high-fidelity download file...";
  const wavBlob = bufferToWavBlob(outputBuffer);

  const url = URL.createObjectURL(wavBlob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `spliced_audio_${Date.now()}.wav`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);

  statusBar.textContent = "Success: clean audio file compiled and downloaded.";
});

function bufferToWavBlob(buffer) {
  const numOfChan = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const format = 1;
  const bitDepth = 16;

  const result =
    numOfChan === 2 ? interleave(buffer.getChannelData(0), buffer.getChannelData(1)) : buffer.getChannelData(0);

  const bufferLen = result.length * 2;
  const wavBuffer = new ArrayBuffer(44 + bufferLen);
  const view = new DataView(wavBuffer);

  writeString(view, 0, "RIFF");
  view.setUint32(4, 36 + bufferLen, true);
  writeString(view, 8, "WAVE");
  writeString(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, format, true);
  view.setUint16(22, numOfChan, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numOfChan * (bitDepth / 8), true);
  view.setUint16(32, numOfChan * (bitDepth / 8), true);
  view.setUint16(34, bitDepth, true);
  writeString(view, 36, "data");
  view.setUint32(40, bufferLen, true);

  floatTo16BitPCM(view, 44, result);
  return new Blob([view], { type: "audio/wav" });
}

function interleave(inputL, inputR) {
  const length = inputL.length + inputR.length;
  const result = new Float32Array(length);
  let index = 0;
  let inputIndex = 0;
  while (index < length) {
    result[index++] = inputL[inputIndex];
    result[index++] = inputR[inputIndex];
    inputIndex++;
  }
  return result;
}

function floatTo16BitPCM(output, offset, input) {
  for (let i = 0; i < input.length; i++, offset += 2) {
    const s = Math.max(-1, Math.min(1, input[i]));
    output.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
}

function writeString(view, offset, string) {
  for (let i = 0; i < string.length; i++) {
    view.setUint8(offset + i, string.charCodeAt(i));
  }
}
