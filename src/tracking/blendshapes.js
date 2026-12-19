// The 52 ARKit-style blendshape names, in a fixed order used throughout Apricity.
// MediaPipe reports 51 of these (no tongueOut) plus a "_neutral" entry we ignore.
export const BLENDSHAPE_NAMES = [
  'browDownLeft', 'browDownRight', 'browInnerUp', 'browOuterUpLeft', 'browOuterUpRight',
  'cheekPuff', 'cheekSquintLeft', 'cheekSquintRight',
  'eyeBlinkLeft', 'eyeBlinkRight', 'eyeLookDownLeft', 'eyeLookDownRight',
  'eyeLookInLeft', 'eyeLookInRight', 'eyeLookOutLeft', 'eyeLookOutRight',
  'eyeLookUpLeft', 'eyeLookUpRight', 'eyeSquintLeft', 'eyeSquintRight',
  'eyeWideLeft', 'eyeWideRight',
  'jawForward', 'jawLeft', 'jawOpen', 'jawRight',
  'mouthClose', 'mouthDimpleLeft', 'mouthDimpleRight', 'mouthFrownLeft', 'mouthFrownRight',
  'mouthFunnel', 'mouthLeft', 'mouthLowerDownLeft', 'mouthLowerDownRight',
  'mouthPressLeft', 'mouthPressRight', 'mouthPucker', 'mouthRight',
  'mouthRollLower', 'mouthRollUpper', 'mouthShrugLower', 'mouthShrugUpper',
  'mouthSmileLeft', 'mouthSmileRight', 'mouthStretchLeft', 'mouthStretchRight',
  'mouthUpperUpLeft', 'mouthUpperUpRight',
  'noseSneerLeft', 'noseSneerRight', 'tongueOut',
];

export const BLENDSHAPE_COUNT = BLENDSHAPE_NAMES.length;

export const BLENDSHAPE_INDEX = Object.fromEntries(BLENDSHAPE_NAMES.map((n, i) => [n, i]));

// For each index, the index of its left/right counterpart (or itself).
// Used to mirror a performance so the avatar behaves like a mirror image.
export const MIRROR_INDEX = BLENDSHAPE_NAMES.map((name, i) => {
  let other = null;
  if (name.endsWith('Left')) other = name.slice(0, -4) + 'Right';
  else if (name.endsWith('Right')) other = name.slice(0, -5) + 'Left';
  else if (name === 'jawLeft') other = 'jawRight';
  else if (name === 'jawRight') other = 'jawLeft';
  else if (name === 'mouthLeft') other = 'mouthRight';
  else if (name === 'mouthRight') other = 'mouthLeft';
  return other && other in BLENDSHAPE_INDEX ? BLENDSHAPE_INDEX[other] : i;
});

// Note: eyeLookIn/eyeLookOut swap with each other's side; the generic rule above
// already handles that because "In"/"Out" stay as-is and only the side changes.
