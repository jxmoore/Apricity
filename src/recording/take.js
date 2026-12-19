import { Quaternion } from 'three';
import { BLENDSHAPE_COUNT, BLENDSHAPE_NAMES } from '../tracking/blendshapes.js';

/**
 * A recorded performance: raw (unsmoothed, unmirrored) tracking frames plus audio.
 * Keeping the raw data means a take can be re-rendered later with different
 * smoothing, mirroring or a different avatar.
 *
 * @typedef {object} TakeFrame
 * @property {number} t  ms since the take started
 * @property {boolean} present
 * @property {Float32Array} shapes
 * @property {number[]} rotation  quaternion [x,y,z,w]
 */

const FORMAT = 'apricity-take';
const VERSION = 1;

export class Take {
  constructor({ name, createdAt = new Date(), frames = [], audio = null, neutral = [0, 0, 0, 1] }) {
    this.id = crypto.randomUUID();
    this.name = name;
    this.createdAt = createdAt;
    /** @type {TakeFrame[]} */
    this.frames = frames;
    /** @type {Blob|null} */
    this.audio = audio;
    /** Calibrated neutral head rotation at the time of recording. */
    this.neutral = neutral;
  }

  get duration() {
    const last = this.frames[this.frames.length - 1];
    return last ? last.t / 1000 : 0;
  }

  /**
   * Sample the performance at time tMs, interpolating between recorded frames.
   * @returns {import('../tracking/faceTracker.js').FaceFrame}
   */
  sample(tMs) {
    const f = this.frames;
    if (f.length === 0) return emptyFrame();
    if (tMs <= f[0].t) return toFace(f[0]);
    if (tMs >= f[f.length - 1].t) return toFace(f[f.length - 1]);

    // Binary search for the frame just before tMs.
    let lo = 0;
    let hi = f.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (f[mid].t <= tMs) lo = mid;
      else hi = mid;
    }
    const a = f[lo];
    const b = f[hi];
    if (!a.present || !b.present) return toFace(tMs - a.t < b.t - tMs ? a : b);

    const k = (tMs - a.t) / (b.t - a.t);
    const shapes = new Float32Array(BLENDSHAPE_COUNT);
    for (let i = 0; i < BLENDSHAPE_COUNT; i++) shapes[i] = a.shapes[i] + (b.shapes[i] - a.shapes[i]) * k;
    const q = new Quaternion().fromArray(a.rotation).slerp(new Quaternion().fromArray(b.rotation), k);
    return { present: true, shapes, rotation: [q.x, q.y, q.z, q.w], position: [0, 0, 0], landmarks: null };
  }

  /** Serialize to a single JSON blob (audio embedded as base64). */
  async toBlob() {
    const audio = this.audio
      ? { type: this.audio.type, data: await blobToBase64(this.audio) }
      : null;
    const json = {
      format: FORMAT,
      version: VERSION,
      name: this.name,
      createdAt: this.createdAt.toISOString(),
      blendshapes: BLENDSHAPE_NAMES,
      neutral: this.neutral,
      frames: this.frames.map((fr) => ({
        t: Math.round(fr.t * 10) / 10,
        p: fr.present ? 1 : 0,
        s: Array.from(fr.shapes, (v) => Math.round(v * 1000) / 1000),
        r: fr.rotation.map((v) => Math.round(v * 100000) / 100000),
      })),
      audio,
    };
    return new Blob([JSON.stringify(json)], { type: 'application/json' });
  }

  static async fromFile(file) {
    const json = JSON.parse(await file.text());
    if (json.format !== FORMAT) throw new Error('Not an Apricity take file.');
    // Map by name so files survive changes to the blendshape order.
    const order = json.blendshapes.map((n) => BLENDSHAPE_NAMES.indexOf(n));
    const frames = json.frames.map((fr) => {
      const shapes = new Float32Array(BLENDSHAPE_COUNT);
      fr.s.forEach((v, i) => order[i] >= 0 && (shapes[order[i]] = v));
      return { t: fr.t, present: !!fr.p, shapes, rotation: fr.r };
    });
    const audio = json.audio ? base64ToBlob(json.audio.data, json.audio.type) : null;
    return new Take({
      name: json.name,
      createdAt: new Date(json.createdAt),
      frames,
      audio,
      neutral: json.neutral ?? [0, 0, 0, 1],
    });
  }
}

function emptyFrame() {
  return { present: false, shapes: new Float32Array(BLENDSHAPE_COUNT), rotation: [0, 0, 0, 1], position: [0, 0, 0], landmarks: null };
}

function toFace(fr) {
  return { present: fr.present, shapes: fr.shapes, rotation: fr.rotation, position: [0, 0, 0], landmarks: null };
}

async function blobToBase64(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

function base64ToBlob(b64, type) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type });
}
