import { Quaternion, Euler } from 'three';
import { BLENDSHAPE_COUNT, BLENDSHAPE_INDEX as B } from './blendshapes.js';

/**
 * Synthetic "performance" for trying the app without a camera:
 * talks, blinks, smiles, raises brows and looks around on a loop.
 */
export function demoFrame(timeMs) {
  const t = timeMs / 1000;
  const s = new Float32Array(BLENDSHAPE_COUNT);
  const pos = (x) => Math.max(0, x);

  // Talking: a mix of sines gated on and off.
  const talking = pos(Math.sin(t * 0.7)) > 0.2 ? 1 : 0;
  s[B.jawOpen] = talking * pos(Math.sin(t * 9) * 0.5 + Math.sin(t * 13.3) * 0.3);
  s[B.mouthFunnel] = talking * pos(Math.sin(t * 5.1)) * 0.4;

  // Blink every ~3.5 s.
  const blinkPhase = (t % 3.5) / 0.18;
  const blink = blinkPhase < 1 ? Math.sin(blinkPhase * Math.PI) : 0;
  s[B.eyeBlinkLeft] = s[B.eyeBlinkRight] = blink;

  // Smile and brow raise come and go.
  const smile = pos(Math.sin(t * 0.45 + 1));
  s[B.mouthSmileLeft] = s[B.mouthSmileRight] = smile * 0.9;
  const brows = pos(Math.sin(t * 0.6 + 2.5));
  s[B.browInnerUp] = brows;
  s[B.browOuterUpLeft] = s[B.browOuterUpRight] = brows * 0.8;
  s[B.browDownLeft] = s[B.browDownRight] = pos(-Math.sin(t * 0.6 + 2.5) - 0.6) * 2;

  // Glancing around.
  const look = Math.sin(t * 0.8);
  s[B.eyeLookOutLeft] = s[B.eyeLookInRight] = pos(look) * 0.6;
  s[B.eyeLookInLeft] = s[B.eyeLookOutRight] = pos(-look) * 0.6;

  const q = new Quaternion().setFromEuler(
    new Euler(Math.sin(t * 0.9) * 0.12, Math.sin(t * 0.5) * 0.35, Math.sin(t * 0.7) * 0.1),
  );
  return {
    present: true,
    shapes: s,
    rotation: [q.x, q.y, q.z, q.w],
    position: [0, 0, 0],
    landmarks: null,
  };
}
