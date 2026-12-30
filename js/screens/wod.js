// ===== CROSSFIT: registrar el WOD desde capturas con IA, confirmar pesos/resultados, histórico y PRs =====
import * as D from '../domain.js';
import * as SV from '../services.js';
import { UI, actions, icon, spinner, toast, openModal, closeModal, fileBtn, render } from '../ui.js';
import { esc, todayIso, fmtShort, fmtDayLabel, kgPlain, compressImage, parseKgInput } from '../util.js';

export function entryCard(prominent) {
  return `<div class="card stack-sm ${prominent ? 'cf-prominent' : ''}">
    <div class="kicker c-amber">CROSSFIT · WOD DEL DÍA</div>
    <p class="small muted">La IA lee bloques, ejercicios, repeticiones y pesos. Tú solo confirmas pesos y resultado.</p>
    <div class="row2"><button class="btn ${prominent ? 'btn-amber' : 'btn-ghost'}" data-act="wod-new">${icon('camera', 18)} Registrar WOD</button><button class="btn btn-ghost" data-act="wod-marks">${icon('trophy', 18)} Mis marcas</button></div>
  </div>`;
}
export function openFlow() { openModal('wod', wodDialog, { full: true, onClose: () => { UI.wod = null; } }); }

function thumbs(d) {
  if (!d.images.length) return '';
  if (!d.thumbUrls || d.thumbUrls.length !== d.images.length) d.thumbUrls = d.images.map((b) => URL.createObjectURL(b));
  return `<div class="thumbs">${d.thumbUrls.map((u, i) => `<div class="thumb"><img src="${u}" alt="Captura ${i + 1}"><span>✓ Captura ${i + 1}</span><button class="icon-btn sm over" data-act="wod-img-del" data-i="${i}" aria-label="Quitar">${icon('close', 16)}</button></div>`).join('')}</div>`;
}

function movementBlock(mv, pi, mi) {
  const p = `parts.${pi}.movements.${mi}`;
  const hist = mv.isWeighted ? (mv.lastWeightKg != null || mv.bestKg != null
    ? `<small class="c-cyan">${mv.lastWeightKg != null ? `Último: ${kgPlain(mv.lastWeightKg)} kg${mv.lastDateIso ? ` (${esc(fmtShort(mv.lastDateIso))})` : ''}` : ''}${mv.bestKg != null ? ` · Mejor: ${kgPlain(mv.bestKg)} kg` : ''}</small>`
    : '<small class="muted">Primera vez que registras este ejercicio</small>') : '';
  const top = Math.max(0, ...mv.weights.map((w) => parseKgInput(w) || 0));
  const pr = mv.isWeighted && mv.bestKg != null && top > mv.bestKg ? `<small class="c-green">🏆 ¡Nuevo PR! +${kgPlain(Math.round((top - mv.bestKg) * 100) / 100)} kg sobre tu mejor marca</small>` : '';
  return `<div class="mv">
    <div class="row-between"><input class="mv-name" type="text" placeholder="Ejercicio" value="${esc(mv.name)}" data-input="wod-set" data-path="${p}.name" data-change="wod-name" data-pi="${pi}" data-mi="${mi}">
    <button class="icon-btn sm" data-act="wod-mv-del" data-pi="${pi}" data-mi="${mi}" aria-label="Quitar ejercicio">${icon('trash', 16, 'c-muted')}</button></div>
    <div class="row small muted">${mv.isManual ? `<input class="mv-reps" type="text" placeholder="Reps (ej. 21-15-9)" value="${esc(mv.reps)}" data-input="wod-set" data-path="${p}.reps">` : `<span>${esc(mv.reps)}</span>`}${mv.rxText ? `<span class="c-amber">${esc(mv.rxText)}</span>` : ''}${mv.percentText ? `<span>${esc(mv.percentText)}</span>` : ''}</div>
    ${mv.isWeighted ? `${hist}${pr}
      <div class="wgrid">${mv.weights.map((w, wi) => `<label class="wcell"><small>S${wi + 1} kg</small><input type="text" inputmode="decimal" value="${esc(w)}" data-input="wod-set" data-path="${p}.weights.${wi}" data-change="wod-weight"></label>`).join('')}</div>
      <div class="row small">${mv.weights.length > 1 ? `<button class="btn-link" data-act="wod-w-all" data-pi="${pi}" data-mi="${mi}">1ª a todas</button>` : ''}${mv.lastWeightKg != null ? `<button class="btn-link" data-act="wod-w-last" data-pi="${pi}" data-mi="${mi}">Usar ${kgPlain(mv.lastWeightKg)} kg</button>` : ''}
      <button class="btn-link" data-act="wod-w-add" data-pi="${pi}" data-mi="${mi}">+ Añadir serie</button>${mv.weights.length > 1 ? `<button class="btn-link c-red" data-act="wod-w-rem" data-pi="${pi}" data-mi="${mi}">Quitar serie</button>` : ''}</div>`
    : `<button class="btn-link" data-act="wod-weighted" data-pi="${pi}" data-mi="${mi}">+ Registrar peso</button>`}
  </div>`;
}

function wodDialog() {
  const d = UI.wod;
  if (!d) return '';
  const isEdit = d.editingSessionId != null;
  const head = `<div class="row-between"><div><h3>${isEdit ? 'Editar WOD' : 'WOD CrossFit'}</h3><small class="muted">${esc(fmtDayLabel(d.dateIso))}</small></div><button class="icon-btn" data-act="wod-close" aria-label="Cerrar">${icon('close')}</button></div>`;
  if (d.stage === 'PICK') {
    return `${head}<div class="stack">
      <div class="card stack-sm"><b>Sube la captura del WOD</b><p class="small muted">Sube la captura del WOD de la app del box. Si tienes también la pantalla de Resultados o la pizarra con tu tiempo, añádela y la IA rellenará el resultado.</p>
      ${thumbs(d)}
      ${d.images.length < 4 ? fileBtn(`${icon('image', 18)} ${d.images.length ? 'Añadir más capturas' : 'Elegir capturas (máx. 4)'}`, 'wod-imgs', { multiple: true, cls: 'btn btn-ghost' }) : ''}</div>
      <textarea rows="4" placeholder="Opcional: escribe o pega el WOD / aclaraciones" data-input="wod-set" data-path="text">${esc(d.text)}</textarea>
      ${d.error ? `<p class="c-red small">${esc(d.error)}</p>` : ''}
      <button class="btn btn-amber" data-act="wod-analyze">${icon('spark', 18)} Leer WOD con IA</button>
      <button class="btn btn-text" data-act="wod-manual">Registrar a mano (sin captura)</button></div>`;
  }
  if (d.stage === 'ANALYZING') return `${head}<div class="card empty">${spinner(30)}<p>La IA está leyendo el WOD…</p></div>`;
  const saving = d.stage === 'SAVING';
  return `${head}<div class="stack">
    ${d.detectedDateIso && d.detectedDateIso !== d.dateIso ? `<div class="banner banner-cyan"><div><b>La captura es del ${esc(fmtDayLabel(d.detectedDateIso))}.</b><p>¿Guardarlo en esa fecha?</p></div><button class="btn btn-sm" data-act="wod-use-date">Usar</button></div>` : ''}
    <label class="fld"><span>Título del WOD</span><input type="text" value="${esc(d.title)}" data-input="wod-set" data-path="title"></label>
    <div class="row2"><label class="fld"><span>Duración (min)</span><input type="number" inputmode="numeric" value="${esc(d.durationText)}" data-input="wod-set" data-path="durationText"></label>
      <label class="toggle-row"><input type="checkbox" ${d.isPartner ? 'checked' : ''} data-change="wod-check" data-path="isPartner"><span>Por parejas</span></label></div>
    ${d.timeCapMinutes ? `<small class="muted">Time cap: ${d.timeCapMinutes} min${d.boxName ? ` · ${esc(d.boxName)}` : ''}</small>` : d.boxName ? `<small class="muted">${esc(d.boxName)}</small>` : ''}
    ${d.rawText ? `<button class="btn-link" data-act="wod-raw">${d.showRaw ? '▲ Ocultar WOD original' : '▼ Ver WOD original'}</button>${d.showRaw ? `<pre class="raw">${esc(d.rawText)}</pre>` : ''}` : ''}
    ${d.parts.map((part, pi) => `<div class="card stack-sm wod-part">
      <div><b class="c-amber">${esc(part.label)}</b>${part.format ? ` <small class="muted">· ${esc(part.format)}</small>` : ''}${part.timeCapMinutes ? ` <small class="muted">· Time cap: ${part.timeCapMinutes} min</small>` : ''}</div>
      ${part.description ? `<small class="muted pre">${esc(part.description)}</small>` : ''}
      ${part.movements.map((mv, mi) => movementBlock(mv, pi, mi)).join('')}
      <button class="btn-link" data-act="wod-mv-add" data-pi="${pi}">+ Añadir ejercicio</button>
      ${part.scoreType !== 'NONE' || part.result ? `<label class="fld"><span>${esc(part.capped ? 'Reps/rondas al llegar al time cap' : D.scoreLabel(part.scoreType))}</span><input type="text" value="${esc(part.result)}" data-input="wod-set" data-path="parts.${pi}.result"></label>` : `<button class="btn-link" data-act="wod-score" data-pi="${pi}">+ Añadir resultado</button>`}
      ${part.scoreType === 'TIME' ? `<label class="toggle-row"><input type="checkbox" ${part.capped ? 'checked' : ''} data-change="wod-check" data-path="parts.${pi}.capped" data-rerender="1"><span>No terminé dentro del time cap</span></label>` : ''}
    </div>`).join('')}
    <textarea rows="2" placeholder="Notas (sensaciones, escalados…)" data-input="wod-set" data-path="notes">${esc(d.notes)}</textarea>
    ${d.error ? `<p class="c-red small">${esc(d.error)}</p>` : ''}
    <button class="btn btn-amber" data-act="wod-save" ${saving ? 'disabled' : ''}>${saving ? spinner() + ' Guardando…' : isEdit ? 'Guardar cambios' : 'Guardar WOD'}</button>
    ${!isEdit ? `<button class="btn btn-text" data-act="wod-back">Volver a las capturas</button>` : ''}
  </div>`;
}

function marksDialog() {
  const marks = D.crossfitMarks();
  return `<div class="row-between"><h3>🏆 Mis marcas CrossFit</h3><button class="icon-btn" data-act="modal-close" data-id="marks" aria-label="Cerrar">${icon('close')}</button></div>
  ${marks.length ? `<div class="stack-sm">${marks.map((m) => `<div class="card"><b>${esc(m.name)}</b><div class="small c-green">Mejor: ${kgPlain(m.bestKg)} kg (${esc(fmtShort(m.bestDateIso))}) · Último: ${kgPlain(m.lastKg)} kg (${esc(fmtShort(m.lastDateIso))})</div><small class="muted">${m.sessions} WOD(s) con este ejercicio</small></div>`).join('')}</div>`
    : '<p class="muted">Todavía no hay pesos registrados. Registra tu primer WOD y aquí verás tu histórico por ejercicio.</p>'}`;
}

function setPath(obj, path, value) {
  const keys = path.split('.'); let o = obj;
  for (let i = 0; i < keys.length - 1; i++) { o = o[keys[i]]; if (o == null) return; }
  o[keys[keys.length - 1]] = value;
}
const mvAt = (el) => UI.wod?.parts[+el.dataset.pi]?.movements[+el.dataset.mi];

actions({
  'wod-new': () => { if (SV.openNewWod(UI.selectedDate)) openFlow(); return false; },
  'wod-marks': () => { openModal('marks', marksDialog); return false; },
  'wod-close': () => { if (UI.wod?.stage === 'REVIEW' && !confirm('¿Salir sin guardar el WOD?')) return false; closeModal('wod'); },
  'wod-imgs': async (el) => {
    const d = UI.wod; const files = [...(el.files || [])]; el.value = ''; if (!d) return false;
    for (const f of files.slice(0, 4 - d.images.length)) { try { d.images.push(await compressImage(f, 1600, 0.88)); } catch (e) { toast(e.message); } }
    d.thumbUrls = null;
  },
  'wod-img-del': (el) => { const d = UI.wod; d.images.splice(+el.dataset.i, 1); d.thumbUrls = null; },
  'wod-analyze': async () => { const d = UI.wod; if (!d.images.length && !d.text.trim()) { toast('Añade al menos una captura o escribe el WOD'); return false; } await SV.analyzeWodDraft(); },
  'wod-manual': () => { SV.manualWodDraft(); },
  'wod-back': () => { Object.assign(UI.wod, { stage: 'PICK', error: null }); },
  'wod-use-date': () => { UI.wod.dateIso = UI.wod.detectedDateIso; UI.wod.detectedDateIso = ''; },
  'wod-raw': () => { UI.wod.showRaw = !UI.wod.showRaw; },
  'wod-set': (el) => { if (UI.wod) setPath(UI.wod, el.dataset.path, el.value); return false; },
  'wod-check': (el) => { if (UI.wod) setPath(UI.wod, el.dataset.path, el.checked); return el.dataset.rerender ? undefined : false; },
  'wod-name': (el) => { const mv = mvAt(el); if (mv) { mv.name = el.value; SV.refreshMovementHistory(mv); } return false; },
  'wod-weight': () => false,
  'wod-mv-del': (el) => { UI.wod.parts[+el.dataset.pi].movements.splice(+el.dataset.mi, 1); },
  'wod-mv-add': (el) => { UI.wod.parts[+el.dataset.pi].movements.push({ name: '', reps: '', rxText: '', percentText: '', isWeighted: true, weights: [''], lastWeightKg: null, lastDateIso: null, bestKg: null, isManual: true, rxWeightKg: null, rxWeightAltKg: null }); },
  'wod-weighted': (el) => { const mv = mvAt(el); mv.isWeighted = true; mv.weights = [mv.rxWeightKg != null ? kgPlain(mv.rxWeightKg) : '']; SV.refreshMovementHistory(mv); },
  'wod-w-all': (el) => { const mv = mvAt(el); mv.weights = mv.weights.map(() => mv.weights[0]); },
  'wod-w-last': (el) => { const mv = mvAt(el); mv.weights = mv.weights.map(() => kgPlain(mv.lastWeightKg)); },
  'wod-w-add': (el) => { const mv = mvAt(el); if (mv.weights.length < 10) mv.weights.push(mv.weights[mv.weights.length - 1] || ''); },
  'wod-w-rem': (el) => { const mv = mvAt(el); if (mv.weights.length > 1) mv.weights.pop(); },
  'wod-score': (el) => { const p = UI.wod.parts[+el.dataset.pi]; p.scoreType = 'TIME'; },
  'wod-save': async () => { const p = SV.saveWod(); render(); await p; if (!UI.wod) closeModal('wod', true); }
});
