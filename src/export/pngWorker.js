// Encodes rendered frames to PNG and writes them into the export folder.
// Several of these run in parallel because PNG compression is the slow step.

let directory = null;
let canvas = null;
let ctx = null;

self.onmessage = async (e) => {
  const msg = e.data;
  if (msg.type === 'init') {
    directory = msg.directory;
    return;
  }
  if (msg.type !== 'frame') return;
  const { bitmap, name, id } = msg;
  try {
    if (!canvas || canvas.width !== bitmap.width || canvas.height !== bitmap.height) {
      canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      ctx = canvas.getContext('2d');
    }
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    const blob = await canvas.convertToBlob({ type: 'image/png' });
    const handle = await directory.getFileHandle(name, { create: true });
    const writable = await handle.createWritable();
    await writable.write(blob);
    await writable.close();
    self.postMessage({ id });
  } catch (err) {
    self.postMessage({ id, error: String(err?.message ?? err) });
  }
};
