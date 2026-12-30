// ===== Servicios (equivalente al ViewModel de Android): todas las operaciones que guardan datos =====
import { S, put, putMany, del, delWhere, kv, kvSet, putPhoto, delPhoto, getPhoto } from './db.js';
import * as D from './domain.js';
import * as AI from './ai.js';
import { UI, toast, render } from './ui.js';
import { todayIso, addDays, mondayOf, dowNum, DOW_ES, fmtLong, num, int, clamp, kgPlain, parseKgInput, firstIntFromReps, uid, atLocalTime, isValidIso, blobToBase64, blobToDataUrl, dataUrlToBlob, fileToBase64, isoOf } from './util.js';

const now = () => Date.now();
export function formatRange(a, b) { return `${fmtLong(a)} - ${fmtLong(b)}`; }

// ======================= COMIDAS =======================
export async function logPlannedMeal(item, category, iso) {
  await put('meals', { dateIso: iso, timestamp: now(), category, dishName: String(item.dishName || '').trim() || 'Comida del plan', calories: int(item.calories), proteinGrams: num(item.proteinGrams), carbsGrams: num(item.carbsGrams), fatGrams: num(item.fatGrams) });
  toast(`${D.catLabel(category)} registrada`);
}
export async function saveMeal({ id, dateIso, category, dishName, calories, proteinGrams, carbsGrams, fatGrams }) {
  const existing = id != null ? S.meals.find((m) => m.id === id) : null;
  const data = { category, dishName: String(dishName || '').trim() || 'Comida registrada', calories: Math.max(0, int(calories)), proteinGrams: Math.max(0, num(proteinGrams)), carbsGrams: Math.max(0, num(carbsGrams)), fatGrams: Math.max(0, num(fatGrams)) };
  if (existing) { await put('meals', { ...existing, ...data }); toast('Comida actualizada'); }
  else { await put('meals', { dateIso, timestamp: now(), ...data }); toast(`Guardado en ${D.catLabel(category)}`); }
}
export async function deleteMeal(id) { await del('meals', id); toast('Registro eliminado'); }

// ======================= DIARIO / ÁNIMO =======================
async function upsertLog(iso, patch) {
  const cur = D.dailyLog(iso) || { dateIso: iso, mood: null, note: null, coachPhrase: null, coachGeneratedAt: null };
  await put('dailyLogs', { ...cur, ...patch });
}
export async function saveMood(iso, mood) { await upsertLog(iso, { mood }); }

// ======================= COACH DE BOLSILLO =======================
function buildCoachContext(today) {
  const lines = [];
  for (let i = 2; i >= 0; i--) {
    const iso = addDays(today, -i);
    const t = D.totals(D.mealsOn(iso)); const g = D.goalsFor(iso);
    const ws = D.sessionsOn(iso); const mood = D.dailyLog(iso)?.mood;
    const label = i === 0 ? 'Hoy (día en curso)' : i === 1 ? 'Ayer' : 'Anteayer';
    lines.push(`${label} ${iso}: ${t.kcal}/${g.dailyCalories} kcal, proteína ${t.p}/${g.dailyProteinGrams} g, entreno: ${ws.length ? ws.map((w) => w.customTitle).join(', ') : 'ninguno'}, ánimo: ${mood || 'sin registrar'}`);
  }
  const rec = D.computeRecommended(today);
  lines.push(`Entrenos del plan esta semana: ${rec.completedPlanSessionsThisWeek}/${rec.weeklyTarget}. Siguiente del plan: ${rec.suggestedDay ? `Día ${rec.suggestedDay.dayNumber} ${rec.suggestedDay.title}` : 'sin plan'}`);
  return lines.join('\n');
}
export async function ensureDailyCoach(force) {
  if (UI.busy.coach) return;
  const iso = todayIso();
  if (!force && D.dailyLog(iso)?.coachPhrase) return;
  if (!AI.apiKey()) return;
  UI.busy.coach = true;
  try {
    const raw = await AI.generateText(AI.coachPrompt(iso, buildCoachContext(iso)), { json: false, temperature: 0.7 });
    const phrase = raw.trim().replace(/^["“”]+|["“”]+$/g, '').split('\n').find((l) => l.trim())?.trim() || '';
    if (phrase) await upsertLog(iso, { coachPhrase: phrase, coachGeneratedAt: now() });
  } catch (e) { if (force) toast('Coach IA: ' + e.message); }
  finally { delete UI.busy.coach; }
}

// ======================= ENTRADA RÁPIDA (VOZ / TEXTO) =======================
export async function runQuickEntry(text) {
  const t = String(text || '').trim();
  if (!t || UI.quick?.loading) return;
  UI.quick = { loading: true, transcript: t };
  const today = todayIso();
  const plan = D.findPlanForDate(today);
  const plannedTxt = (plan?.meals || []).map((it) => `- ${it.dayOfWeek} · ${it.category}: ${it.dishName} (${it.calories} kcal, P${it.proteinGrams} C${it.carbsGrams} G${it.fatGrams})`).join('\n') || '(sin plan nutricional)';
  const wPlan = D.findWorkoutPlanForDate(today) || D.workoutPlansSorted()[0];
  const daysTxt = (wPlan?.days || []).map((d) => `- Día ${d.dayNumber} - ${d.title}`).join('\n') || '(sin plan de entreno)';
  try {
    const r = await AI.parseQuickEntry(t, plannedTxt, daysTxt, DOW_ES[dowNum(today) - 1].toLowerCase());
    UI.quick = (!r.meals.length && !r.workouts.length)
      ? { transcript: t, error: `No he detectado comidas ni entrenos en: "${t}"` }
      : { transcript: t, result: r };
  } catch (e) { UI.quick = { transcript: t, error: e.message || 'Error con la IA' }; }
}
function matchPlanDay(days, w) {
  const n = w.matchedPlanDay ? parseInt((String(w.matchedPlanDay).match(/\d+/) || [])[0], 10) : NaN;
  return days.find((d) => d.dayNumber === n) || days.find((d) => d.title && (w.title.toLowerCase().includes(d.title.toLowerCase()) || String(w.matchedPlanDay || '').toLowerCase().includes(d.title.toLowerCase()))) || null;
}
export async function confirmQuickEntry() {
  const r = UI.quick?.result; if (!r) return;
  const meals = r.meals.filter((m) => m.selected); const workouts = r.workouts.filter((w) => w.selected);
  const iso = todayIso();
  for (const m of meals) await put('meals', { dateIso: iso, timestamp: now(), category: D.slotToCategory(m.slotName), dishName: m.description || 'Comida registrada', calories: int(m.calories), proteinGrams: num(m.proteinG), carbsGrams: num(m.carbsG), fatGrams: num(m.fatG) });
  const wPlan = D.findWorkoutPlanForDate(iso) || D.workoutPlansSorted()[0];
  const days = wPlan?.days || [];
  let hasPlanToday = D.sessionsOn(iso).some((s) => s.isPlanWorkout);
  const kg = D.bodyWeightKg(); let saved = 0, skipped = 0;
  for (const w of workouts) {
    const day = !w.isExtraActivity && wPlan ? matchPlanDay(days, w) : null;
    if (day) {
      if (hasPlanToday) skipped++;
      else { await createPlanSessionForDate(wPlan, day, iso, w.durationMinutes, true); hasPlanToday = true; saved++; }
    } else {
      const cat = D.guessActivity(w.title); const mins = clamp(int(w.durationMinutes, 60), 5, 600);
      const kcal = w.estimatedCalories > 0 ? w.estimatedCalories : D.estimateCalories(cat, mins, kg);
      const t = now();
      await put('sessions', { dateIso: iso, startedAtMillis: t - mins * 60000, finishedAtMillis: t, status: 'COMPLETED', isPlanWorkout: false, activityType: cat, customTitle: w.title || D.activityOf(cat).label, planId: null, dayNumber: null, durationMinutes: mins, caloriesBurned: kcal, notes: '' });
      saved++;
    }
  }
  UI.quick = null;
  let msg = `Registrado: ${meals.length} comida(s) y ${saved} entreno(s)`;
  if (skipped > 0) msg += '. Ya tenías el entreno del plan de hoy, no lo he duplicado';
  if (saved > 0 && skipped === 0 && workouts.some((w) => !w.isExtraActivity)) msg += '. Puedes ajustar pesos en Entreno';
  toast(msg);
}

// ======================= PLANES (con recorte de solapes) =======================
async function savePlanWithOverlap(store, plan, ignoreId) {
  const ns = plan.startDateIso, ne = plan.endDateIso;
  for (const old of S[store].filter((p) => p.id !== ignoreId)) {
    const os = old.startDateIso, oe = old.endDateIso;
    if (!isValidIso(os) || !isValidIso(oe)) continue;
    if (oe < ns || os > ne) continue;
    if (ns <= os && ne >= oe) { await del(store, old.id); if (store === 'plans') await delWhere('shoppingLists', (l) => l.planId === old.id); }
    else if (os < ns && oe <= ne) await put(store, { ...old, endDateIso: addDays(ns, -1) });
    else if (os >= ns && oe > ne) await put(store, { ...old, startDateIso: addDays(ne, 1) });
    else if (os < ns && oe > ne) {
      await put(store, { ...old, endDateIso: addDays(ns, -1) });
      const copy = JSON.parse(JSON.stringify(old)); delete copy.id; copy.startDateIso = addDays(ne, 1); copy.endDateIso = oe;
      await put(store, copy);
    }
  }
  return put(store, plan);
}
function orderedRange(a, b) { return b < a ? [b, a] : [a, b]; }

export async function importNutritionPlan(file, name, start, end) {
  const [s, e] = orderedRange(start, end);
  const finalName = String(name || '').trim() || formatRange(s, e);
  const b64 = await fileToBase64(file);
  const x = await AI.parseNutritionPdf(b64, finalName);
  const plan = { name: finalName, startDateIso: s, endDateIso: e, dailyCalories: x.dailyCalories, dailyProteinGrams: x.dailyProteinGrams, dailyCarbsGrams: x.dailyCarbsGrams, dailyFatGrams: x.dailyFatGrams, meals: x.meals };
  const id = await savePlanWithOverlap('plans', plan, null);
  toast(`Plan '${finalName}' guardado (${x.meals.length} platos) · preparando la lista de la compra…`);
  generateShopping(S.plans.find((p) => p.id === id), b64);
}
export async function importWorkoutPlan(file, name, start, end) {
  const [s, e] = orderedRange(start, end);
  const finalName = String(name || '').trim() || `Rutina ${formatRange(s, e)}`;
  const x = await AI.parseWorkoutPdf(await fileToBase64(file), finalName);
  await savePlanWithOverlap('workoutPlans', { name: finalName, startDateIso: s, endDateIso: e, weeklyTargetDays: x.weeklyTargetDays, days: x.days }, null);
  D.prefetchExerciseImages(x.days);
  toast(`Rutina '${finalName}' guardada (${x.days.length} días). Descargando imágenes…`);
}
export async function updatePlanMeta(store, plan, name, start, end) {
  const [s, e] = orderedRange(start, end);
  await savePlanWithOverlap(store, { ...plan, name: String(name || '').trim() || formatRange(s, e), startDateIso: s, endDateIso: e }, plan.id);
  toast(store === 'plans' ? 'Fechas del plan actualizadas' : 'Fechas de la rutina actualizadas');
}
export async function deletePlan(store, plan) {
  await del(store, plan.id);
  if (store === 'plans') await delWhere('shoppingLists', (l) => l.planId === plan.id);
  toast(store === 'plans' ? 'Plan eliminado del histórico' : 'Rutina eliminada del histórico');
}
export async function saveFallbackGoals(goals) { await kvSet('goals', { ...D.fallbackGoals(), ...goals }); toast('Perfil y objetivos guardados'); }

// ======================= ENTRENO DE GIMNASIO =======================
export async function createPlanSessionForDate(plan, day, iso, minutes, markAll) {
  const dur = clamp(int(minutes, 60), 10, 240);
  const start = iso === todayIso() ? now() - dur * 60000 : atLocalTime(iso, 18);
  const session = { dateIso: iso, startedAtMillis: start, finishedAtMillis: start + dur * 60000, status: 'COMPLETED', isPlanWorkout: true, activityType: 'GYM', customTitle: `Día ${day.dayNumber} · ${day.title}`, planId: plan.id, dayNumber: day.dayNumber, durationMinutes: dur, caloriesBurned: D.estimateCalories('GYM', dur, D.bodyWeightKg()), notes: '' };
  const id = await put('sessions', session);
  const sets = [];
  for (const b of day.blocks || []) for (const ex of b.exercises || []) {
    const v = (ex.variants || [])[0]; if (!v) continue;
    D.buildPreloadedSets(id, iso, ex, v).forEach((x) => sets.push({ ...x, isCompleted: markAll }));
  }
  await putMany('sets', sets);
  return session;
}
export async function startGymSession(plan, day) {
  const iso = todayIso();
  if (D.sessionsOn(iso).some((s) => s.isPlanWorkout)) { toast('Ya has completado el entreno de hoy. Toca en él para editarlo.'); return; }
  const old = D.inProgressSession();
  if (old) { await delWhere('sets', (x) => x.sessionId === old.id); await del('sessions', old.id); }
  UI.editingSessionId = null;
  const id = await put('sessions', { dateIso: iso, startedAtMillis: now(), finishedAtMillis: null, status: 'IN_PROGRESS', isPlanWorkout: true, activityType: 'GYM', customTitle: `Día ${day.dayNumber} · ${day.title}`, planId: plan.id, dayNumber: day.dayNumber, durationMinutes: 60, caloriesBurned: D.estimateCalories('GYM', 60, D.bodyWeightKg()), notes: '' });
  const sets = [];
  for (const b of day.blocks || []) for (const ex of b.exercises || []) { const v = (ex.variants || [])[0]; if (v) sets.push(...D.buildPreloadedSets(id, iso, ex, v)); }
  await putMany('sets', sets);
}
export async function registerPastGymSession(plan, day, iso) {
  if (iso > todayIso()) { toast('No se pueden registrar entrenos en días futuros'); return; }
  if (D.inProgressSession()) { toast('Termina o descarta primero el entreno en curso'); return; }
  if (D.sessionsOn(iso).some((s) => s.isPlanWorkout)) { toast('Ese día ya tiene un entreno del plan. Tócalo para editarlo.'); return; }
  const s = await createPlanSessionForDate(plan, day, iso, 60, false);
  UI.freshPastSessionId = s.id; UI.editingSessionId = s.id;
  toast('Marca los ejercicios que hiciste y ajusta los pesos');
}
export function sessionPlanDays(session) {
  const plan = S.workoutPlans.find((p) => p.id === session.planId) || D.findWorkoutPlanForDate(session.dateIso) || D.workoutPlansSorted()[0];
  return plan?.days || [];
}
export async function startEditingCompleted(session) {
  if (!session.isPlanWorkout) return;
  const day = sessionPlanDays(session).find((d) => d.dayNumber === session.dayNumber);
  const logs = D.setsFor(session.id);
  if (day) {
    const missing = [];
    for (const b of day.blocks || []) for (const ex of b.exercises || []) {
      if (!logs.some((l) => l.exerciseSlotId === ex.id)) { const v = (ex.variants || [])[0]; if (v) missing.push(...D.buildPreloadedSets(session.id, session.dateIso, ex, v)); }
    }
    await putMany('sets', missing);
  }
  UI.editingSessionId = session.id;
}
export async function closeEditingCompleted() {
  const s = D.sessionById(UI.editingSessionId); if (!s) { UI.editingSessionId = null; return; }
  const sets = D.setsFor(s.id);
  await delWhere('sets', (x) => x.sessionId === s.id && !x.isCompleted);
  UI.editingSessionId = null;
  if (s.id === UI.freshPastSessionId) {
    UI.freshPastSessionId = null;
    if (!sets.some((x) => x.isCompleted)) { await del('sessions', s.id); toast('Registro cancelado: no marcaste ningún ejercicio'); return; }
  }
  toast('Cambios del entreno guardados');
}
export function activeEditorSession() { return D.inProgressSession() || D.sessionById(UI.editingSessionId); }
export async function switchVariant(sessionId, dateIso, exercise, variant, keepCompleted) {
  await delWhere('sets', (x) => x.sessionId === sessionId && x.exerciseSlotId === exercise.id);
  await putMany('sets', D.buildPreloadedSets(sessionId, dateIso, exercise, variant).map((x) => ({ ...x, isCompleted: keepCompleted })));
}
export async function toggleExerciseCompleted(sessionId, slotId, mark) {
  await putMany('sets', D.setsFor(sessionId).filter((x) => x.exerciseSlotId === slotId).map((x) => ({ ...x, isCompleted: mark })));
}
export async function applyWeightToAll(sessionId, slotId, kg) {
  const logs = D.setsFor(sessionId).filter((x) => x.exerciseSlotId === slotId);
  await putMany('sets', logs.map((x) => ({ ...x, actualWeightKg: kg })));
  toast(`Peso aplicado a las ${logs.length} series`);
}
export async function updateSet(set) { await put('sets', set); }
export async function addExtraSet(sessionId, dateIso, exercise, variant, last) {
  await put('sets', { sessionId, dateIso, exerciseSlotId: exercise.id, variantKey: variant.variantKey, displayName: variant.displayName, setNumber: (last?.setNumber || 0) + 1, targetReps: exercise.targetReps, actualWeightKg: last ? last.actualWeightKg : (variant.suggestedStartKg ?? 0), actualReps: last ? last.actualReps : firstIntFromReps(exercise.targetReps), isCompleted: last ? last.isCompleted : false });
}
export async function removeSet(id) { await del('sets', id); }
export async function discardInProgress() {
  const s = D.inProgressSession(); if (!s) return;
  await delWhere('sets', (x) => x.sessionId === s.id); await del('sessions', s.id);
  toast('Sesión descartada');
}
export async function completeInProgress(notes = '') {
  const s = D.inProgressSession(); if (!s) return;
  const sets = D.setsFor(s.id);
  const done = new Set(sets.filter((x) => x.isCompleted).map((x) => x.exerciseSlotId)).size;
  await delWhere('sets', (x) => x.sessionId === s.id && !x.isCompleted);
  const mins = clamp(Math.floor((now() - s.startedAtMillis) / 60000), 1, 240);
  const kcal = D.estimateCalories('GYM', mins, D.bodyWeightKg());
  await put('sessions', { ...s, status: 'COMPLETED', finishedAtMillis: now(), durationMinutes: mins, caloriesBurned: kcal, notes });
  toast(`Entreno guardado (${done} ejercicios · ${mins}m · -${kcal} kcal)`);
}
export async function logExtraActivity(cat, title, minutes, manualKcal, iso) {
  if (iso > todayIso()) { toast('No se pueden registrar actividades en días futuros'); return; }
  const kg = D.bodyWeightKg(); const mins = Math.max(5, int(minutes, 60));
  const finalTitle = String(title || '').trim() || D.activityOf(cat).label;
  let kcal;
  if (manualKcal > 0) kcal = manualKcal;
  else if (cat === 'OTHER' && String(title || '').trim() && AI.apiKey()) {
    try { kcal = await AI.estimateActivityKcal(finalTitle, mins, kg); } catch { kcal = D.estimateCalories(cat, mins, kg); }
  } else kcal = D.estimateCalories(cat, mins, kg);
  const t = iso === todayIso() ? now() : atLocalTime(iso, 19);
  await put('sessions', { dateIso: iso, startedAtMillis: t, finishedAtMillis: t, status: 'COMPLETED', isPlanWorkout: false, activityType: cat, customTitle: finalTitle, planId: null, dayNumber: null, durationMinutes: mins, caloriesBurned: kcal, notes: '' });
  toast(`Actividad guardada (-${kcal} kcal)`);
}
export async function deleteSession(session) {
  if (UI.editingSessionId === session.id) UI.editingSessionId = null;
  await delWhere('sets', (x) => x.sessionId === session.id);
  await delWhere('wodDetails', (w) => w.sessionId === session.id);
  await del('sessions', session.id);
  toast('Entreno eliminado');
}

// ======================= CUERPO =======================
export async function analyzeBody(blobsByAngle, weightKg, heightCm) {
  const prev = D.checkinsDesc()[0];
  const prevSummary = prev ? `Fecha ${prev.dateIso}: ${prev.weightKg}kg, Grasa ${prev.bodyFatPercent}%, Cintura ${prev.waistCm}cm, Pecho ${prev.chestCm}cm, Brazo ${prev.armCm}cm, Muslo ${prev.thighCm}cm` : null;
  const photos = [];
  for (const a of D.BODY_ANGLES) {
    const b = blobsByAngle[a.key]; if (!b) throw new Error(`Falta la foto: ${a.label}`);
    photos.push({ label: a.label, b64: await blobToBase64(b) });
  }
  return AI.estimateBody(photos, weightKg, heightCm, prevSummary);
}
export async function saveCheckIn(c, blobsByAngle) {
  const photos = {};
  for (const a of D.BODY_ANGLES) {
    const b = blobsByAngle[a.key];
    if (b) { const k = `body_${c.dateIso}_${a.key}_${uid()}`; await putPhoto(k, b); photos[a.key] = k; }
  }
  await put('checkins', { dateIso: c.dateIso, timestamp: now(), weightKg: num(c.weightKg), heightCm: int(c.heightCm), bodyFatPercent: num(c.bodyFatPercent), waistCm: num(c.waistCm), chestCm: num(c.chestCm), armCm: num(c.armCm), thighCm: num(c.thighCm), photos, aiSummary: c.aiSummary || '', notes: c.notes || '' });
  await kvSet('goals', { ...D.fallbackGoals(), bodyWeightKg: num(c.weightKg), heightCm: int(c.heightCm) });
  toast('Check-in corporal guardado');
  maybeWeeklyAssessment();
}
export async function updateCheckIn(existing, m) {
  const upd = { ...existing, weightKg: num(m.weightKg), heightCm: int(m.heightCm), bodyFatPercent: num(m.bodyFatPercent), waistCm: num(m.waistCm), chestCm: num(m.chestCm), armCm: num(m.armCm), thighCm: num(m.thighCm), notes: m.notes || '' };
  await put('checkins', upd);
  if (D.checkinsDesc()[0]?.id === existing.id) await kvSet('goals', { ...D.fallbackGoals(), bodyWeightKg: upd.weightKg, heightCm: upd.heightCm });
  toast('Medidas actualizadas');
}
export async function deleteCheckIn(item) {
  for (const k of Object.values(item.photos || {})) await delPhoto(k);
  await del('checkins', item.id);
  toast('Check-in eliminado');
}

// ======================= VALORACIÓN GLOBAL IA =======================
function buildAssessmentContext(moodText, note, weeks) {
  const today = todayIso(); const from = addDays(today, -7 * weeks);
  const checkins = D.checkinsDesc().slice(0, 8);
  const meals = S.meals.filter((m) => m.dateIso >= from && m.dateIso <= today);
  const sessions = D.completedSessions().filter((s) => s.dateIso >= from);
  const sets = S.sets.filter((x) => x.isCompleted && x.dateIso >= from);
  const logs = S.dailyLogs.filter((l) => l.dateIso >= addDays(today, -7 * weeks) && l.mood).sort((a, b) => (a.dateIso < b.dateIso ? -1 : 1));
  const wPlan = D.findWorkoutPlanForDate(today);
  const L = [`Fecha actual: ${today}. Periodo analizado: ${from} a ${today}.`, 'CHECK-INS CORPORALES (más reciente primero):'];
  if (!checkins.length) L.push('- sin datos');
  checkins.forEach((c) => L.push(`- ${c.dateIso}: peso ${c.weightKg} kg, grasa ${c.bodyFatPercent}%, cintura ${c.waistCm}, pecho ${c.chestCm}, brazo ${c.armCm}, muslo ${c.thighCm} cm`));
  L.push('NUTRICIÓN POR SEMANA (media de los días registrados vs objetivo):');
  if (!meals.length) L.push('- sin comidas registradas');
  const byWeek = {};
  meals.forEach((m) => { const w = mondayOf(m.dateIso); (byWeek[w] = byWeek[w] || []).push(m); });
  Object.keys(byWeek).sort().forEach((monday) => {
    const byDay = {}; byWeek[monday].forEach((m) => { (byDay[m.dateIso] = byDay[m.dateIso] || []).push(m); });
    const days = Object.values(byDay);
    const avgK = Math.round(days.reduce((a, d) => a + D.totals(d).kcal, 0) / days.length);
    const avgP = Math.round(days.reduce((a, d) => a + d.reduce((x, m) => x + num(m.proteinGrams), 0), 0) / days.length);
    const g = D.goalsFor(monday);
    L.push(`- semana del ${monday}: ${days.length}/7 días registrados, media ${avgK} kcal (objetivo ${g.dailyCalories}), proteína ${avgP} g (objetivo ${g.dailyProteinGrams})`);
  });
  L.push(`ENTRENOS POR SEMANA (objetivo ${wPlan ? wPlan.weeklyTargetDays : '-'} sesiones del plan):`);
  if (!sessions.length) L.push('- sin entrenos registrados');
  const sw = {}; sessions.forEach((s) => { const w = mondayOf(s.dateIso); (sw[w] = sw[w] || []).push(s); });
  Object.keys(sw).sort().forEach((monday) => {
    const ws = sw[monday]; const pc = ws.filter((s) => s.isPlanWorkout).length;
    const extras = ws.filter((s) => !s.isPlanWorkout).map((s) => `${s.customTitle} ${s.durationMinutes}min`).join(', ');
    L.push(`- semana del ${monday}: ${pc} sesiones del plan${extras ? `; extra: ${extras}` : ''}`);
  });
  L.push('PROGRESIÓN DE CARGAS (mejor serie, primera vs última sesión del periodo):');
  const byName = {}; sets.forEach((x) => { (byName[x.displayName] = byName[x.displayName] || []).push(x); });
  Object.entries(byName).sort((a, b) => b[1].length - a[1].length).slice(0, 8).forEach(([name, list]) => {
    const dates = [...new Set(list.map((x) => x.dateIso))].sort();
    const best = (d) => list.filter((x) => x.dateIso === d).reduce((a, b) => (b.actualWeightKg > a.actualWeightKg ? b : a));
    const f = best(dates[0]), l = best(dates[dates.length - 1]);
    L.push(`- ${name}: ${f.actualWeightKg}kg x${f.actualReps} (${f.dateIso}) → ${l.actualWeightKg}kg x${l.actualReps} (${l.dateIso})`);
  });
  L.push('ÁNIMO DIARIO:');
  if (!logs.length) L.push('- sin registros');
  logs.forEach((l) => L.push(`- ${l.dateIso}: ${l.mood}${l.note ? ` (${l.note})` : ''}`));
  if (moodText) L.push(`Resumen ánimo 7 días: ${moodText}`);
  if (note) L.push(`NOTA DEL USUARIO: ${note}`);
  return L.join('\n');
}
async function saveAssessment(type, weeks, r, ctx) {
  const today = todayIso();
  await put('assessments', { createdAt: now(), periodType: type, periodStartIso: addDays(today, -7 * weeks), periodEndIso: today, verdict: r.verdict, strengths: r.strengths, recommendation: r.adjustment, contextSnapshot: ctx.slice(0, 6000) });
}
export async function generateDetailedAssessment(note) {
  const weeks = 8; const ctx = buildAssessmentContext(D.moodSummary(7), note, weeks);
  const r = await AI.globalAssessment('MODO INFORME DETALLADO: el campo verdict puede tener hasta 5 frases con datos concretos, strengths hasta 4 puntos y adjustment 1-2 acciones muy concretas con cifras.\n\n' + ctx);
  await saveAssessment('MANUAL', weeks, r, ctx);
  return [r.verdict, r.strengths.length ? '\nPuntos fuertes:\n' + r.strengths.map((s) => `• ${s}`).join('\n') : '', r.adjustment ? `\nAjuste prioritario: ${r.adjustment}` : ''].join('\n').trim();
}
async function maybeWeeklyAssessment() {
  if (!AI.apiKey() || S.checkins.length < 2) return;
  const last = S.assessments.filter((a) => a.periodType === 'WEEKLY').sort((a, b) => b.createdAt - a.createdAt)[0];
  if (last && now() - last.createdAt < 5 * 86400000) return;
  UI.busy.weekly = true; render();
  try {
    const ctx = buildAssessmentContext('', '', 4);
    const r = await AI.globalAssessment(ctx);
    await saveAssessment('WEEKLY', 4, r, ctx);
    toast('Tu valoración semanal IA ya está en Cuerpo');
  } catch (e) { toast('No se pudo generar la valoración semanal: ' + e.message); }
  finally { delete UI.busy.weekly; render(); }
}

// ======================= LISTA DE LA COMPRA =======================
export async function generateShopping(plan, pdfB64) {
  if (!plan) return;
  if (UI.busy.shopping) return;
  UI.busy.shopping = true; render();
  try {
    const items = pdfB64 ? await AI.shoppingFromPdf(pdfB64, plan.name) : await AI.shoppingFromMeals(JSON.stringify(plan.meals || []), plan.name);
    if (!items.length) toast('La IA no encontró ingredientes en el plan');
    else { await put('shoppingLists', { planId: plan.id, generatedAt: now(), source: pdfB64 ? 'PDF' : 'PLAN', items, checked: [] }); toast(`Lista de la compra lista (${items.length} productos)`); }
  } catch (e) { toast('No se pudo generar la lista de la compra: ' + e.message); }
  finally { delete UI.busy.shopping; render(); }
}
export async function toggleShopItem(list, key) {
  const checked = new Set(list.checked || []);
  if (checked.has(key)) checked.delete(key); else checked.add(key);
  await put('shoppingLists', { ...list, checked: [...checked] });
}
export async function clearShopChecks(list) { await put('shoppingLists', { ...list, checked: [] }); }

// ======================= CROSSFIT / WOD =======================
export function openNewWod(iso) {
  if (iso > todayIso()) { toast('No se pueden registrar entrenos en días futuros'); return false; }
  UI.wod = { stage: 'PICK', error: null, editingSessionId: null, dateIso: iso, detectedDateIso: '', title: '', boxName: '', rawText: '', isPartner: false, timeCapMinutes: null, durationText: '60', notes: '', parts: [], images: [], text: '', showRaw: false };
  return true;
}
const rxText = (m) => (m.rxWeightKg != null && m.rxWeightAltKg != null ? `RX ${kgPlain(m.rxWeightKg)}/${kgPlain(m.rxWeightAltKg)} kg` : m.rxWeightKg != null ? `RX ${kgPlain(m.rxWeightKg)} kg` : '');
function buildWodPartDrafts(wod, excludeSessionId, useStored) {
  return wod.parts.map((part, i) => ({
    label: part.label || `Parte ${i + 1}`, format: part.format, scoreType: part.scoreType || 'NONE', timeCapMinutes: part.timeCapMinutes, description: part.description,
    result: part.resultText || '', capped: !!part.capped,
    movements: part.movements.map((m) => {
      let lastKg = null, lastDate = null, best = null, lastWeights = [];
      if (m.isWeighted) {
        const key = D.crossfitKey(m.name);
        const recent = D.recentWeightedSets(key, excludeSessionId);
        const sid = recent[0]?.sessionId;
        const lastSets = recent.filter((x) => x.sessionId === sid).sort((a, b) => a.setNumber - b.setNumber);
        lastWeights = lastSets.map((x) => x.actualWeightKg);
        lastKg = lastWeights.length ? Math.max(...lastWeights) : null;
        lastDate = lastSets[0]?.dateIso || null;
        best = D.bestWeight(key, excludeSessionId);
      }
      const count = clamp(m.loadSets || 1, 1, 10);
      const weights = !m.isWeighted ? [] : useStored
        ? Array.from({ length: count }, (_, k) => (m.weightsKg[k] > 0 ? kgPlain(m.weightsKg[k]) : ''))
        : Array.from({ length: count }, (_, k) => { const v = lastWeights[k] ?? lastWeights[lastWeights.length - 1] ?? m.rxWeightKg; return v != null ? kgPlain(v) : ''; });
      return { name: m.name.trim(), reps: m.reps, rxText: rxText(m), percentText: m.percentText, isWeighted: m.isWeighted, weights, lastWeightKg: lastKg, lastDateIso: lastDate, bestKg: best, isManual: false, rxWeightKg: m.rxWeightKg, rxWeightAltKg: m.rxWeightAltKg };
    })
  }));
}
function suggestWodDuration(w) {
  const caps = w.parts.reduce((a, p) => a + (p.timeCapMinutes || 0), 0);
  const base = w.timeCapMinutes || caps;
  return base > 0 ? clamp(base + 20, 30, 120) : 60;
}
export async function analyzeWodDraft() {
  const d = UI.wod; if (!d) return;
  d.stage = 'ANALYZING'; d.error = null;
  render();
  try {
    const imgs = []; for (const b of d.images) imgs.push(await blobToBase64(b));
    const wod = await AI.analyzeWod(imgs, d.text, d.dateIso);
    if (!UI.wod) return;
    const detected = isValidIso(wod.dateIso) && wod.dateIso <= todayIso() ? wod.dateIso : '';
    Object.assign(UI.wod, { stage: 'REVIEW', error: null, title: wod.title.trim() || 'WOD', boxName: wod.boxName.trim(), rawText: wod.rawText.trim(), isPartner: wod.isPartner, timeCapMinutes: wod.timeCapMinutes, detectedDateIso: detected, durationText: String(suggestWodDuration(wod)), parts: buildWodPartDrafts(wod, -1, false) });
  } catch (e) { if (UI.wod) Object.assign(UI.wod, { stage: 'PICK', error: 'No se pudo leer el WOD: ' + e.message }); }
}
export function manualWodDraft() {
  if (!UI.wod) return;
  Object.assign(UI.wod, { stage: 'REVIEW', title: UI.wod.title || 'WOD', parts: [{ label: 'WOD', format: '', scoreType: 'TIME', timeCapMinutes: null, description: '', result: '', capped: false, movements: [{ name: '', reps: '', rxText: '', percentText: '', isWeighted: true, weights: [''], lastWeightKg: null, lastDateIso: null, bestKg: null, isManual: true, rxWeightKg: null, rxWeightAltKg: null }] }] });
}
export function refreshMovementHistory(mv) {
  if (!mv.isWeighted || !mv.name.trim()) { mv.lastWeightKg = null; mv.bestKg = null; mv.lastDateIso = null; return; }
  const key = D.crossfitKey(mv.name); const ex = UI.wod?.editingSessionId ?? -1;
  const recent = D.recentWeightedSets(key, ex); const sid = recent[0]?.sessionId;
  const last = recent.filter((x) => x.sessionId === sid);
  mv.lastWeightKg = last.length ? Math.max(...last.map((x) => x.actualWeightKg)) : null;
  mv.lastDateIso = last[0]?.dateIso || null;
  mv.bestKg = D.bestWeight(key, ex);
}
export function openWodEditor(session) {
  const detail = S.wodDetails.find((w) => w.sessionId === session.id);
  const wod = detail?.wod ? AI.normalizeWod(detail.wod) : null;
  let parts;
  if (wod) parts = buildWodPartDrafts(wod, session.id, true);
  else {
    const groups = {}; D.setsFor(session.id).forEach((x) => { (groups[x.variantKey] = groups[x.variantKey] || []).push(x); });
    parts = [{ label: 'Registro', format: '', scoreType: 'NONE', timeCapMinutes: null, description: '', result: '', capped: false, movements: Object.values(groups).map((l) => { const s = l.sort((a, b) => a.setNumber - b.setNumber); return { name: s[0].displayName, reps: s[0].targetReps, rxText: '', percentText: '', isWeighted: true, weights: s.map((x) => kgPlain(x.actualWeightKg)), lastWeightKg: null, lastDateIso: null, bestKg: null, isManual: true, rxWeightKg: null, rxWeightAltKg: null }; }) }];
  }
  UI.wod = { stage: 'REVIEW', error: null, editingSessionId: session.id, dateIso: session.dateIso, detectedDateIso: '', title: detail?.title || session.customTitle.replace(/^CrossFit · /, ''), boxName: wod?.boxName || '', rawText: detail?.rawText || '', isPartner: !!detail?.isPartner, timeCapMinutes: wod?.timeCapMinutes ?? null, durationText: String(session.durationMinutes), notes: wod?.userNotes || '', parts, images: [], text: '', showRaw: false };
}
const wodSummary = (d) => d.parts.filter((p) => String(p.result).trim() || p.capped).map((p) => `${p.label}: ${String(p.result).trim() || '—'}${p.capped ? ' (time cap)' : ''}`).join(' | ');
export async function saveWod() {
  const d = UI.wod; if (!d || d.stage === 'SAVING') return;
  const iso = isValidIso(d.dateIso) ? d.dateIso : todayIso();
  if (iso > todayIso()) { toast('No se pueden registrar entrenos en días futuros'); return; }
  d.stage = 'SAVING';
  try {
    const dur = clamp(int(d.durationText, 60), 5, 240);
    const kcal = D.estimateCalories('CROSSFIT', dur, D.bodyWeightKg());
    const title = String(d.title || '').trim() || 'WOD';
    const summary = wodSummary(d);
    const notesText = [summary, String(d.notes || '').trim()].filter(Boolean).join(' · ');
    const existing = d.editingSessionId != null ? D.sessionById(d.editingSessionId) : null;
    const start = existing && existing.dateIso === iso ? existing.startedAtMillis : iso === todayIso() ? now() - dur * 60000 : atLocalTime(iso, 19);
    const session = { ...(existing ? { id: existing.id } : {}), dateIso: iso, startedAtMillis: start, finishedAtMillis: start + dur * 60000, status: 'COMPLETED', isPlanWorkout: false, activityType: 'CROSSFIT', customTitle: `CrossFit · ${title}`, planId: null, dayNumber: null, durationMinutes: dur, caloriesBurned: kcal, notes: notesText };
    const sid = await put('sessions', session);
    const prs = []; const newSets = []; const storedParts = [];
    d.parts.forEach((part, pi) => {
      const storedMv = [];
      part.movements.forEach((mv, mi) => {
        if (!String(mv.name).trim()) return;
        const ws = mv.isWeighted ? mv.weights.map(parseKgInput).filter((x) => x != null) : [];
        storedMv.push({ name: mv.name.trim(), reps: mv.reps, rxWeightKg: mv.rxWeightKg, rxWeightAltKg: mv.rxWeightAltKg, percentText: mv.percentText, loadSets: clamp(mv.weights.length, 1, 10), isWeighted: mv.isWeighted, weightsKg: mv.weights.map((w) => parseKgInput(w) || 0) });
        if (!ws.length) return;
        const key = D.crossfitKey(mv.name);
        const prevBest = D.bestWeight(key, sid); const top = Math.max(...ws);
        if (prevBest != null && prevBest > 0 && top > prevBest) prs.push(`${mv.name.trim()} ${kgPlain(top)} kg`);
        ws.forEach((w, si) => newSets.push({ sessionId: sid, dateIso: iso, exerciseSlotId: `wod_${pi}_${mi}`, variantKey: key, displayName: mv.name.trim(), setNumber: si + 1, targetReps: String(mv.reps || '').slice(0, 80), actualWeightKg: w, actualReps: firstIntFromReps(mv.reps), isCompleted: true }));
      });
      storedParts.push({ label: part.label, format: part.format, scoreType: part.scoreType, timeCapMinutes: part.timeCapMinutes, description: part.description, movements: storedMv, resultText: String(part.result || '').trim(), capped: !!part.capped });
    });
    await delWhere('sets', (x) => x.sessionId === sid);
    await putMany('sets', newSets);
    const stored = { title, dateIso: iso, boxName: d.boxName, isPartner: d.isPartner, timeCapMinutes: d.timeCapMinutes, rawText: d.rawText, parts: storedParts, userNotes: String(d.notes || '').trim() };
    await put('wodDetails', { sessionId: sid, title, rawText: d.rawText, wod: stored, isPartner: d.isPartner, resultSummary: summary });
    UI.wod = null;
    toast(prs.length ? '🏆 ¡Nuevo PR! ' + prs.join(', ') : `WOD guardado (-${kcal} kcal)`);
  } catch (e) { if (UI.wod) Object.assign(UI.wod, { stage: 'REVIEW', error: 'Error al guardar: ' + e.message }); }
}

// ======================= COPIA DE SEGURIDAD (compatible con la app Android) =======================
export async function exportBackup(includePhotos) {
  const plansById = Object.fromEntries(S.workoutPlans.map((p) => [p.id, p]));
  const nPlansById = Object.fromEntries(S.plans.map((p) => [p.id, p]));
  const goals = D.fallbackGoals();
  const bodyCheckIns = [];
  for (const b of [...S.checkins].sort((a, c) => (a.dateIso < c.dateIso ? -1 : 1))) {
    const item = { dateIso: b.dateIso, timestamp: b.timestamp, weightKg: b.weightKg, heightCm: b.heightCm, bodyFatPercent: b.bodyFatPercent, waistCm: b.waistCm, chestCm: b.chestCm, armCm: b.armCm, thighCm: b.thighCm, aiSummary: b.aiSummary || '', notes: b.notes || '' };
    if (includePhotos && b.photos) {
      item.photoData = {};
      for (const [ang, k] of Object.entries(b.photos)) { const blob = await getPhoto(k); if (blob) item.photoData[ang] = await blobToDataUrl(blob); }
    }
    bodyCheckIns.push(item);
  }
  const payload = {
    version: 8,
    fallbackGoals: { dailyCalories: goals.dailyCalories, dailyProteinGrams: goals.dailyProteinGrams, dailyCarbsGrams: goals.dailyCarbsGrams, dailyFatGrams: goals.dailyFatGrams, activePlanPeriod: goals.activePlanPeriod || '', bodyWeightKg: goals.bodyWeightKg, heightCm: goals.heightCm },
    plans: D.plansSorted().reverse().map((p) => ({ name: p.name, startDateIso: p.startDateIso, endDateIso: p.endDateIso, dailyCalories: p.dailyCalories, dailyProteinGrams: p.dailyProteinGrams, dailyCarbsGrams: p.dailyCarbsGrams, dailyFatGrams: p.dailyFatGrams, meals: p.meals || [] })),
    meals: [...S.meals].sort((a, b) => a.timestamp - b.timestamp).map((m) => ({ dateIso: m.dateIso, timestamp: m.timestamp, category: m.category, dishName: m.dishName, calories: m.calories, proteinGrams: m.proteinGrams, carbsGrams: m.carbsGrams, fatGrams: m.fatGrams })),
    workoutPlans: D.workoutPlansSorted().reverse().map((w) => ({ name: w.name, startDateIso: w.startDateIso, endDateIso: w.endDateIso, weeklyTargetDays: w.weeklyTargetDays, days: w.days || [] })),
    workoutSessions: D.completedSessions().sort((a, b) => (a.dateIso < b.dateIso ? -1 : a.dateIso > b.dateIso ? 1 : (a.finishedAtMillis || 0) - (b.finishedAtMillis || 0))).map((s) => {
      const wd = S.wodDetails.find((w) => w.sessionId === s.id);
      return {
        dateIso: s.dateIso, startedAtMillis: s.startedAtMillis, finishedAtMillis: s.finishedAtMillis ?? null, status: s.status, isPlanWorkout: s.isPlanWorkout, activityType: s.activityType, customTitle: s.customTitle, dayNumber: s.dayNumber ?? null, durationMinutes: s.durationMinutes, caloriesBurned: s.caloriesBurned, notes: s.notes || '',
        sets: D.setsFor(s.id).map((x) => ({ dateIso: x.dateIso, exerciseSlotId: x.exerciseSlotId, variantKey: x.variantKey, displayName: x.displayName, setNumber: x.setNumber, targetReps: x.targetReps, actualWeightKg: x.actualWeightKg, actualReps: x.actualReps, isCompleted: x.isCompleted })),
        planName: s.planId != null ? plansById[s.planId]?.name ?? null : null, planStartDateIso: s.planId != null ? plansById[s.planId]?.startDateIso ?? null : null,
        wodTitle: wd ? wd.title : null, wodRawText: wd ? wd.rawText : null, wodJson: wd ? JSON.stringify(wd.wod) : null, wodResultSummary: wd ? wd.resultSummary : null
      };
    }),
    bodyCheckIns,
    dailyLogs: [...S.dailyLogs].sort((a, b) => (a.dateIso < b.dateIso ? -1 : 1)).map((l) => ({ dateIso: l.dateIso, mood: l.mood ?? null, note: l.note ?? null, coachPhrase: l.coachPhrase ?? null, coachGeneratedAt: l.coachGeneratedAt ?? null })),
    aiAssessments: [...S.assessments].sort((a, b) => a.createdAt - b.createdAt).map((a) => ({ createdAt: a.createdAt, periodType: a.periodType, periodStartIso: a.periodStartIso, periodEndIso: a.periodEndIso, verdict: a.verdict, strengths: a.strengths || [], recommendation: a.recommendation, contextSnapshot: a.contextSnapshot || '' })),
    shoppingLists: S.shoppingLists.map((l) => { const p = nPlansById[l.planId]; return p ? { planName: p.name, planStartDateIso: p.startDateIso, generatedAt: l.generatedAt, source: l.source, items: l.items || [], checked: l.checked || [] } : null; }).filter(Boolean)
  };
  const text = JSON.stringify(payload, null, 2);
  await kvSet('lastBackupAt', now());
  return { text, filename: `nutrivision_full_backup_${todayIso()}.json`, summary: `Backup completo (${payload.meals.length} comidas, ${payload.workoutSessions.length} entrenos, ${payload.bodyCheckIns.length} check-ins)` };
}

export async function importBackup(raw) {
  let p;
  try { p = JSON.parse(raw); } catch { throw new Error('El archivo no es un JSON válido'); }
  if (!p || typeof p !== 'object') throw new Error('Backup vacío');
  if (p.fallbackGoals) await kvSet('goals', { ...D.DEFAULT_GOALS, ...p.fallbackGoals });
  // 1. Planes nutricionales (sin duplicar: nombre + fechas)
  const planKeys = new Set(S.plans.map((x) => `${x.name}|${x.startDateIso}|${x.endDateIso}`));
  const newPlans = (p.plans || []).filter((x) => { const k = `${x.name}|${x.startDateIso}|${x.endDateIso}`; if (planKeys.has(k)) return false; planKeys.add(k); return true; })
    .map((x) => ({ name: x.name, startDateIso: x.startDateIso, endDateIso: x.endDateIso, dailyCalories: int(x.dailyCalories), dailyProteinGrams: int(x.dailyProteinGrams), dailyCarbsGrams: int(x.dailyCarbsGrams), dailyFatGrams: int(x.dailyFatGrams), meals: (x.meals || []).map((m) => ({ ...m, id: m.id || uid() })) }));
  await putMany('plans', newPlans);
  // 1b. Listas de la compra
  const planIdByNameStart = Object.fromEntries(S.plans.map((x) => [`${x.name}|${x.startDateIso}`, x.id]));
  for (const sl of p.shoppingLists || []) {
    const pid = planIdByNameStart[`${sl.planName}|${sl.planStartDateIso}`];
    if (pid == null || S.shoppingLists.some((l) => l.planId === pid)) continue;
    await put('shoppingLists', { planId: pid, generatedAt: sl.generatedAt || now(), source: sl.source || 'PLAN', items: sl.items || [], checked: sl.checked || [] });
  }
  // 2. Comidas (sin duplicar: fecha + hora + plato)
  const mealKeys = new Set(S.meals.map((m) => `${m.dateIso}|${m.timestamp}|${m.dishName}`));
  const newMeals = (p.meals || []).filter((m) => { const k = `${m.dateIso}|${m.timestamp}|${m.dishName}`; if (mealKeys.has(k)) return false; mealKeys.add(k); return true; })
    .map((m) => ({ dateIso: m.dateIso, timestamp: m.timestamp, category: m.category, dishName: m.dishName, calories: int(m.calories), proteinGrams: num(m.proteinGrams), carbsGrams: num(m.carbsGrams), fatGrams: num(m.fatGrams) }));
  await putMany('meals', newMeals);
  // 3. Rutinas
  const wpKeys = new Set(S.workoutPlans.map((x) => `${x.name}|${x.startDateIso}|${x.endDateIso}`));
  const newWp = (p.workoutPlans || []).filter((x) => { const k = `${x.name}|${x.startDateIso}|${x.endDateIso}`; if (wpKeys.has(k)) return false; wpKeys.add(k); return true; })
    .map((x) => ({ name: x.name, startDateIso: x.startDateIso, endDateIso: x.endDateIso, weeklyTargetDays: int(x.weeklyTargetDays, (x.days || []).length), days: x.days || [] }));
  await putMany('workoutPlans', newWp);
  newWp.forEach((w) => D.prefetchExerciseImages(w.days));
  const wpIdByKey = Object.fromEntries(S.workoutPlans.map((x) => [`${x.name}|${x.startDateIso}`, x.id]));
  // 4. Entrenos (sin duplicar: fecha + hora de inicio)
  const sKeys = new Set(D.completedSessions().map((s) => `${s.dateIso}|${s.startedAtMillis}`));
  let importedSessions = 0;
  for (const ws of p.workoutSessions || []) {
    const k = `${ws.dateIso}|${ws.startedAtMillis}`; if (sKeys.has(k)) continue; sKeys.add(k);
    const planId = ws.planName && ws.planStartDateIso ? wpIdByKey[`${ws.planName}|${ws.planStartDateIso}`] ?? null : null;
    const sid = await put('sessions', { dateIso: ws.dateIso, startedAtMillis: ws.startedAtMillis, finishedAtMillis: ws.finishedAtMillis ?? null, status: ws.status || 'COMPLETED', isPlanWorkout: !!ws.isPlanWorkout, activityType: ws.activityType || 'OTHER', customTitle: ws.customTitle || '', planId, dayNumber: ws.dayNumber ?? null, durationMinutes: int(ws.durationMinutes, 60), caloriesBurned: int(ws.caloriesBurned), notes: ws.notes || '' });
    await putMany('sets', (ws.sets || []).map((x) => ({ sessionId: sid, dateIso: x.dateIso, exerciseSlotId: x.exerciseSlotId, variantKey: x.variantKey, displayName: x.displayName, setNumber: int(x.setNumber, 1), targetReps: String(x.targetReps ?? ''), actualWeightKg: num(x.actualWeightKg), actualReps: int(x.actualReps), isCompleted: !!x.isCompleted })));
    if (ws.wodJson) {
      let wod = null; try { wod = AI.normalizeWod(JSON.parse(ws.wodJson)); } catch { /* json roto */ }
      if (wod) await put('wodDetails', { sessionId: sid, title: ws.wodTitle || ws.customTitle, rawText: ws.wodRawText || '', wod, isPartner: !!wod.isPartner, resultSummary: ws.wodResultSummary || '' });
    }
    importedSessions++;
  }
  // 5. Check-ins (sin duplicar: fecha + hora)
  const cKeys = new Set(S.checkins.map((c) => `${c.dateIso}|${c.timestamp}`));
  let newCheckIns = 0;
  for (const b of p.bodyCheckIns || []) {
    const k = `${b.dateIso}|${b.timestamp}`; if (cKeys.has(k)) continue; cKeys.add(k);
    const photos = {};
    for (const [ang, dataUrl] of Object.entries(b.photoData || {})) {
      try { const key = `body_${b.dateIso}_${ang}_${uid()}`; await putPhoto(key, await dataUrlToBlob(dataUrl)); photos[ang] = key; } catch { /* foto dañada */ }
    }
    await put('checkins', { dateIso: b.dateIso, timestamp: b.timestamp, weightKg: num(b.weightKg), heightCm: int(b.heightCm), bodyFatPercent: num(b.bodyFatPercent), waistCm: num(b.waistCm), chestCm: num(b.chestCm), armCm: num(b.armCm), thighCm: num(b.thighCm), photos, aiSummary: b.aiSummary || '', notes: b.notes || '' });
    newCheckIns++;
  }
  // 6. Diario (ánimo)
  for (const b of p.dailyLogs || []) {
    if (!b.dateIso) continue;
    const ex = D.dailyLog(b.dateIso);
    await put('dailyLogs', ex ? { ...ex, mood: b.mood ?? ex.mood, note: b.note ?? ex.note, coachPhrase: ex.coachPhrase ?? b.coachPhrase, coachGeneratedAt: ex.coachGeneratedAt ?? b.coachGeneratedAt } : { dateIso: b.dateIso, mood: b.mood ?? null, note: b.note ?? null, coachPhrase: b.coachPhrase ?? null, coachGeneratedAt: b.coachGeneratedAt ?? null });
  }
  // 7. Valoraciones IA
  const aiKeys = new Set(S.assessments.map((a) => a.createdAt));
  await putMany('assessments', (p.aiAssessments || []).filter((a) => { if (aiKeys.has(a.createdAt)) return false; aiKeys.add(a.createdAt); return true; })
    .map((a) => ({ createdAt: a.createdAt, periodType: a.periodType, periodStartIso: a.periodStartIso, periodEndIso: a.periodEndIso, verdict: a.verdict, strengths: a.strengths || [], recommendation: a.recommendation, contextSnapshot: a.contextSnapshot || '' })));
  return `Importado sin duplicados: ${newMeals.length} comidas, ${importedSessions} entrenos, ${newCheckIns} check-ins, ${(p.dailyLogs || []).length} días de ánimo`;
}
export { isoOf };
