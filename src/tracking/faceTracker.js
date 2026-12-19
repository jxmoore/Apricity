import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import wasmLoaderPath from '@mediapipe/tasks-vision/wasm/vision_wasm_internal.js?url';
import wasmBinaryPath from '@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm?url';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { BLENDSHAPE_COUNT, BLENDSHAPE_INDEX } from './blendshapes.js';

const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

/**
 * A single tracked frame.
 * @typedef {object} FaceFrame
 * @property {boolean} present   Whether a face was found.
 * @property {Float32Array} shapes  Blendshape weights, indexed per BLENDSHAPE_NAMES.
 * @property {number[]} rotation  Head rotation quaternion [x, y, z, w].
 * @property {number[]} position  Head position [x, y, z] in MediaPipe's units (cm-ish).
 * @property {Array<{x:number,y:number,z:number}>|null} landmarks  Normalized landmarks.
 */

export class FaceTracker {
  /** @type {FaceLandmarker|null} */
  landmarker = null;
  lastTimestamp = -1;

  async init({ delegate = 'GPU' } = {}) {
    // The local wasm path keeps the runtime offline; the model is fetched once and cached.
    void FilesetResolver; // fileset is built by hand so Vite can bundle the wasm.
    const fileset = { wasmLoaderPath, wasmBinaryPath };
    const options = {
      baseOptions: { modelAssetPath: MODEL_URL, delegate },
      runningMode: 'VIDEO',
      numFaces: 1,
      outputFaceBlendshapes: true,
      outputFacialTransformationMatrixes: true,
    };
    try {
      this.landmarker = await FaceLandmarker.createFromOptions(fileset, options);
    } catch (err) {
      if (delegate !== 'GPU') throw err;
      console.warn('GPU delegate failed, falling back to CPU', err);
      options.baseOptions.delegate = 'CPU';
      this.landmarker = await FaceLandmarker.createFromOptions(fileset, options);
    }
  }

  /**
   * Run tracking on the current video frame.
   * @param {HTMLVideoElement} video
   * @param {number} timestampMs  Monotonic timestamp in ms.
   * @returns {FaceFrame}
   */
  detect(video, timestampMs) {
    // MediaPipe requires strictly increasing timestamps.
    const ts = Math.max(timestampMs, this.lastTimestamp + 1);
    this.lastTimestamp = ts;
    const result = this.landmarker.detectForVideo(video, ts);
    return toFaceFrame(result);
  }

  close() {
    this.landmarker?.close();
    this.landmarker = null;
  }
}

const _m = new Matrix4();
const _q = new Quaternion();
const _p = new Vector3();
const _s = new Vector3();

function toFaceFrame(result) {
  const shapes = new Float32Array(BLENDSHAPE_COUNT);
  const categories = result.faceBlendshapes?.[0]?.categories;
  if (!categories) {
    return { present: false, shapes, rotation: [0, 0, 0, 1], position: [0, 0, 0], landmarks: null };
  }
  for (const c of categories) {
    const i = BLENDSHAPE_INDEX[c.categoryName];
    if (i !== undefined) shapes[i] = c.score;
  }
  let rotation = [0, 0, 0, 1];
  let position = [0, 0, 0];
  const matrix = result.facialTransformationMatrixes?.[0];
  if (matrix) {
    _m.fromArray(matrix.data);
    _m.decompose(_p, _q, _s);
    rotation = [_q.x, _q.y, _q.z, _q.w];
    position = [_p.x, _p.y, _p.z];
  }
  return { present: true, shapes, rotation, position, landmarks: result.faceLandmarks?.[0] ?? null };
}
