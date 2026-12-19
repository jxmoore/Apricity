/**
 * Opens the webcam and (optionally) the microphone as separate requests, so a
 * missing, busy or blocked microphone never stops the camera from starting.
 */

const VIDEO = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 } };
const AUDIO = { echoCancellation: false, noiseSuppression: true, autoGainControl: true };

/**
 * @param {{videoDeviceId?: string, audioDeviceId?: string, withAudio?: boolean}} opts
 * @returns {Promise<{stream: MediaStream, audioError: Error|null}>}
 */
export async function openCamera({ videoDeviceId, audioDeviceId, withAudio = true } = {}) {
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    throw friendly(new DOMException('', 'InsecureContext'));
  }
  const stream = await openVideo(videoDeviceId);

  let audioError = null;
  if (withAudio) {
    try {
      const audio = audioDeviceId ? { ...AUDIO, deviceId: { exact: audioDeviceId } } : AUDIO;
      const mic = await navigator.mediaDevices.getUserMedia({ audio });
      mic.getAudioTracks().forEach((t) => stream.addTrack(t));
    } catch (err) {
      audioError = friendly(err, 'microphone');
    }
  }
  return { stream, audioError };
}

/**
 * Try progressively simpler video settings. On Windows, asking a webcam for a
 * frame rate or size it can't do often fails with NotReadableError
 * ("Could not start video source") instead of just picking the closest mode.
 */
async function openVideo(deviceId) {
  const device = deviceId ? { deviceId: { exact: deviceId } } : {};
  const attempts = [
    { ...VIDEO, ...device },
    { width: { ideal: 1280 }, height: { ideal: 720 }, ...device },
    { ...device },
    ...(deviceId ? [true] : []), // remembered device gone or broken: any camera
  ];
  let lastError;
  for (const video of attempts) {
    try {
      return await navigator.mediaDevices.getUserMedia({ video: video === true || Object.keys(video).length === 0 ? true : video });
    } catch (err) {
      lastError = err;
      // Permission problems won't be fixed by different settings.
      if (err.name === 'NotAllowedError' || err.name === 'SecurityError') break;
      console.warn('Camera attempt failed, trying simpler settings', video, err);
    }
  }
  throw friendly(lastError);
}

/** Lists cameras and microphones. Labels are only filled in after permission is granted. */
export async function listDevices() {
  const devices = await navigator.mediaDevices.enumerateDevices();
  return {
    cameras: devices.filter((d) => d.kind === 'videoinput'),
    microphones: devices.filter((d) => d.kind === 'audioinput'),
  };
}

/** Turn getUserMedia errors into messages that say what to do. */
export function friendly(err, device = 'camera') {
  const name = err?.name ?? '';
  const messages = {
    InsecureContext:
      'Camera access needs a secure page. Open the app at http://localhost:5173 (not a network address).',
    NotAllowedError:
      `The ${device} is blocked. Click the camera icon in the address bar and allow it, then try again. ` +
      '(The Claude app’s built-in browser pane cannot use cameras: open the page in Chrome or Edge.)',
    SecurityError: `The ${device} is blocked by the browser’s security settings.`,
    NotFoundError: `No ${device} was found. Check it is plugged in and enabled in Windows settings.`,
    NotReadableError:
      `Windows could not start the ${device} (NotReadableError), even with basic settings. Usually another app ` +
      'has it open: Zoom, Teams, OBS, the Windows Camera app, or another browser tab. Close those and try again, ' +
      'check Settings › Privacy & security › Camera allows desktop apps, or pick another device below.',
    OverconstrainedError: `The selected ${device} doesn’t support the requested settings.`,
    AbortError: `The ${device} failed to start. Try again, or pick a different device.`,
  };
  const e = new Error(messages[name] ?? `Could not open the ${device}: ${err?.message || name || err}`);
  e.name = name || 'Error';
  e.cause = err;
  return e;
}
