// ===== ENTRENO (plan de gimnasio, edición de días pasados, actividades extra y acceso a CrossFit) =====
import { S } from '../db.js';
import * as D from '../domain.js';
import * as SV from '../services.js';
import * as AI from '../ai.js';
import { UI, actions, icon, header, sharedDateBar, spinner, toast, openModal, closeModal, F, bind, val, resetForm, busy, isBusy, render } from '../ui.js';
import { esc, todayIso, fmtKg, int, num, clamp } from '../util.js';
import * as WOD from './wod.js';

function editor() { return SV.activeEditorSession(); }

// ---------- Sesión activa / edición ----------
function gymSessionView(session) {
  const days = SV.sessionPlanDays(session);
  const day = days.find((d) => d.dayNumber === session.dayNumber) || null;
  const sets = D.setsFor(session.id);
  const bySlot = {}; sets.forEach((x) => { (bySlot[x.exerciseSlotId] = bySlot[x.exerciseSlotId] || []).push(x); });
  const all = day ? day.blocks.flatMap((b) => b.exercises) : [];
  const total = Math.max(1, all.length);
  const doneCount = all.filter((ex) => (bySlot[ex.id] || []).length && bySlot[ex.id].every((x) => x.isCompleted)).length;
  const editing = session.status === 'COMPLETED';
  const exPct = clamp(doneCount / total, 0, 1);
  return `<div class="card stack-sm">
      <div class="row-between"><b>${doneCount} / ${all.length} ejercicios completados</b>
      ${editing ? '' : `<span class="pill pill-timer" id="gym-timer">${icon('timer', 16)} <span>60' 00''</span></span>`}</div>
      <div class="dualbar"><div class="db-time" id="gym-bar-time" style="width:${editing ? 100 : 0}%"></div><div class="db-ex" style="width:${exPct * 100}%"></div></div>
      <div class="row-between small muted"><span id="gym-time-lbl">▨ Tiempo (${editing ? session.durationMinutes : 0}/60 min)</span><span class="c-green">■ Ejercicios (${Math.round(exPct * 100)}%)</span></div>
    </div>
    ${!day ? `<div class="card muted">No encuentro el día ${session.dayNumber ?? ''} en la rutina. Puedes guardar o descartar la sesión.</div>` : ''}
    ${day && day.warmupNotes ? `<div class="card note-card"><div class="kicker c-amber">CALENTAMIENTO</div><p>${esc(day.warmupNotes)}</p></div>` : ''}
    ${(day ? day.blocks : []).map((b) => `<div class="row-between block-head"><span class="kicker c-cyan">${esc(b.blockName.toUpperCase())}</span><small class="muted">Descanso rec.: ${b.restSeconds}s</small></div>
      ${b.exercises.map((ex) => {
        const logs = bySlot[ex.id] || [];
        const v = ex.variants.find((x) => x.variantKey === logs[0]?.variantKey) || ex.variants[0];
        if (!v) return '';
        const done = logs.length && logs.every((x) => x.isCompleted);
        const weights = [...new Set(logs.map((x) => x.actualWeightKg))];
        let summary = `${logs.length}×${esc(ex.targetReps)}`;
        if (weights.length === 1 && weights[0] > 0) summary += ` · ${fmtKg(weights[0])} kg`;
        else if (weights.length > 1) summary += ` · ${logs.map((x) => fmtKg(x.actualWeightKg) + 'kg').join('/')}`;
        summary += ` · ${esc(ex.targetRir)}`;
        return `<div class="card ex-row ${done ? 'done' : ''}" data-act="ex-open" data-slot="${esc(ex.id)}">
          <div class="grow"><div class="semi">${esc(v.displayName)}</div><small class="muted">${summary}</small>${ex.variants.length > 1 ? '<small class="c-cyan">Variante alternativa disponible · Toca para editar</small>' : ''}</div>
          <button class="check-btn ${done ? 'on' : ''}" data-act="ex-toggle" data-slot="${esc(ex.id)}" data-done="${done ? 1 : 0}" aria-label="Marcar ejercicio">${icon('check', 20)}</button></div>`;
      }).join('')}`).join('')}
    ${day && day.finisherNotes ? `<div class="card note-card"><div class="kicker c-red">FINISHER CORE + CARDIO</div><p>${esc(day.finisherNotes)}</p></div>` : ''}
    <button class="btn btn-green" data-act="gym-complete">${icon('check', 18)} ${editing ? 'Guardar Cambios' : 'Completar Entrenamiento'}</button>
    ${editing ? `<button class="btn btn-text c-muted" data-act="gym-delete-edit">Eliminar este entreno</button>` : `<button class="btn btn-text c-red" data-act="gym-discard">Cancelar y descartar sesión</button>`}`;
}

function exerciseDialog() {
  const session = editor(); if (!session) return '<p>Sin sesión</p>';
  const day = SV.sessionPlanDays(session).find((d) => d.dayNumber === session.dayNumber);
  const ex = day?.blocks.flatMap((b) => b.exercises).find((e) => e.id === UI.exSlot);
  if (!ex) return '<p class="muted">Ejercicio no encontrado</p><div class="modal-actions"><button class="btn" data-act="ex-close">Cerrar</button></div>';
  const logs = D.setsFor(session.id).filter((x) => x.exerciseSlotId === ex.id);
  const v = ex.variants.find((x) => x.variantKey === logs[0]?.variantKey) || ex.variants[0];
  const imgs = D.exerciseImageUrls(v.freeExerciseDbId);
  const firstKg = logs[0]?.actualWeightKg || 0;
  const yt = `https://www.youtube.com/results?search_query=${encodeURIComponent(`${v.displayName} ${v.englishName} tecnica ejercicio`)}`;
  return `<div class="row-between"><div><h3>${esc(v.displayName)}</h3>${v.englishName ? `<small class="muted">${esc(v.englishName)}</small>` : ''}</div>
    <div class="row"><a class="icon-btn" href="${yt}" target="_blank" rel="noopener" aria-label="Ver técnica">${icon('video', 22, 'c-red')}</a><button class="icon-btn" data-act="ex-close" aria-label="Cerrar">${icon('close')}</button></div></div>
    ${imgs.length ? `<div class="ex-imgs"><img src="${imgs[1]}" alt="" onerror="this.remove()"><img class="flip" src="${imgs[0]}" alt="${esc(v.displayName)}" onerror="this.parentNode.classList.add('noimg');this.remove()"></div>` : ''}
    <small class="muted">Objetivo: ${ex.targetSets}×${esc(ex.targetReps)} (${esc(ex.targetRir)})</small>
    ${ex.notes ? `<p class="small">Técnica: ${esc(ex.notes)}</p>` : ''}
    <div class="row small">${v.previousPeakKg != null ? `<span class="pill">Pico ant.: ${fmtKg(v.previousPeakKg)} kg</span>` : ''}${v.suggestedStartKg != null ? `<span class="pill">Inicio: ${fmtKg(v.suggestedStartKg)} kg</span>` : ''}</div>
    ${ex.variants.length > 1 ? `<div class="sec-label">Variante elegida:</div><div class="chips-wrap">${ex.variants.map((x) => `<button class="chip ${x.variantKey === v.variantKey ? 'chip-on' : ''}" data-act="ex-variant" data-key="${esc(x.variantKey)}">${esc(x.displayName)}</button>`).join('')}</div>` : ''}
    ${logs.length > 1 && firstKg > 0 ? `<button class="btn btn-ghost" data-act="ex-apply-all" data-kg="${firstKg}">Aplicar ${fmtKg(firstKg)} kg de S1 a todas las series</button>` : ''}
    <div class="sets">${logs.map((l) => `<div class="set-row">
      <b class="c-cyan">S${l.setNumber}</b>
      <button class="mini" data-act="set-adj" data-id="${l.id}" data-kg="-2.5">-2.5</button>
      <input class="set-kg" type="number" inputmode="decimal" step="0.5" value="${fmtKg(l.actualWeightKg)}" data-change="set-kg" data-id="${l.id}" aria-label="Kilos"><span class="muted small">kg</span>
      <button class="mini" data-act="set-adj" data-id="${l.id}" data-kg="2.5">+2.5</button>
      <button class="mini" data-act="set-adj" data-id="${l.id}" data-reps="-1">-1</button>
      <b class="reps">${l.actualReps} r</b>
      <button class="mini" data-act="set-adj" data-id="${l.id}" data-reps="1">+1</button></div>`).join('')}</div>
    <div class="row-between"><button class="btn-link" data-act="ex-add-set">+ Añadir serie</button>${logs.length > 1 ? `<button class="btn-link c-red" data-act="ex-remove-set" data-id="${logs[logs.length - 1].id}">Quitar última</button>` : ''}</div>
    <button class="btn btn-green" data-act="ex-close">Listo</button>`;
}

function daySelectorDialog() {
  const rec = D.computeRecommended(UI.selectedDate);
  const cur = UI.dayOverride?.date === UI.selectedDate ? UI.dayOverride.dayNumber : rec.suggestedDay?.dayNumber;
  return `<h3>Elegir día de rutina</h3><div class="stack-sm">${rec.allDays.map((d) => `<button class="card choice ${cur === d.dayNumber ? 'sel' : ''}" data-act="day-pick" data-n="${d.dayNumber}"><b>Día ${d.dayNumber} · ${esc(d.title)}</b><small class="muted">Objetivo: 60 min · ${d.blocks.reduce((a, b) => a + b.exercises.length, 0)} ejercicios</small></button>`).join('')}</div>
  <div class="modal-actions"><button class="btn btn-text" data-act="modal-close" data-id="days">Cerrar</button></div>`;
}

function extraDialog() {
  const f = F('extra', { cat: 'PADEL', title: '', mins: '60', kcal: '' });
  const mins = Math.max(5, int(f.mins, 60));
  const est = D.estimateCalories(f.cat, mins, D.bodyWeightKg());
  const cats = D.ACTIVITY.filter((a) => a.key !== 'GYM' && a.key !== 'CROSSFIT');
  return `<h3>Registrar otra actividad</h3><p class="muted small">Cuenta para gasto calórico y calendario sin alterar el contador semanal del plan de pesas.</p>
    <div class="chips-wrap">${cats.map((c) => `<button class="chip ${f.cat === c.key ? 'chip-on' : ''}" data-act="extra-cat" data-cat="${c.key}">${esc(c.label)}</button>`).join('')}</div>
    <label class="fld"><span>${f.cat === 'OTHER' ? 'Nombre de la actividad (ej: Fútbol 7, Surf)' : 'Título opcional (ej: Partido pádel)'}</span><input type="text" ${bind('extra.title')} value="${val('extra', 'title')}"></label>
    <div class="row2"><label class="fld"><span>Minutos</span><input type="number" inputmode="numeric" ${bind('extra.mins')} value="${val('extra', 'mins')}"></label>
    <label class="fld"><span>${f.cat === 'OTHER' ? 'Kcal (auto IA)' : `Kcal (est: ${est})`}</span><input type="number" inputmode="numeric" ${bind('extra.kcal')} value="${val('extra', 'kcal')}"></label></div>
    ${f.cat === 'OTHER' ? `<button class="btn btn-ghost" data-act="extra-ai" ${isBusy('extraAi') ? 'disabled' : ''}>${isBusy('extraAi') ? spinner() + ' Calculando kcal con IA...' : icon('spark', 18) + ' Calcular kcal con IA ahora'}</button>` : ''}
    <div class="modal-actions"><button class="btn btn-text" data-act="modal-close" data-id="extra">Cancelar</button><button class="btn btn-green" data-act="extra-save" ${isBusy('extraSave') ? 'disabled' : ''}>${isBusy('extraSave') ? spinner() : 'Guardar'}</button></div>`;
}

// ---------- Lobby ----------
function lobby() {
  const iso = UI.selectedDate; const today = todayIso();
  const isToday = iso === today; const isFuture = iso > today;
  const rec = D.computeRecommended(iso);
  const done = rec.completedPlanSessionsThisWeek; const target = Math.max(1, rec.weeklyTarget);
  const sessions = D.sessionsOn(iso);
  const planSession = sessions.find((s) => s.isPlanWorkout);
  const dayToStart = (UI.dayOverride?.date === iso ? rec.allDays.find((d) => d.dayNumber === UI.dayOverride.dayNumber) : null) || rec.suggestedDay;
  let main;
  if (planSession) {
    main = `<div class="card done-card" data-act="session-open" data-id="${planSession.id}"><div class="kicker c-green">${icon('checkCircle', 16)} ${isToday ? 'ENTRENO DE HOY COMPLETADO' : 'ENTRENO DE ESTE DÍA COMPLETADO'}</div>
      <div class="title">${esc(planSession.customTitle)}</div><small class="muted">Duración: ${planSession.durationMinutes} min · -${planSession.caloriesBurned} kcal · Toca para revisar o editar pesos</small></div>`;
  } else if (isFuture) {
    main = `<div class="card muted">Es un día futuro: no se pueden registrar entrenos todavía. Pulsa Hoy para volver al día actual.</div>`;
  } else if (rec.activePlan && dayToStart) {
    const n = dayToStart.blocks.reduce((a, b) => a + b.exercises.length, 0);
    main = `<div class="card stack-sm plan-card"><div class="row-between"><span class="kicker c-cyan">${isToday ? `TOCA HOY · DÍA ${dayToStart.dayNumber} DE ${rec.weeklyTarget}` : `SIN ENTRENO REGISTRADO · PROPUESTA: DÍA ${dayToStart.dayNumber}`}</span><small class="muted">Objetivo: 60 min</small></div>
      <div class="title">${esc(dayToStart.title)}</div><small class="muted">${dayToStart.blocks.length} bloques · ${n} ejercicios</small>
      <button class="btn btn-green" data-act="gym-start" data-n="${dayToStart.dayNumber}">${icon('play', 18)} ${isToday ? `Voy a entrenar (Día ${dayToStart.dayNumber})` : `Registrar Día ${dayToStart.dayNumber} en esta fecha`}</button>
      <button class="btn btn-ghost" data-act="open-days">${isToday ? 'No, voy a hacer otro día' : 'Elegir otro día del plan'}</button></div>`;
  } else {
    main = `<div class="card stack-sm"><b>Sin plan de entrenamiento activo</b><p class="muted small">Ve a Ajustes → Añadir Nuevo Plan (PDF) → Entrenamiento para cargar tu rutina. Si este mes vas a CrossFit, registra el WOD justo debajo.</p></div>`;
  }
  return `${sharedDateBar()}
    <div class="card stack-sm"><div class="row-between"><span class="kicker c-green">OBJETIVO SEMANAL (L-D)</span><span class="small c-amber">${icon('flame', 14)} ${rec.weeklyCaloriesBurned} kcal esta semana</span></div>
      <div class="segs">${Array.from({ length: target }, (_, i) => `<span class="${i < done ? 'on' : ''}"></span>`).join('')}</div>
      <small class="muted">${rec.activePlan ? `${done} de ${target} sesiones del plan completadas esta semana` : 'Importa tu rutina PDF en Ajustes para activar el seguimiento semanal'}</small></div>
    ${main}
    ${WOD.entryCard(!rec.activePlan)}
    <button class="btn btn-ghost" data-act="open-extra">${icon('plus', 18)} Registrar otra actividad (Pádel, Snow...)</button>
    ${sessions.length ? `<div class="sec-label c-green">${isToday ? 'REGISTRADO HOY' : 'REGISTRADO ESTE DÍA'}</div>${sessions.map((w) => {
      const editable = w.isPlanWorkout || w.activityType === 'CROSSFIT';
      return `<div class="card meal-row" ${editable ? `data-act="session-open" data-id="${w.id}"` : ''}><div class="grow"><div class="semi">${esc(w.customTitle)}</div>
        <small class="muted">${w.durationMinutes} min · -${w.caloriesBurned} kcal${editable ? ' · Toca para ver / editar' : ' · Actividad extra'}</small></div>
        <button class="icon-btn sm" data-act="session-del" data-id="${w.id}" aria-label="Eliminar">${icon('trash', 18, 'c-muted')}</button></div>`;
    }).join('')}` : ''}`;
}

export function view() {
  const s = editor();
  const plan = D.computeRecommended(UI.selectedDate).activePlan;
  if (s) {
    const editing = s.status === 'COMPLETED';
    return `${header(editing ? 'Editar Entreno' : 'Entrenamiento', `${esc(s.customTitle)}${editing ? ` · ${esc(s.dateIso.split('-').reverse().join('/'))}` : ''}`, '',
      `<button class="icon-btn" data-act="gym-complete" aria-label="Guardar">${icon('check', 24, 'c-green')}</button><button class="icon-btn" data-act="${editing ? 'gym-complete' : 'gym-discard'}" aria-label="Cerrar">${icon('close')}</button>`)}
      <main class="page stack">${gymSessionView(s)}</main>`;
  }
  return `${header('Entrenamiento', plan ? `<span class="c-cyan">${esc(plan.name)}</span>` : '')}<main class="page stack">${lobby()}</main>`;
}

// Cronómetro (cuenta atrás de 60') sin redibujar toda la pantalla
let timer = null;
export function after() {
  clearInterval(timer); timer = null;
  const s = D.inProgressSession();
  if (!s || UI.route !== 'workout') return;
  const tick = () => {
    const el = document.getElementById('gym-timer'); if (!el) { clearInterval(timer); return; }
    const elapsed = Math.max(0, Math.floor((Date.now() - s.startedAtMillis) / 1000));
    const rem = 3600 - elapsed; const abs = Math.abs(rem);
    const txt = `${rem < 0 ? '+' : ''}${String(Math.floor(abs / 60)).padStart(2, '0')}' ${String(abs % 60).padStart(2, '0')}''`;
    el.querySelector('span').textContent = txt; el.classList.toggle('over', rem < 0);
    const bar = document.getElementById('gym-bar-time'); if (bar) { bar.style.width = `${clamp(elapsed / 3600, 0, 1) * 100}%`; bar.classList.toggle('over', rem < 0); }
    const lbl = document.getElementById('gym-time-lbl'); if (lbl) lbl.textContent = `▨ Tiempo (${Math.floor(elapsed / 60)}/60 min)`;
  };
  tick(); timer = setInterval(tick, 1000);
}

function currentExercise() {
  const s = editor(); if (!s) return {};
  const day = SV.sessionPlanDays(s).find((d) => d.dayNumber === s.dayNumber);
  const ex = day?.blocks.flatMap((b) => b.exercises).find((e) => e.id === UI.exSlot);
  const logs = ex ? D.setsFor(s.id).filter((x) => x.exerciseSlotId === ex.id) : [];
  const v = ex ? (ex.variants.find((x) => x.variantKey === logs[0]?.variantKey) || ex.variants[0]) : null;
  return { s, ex, logs, v };
}

actions({
  'ex-open': (el) => { UI.exSlot = el.dataset.slot; openModal('exercise', exerciseDialog); return false; },
  'ex-toggle': async (el, e) => { e.stopPropagation(); const s = editor(); if (s) await SV.toggleExerciseCompleted(s.id, el.dataset.slot, el.dataset.done !== '1'); },
  'ex-close': () => { closeModal('exercise'); return false; },
  'ex-variant': async (el) => {
    const { s, ex, logs } = currentExercise(); if (!ex) return;
    const nv = ex.variants.find((x) => x.variantKey === el.dataset.key); if (!nv) return;
    await SV.switchVariant(s.id, s.dateIso, ex, nv, logs.length > 0 && logs.every((x) => x.isCompleted));
  },
  'ex-apply-all': async (el) => { const { s, ex } = currentExercise(); if (ex) await SV.applyWeightToAll(s.id, ex.id, num(el.dataset.kg)); },
  'set-adj': async (el) => {
    const set = S.sets.find((x) => x.id === +el.dataset.id); if (!set) return;
    const upd = { ...set };
    if (el.dataset.kg) upd.actualWeightKg = Math.max(0, Math.round((set.actualWeightKg + num(el.dataset.kg)) * 100) / 100);
    if (el.dataset.reps) upd.actualReps = Math.max(1, set.actualReps + int(el.dataset.reps));
    await SV.updateSet(upd);
  },
  'set-kg': async (el) => { const set = S.sets.find((x) => x.id === +el.dataset.id); if (set) await SV.updateSet({ ...set, actualWeightKg: Math.max(0, num(el.value)) }); return false; },
  'ex-add-set': async () => { const { s, ex, logs, v } = currentExercise(); if (ex) await SV.addExtraSet(s.id, s.dateIso, ex, v, logs[logs.length - 1]); },
  'ex-remove-set': async (el) => { await SV.removeSet(+el.dataset.id); },
  'gym-complete': async () => {
    const s = editor(); if (!s) return;
    if (s.status === 'COMPLETED') await SV.closeEditingCompleted(); else await SV.completeInProgress();
    window.scrollTo(0, 0);
  },
  'gym-discard': async () => { if (confirm('¿Descartar la sesión en curso?')) await SV.discardInProgress(); },
  'gym-delete-edit': async () => { const s = editor(); if (s && confirm('¿Eliminar este entreno?')) await SV.deleteSession(s); },
  'gym-start': async (el) => {
    const rec = D.computeRecommended(UI.selectedDate); const day = rec.allDays.find((d) => d.dayNumber === +el.dataset.n);
    if (!rec.activePlan || !day) return;
    if (UI.selectedDate === todayIso()) await SV.startGymSession(rec.activePlan, day);
    else await SV.registerPastGymSession(rec.activePlan, day, UI.selectedDate);
    window.scrollTo(0, 0);
  },
  'open-days': () => { openModal('days', daySelectorDialog); return false; },
  'day-pick': (el) => { UI.dayOverride = { date: UI.selectedDate, dayNumber: +el.dataset.n }; closeModal('days'); return false; },
  'open-extra': () => { if (UI.selectedDate > todayIso()) { toast('No se pueden registrar actividades en días futuros'); return false; } resetForm('extra'); openModal('extra', extraDialog); return false; },
  'extra-cat': (el) => { const f = F('extra'); f.cat = el.dataset.cat; f.kcal = ''; },
  'extra-ai': () => busy('extraAi', async () => {
    const f = F('extra'); if (!String(f.title).trim()) { toast('Escribe primero el nombre de la actividad'); return; }
    f.kcal = String(await AI.estimateActivityKcal(f.title, Math.max(5, int(f.mins, 60)), D.bodyWeightKg()));
  }),
  'extra-save': () => busy('extraSave', async () => {
    const f = F('extra');
    if (f.cat === 'OTHER' && !String(f.title).trim()) { toast('Escribe el nombre de la actividad'); return; }
    await SV.logExtraActivity(f.cat, f.title, int(f.mins, 60), int(f.kcal, 0), UI.selectedDate);
    closeModal('extra', true);
  }),
  'session-open': async (el) => {
    const s = D.sessionById(+el.dataset.id); if (!s) return;
    if (s.activityType === 'CROSSFIT') { SV.openWodEditor(s); WOD.openFlow(); return false; }
    if (s.isPlanWorkout) { if (D.inProgressSession()) { toast('Termina o descarta primero el entreno en curso'); return false; } await SV.startEditingCompleted(s); window.scrollTo(0, 0); }
  },
  'session-del': async (el, e) => { e.stopPropagation(); const s = D.sessionById(+el.dataset.id); if (s && confirm('¿Eliminar este entreno?')) await SV.deleteSession(s); }
});
