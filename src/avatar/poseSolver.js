import { Quaternion } from 'three';
import { BLENDSHAPE_COUNT, MIRROR_INDEX } from '../tracking/blendshapes.js';
import { VectorFilter } from '../tracking/oneEuro.js';

/**
 * Turns raw tracking frames into avatar poses: mirroring, neutral-pose calibration,
 * smoothing and expression gain. Used by both the live view and the offline export,
 * so a take renders the same way it looked while recording.
 */
export class PoseSolver {
  constructor() {
    this.mirror = true;
    this.gain = 1.0;
    this.smoothing = 0.5; // 0 = raw, 1 = very smooth
    this.neutral = new Quaternion(); // head rotation treated as "looking straight"
    this.shapeFilter = new VectorFilter(BLENDSHAPE_COUNT);
    this.rotFilter = new VectorFilter(4);
    this.applySmoothing();

    this.shapes = new Float32Array(BLENDSHAPE_COUNT);
    this.rotation = new Quaternion();
    this._q = new Quaternion();
    this._inv = new Quaternion();
  }

  applySmoothing() {
    // Map a single 0..1 slider onto One Euro parameters.
    const s = this.smoothing;
    const minCutoff = 8 * Math.pow(0.03, s); // 8 Hz (raw-ish) .. ~0.25 Hz (very smooth)
    this.shapeFilter.setOptions({ minCutoff, beta: 0.6 });
    this.rotFilter.setOptions({ minCutoff, beta: 0.4 });
  }

  setSmoothing(value) {
    this.smoothing = value;
    this.applySmoothing();
  }

  reset() {
    this.shapeFilter.reset();
    this.rotFilter.reset();
  }

  /** Mark the given raw frame's head rotation as neutral. */
  calibrate(frame) {
    if (!frame?.present) return;
    this.neutral.fromArray(frame.rotation);
  }

  /**
   * @param {import('../tracking/faceTracker.js').FaceFrame} frame
   * @param {number} t  time in seconds
   * @returns {{shapes: Float32Array, rotation: Quaternion, present: boolean}}
   */
  solve(frame, t) {
    if (!frame.present) {
      return { shapes: this.shapes, rotation: this.rotation, present: false };
    }

    // Rotation relative to the calibrated neutral pose.
    this._inv.copy(this.neutral).invert();
    this._q.fromArray(frame.rotation).premultiply(this._inv);
    if (this.mirror) {
      // Reflect across the YZ plane: yaw and roll flip, pitch stays.
      this._q.set(this._q.x, -this._q.y, -this._q.z, this._q.w);
    }
    // Keep quaternion sign continuous so the per-channel filter doesn't flip.
    const prev = this.rotFilter.out;
    const dot = prev[0] * this._q.x + prev[1] * this._q.y + prev[2] * this._q.z + prev[3] * this._q.w;
    if (dot < 0) this._q.set(-this._q.x, -this._q.y, -this._q.z, -this._q.w);
    const r = this.rotFilter.filter([this._q.x, this._q.y, this._q.z, this._q.w], t);
    this.rotation.set(r[0], r[1], r[2], r[3]).normalize();

    const src = frame.shapes;
    const raw = new Float32Array(BLENDSHAPE_COUNT);
    for (let i = 0; i < BLENDSHAPE_COUNT; i++) {
      const v = this.mirror ? src[MIRROR_INDEX[i]] : src[i];
      raw[i] = Math.min(1, v * this.gain);
    }
    this.shapes.set(this.shapeFilter.filter(raw, t));
    return { shapes: this.shapes, rotation: this.rotation, present: true };
  }
}
