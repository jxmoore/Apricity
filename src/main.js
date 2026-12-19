import { FaceTracker } from './tracking/faceTracker.js';
import { BLENDSHAPE_NAMES } from './tracking/blendshapes.js';
import { demoFrame } from './tracking/demoSource.js';
import { PoseSolver } from './avatar/poseSolver.js';
import { PlaceholderDog } from './avatar/placeholderDog.js';
import { Stage } from './render/stage.js';
import { Recorder } from './recording/recorder.js';
import { Take } from './recording/take.js';
import { RESOLUTIONS, canExportToFolder, exportPngSequence } from './export/pngSequence.js';
import { openCamera, listDevices } from './capture/camera.js';

const $ = (id) => document.getElementById(id);

const els = {
  viewport: $('viewport'),
  canvas: $('avatar-canvas'),
  status: $('status'),
  recBadge: $('rec-badge'),
  recTime: $('rec-time'),
  video: $('webcam'),
  overlay: $('webcam-overlay'),
  btnCamera: $('btn-camera'),
  btnDemo: $('btn-demo'),
  btnCalibrate: $('btn-calibrate'),
  btnRecord: $('btn-record'),
  btnLoad: $('btn-load'),
  fileLoad: $('file-load'),
  takes: $('takes'),
  mirror: $('opt-mirror'),
  smoothing: $('opt-smoothing'),
  gain: $('opt-gain'),
  background: $('opt-background'),
  resolution: $('opt-resolution'),
  fps: $('opt-fps'),
  camera: $('opt-camera'),
  mic: $('opt-mic'),
  exportHint: $('export-hint'),
  meters: $('meters'),
};

const stage = new Stage(els.canvas);
const avatar = new PlaceholderDog();
stage.setAvatar(avatar);
avatar.setPose(new PoseSolver().solve(demoFrame(0), 0)); // resting pose before tracking starts

const solver = new PoseSolver();
const tracker = new FaceTracker();
const recorder = new Recorder();

/** @type {Take[]} */
const takes = [];

const state = {
  /** 'live' | 'playback' | 'export' */
  mode: 'live',
  stream: null,
  demo: false,
  lastVideoTime: -1,
  /** Most recent raw tracked frame (live). */
  lastFrame: null,
  playback: null, // { take, audio, start }
  exporting: null, // { take, controller }
};

function setStatus(text, { error = false } = {}) {
  els.status.textContent = text;
  els.status.classList.toggle('error', error);
}
const hasSource = () => !!state.stream || state.demo;

function updateButtons() {
  const busy = state.mode === 'export';
  els.btnCamera.disabled = busy;
  els.btnDemo.disabled = busy;
  els.btnCalibrate.disabled = !state.stream || busy;
  els.btnRecord.disabled = !hasSource() || state.mode !== 'live';
  els.btnRecord.textContent = recorder.recording ? 'Stop' : 'Record';
  els.btnLoad.disabled = busy || recorder.recording;
  renderTakes();
}

// ---------- Options ----------
function solverSettings() {
  return {
    mirror: els.mirror.checked,
    smoothing: Number(els.smoothing.value),
    gain: Number(els.gain.value),
  };
}
function syncOptions() {
  const s = solverSettings();
  solver.mirror = s.mirror;
  solver.gain = s.gain;
  solver.setSmoothing(s.smoothing);
  stage.setBackground(els.background.value);
  els.video.parentElement.classList.toggle('mirrored', s.mirror);
}
for (const el of [els.mirror, els.smoothing, els.gain, els.background]) el.addEventListener('input', syncOptions);
syncOptions();

if (!canExportToFolder()) {
  els.exportHint.textContent = 'Exporting needs Chrome or Edge (it writes frames straight into a folder).';
  els.exportHint.classList.add('warn');
}

// ---------- Sources: camera and demo ----------
const PREFS_KEY = 'apricity.devices';
const prefs = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');

async function refreshDeviceLists() {
  try {
    const { cameras, microphones } = await listDevices();
    const fill = (select, devices, extra, selected) => {
      select.replaceChildren(
        new Option('Default', ''),
        ...extra,
        ...devices.map((d, i) => new Option(d.label || `Device ${i + 1}`, d.deviceId)),
      );
      select.value = [...select.options].some((o) => o.value === selected) ? selected : '';
    };
    fill(els.camera, cameras, [], prefs.camera ?? '');
    fill(els.mic, microphones, [new Option('None', 'none')], prefs.mic ?? '');
  } catch (err) {
    console.warn('Could not list devices', err);
  }
}
refreshDeviceLists();
navigator.mediaDevices?.addEventListener?.('devicechange', refreshDeviceLists);

function saveDevicePrefs() {
  prefs.camera = els.camera.value;
  prefs.mic = els.mic.value;
  localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
}
for (const el of [els.camera, els.mic]) {
  el.addEventListener('change', async () => {
    saveDevicePrefs();
    if (state.stream && !recorder.recording) {
      stopCamera();
      await startCamera();
    }
  });
}

async function startCamera() {
  els.btnCamera.disabled = true;
  // Step 1: face tracker (wasm + model download).
  try {
    setStatus('Loading face tracker…');
    if (!tracker.landmarker) await tracker.init();
  } catch (err) {
    console.error(err);
    setStatus(
      `Could not load the face tracker: ${err.message ?? err}. ` +
        'It downloads a model from storage.googleapis.com on first use; check your connection or firewall.',
      { error: true },
    );
    updateButtons();
    return;
  }

  // Step 2: camera, then microphone separately.
  try {
    setStatus('Waiting for camera permission…');
    const { stream, audioError } = await openCamera({
      videoDeviceId: els.camera.value || undefined,
      audioDeviceId: els.mic.value && els.mic.value !== 'none' ? els.mic.value : undefined,
      withAudio: els.mic.value !== 'none',
    });
    setDemo(false);
    state.stream = stream;
    els.video.srcObject = stream;
    await els.video.play();
    els.btnCamera.textContent = 'Stop camera';
    await refreshDeviceLists(); // labels become available after permission
    if (audioError) {
      console.warn(audioError.cause ?? audioError);
      setStatus(`Camera is on, but no audio will be recorded. ${audioError.message}`, { error: true });
    } else {
      setStatus('Look straight ahead and press Calibrate.');
      setTimeout(() => els.status.textContent.startsWith('Look straight') && setStatus(''), 5000);
    }
  } catch (err) {
    console.error(err.cause ?? err);
    stopCamera();
    setStatus(err.message ?? String(err), { error: true });
  } finally {
    updateButtons();
  }
}

function stopCamera() {
  if (recorder.recording) stopRecording();
  state.stream?.getTracks().forEach((t) => t.stop());
  state.stream = null;
  els.video.srcObject = null;
  state.lastFrame = null;
  els.btnCamera.textContent = 'Start camera';
  updateButtons();
}

function setDemo(on) {
  if (!on && recorder.recording && !state.stream) stopRecording();
  state.demo = on;
  els.btnDemo.textContent = on ? 'Stop demo' : 'Demo';
  if (on && state.stream) stopCamera();
  if (!on && !state.stream) state.lastFrame = null;
  setStatus(on ? 'Demo mode: synthetic face motion, no camera.' : '');
  updateButtons();
}

els.btnCamera.addEventListener('click', () => (state.stream ? stopCamera() : startCamera()));
els.btnDemo.addEventListener('click', () => setDemo(!state.demo));
els.btnCalibrate.addEventListener('click', () => {
  solver.calibrate(state.lastFrame);
  solver.reset();
  setStatus('Neutral pose set.');
  setTimeout(() => els.status.textContent === 'Neutral pose set.' && setStatus(''), 1500);
});

// ---------- Recording ----------
async function startRecording() {
  stopPlayback();
  const n = solver.neutral;
  await recorder.start(state.stream, [n.x, n.y, n.z, n.w]);
  els.recBadge.hidden = false;
  updateButtons();
}

async function stopRecording() {
  els.recBadge.hidden = true;
  const take = await recorder.stop(`Take ${takes.length + 1}`);
  if (take.frames.length > 1) takes.unshift(take);
  updateButtons();
}

els.btnRecord.addEventListener('click', () => (recorder.recording ? stopRecording() : startRecording()));
window.addEventListener('keydown', (e) => {
  // Space toggles recording, unless typing in a field.
  if (e.code === 'Space' && !e.repeat && !['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON'].includes(e.target.tagName)) {
    e.preventDefault();
    if (!els.btnRecord.disabled) els.btnRecord.click();
  }
});

const fmtTime = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

// ---------- Playback ----------
function startPlayback(take) {
  stopPlayback();
  const audio = take.audio ? new Audio(URL.createObjectURL(take.audio)) : null;
  state.playback = { take, audio, start: performance.now(), liveNeutral: solver.neutral.clone() };
  solver.neutral.fromArray(take.neutral);
  state.mode = 'playback';
  // Replay with a fresh filter state so it matches the export.
  solver.reset();
  audio?.play();
  updateButtons();
}

function stopPlayback() {
  if (!state.playback) return;
  const { audio, liveNeutral } = state.playback;
  solver.neutral.copy(liveNeutral);
  if (audio) {
    audio.pause();
    URL.revokeObjectURL(audio.src);
  }
  state.playback = null;
  state.mode = 'live';
  solver.reset();
  updateButtons();
}

function playbackTimeMs(now) {
  const { audio, start } = state.playback;
  // Follow the audio clock when there is audio, so lips stay in sync.
  return audio && !audio.paused ? audio.currentTime * 1000 : now - start;
}

// ---------- Save / load ----------
async function saveTake(take) {
  const blob = await take.toBlob();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${take.name}.apricity.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

els.btnLoad.addEventListener('click', () => els.fileLoad.click());
els.fileLoad.addEventListener('change', async () => {
  for (const file of els.fileLoad.files) {
    try {
      takes.unshift(await Take.fromFile(file));
    } catch (err) {
      setStatus(`Could not open ${file.name}: ${err.message}`);
    }
  }
  els.fileLoad.value = '';
  updateButtons();
});

// ---------- Export ----------
async function exportTake(take) {
  let directory;
  try {
    directory = await window.showDirectoryPicker({ id: 'apricity-export', mode: 'readwrite' });
  } catch {
    return; // user cancelled the picker
  }
  stopPlayback();
  const [width, height] = RESOLUTIONS[els.resolution.value];
  const fps = Number(els.fps.value);
  const controller = new AbortController();
  state.exporting = { take, controller, done: 0, total: 1 };
  state.mode = 'export';
  updateButtons();
  setStatus(`Exporting ${take.name}…`);
  try {
    const result = await exportPngSequence({
      take,
      stage,
      avatar,
      directory,
      width,
      height,
      fps,
      solverSettings: solverSettings(),
      signal: controller.signal,
      onProgress: (done, total) => {
        state.exporting.done = done;
        state.exporting.total = total;
        const bar = els.takes.querySelector(`[data-id="${take.id}"] .progress > div`);
        if (bar) bar.style.width = `${(done / total) * 100}%`;
        setStatus(`Exporting ${take.name}: frame ${done} / ${total}`);
      },
    });
    setStatus(`Exported ${result.frames} frames to “${result.folderName}”.`);
  } catch (err) {
    console.error(err);
    setStatus(err.name === 'AbortError' ? 'Export cancelled.' : `Export failed: ${err.message}`);
  } finally {
    state.exporting = null;
    state.mode = 'live';
    solver.reset();
    updateButtons();
  }
}

// ---------- Takes list ----------
function renderTakes() {
  els.takes.replaceChildren(
    ...takes.map((take) => {
      const li = document.createElement('li');
      li.dataset.id = take.id;
      const playing = state.playback?.take === take;
      const exporting = state.exporting?.take === take;
      li.classList.toggle('playing', playing);
      const busy = state.mode === 'export' || recorder.recording;
      li.innerHTML = `
        <div class="take-head">
          <span class="take-name"></span>
          <span class="take-meta">${fmtTime(take.duration)}${take.audio ? ' · audio' : ''}</span>
        </div>
        <div class="take-actions">
          <button class="small" data-act="play" ${busy ? 'disabled' : ''}>${playing ? 'Stop' : 'Play'}</button>
          <button class="small" data-act="export" ${busy || !canExportToFolder() ? 'disabled' : ''}>Export PNGs</button>
          <button class="small" data-act="save" ${busy ? 'disabled' : ''}>Save</button>
          <button class="small" data-act="delete" ${busy ? 'disabled' : ''}>Delete</button>
          ${exporting ? '<button class="small" data-act="cancel">Cancel export</button>' : ''}
        </div>
        ${exporting ? `<div class="progress"><div style="width:${(state.exporting.done / state.exporting.total) * 100}%"></div></div>` : ''}`;
      li.querySelector('.take-name').textContent = take.name;
      li.querySelector('.take-actions').addEventListener('click', (e) => {
        const act = e.target.dataset?.act;
        if (act === 'play') (playing ? stopPlayback() : startPlayback(take));
        else if (act === 'export') exportTake(take);
        else if (act === 'save') saveTake(take);
        else if (act === 'cancel') state.exporting?.controller.abort();
        else if (act === 'delete') {
          if (playing) stopPlayback();
          takes.splice(takes.indexOf(take), 1);
          updateButtons();
        }
      });
      return li;
    }),
  );
}

// ---------- Blendshape meters ----------
const meterBars = BLENDSHAPE_NAMES.map((name) => {
  const row = document.createElement('div');
  row.className = 'meter';
  row.innerHTML = `<span>${name}</span><div class="bar"><div></div></div>`;
  els.meters.append(row);
  return row.querySelector('.bar > div');
});
function updateMeters(shapes) {
  if (!els.meters.closest('details').open) return;
  shapes.forEach((v, i) => (meterBars[i].style.width = `${Math.round(v * 100)}%`));
}

// ---------- Webcam overlay ----------
const overlayCtx = els.overlay.getContext('2d');
function drawOverlay(frame) {
  const { overlay, video } = els;
  if (overlay.width !== video.videoWidth) {
    overlay.width = video.videoWidth;
    overlay.height = video.videoHeight;
  }
  overlayCtx.clearRect(0, 0, overlay.width, overlay.height);
  if (!frame?.landmarks) return;
  overlayCtx.fillStyle = 'rgba(240, 163, 94, 0.8)';
  for (let i = 0; i < frame.landmarks.length; i += 3) {
    const p = frame.landmarks[i];
    overlayCtx.fillRect(p.x * overlay.width - 1, p.y * overlay.height - 1, 2, 2);
  }
}

// ---------- Main loop ----------
new ResizeObserver(() => stage.resize(els.viewport.clientWidth, els.viewport.clientHeight)).observe(els.viewport);
stage.resize(els.viewport.clientWidth, els.viewport.clientHeight);

function captureSource(now) {
  if (state.stream && els.video.readyState >= 2 && els.video.currentTime !== state.lastVideoTime) {
    state.lastVideoTime = els.video.currentTime;
    state.lastFrame = tracker.detect(els.video, now);
    drawOverlay(state.lastFrame);
    recorder.addFrame(state.lastFrame, now);
  } else if (state.demo) {
    state.lastFrame = demoFrame(now);
    recorder.addFrame(state.lastFrame, now);
  }
}

function loop(now) {
  requestAnimationFrame(loop);
  // During export the exporter owns the avatar pose; keep tracking idle.
  if (state.mode === 'export') return;

  captureSource(now);

  let frame = null;
  let t = now / 1000;
  if (state.mode === 'playback') {
    const { take } = state.playback;
    const tMs = playbackTimeMs(now);
    if (tMs >= take.duration * 1000) {
      stopPlayback();
    } else {
      frame = take.sample(tMs);
      t = tMs / 1000;
    }
  } else {
    frame = state.lastFrame;
  }

  if (frame) {
    const pose = solver.solve(frame, t);
    avatar.setPose(pose);
    updateMeters(pose.shapes);
  }

  if (recorder.recording) els.recTime.textContent = fmtTime(recorder.elapsed());
  stage.render();
}
requestAnimationFrame(loop);
updateButtons();

// Handy for debugging from the browser console in dev builds.
if (import.meta.env.DEV) window.__apricity = { stage, avatar, solver, takes, state, exportPngSequence };
