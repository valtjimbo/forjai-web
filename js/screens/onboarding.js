// ===== Tutorial de bienvenida =====
import { kvSet } from '../db.js';
import { UI, actions, icon, openModal, closeModal } from '../ui.js';

const PAGES = [
  { ic: 'spark', color: '#00E5FF', title: 'Bienvenido a ForjAI', body: 'Tu centro todo-en-uno para nutrición, entrenamiento, check-ins corporales y evolución con IA.', tip: 'Diseñado para usarse en pocos segundos al día.' },
  { ic: 'share', color: '#64D2FF', title: 'Instálala como app', body: 'En iPhone: Safari → botón Compartir → «Añadir a pantalla de inicio». Ábrela siempre desde ese icono.', tip: 'Tus datos se guardan solo en este móvil: haz copias desde Ajustes.' },
  { ic: 'gear', color: '#FA114F', title: '1. Prepara tus planes', body: 'Toca el engranaje de Hoy: añade tu API Key de Google Gemini e importa tus PDFs de nutrición y entreno.', tip: 'Con eso la IA podrá analizar comidas y progreso.' },
  { ic: 'today', color: '#30D158', title: '2. Panel de Hoy', body: 'Marca cómo te encuentras, lee el consejo del coach y registra comidas o entrenos escribiendo o dictando una frase.', tip: 'La IA te enseña lo que ha entendido antes de guardarlo.' },
  { ic: 'nutri', color: '#FA114F', title: '3. Nutri', body: 'Tu plan del día aparece como checklist: un toque y registrado. Si comiste otra cosa, foto + IA. El carrito abre tu lista de la compra.', tip: 'Semana o mes con los días reales del mes.' },
  { ic: 'workout', color: '#64D2FF', title: '4. Entreno guiado y CrossFit', body: 'Sigue tu rutina, registra pesos y series, o sube la captura del WOD y la IA lo lee por ti.', tip: 'También pádel, running, snow… y puedes rellenar días pasados.' },
  { ic: 'body', color: '#FF9F0A', title: '5. Cuerpo y Check-in', body: 'Sube tus 4 fotos y peso cada semana para seguir tu evolución y recibir la valoración global de la IA.', tip: 'Mantén las mismas condiciones de luz cada semana.' },
  { ic: 'calendar', color: '#30D158', title: '6. Calendario y ¡listo!', body: 'Cada día divide en diagonal tu cumplimiento en nutrición (↖) y deporte (↘). El día elegido se sincroniza con Nutri y Entreno.', tip: 'Puedes volver a ver esta guía desde Ajustes.' }
];

function dialog() {
  const i = UI.onbPage || 0; const p = PAGES[i]; const last = i === PAGES.length - 1;
  return `<div class="onb"><div class="row-end"><button class="btn btn-text c-muted" data-act="onb-finish">Saltar</button></div>
    <div class="onb-body"><div class="onb-ic" style="background:${p.color}29;color:${p.color}">${icon(p.ic, 40)}</div>
    <h2>${p.title}</h2><p>${p.body}</p><small style="color:${p.color}">${p.tip}</small></div>
    <div class="onb-dots">${PAGES.map((_, k) => `<button class="${k === i ? 'on' : ''}" data-act="onb-go" data-i="${k}" aria-label="Página ${k + 1}"></button>`).join('')}</div>
    <div class="row2">${i > 0 ? '<button class="btn btn-ghost" data-act="onb-prev">Atrás</button>' : '<span></span>'}<button class="btn btn-red" data-act="${last ? 'onb-finish' : 'onb-next'}">${last ? '¡Empezar!' : 'Siguiente'}</button></div></div>`;
}
export function openOnboarding() { UI.onbPage = 0; openModal('onboarding', dialog, { full: true }); }

actions({
  'onb-next': () => { UI.onbPage = Math.min(PAGES.length - 1, (UI.onbPage || 0) + 1); },
  'onb-prev': () => { UI.onbPage = Math.max(0, (UI.onbPage || 0) - 1); },
  'onb-go': (el) => { UI.onbPage = +el.dataset.i; },
  'onb-finish': async () => { await kvSet('onboardingDone', true); closeModal('onboarding', true); }
});
