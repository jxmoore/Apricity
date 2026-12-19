# Apricity

Drive a 3D avatar with your face using a webcam, record takes, and export them as
transparent PNG sequences plus WAV audio for editing in Premiere (or any NLE).

## Getting started

```powershell
npm install
npm run dev
```

Open the printed URL in **Chrome or Edge**. Exporting writes frames straight into a
folder you pick, which needs the File System Access API that only Chromium browsers have.

## Using it

1. **Start camera** and allow camera and microphone access. Face tracking runs locally in
   the browser (MediaPipe Face Landmarker); the model file is downloaded once from Google's CDN.
2. Look straight at the screen and press **Calibrate** to set your neutral head pose.
3. Adjust **Smoothing** (less jitter vs. less lag) and **Expression strength** to taste.
4. Press **Record** (or the space bar) to record a take, and again to stop.
5. **Play** to review it. **Save** downloads the take as a `.apricity.json` file you can
   **Open** later and re-render, for example once a different avatar exists.
6. Choose a resolution and frame rate, then **Export PNGs** and pick a folder.

No camera? **Demo** drives the avatar with synthetic motion so you can try everything else.

Keep the Apricity tab visible while recording: browsers slow down hidden tabs, which
lowers the tracking frame rate.

## Into Premiere Pro

Each export folder contains `frame_00000.png`, `frame_00001.png`, … , `audio.wav` and a
`README.txt` with the exact settings.

1. **File > Import**, select the first frame, tick **Image Sequence**.
2. Right-click the clip > **Modify > Interpret Footage** and set the frame rate you exported at.
3. Put it on a track above your footage. With the **Transparent** background the alpha
   channel comes through automatically; with **Green screen** use the Ultra Key effect.
4. Import `audio.wav`; it starts at frame 0.

## How it works

| Path | What it does |
|---|---|
| `src/tracking/faceTracker.js` | MediaPipe wrapper: 52 ARKit-style blendshapes and head rotation per frame |
| `src/tracking/blendshapes.js` | Canonical blendshape order and left/right mirroring table |
| `src/avatar/poseSolver.js` | Mirroring, neutral-pose calibration, One Euro smoothing, expression gain |
| `src/avatar/placeholderDog.js` | Procedural stand-in avatar (to be replaced by a Blender-made model) |
| `src/render/stage.js` | Three.js scene, live rendering and offscreen export rendering |
| `src/recording/` | Recording raw tracking data plus mic audio into takes; save/load |
| `src/export/` | Frame-by-frame render to PNG (encoded on a worker pool) and WAV conversion |

Takes store **raw** tracking data, so smoothing, mirroring, expression strength and the
avatar itself can all be changed after recording and the take re-exported.
