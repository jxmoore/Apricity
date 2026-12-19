import * as THREE from 'three';

export const BACKGROUNDS = {
  transparent: null,
  green: 0x00b140,
  blue: 0x0047bb,
  dark: 0x202128,
};

/**
 * Owns the Three.js scene, camera and lights. Renders live into a visible canvas
 * and can render arbitrary-size frames offscreen for export.
 */
export class Stage {
  constructor(canvas) {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
    this.camera.position.set(0, 0.1, 6.2);
    this.camera.lookAt(0, -0.25, 0);

    const hemi = new THREE.HemisphereLight(0xffffff, 0x8890a0, 1.6);
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(2, 3, 4);
    const rim = new THREE.DirectionalLight(0xbfd4ff, 1.0);
    rim.position.set(-3, 2, -3);
    this.scene.add(hemi, key, rim);

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.background = 'transparent';
    this.avatar = null;
  }

  setAvatar(avatar) {
    if (this.avatar) this.scene.remove(this.avatar.object3D);
    this.avatar = avatar;
    this.scene.add(avatar.object3D);
  }

  setBackground(name) {
    this.background = name;
  }

  applyBackground(renderer) {
    const color = BACKGROUNDS[this.background];
    if (color == null) renderer.setClearColor(0x000000, 0);
    else renderer.setClearColor(color, 1);
  }

  resize(width, height) {
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  render() {
    this.applyBackground(this.renderer);
    this.renderer.render(this.scene, this.camera);
  }

  /**
   * Create an offscreen renderer for export at a fixed size.
   * Returns a function that renders the current scene and resolves to a PNG blob.
   */
  createExporter(width, height) {
    const canvas = new OffscreenCanvas(width, height);
    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
    });
    renderer.setPixelRatio(1);
    renderer.setSize(width, height, false);
    const camera = this.camera.clone();
    camera.aspect = width / height;
    camera.updateProjectionMatrix();

    return {
      renderPng: async () => {
        this.applyBackground(renderer);
        renderer.render(this.scene, camera);
        return canvas.convertToBlob({ type: 'image/png' });
      },
      dispose: () => renderer.dispose(),
    };
  }
}
