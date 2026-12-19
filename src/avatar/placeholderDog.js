import * as THREE from 'three';
import { BLENDSHAPE_INDEX as B } from '../tracking/blendshapes.js';

const lerp = THREE.MathUtils.lerp;

/**
 * A procedural cartoon dog head in a jacket, built from primitives.
 * It is a stand-in until a real Blender model exists, and shows how the
 * tracked blendshapes map onto a non-human face (e.g. brows drive the ears).
 */
export class PlaceholderDog {
  constructor() {
    this.object3D = new THREE.Group();
    this.object3D.name = 'PlaceholderDog';
    this.build();
  }

  build() {
    const toon = (color) => new THREE.MeshToonMaterial({ color });
    const fur = toon(0xf1e3c2);
    const dark = toon(0x3a302c);
    const pinkInner = toon(0xe89a8f);
    const mouthInside = toon(0x5a1f24);
    const tongueMat = toon(0xe0707a);
    const white = toon(0xffffff);
    const iris = toon(0x4a2a14);
    const pupil = toon(0x0a0a0a);
    const navy = toon(0x1f2d5c);
    const red = toon(0xc8323a);

    const sphere = (r, mat, w = 32, h = 24) => new THREE.Mesh(new THREE.SphereGeometry(r, w, h), mat);

    // --- Body: jacket, collar and bow tie (static) ---
    const body = new THREE.Group();
    const jacket = new THREE.Mesh(new THREE.CapsuleGeometry(0.75, 0.6, 8, 24), navy);
    jacket.scale.set(1.25, 1, 0.8);
    jacket.position.y = -1.55;
    const shirt = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.7, 24), white);
    shirt.rotation.x = Math.PI;
    shirt.position.set(0, -1.05, 0.55);
    const bowL = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.26, 16), red);
    bowL.rotation.z = -Math.PI / 2;
    bowL.position.set(-0.13, -0.78, 0.66);
    const bowR = bowL.clone();
    bowR.rotation.z = Math.PI / 2;
    bowR.position.x = 0.13;
    const knot = sphere(0.06, red, 12, 8);
    knot.position.set(0, -0.78, 0.7);
    body.add(jacket, shirt, bowL, bowR, knot);
    this.object3D.add(body);

    // --- Neck pivot: everything above rotates with the tracked head ---
    this.neck = new THREE.Group();
    this.neck.position.y = -0.55;
    this.object3D.add(this.neck);

    const head = new THREE.Group();
    head.position.y = 0.6;
    this.neck.add(head);
    this.head = head;

    const skull = sphere(0.72, fur);
    skull.scale.set(1.12, 0.95, 0.95);
    head.add(skull);

    // Cheeks / jowls that lift when smiling.
    this.jowls = [-1, 1].map((side) => {
      const j = sphere(0.3, fur);
      j.scale.set(1, 0.85, 0.9);
      j.position.set(side * 0.38, -0.3, 0.42);
      head.add(j);
      return j;
    });

    // --- Muzzle, nose, mouth and jaw ---
    const muzzle = new THREE.Group();
    muzzle.position.set(0, -0.2, 0.55);
    head.add(muzzle);
    this.muzzle = muzzle;

    const snout = sphere(0.3, dark);
    snout.scale.set(1.25, 0.8, 0.75);
    muzzle.add(snout);

    const nose = sphere(0.12, toon(0x111111), 20, 14);
    nose.scale.set(1.4, 0.8, 0.8);
    nose.position.set(0, 0.12, 0.22);
    muzzle.add(nose);

    const inside = sphere(0.22, mouthInside);
    inside.scale.set(1.1, 0.7, 0.6);
    inside.position.set(0, -0.16, 0.06);
    muzzle.add(inside);

    // The jaw pivots at the back of the muzzle and swings down.
    this.jaw = new THREE.Group();
    this.jaw.position.set(0, -0.1, -0.05);
    muzzle.add(this.jaw);
    const lowerJaw = sphere(0.24, dark);
    lowerJaw.scale.set(1.15, 0.45, 0.85);
    lowerJaw.position.set(0, -0.1, 0.12);
    const tongue = sphere(0.12, tongueMat, 16, 12);
    tongue.scale.set(1.2, 0.35, 1.1);
    tongue.position.set(0, -0.04, 0.16);
    this.jaw.add(lowerJaw, tongue);
    this.tongue = tongue;

    // --- Eyes with eyelids ---
    this.eyes = [-1, 1].map((side) => {
      const socket = new THREE.Group();
      socket.position.set(side * 0.3, 0.12, 0.56);
      head.add(socket);

      const ball = new THREE.Group(); // rotates for gaze
      socket.add(ball);
      ball.add(sphere(0.13, white, 24, 16));
      const irisMesh = sphere(0.085, iris, 20, 14);
      irisMesh.scale.z = 0.5;
      irisMesh.position.z = 0.1;
      const pupilMesh = sphere(0.045, pupil, 16, 12);
      pupilMesh.scale.z = 0.5;
      pupilMesh.position.z = 0.125;
      ball.add(irisMesh, pupilMesh);

      // Upper lid: a hemisphere shell that rotates forward to close.
      const lidGeo = new THREE.SphereGeometry(0.145, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2);
      const upper = new THREE.Mesh(lidGeo, fur);
      const lower = new THREE.Mesh(lidGeo, fur);
      lower.rotation.x = Math.PI; // bottom hemisphere
      socket.add(upper, lower);

      // Brow above the eye.
      const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.16, 4, 8), toon(0xc9b48e));
      brow.rotation.z = Math.PI / 2;
      brow.position.set(0, 0.22, 0.02);
      socket.add(brow);

      return { side, socket, ball, upper, lower, brow };
    });

    // --- Ears: big bat ears that pivot at the base ---
    this.ears = [-1, 1].map((side) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.48, 0.52, -0.05);
      head.add(pivot);
      const outer = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.75, 24), fur);
      outer.scale.z = 0.35;
      outer.position.y = 0.33;
      const inner = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.58, 24), pinkInner);
      inner.scale.z = 0.25;
      inner.position.set(0, 0.3, 0.04);
      pivot.add(outer, inner);
      return { side, pivot };
    });
  }

  /**
   * Apply a solved pose.
   * @param {{shapes: Float32Array, rotation: THREE.Quaternion}} pose
   */
  setPose({ shapes: s, rotation }) {
    this.neck.quaternion.copy(rotation);

    // Jaw and mouth.
    const jawOpen = s[B.jawOpen];
    this.jaw.rotation.x = lerp(0, 0.55, jawOpen);
    this.jaw.position.x = (s[B.jawRight] - s[B.jawLeft]) * 0.05;
    const pucker = Math.max(s[B.mouthPucker], s[B.mouthFunnel]);
    this.muzzle.scale.x = 1 - pucker * 0.25 + (s[B.mouthStretchLeft] + s[B.mouthStretchRight]) * 0.1;
    this.muzzle.position.x = (s[B.mouthRight] - s[B.mouthLeft]) * 0.06;
    this.tongue.position.z = 0.16 + s[B.tongueOut] * 0.15;

    // Smile lifts the jowls, frown drops them; each side independently.
    this.jowls.forEach((j, i) => {
      const side = i === 0 ? 'Left' : 'Right';
      const smile = s[B['mouthSmile' + side]];
      const frown = s[B['mouthFrown' + side]];
      j.position.y = -0.3 + smile * 0.1 - frown * 0.06;
      j.scale.y = 0.85 + smile * 0.12 + s[B.cheekPuff] * 0.2;
      j.scale.x = 1 + s[B.cheekPuff] * 0.25;
    });

    const browInner = s[B.browInnerUp];
    for (const eye of this.eyes) {
      const side = eye.side < 0 ? 'Left' : 'Right';
      // Viewer-left eye is the avatar's right eye; the solver already handles mirroring,
      // so here "Left" just means the avatar's left (+x is avatar's left when facing camera).
      const blink = s[B['eyeBlink' + side]];
      const wide = s[B['eyeWide' + side]];
      const squint = s[B['eyeSquint' + side]];
      // Upper lid: -1.0 rad (open, tucked back) .. +1.57 rad (closed, covering the front).
      eye.upper.rotation.x = lerp(-1.0 - wide * 0.3, 1.45, Math.min(1, blink + squint * 0.3));
      eye.lower.rotation.x = Math.PI - lerp(-1.25, -0.9, squint);

      // Gaze: combine look up/down/in/out into a ball rotation.
      const up = s[B['eyeLookUp' + side]];
      const down = s[B['eyeLookDown' + side]];
      const lookIn = s[B['eyeLookIn' + side]];
      const lookOut = s[B['eyeLookOut' + side]];
      eye.ball.rotation.x = (down - up) * 0.5;
      // "In" means toward the nose: for the eye at -x that is +x.
      eye.ball.rotation.y = (eye.side < 0 ? 1 : -1) * (lookIn - lookOut) * 0.6;

      const outerUp = s[B['browOuterUp' + side]];
      const browDown = s[B['browDown' + side]];
      const raise = Math.max(browInner, outerUp) - browDown;
      eye.brow.position.y = 0.22 + raise * 0.08;
      eye.brow.rotation.z = Math.PI / 2 + eye.side * (outerUp - browInner) * 0.4 + eye.side * browDown * 0.3;
    }

    // Ears perk up and forward with raised brows, flatten back with a frown.
    for (const ear of this.ears) {
      const side = ear.side < 0 ? 'Left' : 'Right';
      const raise = Math.max(browInner, s[B['browOuterUp' + side]]);
      const lower = s[B['browDown' + side]];
      ear.pivot.rotation.z = -ear.side * lerp(0.35, 0.1, raise) - ear.side * lower * 0.5;
      ear.pivot.rotation.x = raise * 0.25 - lower * 0.4;
    }
  }
}
