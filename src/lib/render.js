import { getMedia } from './db.js';

function fitCover(ctx, source, cw, ch, scale = 1, xOffset = 0, yOffset = 0) {
  const sw = source.videoWidth || source.naturalWidth || source.width;
  const sh = source.videoHeight || source.naturalHeight || source.height;
  const ratio = Math.max(cw / sw, ch / sh) * scale;
  const dw = sw * ratio;
  const dh = sh * ratio;
  ctx.drawImage(source, (cw - dw) / 2 + xOffset, (ch - dh) / 2 + yOffset, dw, dh);
}

function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }

async function blobToElement(record) {
  if (!record?.blob) return null;
  const url = URL.createObjectURL(record.blob);
  if (record.mime.startsWith('video/')) {
    const video = document.createElement('video');
    video.src = url;
    video.muted = false;
    video.playsInline = true;
    video.preload = 'auto';
    video.loop = true;
    await new Promise((resolve, reject) => {
      video.onloadedmetadata = resolve;
      video.onerror = reject;
    });
    return { element: video, url, kind: 'video' };
  }
  const img = new Image();
  img.src = url;
  await img.decode();
  return { element: img, url, kind: 'image' };
}

export async function renderDraft(project, onProgress = () => {}) {
  if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) {
    throw new Error('This browser does not support local movie rendering. Try current Chrome on Android or desktop.');
  }
  const portrait = project.aspectRatio === '9:16';
  const square = project.aspectRatio === '1:1';
  const width = portrait ? 720 : square ? 900 : 1280;
  const height = portrait ? 1280 : square ? 900 : 720;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const fps = 24;
  const canvasStream = canvas.captureStream(fps);

  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  const audioContext = AudioContextClass ? new AudioContextClass() : null;
  const audioDestination = audioContext?.createMediaStreamDestination();
  if (audioContext?.state === 'suspended') await audioContext.resume().catch(()=>{});

  const combined = new MediaStream([
    ...canvasStream.getVideoTracks(),
    ...(audioDestination?.stream.getAudioTracks() || []),
  ]);
  const mimeCandidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ];
  const mime = mimeCandidates.find(x=>MediaRecorder.isTypeSupported(x)) || '';
  const recorder = new MediaRecorder(combined, { ...(mime?{mimeType:mime}:{}), videoBitsPerSecond: 4_000_000 });
  const chunks = [];
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const finished = new Promise((resolve) => recorder.onstop = () => resolve(new Blob(chunks, { type: mime || 'video/webm' })));
  recorder.start(1000);

  const scenes = project.scenes || [];
  for (let i = 0; i < scenes.length; i++) {
    const scene = scenes[i];
    const videoRecord = await getMedia(project.id, scene.id, 'video');
    const imageRecord = await getMedia(project.id, scene.id, 'image');
    const record = videoRecord || imageRecord;
    const source = await blobToElement(record).catch(() => null);
    let audioNode = null;
    const durationMs = Math.max(1000, Number(scene.duration || 5) * 1000);
    const started = performance.now();
    if (source?.kind === 'video') {
      source.element.currentTime = 0;
      if (audioContext && audioDestination) {
        try {
          audioNode = audioContext.createMediaElementSource(source.element);
          audioNode.connect(audioDestination);
        } catch {}
      }
      await source.element.play().catch(() => {});
    }
    while (performance.now() - started < durationMs) {
      const elapsed = performance.now() - started;
      const p = Math.min(1, elapsed / durationMs);
      const grad = ctx.createLinearGradient(0, 0, width, height);
      grad.addColorStop(0, '#090b13');
      grad.addColorStop(1, '#1b1231');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
      if (source) {
        fitCover(ctx, source.element, width, height, source.kind === 'image' ? 1 + p * 0.06 : 1);
        ctx.fillStyle = 'rgba(0,0,0,.12)';
        ctx.fillRect(0,0,width,height);
      } else {
        ctx.fillStyle = 'rgba(255,255,255,.08)';
        ctx.fillRect(width * .08, height * .14, width * .84, height * .72);
        ctx.fillStyle = '#fff';
        ctx.textAlign = 'center';
        ctx.font = `700 ${Math.round(width * .042)}px system-ui`;
        ctx.fillText(scene.title || `Scene ${i + 1}`, width / 2, height * .46);
        ctx.fillStyle = 'rgba(255,255,255,.72)';
        ctx.font = `400 ${Math.round(width * .02)}px system-ui`;
        const text = (scene.narration || scene.prompt || '').slice(0, 90);
        ctx.fillText(text, width / 2, height * .54);
      }
      onProgress({ scene: i + 1, total: scenes.length, percent: Math.round(((i + p) / Math.max(1, scenes.length)) * 100) });
      await sleep(1000 / fps);
    }
    if (source?.kind === 'video') source.element.pause();
    if (audioNode) audioNode.disconnect();
    if (source?.url) URL.revokeObjectURL(source.url);
  }
  recorder.stop();
  const output = await finished;
  await audioContext?.close().catch(()=>{});
  return output;
}
