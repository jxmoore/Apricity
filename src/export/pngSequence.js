import { PoseSolver } from '../avatar/poseSolver.js';
import { blobToWav } from './wav.js';

export const RESOLUTIONS = {
  '1920x1080': [1920, 1080],
  '1080x1080': [1080, 1080],
  '1080x1920': [1080, 1920],
  '2560x1440': [2560, 1440],
  '3840x2160': [3840, 2160],
};

export function canExportToFolder() {
  return typeof window.showDirectoryPicker === 'function';
}

function safeName(name) {
  return name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim() || 'take';
}

/** A pool of workers that PNG-encode ImageBitmaps and write them to a folder. */
class EncoderPool {
  constructor(directory, size) {
    this.workers = Array.from({ length: size }, () => {
      const w = new Worker(new URL('./pngWorker.js', import.meta.url), { type: 'module' });
      w.postMessage({ type: 'init', directory });
      w.onmessage = (e) => this.onDone(w, e.data);
      return w;
    });
    this.idle = [...this.workers];
    this.waiting = []; // resolvers waiting for an idle worker
    this.pending = new Map(); // id -> {resolve, reject}
    this.inflight = new Set(); // promises for frames still encoding
    this.nextId = 0;
    this.error = null;
  }

  onDone(worker, { id, error }) {
    const p = this.pending.get(id);
    this.pending.delete(id);
    if (error) {
      this.error ??= new Error(error);
      p?.reject(this.error);
    } else p?.resolve();
    const next = this.waiting.shift();
    if (next) next(worker);
    else this.idle.push(worker);
  }

  async acquire() {
    if (this.error) throw this.error;
    return this.idle.pop() ?? new Promise((resolve) => this.waiting.push(resolve));
  }

  /** Waits for a free worker, then queues the frame. Resolves once queued. */
  async encode(bitmap, name) {
    const worker = await this.acquire();
    if (this.error) throw this.error;
    const id = this.nextId++;
    const done = new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
    done.catch(() => {}); // surfaced via this.error / drain()
    this.inflight.add(done);
    done.finally(() => this.inflight.delete(done)).catch(() => {});
    worker.postMessage({ type: 'frame', bitmap, name, id }, [bitmap]);
  }

  async drain() {
    await Promise.all([...this.inflight]);
    if (this.error) throw this.error;
  }

  terminate() {
    this.workers.forEach((w) => w.terminate());
  }
}

async function writeFile(dir, name, blob) {
  const handle = await dir.getFileHandle(name, { create: true });
  const writable = await handle.createWritable();
  await writable.write(blob);
  await writable.close();
}

/**
 * Render a take frame-by-frame to a PNG sequence (with alpha when the stage
 * background is transparent) plus a WAV of the take's audio.
 *
 * @param {object} opts
 * @param {import('../recording/take.js').Take} opts.take
 * @param {import('../render/stage.js').Stage} opts.stage
 * @param {{setPose: Function}} opts.avatar
 * @param {FileSystemDirectoryHandle} opts.directory  parent folder chosen by the user
 * @param {number} opts.width
 * @param {number} opts.height
 * @param {number} opts.fps
 * @param {{mirror:boolean, smoothing:number, gain:number}} opts.solverSettings
 * @param {(done:number,total:number)=>void} [opts.onProgress]
 * @param {AbortSignal} [opts.signal]
 */
export async function exportPngSequence({
  take, stage, avatar, directory, width, height, fps, solverSettings, onProgress, signal,
}) {
  const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
  const folderName = `${safeName(take.name)}_${width}x${height}_${fps}fps_${stamp}`;
  const folder = await directory.getDirectoryHandle(folderName, { create: true });

  // A fresh solver with the current settings, so the export is deterministic.
  const solver = new PoseSolver();
  solver.mirror = solverSettings.mirror;
  solver.gain = solverSettings.gain;
  solver.setSmoothing(solverSettings.smoothing);
  solver.neutral.fromArray(take.neutral);

  const total = Math.max(1, Math.ceil(take.duration * fps));
  const digits = Math.max(5, String(total).length);
  const renderer = stage.createExporter(width, height);
  const pool = new EncoderPool(folder, Math.max(2, Math.min(12, (navigator.hardwareConcurrency || 4) - 1)));

  try {
    if (take.audio) {
      await writeFile(folder, 'audio.wav', await blobToWav(take.audio));
    }

    for (let i = 0; i < total; i++) {
      if (signal?.aborted) throw new DOMException('Export cancelled', 'AbortError');
      const t = i / fps;
      const pose = solver.solve(take.sample(t * 1000), t);
      avatar.setPose(pose);
      // Rendering is fast; encoding runs in parallel on the worker pool.
      await pool.encode(renderer.renderFrame(), `frame_${String(i).padStart(digits, '0')}.png`);
      onProgress?.(i + 1, total);
    }
    await pool.drain();

    await writeFile(
      folder,
      'README.txt',
      new Blob([importNotes({ fps, width, height, total, hasAudio: !!take.audio })], { type: 'text/plain' }),
    );
  } finally {
    pool.terminate();
    renderer.dispose();
  }
  return { folderName, frames: total };
}

function importNotes({ fps, width, height, total, hasAudio }) {
  return `Apricity export
===============
${total} frames, ${width}x${height}, ${fps} fps.${hasAudio ? '\nAudio: audio.wav (starts at frame 0).' : ''}

Importing into Premiere Pro
---------------------------
1. File > Import, select frame_00000.png, tick "Image Sequence", click Open.
2. Right-click the clip > Modify > Interpret Footage, set "Assume this frame rate" to ${fps}.
3. Drop the clip on a track above your footage. Transparency (alpha) is kept automatically.
${hasAudio ? '4. Import audio.wav and line its start up with the first frame.\n' : ''}`;
}
