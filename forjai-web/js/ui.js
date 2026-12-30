// ===== Núcleo de interfaz: estado de pantalla, acciones, modales, iconos y componentes =====
import { todayIso, monthKey, esc, relLabel, clamp } from './util.js';

export const UI = {
  route: 'today',
  selectedDate: todayIso(),      // Día COMPARTIDO por Nutri, Entreno y Calendario
  calMonth: monthKey(todayIso()),
  forms: {},
  busy: {},
  modals: [],
  editingSessionId: null,        // entreno completado abierto en el editor
  freshPastSessionId: null,
  quick: null,                   // entrada rápida (voz/texto)
  wod: null,                     // borrador de WOD de CrossFit
  addMeal: null                  // contexto de la pantalla Añadir comida
};

let renderer = () => {};
export function setRenderer(fn) { renderer = fn; }
export function render() { renderer(); }

export const ACTIONS = {};
export function actions(obj) { Object.assign(ACTIONS, obj); }

export function F(key, init) {
  if (!UI.forms[key]) UI.forms[key] = typeof init === 'function' ? init() : { ...(init || {}) };
  return UI.forms[key];
}
export function resetForm(key) { delete UI.forms[key]; }
export const bind = (path) => `data-bind="${esc(path)}"`;
export const val = (form, field) => esc(UI.forms[form]?.[field] ?? '');

let toastTimer = null;
export function toast(msg) {
  if (!msg) return;
  let el = document.getElementById('toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; document.body.appendChild(el); }
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), Math.min(6000, 2200 + msg.length * 35));
}

export function openModal(id, renderFn, opts = {}) {
  UI.modals = UI.modals.filter((m) => m.id !== id);
  UI.modals.push({ id, render: renderFn, full: !!opts.full, onClose: opts.onClose });
  render();
}
export function closeModal(id, silent = false) {
  const m = UI.modals.find((x) => x.id === id);
  UI.modals = UI.modals.filter((x) => x.id !== id);
  if (m && m.onClose && !silent) m.onClose();
  render();
}
export const isModalOpen = (id) => UI.modals.some((m) => m.id === id);

export async function busy(key, fn) {
  if (UI.busy[key]) return undefined;
  UI.busy[key] = true; render();
  try { return await fn(); }
  catch (e) { toast(e && e.message ? e.message : String(e)); return undefined; }
  finally { delete UI.busy[key]; render(); }
}
export const isBusy = (key) => !!UI.busy[key];

export function go(route) {
  const target = '#/' + route;
  if (location.hash === target) render(); else location.hash = target;
}
/** Vuelve a la pantalla desde la que se abrió una subpantalla (Añadir comida, Compra, Ajustes). */
export function back(fallback = 'today') { const r = UI.returnTo || fallback; UI.returnTo = null; go(r); }
export function openSub(route) { UI.returnTo = UI.route; go(route); }
export function selectDate(iso) { UI.selectedDate = iso; UI.calMonth = monthKey(iso); }

// ---------- Iconos (SVG en línea) ----------
const P = {
  today: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  nutri: '<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3zm0 0v7"/>',
  workout: '<path d="M6.5 6.5v11M17.5 6.5v11M3.5 9.5v5M20.5 9.5v5M6.5 12h11"/>',
  body: '<circle cx="12" cy="4.5" r="2"/><path d="M5 8.5h14M12 8.5v6.5M8.5 21.5l3.5-6.5 3.5 6.5"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  left: '<path d="M15 18 9 12l6-6"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  back: '<path d="M19 12H5M12 19l-7-7 7-7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  close: '<path d="M18 6 6 18M6 6l12 12"/>',
  camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>',
  mic: '<path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v4"/>',
  send: '<path d="M22 2 11 13M22 2l-7 20-4-9-9-4z"/>',
  refresh: '<path d="M23 4v6h-6"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>',
  cart: '<circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/>',
  trash: '<path d="M3 6h18M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  play: '<path d="M6 3l14 9-14 9z"/>',
  timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M9 2h6"/>',
  flame: '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>',
  compare: '<path d="M12 3v18"/><rect x="3" y="6" width="6" height="12" rx="1"/><rect x="15" y="6" width="6" height="12" rx="1"/>',
  trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>',
  spark: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
  video: '<rect x="2" y="5" width="15" height="14" rx="2"/><path d="m17 10 5-3v10l-5-3"/>',
  circle: '<circle cx="12" cy="12" r="9"/>',
  checkCircle: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 0 1-3.46 0"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
  share: '<path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8M16 6l-4-4-4 4M12 2v13"/>'
};
export function icon(name, size = 22, extra = '') {
  return `<svg class="ic ${extra}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ''}</svg>`;
}
export const spinner = (size = 18) => `<span class="spin" style="width:${size}px;height:${size}px"></span>`;

// ---------- Componentes reutilizables ----------
/** Anillo de progreso (como los de Apple Fitness). */
export function ring(progress, color, size = 54, stroke = 6, center = '') {
  const r = (size - stroke) / 2; const c = 2 * Math.PI * r;
  const p = clamp(Number(progress) || 0, 0, 1);
  return `<div class="ring" style="width:${size}px;height:${size}px">
    <svg width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" stroke="${color}" stroke-opacity=".18" stroke-width="${stroke}" fill="none"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" stroke="${color}" stroke-width="${stroke}" fill="none" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - p)}" transform="rotate(-90 ${size / 2} ${size / 2})"/></svg>
    <div class="ring-center">${center}</div></div>`;
}
export function miniBar(label, cur, target, color) {
  const p = clamp(cur / Math.max(1, target), 0, 1);
  return `<div class="minibar"><span class="mb-l" style="color:${color}">${label}</span><div class="mb-track"><div class="mb-fill" style="width:${p * 100}%;background:${color}"></div></div><span class="mb-v">${cur}/${target}g</span></div>`;
}
/** Selector de día compartido (Nutri / Entreno) con botón Hoy. */
export function sharedDateBar(extraRight = '') {
  const iso = UI.selectedDate; const isToday = iso === todayIso();
  return `<div class="datebar-row"><div class="datebar">
    <button class="icon-btn" data-act="date-prev" aria-label="Día anterior">${icon('left')}</button>
    <div class="datebar-label"><b>${esc(relLabel(iso))}</b>${isToday ? '' : `<small>${esc(iso.split('-').reverse().join('/'))}</small>`}</div>
    <button class="icon-btn" data-act="date-next" aria-label="Día siguiente">${icon('right')}</button>
    <button class="pill ${isToday ? 'pill-muted' : 'pill-red'}" data-act="date-today">Hoy</button>
  </div>${extraRight}</div>`;
}
export function emptyState(text, extra = '') { return `<div class="card empty">${text}${extra}</div>`; }
export function header(title, sub = '', left = '', right = '') {
  return `<header class="topbar">${left}<div class="topbar-title"><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}</div><div class="topbar-actions">${right}</div></header>`;
}
export const backBtn = (act = 'nav-back') => `<button class="icon-btn" data-act="${act}" aria-label="Volver">${icon('back')}</button>`;
export function btn(label, act, cls = 'btn', attrs = '') { return `<button class="${cls}" data-act="${act}" ${attrs}>${label}</button>`; }
/** Botón que abre la cámara o la galería (input file oculto). */
export function fileBtn(label, change, { accept = 'image/*', capture = false, multiple = false, cls = 'btn btn-ghost', data = '' } = {}) {
  return `<label class="${cls} file-btn">${label}<input type="file" accept="${accept}" ${capture ? 'capture="environment"' : ''} ${multiple ? 'multiple' : ''} data-change="${change}" ${data} hidden></label>`;
}
