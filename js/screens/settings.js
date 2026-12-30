// ===== AJUSTES Y PLANES (solo accesible desde el engranaje de Hoy) =====
import { S, kv, kvSet } from '../db.js';
import * as D from '../domain.js';
import * as SV from '../services.js';
import { DEFAULT_MODEL } from '../ai.js';
import { UI, actions, icon, header, spinner, toast, openModal, closeModal, F, bind, val, resetForm, busy, isBusy, back, backBtn, fileBtn } from '../ui.js';
import { esc, todayIso, addDays, fmtLong, int, num, fmtDateTime, DOW_KEYS, DOW_ES } from '../util.js';
import { openOnboarding } from './onboarding.js';

const fmtRange = (p) => `${esc(p.startDateIso)} → ${esc(p.endDateIso)}`;

function apiSection() {
  const key = kv('apiKey', '');
  const masked = key ? (key.length > 8 ? `${key.slice(0, 4)}••••••••${key.slice(-3)}` : '••••••••') : '';
  return `<div class="card stack-sm"><div class="row-between"><span class="kicker c-cyan">${icon('spark', 15)} Motor de IA (Google Gemini)</span>${key ? '<small class="c-green">Configurada ✓</small>' : ''}</div>
    ${key ? `<small class="muted">Clave actual almacenada: ${esc(masked)}</small>` : '<small class="muted">Consíguela gratis en aistudio.google.com → Get API key. Se guarda solo en este móvil.</small>'}
    <label class="fld"><span>Gemini API Key</span><input type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="AIza…" ${bind('api.key')} value="${val('api', 'key')}"></label>
    <div class="row2"><button class="btn btn-cyan" data-act="api-save">${key ? 'Actualizar API Key' : 'Guardar API Key'}</button>${key ? '<button class="btn btn-ghost" data-act="api-del">Eliminar</button>' : ''}</div>
    <details><summary class="small muted">Avanzado: modelo de IA</summary><label class="fld"><span>Modelo (por defecto ${DEFAULT_MODEL})</span><input type="text" autocapitalize="off" spellcheck="false" placeholder="${DEFAULT_MODEL}" ${bind('api.model')} value="${val('api', 'model')}"></label><button class="btn btn-ghost btn-sm" data-act="model-save">Guardar modelo</button></details>
  </div>`;
}

function activePlans() {
  const today = todayIso();
  const np = D.findPlanForDate(today); const wp = D.findWorkoutPlanForDate(today);
  return `${np ? `<div class="card stack-sm" style="border-color:#FA114F55"><span class="kicker c-red">PLAN NUTRICIÓN ACTIVO</span><b>${esc(np.name)}</b><small class="muted">${fmtRange(np)}</small>
      <small class="c-cyan">${np.dailyCalories} kcal · P:${np.dailyProteinGrams}g C:${np.dailyCarbsGrams}g G:${np.dailyFatGrams}g</small>
      <button class="btn btn-ghost btn-sm" data-act="plan-view" data-id="${np.id}">Ver calendario semanal (${(np.meals || []).length} platos)</button></div>` : ''}
    ${wp ? `<div class="card stack-sm" style="border-color:#30D15855"><span class="kicker c-green">PLAN ENTRENO ACTIVO</span><b>${esc(wp.name)}</b><small class="muted">${fmtRange(wp)}</small>
      <small class="c-cyan">Objetivo semanal: ${wp.weeklyTargetDays} sesiones (reseteo cada lunes)</small>
      <button class="btn btn-ghost btn-sm" data-act="routine-view" data-id="${wp.id}">Ver rutina completa (${(wp.days || []).length} días)</button></div>` : ''}`;
}

function newPlanSection() {
  const f = F('newPlan', { type: 'NUTRI', name: '', start: todayIso(), end: addDays(todayIso(), 30) });
  const loading = isBusy('importPlan');
  return `<div class="card stack-sm"><span class="kicker">${icon('file', 15)} Añadir Nuevo Plan (PDF)</span>
    <div class="seg"><button class="${f.type === 'NUTRI' ? 'on' : ''}" data-act="np-type" data-type="NUTRI">Nutrición</button><button class="${f.type === 'WORKOUT' ? 'on' : ''}" data-act="np-type" data-type="WORKOUT">Entrenamiento</button></div>
    <label class="fld"><span>${f.type === 'NUTRI' ? 'Nombre del plan (ej: Bulk Enero - Febrero)' : 'Nombre rutina (ej: Rutina Enero - Readaptación)'}</span><input type="text" ${bind('newPlan.name')} value="${val('newPlan', 'name')}"></label>
    <div class="row2"><label class="fld"><span>Inicio</span><input type="date" ${bind('newPlan.start')} value="${val('newPlan', 'start')}"></label><label class="fld"><span>Fin</span><input type="date" ${bind('newPlan.end')} value="${val('newPlan', 'end')}"></label></div>
    ${fileBtn(`${icon('file', 18)} ${UI.pdfFile ? esc(UI.pdfFile.name) : 'Seleccionar archivo PDF'}`, 'np-pdf', { accept: 'application/pdf' })}
    ${UI.pdfFile ? '<small class="c-green">PDF seleccionado listo para importar</small>' : ''}
    <button class="btn btn-red" data-act="np-import" ${!UI.pdfFile || loading ? 'disabled' : ''}>${loading ? spinner() + ' Analizando PDF con IA...' : f.type === 'NUTRI' ? 'Guardar Plan Nutricional' : 'Guardar Rutina y Precargar Ejercicios'}</button>
    ${f.type === 'NUTRI' ? '<small class="muted">Al guardar el plan se genera también la lista de la compra (carrito en Nutri).</small>' : ''}
  </div>`;
}

function historySection(store) {
  const list = store === 'plans' ? D.plansSorted() : D.workoutPlansSorted();
  const title = store === 'plans' ? `Histórico de Planes Nutrición (${list.length})` : `Histórico de Rutinas (${list.length})`;
  if (!list.length) return `<div class="sec-label">${title}</div><p class="muted small">Sin planes todavía.</p>`;
  return `<div class="sec-label">${title}</div>${list.map((p) => `<div class="card stack-sm"><b>${esc(p.name)}</b>
    <small class="muted">${store === 'plans' ? `${fmtRange(p)}` : `${fmtRange(p)} · ${p.weeklyTargetDays} días/sem`}</small>
    ${store === 'plans' ? `<small class="c-cyan">${p.dailyCalories} kcal · P:${p.dailyProteinGrams}g C:${p.dailyCarbsGrams}g G:${p.dailyFatGrams}g · ${(p.meals || []).length} platos</small>` : ''}
    <div class="row3"><button class="btn btn-ghost btn-sm" data-act="${store === 'plans' ? 'plan-view' : 'routine-view'}" data-id="${p.id}">${store === 'plans' ? 'Ver platos' : 'Ver rutina'}</button>
    <button class="btn btn-ghost btn-sm" data-act="plan-edit" data-store="${store}" data-id="${p.id}">Editar fechas</button>
    <button class="btn btn-ghost btn-sm c-red" data-act="plan-del" data-store="${store}" data-id="${p.id}">Eliminar</button></div></div>`).join('')}`;
}

function goalsSection() {
  const fld = (k, l, m = 'numeric') => `<label class="fld"><span>${l}</span><input type="number" inputmode="${m}" ${bind('goals.' + k)} value="${val('goals', k)}"></label>`;
  return `<div class="card stack-sm"><span class="kicker">Perfil y Objetivos por Defecto</span><small class="muted">Se usan cuando no hay un plan nutricional activo ese día.</small>
    <div class="grid2">${fld('dailyCalories', 'Kcal defecto')}${fld('dailyProteinGrams', 'Prot (g)')}${fld('dailyCarbsGrams', 'Carb (g)')}${fld('dailyFatGrams', 'Gras (g)')}${fld('bodyWeightKg', 'Peso corporal (kg)', 'decimal')}${fld('heightCm', 'Altura (cm)')}</div>
    <button class="btn btn-green" data-act="goals-save">Guardar Perfil y Objetivos</button></div>`;
}

function remindersSection() {
  return `<details class="card"><summary><span class="kicker c-amber">${icon('bell', 15)} Recordatorios (notificaciones)</span></summary>
    <div class="stack-sm small">
      <p>En iPhone una web instalada no puede programar avisos por sí sola. Créalos una vez con la app <b>Atajos</b> (vienen con el iPhone) y funcionan siempre, aunque no abras ForjAI:</p>
      <ol><li>Atajos → pestaña <b>Automatización</b> → <b>+</b> → <b>Hora del día</b>.</li>
      <li>Elige la hora y la repetición, marca <b>Ejecutar inmediatamente</b>.</li>
      <li>Acción <b>Mostrar notificación</b> con el texto del aviso.</li></ol>
      <p>Avisos recomendados (los mismos que la app Android):</p>
      <ul><li>🌙 <b>Diario 21:00</b>: «¿Has registrado tus comidas y tu entreno de hoy?»</li>
      <li>💧 <b>Diario 12:00 y 17:30</b>: «Hidrátate: bebe un vaso de agua»</li>
      <li>📸 <b>Lunes 22:00</b> (semanal): «Check-in semanal: sube peso y fotos en Cuerpo»</li></ul>
      <p class="muted">Además, los lunes ForjAI te muestra un aviso en Hoy si te falta el check-in.</p>
    </div></details>`;
}

function backupSection() {
  const last = kv('lastBackupAt', 0);
  return `<div class="card stack-sm"><span class="kicker">${icon('download', 15)} Copia de Seguridad Integral (JSON)</span>
    <small class="muted">Exporta e importa planes de nutrición, comidas, rutinas, pesos levantados, CrossFit, ánimo, valoraciones IA y listas de la compra. Es compatible con la app Android: puedes pasar tus datos de un móvil a otro.</small>
    <label class="toggle-row"><input type="checkbox" ${bind('backup.photos')} ${F('backup', { photos: false }).photos ? 'checked' : ''}><span>Incluir fotos corporales (archivo más pesado)</span></label>
    <div class="row2"><button class="btn btn-ghost" data-act="backup-export" ${isBusy('export') ? 'disabled' : ''}>${isBusy('export') ? spinner() : icon('download', 18)} Exportar Todo</button>
    ${fileBtn(`${icon('upload', 18)} Importar Todo`, 'backup-import', { accept: 'application/json,.json,text/plain' })}</div>
    <small class="muted">${last ? `Última copia: ${esc(fmtDateTime(last))}` : 'Aún no has hecho ninguna copia.'}</small></div>`;
}

export function view() {
  F('api', () => ({ key: '', model: kv('model', '') }));
  F('goals', () => { const g = D.fallbackGoals(); return { dailyCalories: String(g.dailyCalories), dailyProteinGrams: String(g.dailyProteinGrams), dailyCarbsGrams: String(g.dailyCarbsGrams), dailyFatGrams: String(g.dailyFatGrams), bodyWeightKg: String(g.bodyWeightKg), heightCm: String(g.heightCm) }; });
  return `${header('Ajustes y Planes', '', backBtn('settings-back'))}
  <main class="page stack">
    ${apiSection()}
    ${activePlans()}
    ${newPlanSection()}
    ${historySection('plans')}
    ${historySection('workoutPlans')}
    ${goalsSection()}
    ${remindersSection()}
    ${backupSection()}
    <button class="btn btn-ghost" data-act="tutorial">Ver tutorial de bienvenida</button>
    <p class="muted small center">ForjAI Web · Tus datos se guardan solo en este dispositivo${UI.persisted === false ? ' (almacenamiento no persistente: haz copias a menudo)' : ''}.</p>
  </main>`;
}

// ---------- Modales de planes ----------
function planMealsDialog() {
  const p = S.plans.find((x) => x.id === UI.viewPlanId); if (!p) return '';
  const groups = [...DOW_KEYS.map((k, i) => ({ k, label: DOW_ES[i] })), { k: 'ALL', label: 'Todos los días' }];
  const html = groups.map((g) => {
    const items = (p.meals || []).filter((m) => (g.k === 'ALL' ? D.isDailyItem(m) : D.planDayMatches(m.dayOfWeek, DOW_KEYS.indexOf(g.k) + 1))).sort((a, b) => D.catOrder(D.planCategoryOf(a.category)) - D.catOrder(D.planCategoryOf(b.category)));
    if (!items.length) return '';
    return `<div class="card stack-sm"><div class="row-between"><b class="c-red">${g.label}</b><small class="muted">${items.reduce((a, m) => a + (m.calories || 0), 0)} kcal total</small></div>
      ${items.map((m) => `<div><small class="kicker muted">${esc(D.catLabel(D.planCategoryOf(m.category)))}</small><div class="small">${esc(m.dishName)}</div><small class="c-cyan">${m.calories} kcal · P:${Math.round(m.proteinGrams)}g C:${Math.round(m.carbsGrams)}g G:${Math.round(m.fatGrams)}g</small></div>`).join('')}</div>`;
  }).join('');
  return `<div class="row-between"><h3>${esc(p.name)}</h3><button class="icon-btn" data-act="modal-close" data-id="planview">${icon('close')}</button></div><div class="stack-sm">${html || '<p class="muted">Este plan no tiene platos.</p>'}</div>`;
}
function routineDialog() {
  const p = S.workoutPlans.find((x) => x.id === UI.viewPlanId); if (!p) return '';
  return `<div class="row-between"><h3>${esc(p.name)}</h3><button class="icon-btn" data-act="modal-close" data-id="routine">${icon('close')}</button></div>
  <div class="stack-sm">${(p.days || []).map((d) => `<div class="card stack-sm"><b class="c-green">DÍA ${d.dayNumber} · ${esc(d.title.toUpperCase())}</b>
    ${d.warmupNotes ? `<small class="muted">Calentamiento: ${esc(d.warmupNotes)}</small>` : ''}
    ${d.blocks.map((b) => `<div><small class="kicker c-cyan">${esc(b.blockName)} (Descanso: ${b.restSeconds}s)</small>${b.exercises.map((ex) => `<div class="small">• ${esc(ex.variants.map((v) => v.displayName).join(' / '))} <span class="muted">${ex.targetSets}×${esc(ex.targetReps)} (${esc(ex.targetRir)})${ex.variants[0]?.suggestedStartKg != null ? ` · Inicio: ${ex.variants[0].suggestedStartKg}kg` : ''}${ex.variants[0]?.previousPeakKg != null ? ` · Pico ant: ${ex.variants[0].previousPeakKg}kg` : ''}</span></div>`).join('')}</div>`).join('')}
    ${d.finisherNotes ? `<small class="muted">Finisher: ${esc(d.finisherNotes)}</small>` : ''}</div>`).join('')}</div>`;
}
function editPlanDialog() {
  return `<h3>Editar Plan</h3><label class="fld"><span>Nombre del plan</span><input type="text" ${bind('editPlan.name')} value="${val('editPlan', 'name')}"></label>
  <div class="row2"><label class="fld"><span>Inicio</span><input type="date" ${bind('editPlan.start')} value="${val('editPlan', 'start')}"></label><label class="fld"><span>Fin</span><input type="date" ${bind('editPlan.end')} value="${val('editPlan', 'end')}"></label></div>
  <small class="muted">Si las fechas se solapan con otro plan, ese otro se recorta automáticamente.</small>
  <div class="modal-actions"><button class="btn btn-text" data-act="modal-close" data-id="editplan">Cancelar</button><button class="btn btn-green" data-act="plan-edit-save">Guardar</button></div>`;
}

async function shareOrDownload(text, filename) {
  const blob = new Blob([text], { type: 'application/json' });
  const file = new File([blob], filename, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: filename }); return true; } catch (e) { if (e && e.name === 'AbortError') return false; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  return true;
}

actions({
  'settings-back': () => { resetForm('api'); resetForm('goals'); back('today'); return false; },
  'api-save': async () => {
    const k = String(F('api').key || '').trim();
    if (!k) { toast('Pega tu API Key primero'); return false; }
    await kvSet('apiKey', k); F('api').key = ''; toast('API Key de Gemini guardada correctamente');
  },
  'api-del': async () => { if (!confirm('¿Eliminar la API Key?')) return false; await kvSet('apiKey', ''); toast('API Key eliminada'); },
  'model-save': async () => { await kvSet('model', String(F('api').model || '').trim()); toast('Modelo guardado'); },
  'np-type': (el) => { F('newPlan').type = el.dataset.type; },
  'np-pdf': (el) => { UI.pdfFile = el.files?.[0] || null; el.value = ''; },
  'np-import': () => busy('importPlan', async () => {
    const f = F('newPlan'); if (!UI.pdfFile) return;
    if (!f.start || !f.end) { toast('Indica fecha de inicio y fin'); return; }
    if (f.type === 'NUTRI') await SV.importNutritionPlan(UI.pdfFile, f.name, f.start, f.end);
    else await SV.importWorkoutPlan(UI.pdfFile, f.name, f.start, f.end);
    UI.pdfFile = null; f.name = '';
  }),
  'plan-view': (el) => { UI.viewPlanId = +el.dataset.id; openModal('planview', planMealsDialog); return false; },
  'routine-view': (el) => { UI.viewPlanId = +el.dataset.id; openModal('routine', routineDialog); return false; },
  'plan-edit': (el) => {
    const store = el.dataset.store; const p = S[store].find((x) => x.id === +el.dataset.id); if (!p) return false;
    UI.editPlan = { store, id: p.id }; resetForm('editPlan'); F('editPlan', { name: p.name, start: p.startDateIso, end: p.endDateIso });
    openModal('editplan', editPlanDialog); return false;
  },
  'plan-edit-save': async () => {
    const { store, id } = UI.editPlan || {}; const p = store && S[store].find((x) => x.id === id); if (!p) return;
    const f = F('editPlan'); if (!f.start || !f.end) { toast('Indica las dos fechas'); return false; }
    await SV.updatePlanMeta(store, p, f.name, f.start, f.end); closeModal('editplan', true);
  },
  'plan-del': async (el) => {
    const store = el.dataset.store; const p = S[store].find((x) => x.id === +el.dataset.id);
    if (p && confirm(`¿Eliminar "${p.name}" del histórico?`)) await SV.deletePlan(store, p);
  },
  'goals-save': async () => {
    const f = F('goals');
    await SV.saveFallbackGoals({ dailyCalories: int(f.dailyCalories, 2800), dailyProteinGrams: int(f.dailyProteinGrams, 160), dailyCarbsGrams: int(f.dailyCarbsGrams, 370), dailyFatGrams: int(f.dailyFatGrams, 78), bodyWeightKg: num(f.bodyWeightKg, 78), heightCm: int(f.heightCm, 186) });
  },
  'backup-export': () => busy('export', async () => {
    const r = await SV.exportBackup(!!F('backup').photos);
    if (await shareOrDownload(r.text, r.filename)) toast(r.summary);
  }),
  'backup-import': (el) => {
    const file = el.files?.[0]; el.value = ''; if (!file) return false;
    return busy('import', async () => { const msg = await SV.importBackup(await file.text()); resetForm('goals'); toast(msg); });
  },
  'tutorial': () => { openOnboarding(); return false; }
});
