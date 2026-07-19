const SPACE_BASE = 'https://lightricks-ltx-2-3.hf.space';
const ENDPOINT = 'generate_video';

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, Number(value) || min));
}

function authHeaders(token, extra = {}) {
  return token ? { ...extra, Authorization: `Bearer ${token.trim()}` } : extra;
}

function outputSize(aspectRatio) {
  if (aspectRatio === '9:16') return { width: 448, height: 768 };
  if (aspectRatio === '1:1') return { width: 640, height: 640 };
  return { width: 768, height: 448 };
}

async function uploadImage(record, token, signal) {
  if (!record?.blob) return null;
  const form = new FormData();
  form.append('files', record.blob, record.name || 'reference.jpg');
  const response = await fetch(`${SPACE_BASE}/gradio_api/upload`, {
    method: 'POST',
    headers: authHeaders(token),
    body: form,
    signal,
  });
  if (!response.ok) throw new Error(`Reference image upload failed (${response.status}).`);
  const uploaded = await response.json();
  const path = Array.isArray(uploaded) ? uploaded[0] : uploaded?.files?.[0] || uploaded?.path;
  if (!path) throw new Error('The AI service did not return an uploaded image path.');
  return {
    path,
    orig_name: record.name || 'reference.jpg',
    size: record.size || record.blob.size,
    mime_type: record.mime || record.blob.type || 'image/jpeg',
    meta: { _type: 'gradio.FileData' },
  };
}

function parseSseBlock(block) {
  let event = 'message';
  const data = [];
  for (const rawLine of block.split('\n')) {
    const line = rawLine.trimEnd();
    if (line.startsWith('event:')) event = line.slice(6).trim();
    if (line.startsWith('data:')) data.push(line.slice(5).trim());
  }
  return { event, data: data.join('\n') };
}

async function waitForResult(eventId, token, onProgress, signal) {
  const response = await fetch(`${SPACE_BASE}/gradio_api/call/${ENDPOINT}/${eventId}`, {
    headers: authHeaders(token, { Accept: 'text/event-stream' }),
    signal,
  });
  if (!response.ok || !response.body) {
    const detail = await response.text().catch(() => '');
    throw new Error(detail || `Generation stream failed (${response.status}).`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  while (true) {
    const { value, done } = await reader.read();
    buffer += decoder.decode(value || new Uint8Array(), { stream: !done }).replace(/\r\n/g, '\n');
    const blocks = buffer.split('\n\n');
    buffer = blocks.pop() || '';

    for (const block of blocks) {
      if (!block.trim()) continue;
      const message = parseSseBlock(block);
      if (message.event === 'heartbeat') continue;
      if (message.event === 'error') {
        let detail = message.data;
        try { detail = JSON.parse(message.data)?.message || JSON.parse(message.data)?.error || message.data; } catch {}
        throw new Error(detail || 'The free AI service returned an error.');
      }
      if (message.event === 'complete') {
        try { return JSON.parse(message.data); }
        catch { throw new Error('The AI service returned an unreadable result.'); }
      }
      onProgress?.(message.event === 'generating' ? 'Generating frames…' : 'Waiting in the free GPU queue…');
    }
    if (done) break;
  }
  throw new Error('The AI generation ended without returning a video.');
}

function findVideoUrl(value) {
  if (!value) return null;
  if (typeof value === 'string') {
    if (/^https?:\/\//i.test(value)) return value;
    if (value.startsWith('/')) return `${SPACE_BASE}${value}`;
    if (value.includes('/tmp/') || value.endsWith('.mp4')) {
      return `${SPACE_BASE}/gradio_api/file=${encodeURIComponent(value)}`;
    }
    return null;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findVideoUrl(item);
      if (found) return found;
    }
    return null;
  }
  if (typeof value === 'object') {
    if (typeof value.url === 'string') return value.url.startsWith('http') ? value.url : `${SPACE_BASE}${value.url}`;
    if (value.video) return findVideoUrl(value.video);
    if (value.path) return findVideoUrl(value.path);
    for (const item of Object.values(value)) {
      const found = findVideoUrl(item);
      if (found) return found;
    }
  }
  return null;
}

function friendlyError(error) {
  const raw = String(error?.message || error || 'Generation failed.');
  const lower = raw.toLowerCase();
  if (lower.includes('quota') || lower.includes('gpu task') || lower.includes('exceeded')) {
    return new Error('Your free Hugging Face GPU quota appears to be finished for today. Completed scenes are saved; resume the queue after the quota resets.');
  }
  if (lower.includes('403') || lower.includes('unauthorized') || lower.includes('token')) {
    return new Error('Hugging Face rejected the token. Create a free read token and save it in Settings.');
  }
  if (lower.includes('runtime error') || lower.includes('space is sleeping')) {
    return new Error('The free video Space is temporarily unavailable or restarting. Try this scene again later.');
  }
  return new Error(raw);
}

export async function generateSceneVideo({ token, prompt, duration, aspectRatio, referenceImage, onProgress, signal }) {
  try {
    if (!token?.trim()) throw new Error('Add your Hugging Face token in Settings before generating.');
    const { width, height } = outputSize(aspectRatio);
    const inputImage = await uploadImage(referenceImage, token, signal);
    onProgress?.('Submitting scene to LTX‑2.3…');
    const response = await fetch(`${SPACE_BASE}/gradio_api/call/${ENDPOINT}`, {
      method: 'POST',
      headers: authHeaders(token, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        data: [
          inputImage,
          prompt,
          clamp(duration, 5, 10),
          true,
          Math.floor(Math.random() * 2_147_483_647),
          true,
          height,
          width,
        ],
      }),
      signal,
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new Error(detail || `Generation request failed (${response.status}).`);
    }
    const submitted = await response.json();
    if (!submitted?.event_id) throw new Error('The AI service did not accept the generation request.');
    onProgress?.('Waiting in the free GPU queue…');
    const result = await waitForResult(submitted.event_id, token, onProgress, signal);
    const videoUrl = findVideoUrl(result);
    if (!videoUrl) throw new Error('The AI service completed but did not return a video URL.');
    onProgress?.('Saving generated clip locally…');
    const videoResponse = await fetch(videoUrl, { headers: authHeaders(token), signal });
    if (!videoResponse.ok) throw new Error(`Generated video download failed (${videoResponse.status}).`);
    const blob = await videoResponse.blob();
    if (!blob.size) throw new Error('The generated clip was empty.');
    return { blob, sourceUrl: videoUrl, model: 'Lightricks/LTX-2.3' };
  } catch (error) {
    if (error?.name === 'AbortError') throw new Error('Generation was stopped.');
    throw friendlyError(error);
  }
}

export const FREE_PROVIDER = {
  name: 'Hugging Face ZeroGPU · LTX‑2.3',
  space: 'Lightricks/LTX-2-3',
  clipRange: '5–10 seconds',
};
