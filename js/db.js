// ===== Base de datos local (IndexedDB) con copia en memoria =====
// Todo se guarda SOLO en este dispositivo. Las consultas se hacen sobre la copia en memoria (S).
const DB_NAME = 'forjai';
const DB_VERSION = 1;
const STORES = {
  meals: { keyPath: 'id', auto: true },
  plans: { keyPath: 'id', auto: true },
  workoutPlans: { keyPath: 'id', auto: true },
  sessions: { keyPath: 'id', auto: true },
  sets: { keyPath: 'id', auto: true },
  checkins: { keyPath: 'id', auto: true },
  dailyLogs: { keyPath: 'dateIso', auto: false },
  assessments: { keyPath: 'id', auto: true },
  shoppingLists: { keyPath: 'planId', auto: false },
  wodDetails: { keyPath: 'sessionId', auto: false },
  kv: { keyPath: 'k', auto: false },
  photos: { keyPath: 'k', auto: false }
};
const MEMORY = Object.keys(STORES).filter((s) => s !== 'photos' && s !== 'kv');

export const S = Object.fromEntries(MEMORY.map((s) => [s, []]));
const KV = {};
let db = null;

function req(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
function txDone(tx) { return new Promise((res, rej) => { tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error || new Error('Transacción cancelada')); }); }

export async function openDB() {
  db = await new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, DB_VERSION);
    r.onupgradeneeded = () => {
      const d = r.result;
      for (const [name, cfg] of Object.entries(STORES)) {
        if (!d.objectStoreNames.contains(name)) d.createObjectStore(name, { keyPath: cfg.keyPath, autoIncrement: cfg.auto });
      }
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
    r.onblocked = () => rej(new Error('Cierra otras pestañas de ForjAI y recarga'));
  });
  const tx = db.transaction([...MEMORY, 'kv'], 'readonly');
  for (const s of MEMORY) S[s] = await req(tx.objectStore(s).getAll());
  for (const row of await req(tx.objectStore('kv').getAll())) KV[row.k] = row.v;
  try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch { /* sin permiso */ }
}

function keyOf(store) { return STORES[store].keyPath; }
function upsertMem(store, obj) {
  const k = keyOf(store); const arr = S[store];
  const i = arr.findIndex((x) => x[k] === obj[k]);
  if (i >= 0) arr[i] = obj; else arr.push(obj);
}

/** Inserta o actualiza. En tablas autoincrementales asigna el id al objeto. */
export async function put(store, obj) {
  const tx = db.transaction(store, 'readwrite');
  const os = tx.objectStore(store);
  const cfg = STORES[store];
  if (cfg.auto && (obj[cfg.keyPath] === undefined || obj[cfg.keyPath] === null)) delete obj[cfg.keyPath];
  const key = await req(os.put(obj));
  await txDone(tx);
  obj[cfg.keyPath] = key;
  if (S[store]) upsertMem(store, obj);
  return key;
}

export async function putMany(store, list) {
  if (!list.length) return [];
  const tx = db.transaction(store, 'readwrite');
  const os = tx.objectStore(store);
  const cfg = STORES[store];
  const keys = [];
  for (const obj of list) {
    if (cfg.auto && (obj[cfg.keyPath] === undefined || obj[cfg.keyPath] === null)) delete obj[cfg.keyPath];
    const r = os.put(obj);
    r.onsuccess = () => { obj[cfg.keyPath] = r.result; };
    keys.push(r);
  }
  await txDone(tx);
  if (S[store]) list.forEach((o) => upsertMem(store, o));
  return list.map((o) => o[cfg.keyPath]);
}

export async function del(store, key) {
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).delete(key);
  await txDone(tx);
  if (S[store]) { const k = keyOf(store); S[store] = S[store].filter((x) => x[k] !== key); }
}

export async function delWhere(store, pred) {
  const victims = S[store].filter(pred);
  if (!victims.length) return 0;
  const k = keyOf(store);
  const tx = db.transaction(store, 'readwrite');
  const os = tx.objectStore(store);
  victims.forEach((v) => os.delete(v[k]));
  await txDone(tx);
  const set = new Set(victims.map((v) => v[k]));
  S[store] = S[store].filter((x) => !set.has(x[k]));
  return victims.length;
}

// Ajustes clave-valor
export const kv = (k, def) => (KV[k] === undefined ? def : KV[k]);
export async function kvSet(k, v) {
  KV[k] = v;
  const tx = db.transaction('kv', 'readwrite');
  tx.objectStore('kv').put({ k, v });
  await txDone(tx);
}

// Fotos (Blobs) – no se cargan en memoria, solo bajo demanda
const urlCache = new Map();
export async function putPhoto(k, blob) {
  const tx = db.transaction('photos', 'readwrite');
  tx.objectStore('photos').put({ k, blob });
  await txDone(tx);
  if (urlCache.has(k)) { URL.revokeObjectURL(urlCache.get(k)); urlCache.delete(k); }
}
export async function getPhoto(k) {
  if (!k) return null;
  const tx = db.transaction('photos', 'readonly');
  const row = await req(tx.objectStore('photos').get(k));
  return row ? row.blob : null;
}
export async function delPhoto(k) {
  if (!k) return;
  const tx = db.transaction('photos', 'readwrite');
  tx.objectStore('photos').delete(k);
  await txDone(tx);
  if (urlCache.has(k)) { URL.revokeObjectURL(urlCache.get(k)); urlCache.delete(k); }
}
export function cachedPhotoUrl(k) { return urlCache.get(k) || null; }
export async function photoUrl(k) {
  if (!k) return null;
  if (urlCache.has(k)) return urlCache.get(k);
  const blob = await getPhoto(k);
  if (!blob) return null;
  const u = URL.createObjectURL(blob);
  urlCache.set(k, u);
  return u;
}
