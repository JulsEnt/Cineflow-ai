const cameraMoves = ['slow push-in', 'handheld tracking', 'wide establishing shot', 'low-angle dolly', 'over-the-shoulder', 'aerial reveal', 'locked-off suspense shot'];

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, Number(value) || min));
}

export function planScenes(script, targetMinutes = 5, aspectRatio = '16:9', clipDuration = 6) {
  const clean = script.trim();
  if (!clean) return [];

  const minutes = clamp(targetMinutes, 1, 15);
  const secondsPerClip = clamp(clipDuration, 5, 10);
  const desiredScenes = Math.min(180, Math.ceil((minutes * 60) / secondsPerClip));
  const words = clean.split(/\s+/).filter(Boolean);
  const practicalScenes = Math.max(1, Math.min(desiredScenes, Math.ceil(words.length / 8)));
  const wordsPerScene = Math.max(1, Math.ceil(words.length / practicalScenes));
  const grouped = [];

  for (let i = 0; i < words.length; i += wordsPerScene) {
    grouped.push(words.slice(i, i + wordsPerScene).join(' '));
  }

  return grouped.slice(0, 180).map((text, index) => ({
    id: crypto.randomUUID(),
    order: index + 1,
    title: `Scene ${index + 1}`,
    narration: text,
    duration: secondsPerClip,
    status: 'planned',
    camera: cameraMoves[index % cameraMoves.length],
    generationError: '',
    prompt: `${text} Cinematic photorealism, ${cameraMoves[index % cameraMoves.length]}, dramatic natural lighting, realistic skin texture, detailed production design, coherent character continuity, ${aspectRatio}, no captions, no watermark.`
  }));
}

export function totalDuration(scenes = []) {
  return scenes.reduce((sum, scene) => sum + Number(scene.duration || 0), 0);
}

export function formatDuration(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}
