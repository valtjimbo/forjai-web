// ===== Arranque, navegación y eventos globales =====
import { openDB, kv, cachedPhotoUrl, photoUrl } from './db.js';
import { UI, ACTIONS, actions, setRenderer, render, toast, closeModal, selectDate, go, icon } from './ui.js';
import { todayIso, addDays, monthKey } from './util.js';
import * as Today from './screens/today.js';
import * as Nutri from './screens/nutri.js';
import * as Workout from './screens/workout.js';
import * as Body from './screens/body.js';
import * as Calendar from './screens/calendar.js';
import * as Settings from './screens/settings.js';
import { openOnboarding } from './screens/onboarding.js';

const ROUTES = {
  today: Today, nutri: Nutri, add: { view: Nutri.addView }, shopping: { view: Nutri.shoppingView },
  workout: Workout, body: Body, calendar: Calendar, settings: Settings
};
const TAB_OF = { today: 'today', settings: 'today', nutri: 'nutri', add: 'nutri', shopping: 'nutri', workout: 'workout', body: 'body', calendar: 'calendar' };
const TABS = [['today', 'Hoy', 'today'], ['nutri', 'Nutri', 'nutri'], ['workout', 'Entreno', 'workout'], ['body', 'Cuerpo', 'body'], ['calendar', 'Calendario', 'calendar']];

const $view = document.getElementById('view');
const $modals = document.getElementById('modals');
const $tabs = document.getElementById('tabs');
let lastRoute = null;

function hydratePhotos(root) {
  root.querySelectorAll('img[data-photo]').forEach((img) => {
    if (img.getAttribute('src')) return;
    const k = img.dataset.photo; const cached = cachedPhotoUrl(k);
    if (cached) { img.src = cached; return; }
    photoUrl(k).then((u) => { if (u) img.src = u; else img.replaceWith(Object.assign(document.createElement('div'), { className: img.className + ' nophoto', textContent: 'Sin foto' })); });
  });
}

function renderAll() {
  const r = ROUTES[UI.route] ? UI.route : 'today';
  const scr = ROUTES[r];
  const same = lastRoute === r; const y = window.scrollY;
  const modalScroll = {};
  $modals.querySelectorAll('.modal').forEach((m) => { modalScroll[m.dataset.id] = m.querySelector('.modal-card').scrollTop; });
  let html;
  try { html = scr.view(); } catch (e) { console.error(e); html = `<main class="page"><div class="card">Error al mostrar la pantalla: ${String(e.message || e)}</div></main>`; }
  $view.innerHTML = html;
  $modals.innerHTML = UI.modals.map((m) => {
    let inner; try { inner = m.render(); } catch (e) { console.error(e); inner = `<p>Error: ${String(e.message || e)}</p><button class="btn" data-act="modal-close" data-id="${m.id}">Cerrar</button>`; }
    return `<div class="modal ${m.full ? 'full' : ''}" data-id="${m.id}"><div class="modal-card">${inner}</div></div>`;
  }).join('');
  $modals.querySelectorAll('.modal').forEach((m) => { if (modalScroll[m.dataset.id]) m.querySelector('.modal-card').scrollTop = modalScroll[m.dataset.id]; });
  document.body.classList.toggle('modal-open', UI.modals.length > 0);
  const activeTab = TAB_OF[r];
  $tabs.innerHTML = TABS.map(([route, label, ic]) => `<button class="tab ${activeTab === route ? 'on' : ''}" data-act="tab" data-route="${route}">${icon(ic, 23)}<span>${label}</span></button>`).join('');
  window.scrollTo(0, same ? y : 0);
  lastRoute = r;
  hydratePhotos(document);
  if (scr.after) scr.after();
}

function parseHash() {
  const raw = (location.hash || '#/today').replace(/^#\/?/, '');
  const [route, query] = raw.split('?');
  const params = new URLSearchParams(query || '');
  return { route: ROUTES[route] ? route : 'today', params };
}
function onHash() {
  const { route, params } = parseHash();
  if (route === 'add' && !UI.addMeal) { go('nutri'); return; }
  if (route === 'calendar' && UI.route !== 'calendar') UI.calMonth = monthKey(UI.selectedDate);
  if (params.get('checkin') === '1') UI.openCheckIn = true;
  UI.route = route;
  renderAll();
}

async function runAction(fn, el, e) {
  try { const r = await fn(el, e); if (r !== false) render(); }
  catch (err) { console.error(err); toast(err && err.message ? err.message : String(err)); render(); }
}
function setBound(el) {
  const [form, field] = el.dataset.bind.split('.');
  UI.forms[form] = UI.forms[form] || {};
  UI.forms[form][field] = el.type === 'checkbox' ? el.checked : el.value;
}

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) {
    const m = e.target.classList && e.target.classList.contains('modal') ? e.target : null;
    if (m && !m.classList.contains('full')) closeModal(m.dataset.id);
    return;
  }
  const fn = ACTIONS[el.dataset.act]; if (!fn) return;
  if (el.disabled) return;
  e.preventDefault();
  runAction(fn, el, e);
});
document.addEventListener('input', (e) => {
  const el = e.target;
  if (el.dataset && el.dataset.bind) setBound(el);
  if (el.dataset && el.dataset.input && ACTIONS[el.dataset.input]) ACTIONS[el.dataset.input](el, e);
});
document.addEventListener('change', (e) => {
  const el = e.target;
  if (el.dataset && el.dataset.bind) { setBound(el); if (el.dataset.rerender) render(); }
  if (el.dataset && el.dataset.change && ACTIONS[el.dataset.change]) runAction(ACTIONS[el.dataset.change], el, e);
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  const el = e.target;
  if (el.dataset && el.dataset.enter && ACTIONS[el.dataset.enter]) { e.preventDefault(); if (el.dataset.bind) setBound(el); el.blur(); runAction(ACTIONS[el.dataset.enter], el, e); }
});

// Acciones comunes
actions({
  tab: (el) => {
    const r = el.dataset.route;
    if (r === 'calendar') UI.calMonth = monthKey(UI.selectedDate);
    go(r); return false;
  },
  'nav-back': () => { history.back(); return false; },
  'modal-close': (el) => { closeModal(el.dataset.id); return false; },
  'date-prev': () => { selectDate(addDays(UI.selectedDate, -1)); UI.dayOverride = null; },
  'date-next': () => { selectDate(addDays(UI.selectedDate, 1)); UI.dayOverride = null; },
  'date-today': () => { selectDate(todayIso()); UI.dayOverride = null; }
});

// Cambio de día con la app abierta (p. ej. pasada la medianoche)
let knownToday = todayIso();
function checkDayChange() {
  const t = todayIso();
  if (t !== knownToday) { if (UI.selectedDate === knownToday) selectDate(t); knownToday = t; render(); }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkDayChange(); });
setInterval(checkDayChange, 60000);

async function boot() {
  try { await openDB(); }
  catch (e) {
    $view.innerHTML = `<main class="page"><div class="card"><h3>No se pudo abrir la base de datos</h3><p class="muted">${String(e.message || e)}</p><p class="small">Si usas el modo privado de Safari, ábrela en modo normal o desde el icono de la pantalla de inicio.</p></div></main>`;
    return;
  }
  try { UI.persisted = navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : null; } catch { UI.persisted = null; }
  setRenderer(renderAll);
  window.addEventListener('hashchange', onHash);
  onHash();
  if (!kv('onboardingDone')) openOnboarding();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('./sw.js').catch(() => {});
}
boot();
