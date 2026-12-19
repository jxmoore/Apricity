import { FaceTracker } from './tracking/faceTracker.js';
import { BLENDSHAPE_NAMES } from './tracking/blendshapes.js';
import { PoseSolver } from './avatar/poseSolver.js';
import { PlaceholderDog } from './avatar/placeholderDog.js';
import { Stage } from './render/stage.js';
import { demoFrame } from './tracking/demoSource.js';

const $ = (id) => document.getElementById(id);

const els = {
  viewport: $('viewport'),
  canvas: $('avatar-canvas'),
  status: $('status'),
  video: $('webcam'),
  overlay: $('webcam-overlay'),
  btnCamera: $('btn-camera'),
  btnCalibrate: $('btn-calibrate'),
  btnDemo: $('btn-demo'),
  btnRecord: $('btn-record'),
  mirror: $('opt-mirror'),
  smoothing: $('opt-smoothing'),
  gain: $('opt-gain'),
  background: $('opt-background'),
  meters: $('meters'),
};

const stage = new Stage(els.canvas);
const avatar = new PlaceholderDog();
stage.setAvatar(avatar);
avatar.setPose(new PoseSolver().solve(demoFrame(0), 0)); // a sensible resting pose before tracking starts

const solver = new PoseSolver();
const tracker = new FaceTracker();

let stream = null;
let demo = false;
let lastVideoTime = -1;
/** Most recent raw frame from the tracker. */
let lastFrame = null;

function setStatus(text) {
  els.status.textContent = text;
}

// ---------- Options ----------
function syncOptions() {
  solver.mirror = els.mirror.checked;
  solver.setSmoothing(Number(els.smoothing.value));
  solver.gain = Number(els.gain.value);
  stage.setBackground(els.background.value);
  els.video.parentElement.classList.toggle('mirrored', solver.mirror);
}
for (const el of [els.mirror, els.smoothing, els.gain, els.background]) {
  el.addEventListener('input', syncOptions);
}
syncOptions();

// ---------- Camera ----------
async function startCamera() {
  els.btnCamera.disabled = true;
  try {
    setStatus('Loading face tracker…');
    if (!tracker.landmarker) await tracker.init();
    setStatus('Waiting for camera permission…');
    stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 } },
      audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true },
    });
    els.video.srcObject = stream;
    await els.video.play();
    setStatus('');
    els.btnCamera.textContent = 'Stop camera';
    setDemo(false);
    els.btnCalibrate.disabled = false;
    els.btnRecord.disabled = false;
  } catch (err) {
    console.error(err);
    setStatus(`Could not start: ${err.message ?? err}`);
    stopCamera();
  } finally {
    els.btnCamera.disabled = false;
  }
}

function stopCamera() {
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  els.video.srcObject = null;
  lastFrame = null;
  els.btnCamera.textContent = 'Start camera';
  els.btnCalibrate.disabled = true;
  els.btnRecord.disabled = !demo;
}

function setDemo(on) {
  demo = on;
  els.btnDemo.textContent = demo ? 'Stop demo' : 'Demo';
  if (demo && stream) stopCamera();
  if (!demo && !stream) lastFrame = null;
  els.btnRecord.disabled = !(demo || stream);
  setStatus(demo ? 'Demo mode: synthetic face motion, no camera.' : stream ? '' : 'Click “Start camera” to begin.');
}
els.btnDemo.addEventListener('click', () => setDemo(!demo));

els.btnCamera.addEventListener('click', () => (stream ? stopCamera() : startCamera()));
els.btnCalibrate.addEventListener('click', () => {
  solver.calibrate(lastFrame);
  solver.reset();
});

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
function resize() {
  const { clientWidth: w, clientHeight: h } = els.viewport;
  stage.resize(w, h);
}
new ResizeObserver(resize).observe(els.viewport);
resize();

function loop(now) {
  requestAnimationFrame(loop);
  const t = now / 1000;

  if (stream && els.video.readyState >= 2 && els.video.currentTime !== lastVideoTime) {
    lastVideoTime = els.video.currentTime;
    lastFrame = tracker.detect(els.video, now);
    drawOverlay(lastFrame);
    onTrackedFrame?.(lastFrame, now);
  } else if (demo) {
    lastFrame = demoFrame(now);
    onTrackedFrame?.(lastFrame, now);
  }

  if (lastFrame) {
    const pose = solver.solve(lastFrame, t);
    avatar.setPose(pose);
    updateMeters(pose.shapes);
  }
  stage.render();
}
requestAnimationFrame(loop);

/** Hook for the recorder; set in later modules. */
let onTrackedFrame = null;
export function setTrackedFrameHandler(fn) {
  onTrackedFrame = fn;
}
export { stage, solver, avatar, els, setStatus };
export const getStream = () => stream;
