const DB_NAME = 'cineflow-ai-studio';
const DB_VERSION = 1;
const PROJECTS = 'projects';
const MEDIA = 'media';

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(PROJECTS)) db.createObjectStore(PROJECTS, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(MEDIA)) db.createObjectStore(MEDIA, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withStore(name, mode, callback) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(name, mode);
    const store = tx.objectStore(name);
    const result = callback(store);
    tx.oncomplete = () => resolve(result?.result ?? result);
    tx.onerror = () => reject(tx.error);
  }).finally(() => db.close());
}

export async function listProjects() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(PROJECTS, 'readonly');
    const req = tx.objectStore(PROJECTS).getAll();
    req.onsuccess = () => resolve(req.result.sort((a,b) => b.updatedAt - a.updatedAt));
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  });
}

export async function saveProject(project) {
  const payload = { ...project, updatedAt: Date.now() };
  await withStore(PROJECTS, 'readwrite', (store) => store.put(payload));
  return payload;
}

export async function deleteProject(id) {
  await withStore(PROJECTS, 'readwrite', (store) => store.delete(id));
  const media = await listMedia(id);
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(MEDIA, 'readwrite');
    const store = tx.objectStore(MEDIA);
    media.forEach((item) => store.delete(item.id));
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function putMedia({ projectId, sceneId, type, file }) {
  if (!file) throw new Error('A media file is required.');
  const id = `${projectId}:${sceneId}:${type}`;
  const record = { id, projectId, sceneId, type, name: file.name || `${type}-${sceneId}`, mime: file.type || 'application/octet-stream', size: file.size || 0, blob: file, updatedAt: Date.now() };
  await withStore(MEDIA, 'readwrite', (store) => store.put(record));
  return record;
}

export async function getMedia(projectId, sceneId, type) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(MEDIA, 'readonly');
    const req = tx.objectStore(MEDIA).get(`${projectId}:${sceneId}:${type}`);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  });
}

export async function listMedia(projectId) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(MEDIA, 'readonly');
    const req = tx.objectStore(MEDIA).getAll();
    req.onsuccess = () => resolve(req.result.filter((x) => x.projectId === projectId));
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  });
}

export async function removeMedia(projectId, sceneId, type) {
  await withStore(MEDIA, 'readwrite', (store) => store.delete(`${projectId}:${sceneId}:${type}`));
}

export async function storageEstimate() {
  if (!navigator.storage?.estimate) return null;
  const { usage = 0, quota = 0 } = await navigator.storage.estimate();
  return { usage, quota, percentage: quota ? Math.round((usage / quota) * 100) : 0 };
}
