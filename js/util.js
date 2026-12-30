// ===== Utilidades generales (fechas locales, formato, escape HTML) =====
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const pad = (n) => String(n).padStart(2, '0');

// Fechas SIEMPRE en hora local del móvil (nunca toISOString, que es UTC)
export function isoOf(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
export const todayIso = () => isoOf(new Date());
export function parseIso(iso) {
  const [y, m, d] = String(iso).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0);
}
export function isValidIso(iso) { return /^\d{4}-\d{2}-\d{2}$/.test(String(iso || '')) && !isNaN(parseIso(iso).getTime()); }
export function addDays(iso, n) { const d = parseIso(iso); d.setDate(d.getDate() + n); return isoOf(d); }
export function dowNum(iso) { const g = parseIso(iso).getDay(); return g === 0 ? 7 : g; } // Lunes=1 … Domingo=7
export function mondayOf(iso) { return addDays(iso, 1 - dowNum(iso)); }
export function monthKey(iso) { return String(iso).slice(0, 7); }
export function addMonths(ym, n) { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + n, 1, 12); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; }
export function daysInMonth(ym) { const [y, m] = ym.split('-').map(Number); return new Date(y, m, 0).getDate(); }
export function diffDays(aIso, bIso) { return Math.round((parseIso(bIso) - parseIso(aIso)) / 86400000); }
export function atLocalTime(iso, h, m = 0) { const d = parseIso(iso); d.setHours(h, m, 0, 0); return d.getTime(); }

export const DOW_KEYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];
export const DOW_ES = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
export const MONTHS_ES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export const MONTHS_SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'];
export const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

export function fmtShort(iso) { const d = parseIso(iso); return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`; }
export function fmtLong(iso) { const d = parseIso(iso); return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}`; }
export function fmtDow(iso) { return DOW_ES[dowNum(iso) - 1]; }
export function fmtDayLabel(iso) { return `${fmtDow(iso)} ${fmtShort(iso)}`; }
export function fmtMonthTitle(ym) { const [y, m] = ym.split('-').map(Number); return `${cap(MONTHS_ES[m - 1])} ${y}`; }
export function relLabel(iso) {
  const t = todayIso();
  if (iso === t) return 'Hoy';
  if (iso === addDays(t, -1)) return 'Ayer';
  if (iso === addDays(t, 1)) return 'Mañana';
  return fmtDayLabel(iso);
}
export function fmtDateTime(ms) { const d = new Date(ms); return `${fmtLong(isoOf(d))} ${pad(d.getHours())}:${pad(d.getMinutes())}`; }

// Números
export const num = (v, def = 0) => { const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : def; };
export const int = (v, def = 0) => { const n = Math.round(num(v, NaN)); return Number.isFinite(n) ? n : def; };
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export function fmt1(v) { const n = num(v); return n.toLocaleString('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 }); }
export function fmtKg(v) { const n = Math.round(num(v) * 100) / 100; return Number.isInteger(n) ? String(n) : String(n).replace(/(\.\d)\d$/, '$1'); }
export function kgPlain(v) { const n = Math.round(num(v) * 100) / 100; return Number.isInteger(n) ? String(n) : String(n); }
export function parseKgInput(raw) {
  const c = String(raw ?? '').trim().replace(',', '.').replace(/[^0-9.]/g, '');
  if (!c) return null; const v = parseFloat(c);
  return Number.isFinite(v) && v > 0 && v < 1000 ? v : null;
}
export function firstIntFromReps(t) { const m = String(t ?? '').match(/\d+/); return m ? parseInt(m[0], 10) : 10; }
export const sum = (arr, f = (x) => x) => arr.reduce((a, x) => a + (num(f(x)) || 0), 0);
export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id' + Date.now().toString(36) + Math.random().toString(36).slice(2));
export function stripAccents(s) { return String(s ?? '').normalize('NFD').replace(/\p{M}+/gu, ''); }

// Archivos
export function fileToBase64(file) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(',')[1] || '');
    r.onerror = () => rej(new Error('No se pudo leer el archivo'));
    r.readAsDataURL(file);
  });
}
export function blobToDataUrl(blob) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(blob); });
}
export async function dataUrlToBlob(dataUrl) { const r = await fetch(dataUrl); return r.blob(); }

/** Reduce una foto (respetando la orientación EXIF) y la devuelve como JPEG Blob. */
export async function compressImage(file, maxDim = 1280, quality = 0.85) {
  let src;
  try { src = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch {
    src = await new Promise((res, rej) => {
      const img = new Image(); const url = URL.createObjectURL(file);
      img.onload = () => { URL.revokeObjectURL(url); res(img); };
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('Formato de imagen no compatible')); };
      img.src = url;
    });
  }
  const w = src.width, h = src.height;
  const scale = Math.min(1, maxDim / Math.max(w, h));
  const cw = Math.max(1, Math.round(w * scale)), ch = Math.max(1, Math.round(h * scale));
  const canvas = document.createElement('canvas'); canvas.width = cw; canvas.height = ch;
  canvas.getContext('2d').drawImage(src, 0, 0, cw, ch);
  if (src.close) src.close();
  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('No se pudo procesar la foto'))), 'image/jpeg', quality));
}
export async function blobToBase64(blob) { return (await blobToDataUrl(blob)).split(',')[1] || ''; }
