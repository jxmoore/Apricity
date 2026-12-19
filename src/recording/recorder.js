import { Take } from './take.js';

/**
 * Records raw tracking frames and (if available) microphone audio into a Take.
 * Frame timestamps and audio share the same start time so they stay in sync.
 */
export class Recorder {
  recording = false;
  frames = [];
  startTime = 0;
  mediaRecorder = null;
  chunks = [];

  /** @param {MediaStream|null} stream  stream whose audio track will be recorded */
  async start(stream, neutral) {
    this.frames = [];
    this.chunks = [];
    this.neutral = neutral;
    const audioTrack = stream?.getAudioTracks()[0];
    if (audioTrack) {
      const mimeType = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((m) =>
        MediaRecorder.isTypeSupported(m),
      );
      this.mediaRecorder = new MediaRecorder(new MediaStream([audioTrack]), {
        mimeType,
        audioBitsPerSecond: 192000,
      });
      this.mediaRecorder.ondataavailable = (e) => e.data.size && this.chunks.push(e.data);
      const started = new Promise((resolve) => (this.mediaRecorder.onstart = resolve));
      this.mediaRecorder.start(1000);
      await started;
    } else {
      this.mediaRecorder = null;
    }
    // Start the clock once audio is actually rolling.
    this.startTime = performance.now();
    this.recording = true;
  }

  /** @param {import('../tracking/faceTracker.js').FaceFrame} frame  @param {number} now performance.now() ms */
  addFrame(frame, now) {
    if (!this.recording) return;
    const t = now - this.startTime;
    if (t < 0) return;
    this.frames.push({
      t,
      present: frame.present,
      shapes: Float32Array.from(frame.shapes),
      rotation: [...frame.rotation],
    });
  }

  elapsed() {
    return this.recording ? (performance.now() - this.startTime) / 1000 : 0;
  }

  /** @returns {Promise<Take>} */
  async stop(name) {
    this.recording = false;
    let audio = null;
    if (this.mediaRecorder) {
      const mr = this.mediaRecorder;
      await new Promise((resolve) => {
        mr.onstop = resolve;
        mr.stop();
      });
      audio = new Blob(this.chunks, { type: mr.mimeType });
    }
    this.mediaRecorder = null;
    return new Take({ name, frames: this.frames, audio, neutral: this.neutral });
  }
}
