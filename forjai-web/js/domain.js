// ===== Lógica de negocio (portada 1:1 desde la app Android) =====
import { S, kv } from './db.js';
import { todayIso, parseIso, mondayOf, addDays, dowNum, DOW_KEYS, stripAccents, num, firstIntFromReps } from './util.js';

export const COLORS = {
  red: '#FA114F', green: '#30D158', cyan: '#00E5FF', amber: '#FF9F0A', sky: '#64D2FF', purple: '#BF5AF2', danger: '#FF453A', muted: '#98989F'
};

export const MEAL_CATEGORIES = [
  { key: 'DESAYUNO', label: 'Desayuno' },
  { key: 'PRE_ENTRENO', label: 'Pre-Entreno / Media Mañana' },
  { key: 'COMIDA', label: 'Comida' },
  { key: 'MERIENDA', label: 'Merienda' },
  { key: 'CENA', label: 'Cena' },
  { key: 'SNACK', label: 'Snack' }
];
export const catLabel = (k) => (MEAL_CATEGORIES.find((c) => c.key === k) || MEAL_CATEGORIES[5]).label;
export const catOrder = (k) => { const i = MEAL_CATEGORIES.findIndex((c) => c.key === k); return i < 0 ? 99 : i; };

export function planCategoryOf(raw) {
  const n = String(raw || '').trim().toUpperCase();
  if (['DESAYUNO', 'BREAKFAST'].includes(n)) return 'DESAYUNO';
  if (['PRE_ENTRENO', 'PRE-ENTRENO', 'PREENTRENO', 'MEDIA MAÑANA', 'MEDIA_MAÑANA', 'ALMUERZO'].includes(n)) return 'PRE_ENTRENO';
  if (['COMIDA', 'LUNCH'].includes(n)) return 'COMIDA';
  if (['MERIENDA', 'POST_ENTRENO', 'POST-ENTRENO'].includes(n)) return 'MERIENDA';
  if (['CENA', 'DINNER'].includes(n)) return 'CENA';
  return 'SNACK';
}
export function slotToCategory(slotName) {
  const n = stripAccents(String(slotName || '')).trim().toUpperCase();
  if (n.startsWith('DESAY')) return 'DESAYUNO';
  if (n.startsWith('PRE') || n.includes('MEDIA') || n.startsWith('ALMUER')) return 'PRE_ENTRENO';
  if (n.startsWith('COMIDA') || n === 'LUNCH') return 'COMIDA';
  if (n.startsWith('MERIEN') || n.startsWith('POST')) return 'MERIENDA';
  if (n.startsWith('CENA') || n === 'DINNER') return 'CENA';
  return planCategoryOf(slotName);
}
const DAY_ALIASES = [
  ['MONDAY', 'LUNES', 'LUN'], ['TUESDAY', 'MARTES', 'MAR'], ['WEDNESDAY', 'MIERCOLES', 'MIÉRCOLES', 'MIE'],
  ['THURSDAY', 'JUEVES', 'JUE'], ['FRIDAY', 'VIERNES', 'VIE'], ['SATURDAY', 'SABADO', 'SÁBADO', 'SAB'], ['SUNDAY', 'DOMINGO', 'DOM']
];
export function planDayMatches(rawDay, dow) { return DAY_ALIASES[dow - 1].includes(String(rawDay || '').trim().toUpperCase()); }
export const isDailyItem = (it) => ['ALL', 'TODOS', 'DIARIO'].includes(String(it.dayOfWeek || '').trim().toUpperCase());

/** Tomas del plan para un día concreto (si no hay del día, usa las marcadas como diarias). */
export function buildPlanChecklist(planned, dateIso, meals) {
  const dow = dowNum(dateIso);
  const forDay = planned.filter((it) => planDayMatches(it.dayOfWeek, dow));
  const daily = planned.filter(isDailyItem);
  const dayCats = new Set(forDay.map((it) => planCategoryOf(it.category)));
  const items = [...forDay, ...daily.filter((it) => !dayCats.has(planCategoryOf(it.category)))];
  const used = new Set();
  return items
    .map((it) => ({ item: it, category: planCategoryOf(it.category) }))
    .sort((a, b) => catOrder(a.category) - catOrder(b.category))
    .map(({ item, category }) => {
      const match = meals.find((m) => !used.has(m.id) && m.category === category && m.dishName.trim().toLowerCase() === String(item.dishName || '').trim().toLowerCase());
      if (match) used.add(match.id);
      return { item, category, loggedMeal: match || null };
    });
}
export function plannedForCategory(planned, dateIso, category) {
  const dow = dowNum(dateIso);
  const day = planned.filter((it) => planDayMatches(it.dayOfWeek, dow) && planCategoryOf(it.category) === category);
  if (day.length) return day;
  return planned.filter((it) => isDailyItem(it) && planCategoryOf(it.category) === category);
}

export const MOODS = [
  { key: 'ENERGIZED', emoji: '⚡', label: 'Animado', color: '#30D158' },
  { key: 'GOOD', emoji: '🙂', label: 'Bien', color: '#64D2FF' },
  { key: 'TIRED', emoji: '😴', label: 'Cansado', color: '#FF9F0A' },
  { key: 'LOW', emoji: '😫', label: 'Bajo', color: '#FF453A' }
];
export const moodOf = (k) => MOODS.find((m) => m.key === k) || null;

export const ACTIVITY = [
  { key: 'GYM', label: 'Gimnasio (Plan)', met: 5.5 },
  { key: 'PADEL', label: 'Pádel', met: 7.0 },
  { key: 'SNOW', label: 'Snow / Esquí', met: 7.0 },
  { key: 'CLIMBING', label: 'Escalada / Boulder', met: 7.5 },
  { key: 'RUNNING', label: 'Running', met: 9.0 },
  { key: 'WALKING', label: 'Caminata / Cinta inclinada', met: 4.5 },
  { key: 'SWIMMING', label: 'Natación', met: 7.0 },
  { key: 'CROSSFIT', label: 'CrossFit / WOD', met: 8.0 },
  { key: 'OTHER', label: 'Otra actividad', met: 6.0 }
];
export const activityOf = (k) => ACTIVITY.find((a) => a.key === k) || ACTIVITY[ACTIVITY.length - 1];
export function estimateCalories(catKey, minutes, kg) { return Math.round(activityOf(catKey).met * kg * (Math.max(1, minutes) / 60)); }
export function guessActivity(title) {
  const t = String(title || '').toLowerCase();
  if (t.includes('pádel') || t.includes('padel')) return 'PADEL';
  if (t.includes('snow') || t.includes('esquí') || t.includes('esqui') || t.includes('ski')) return 'SNOW';
  if (t.includes('escal') || t.includes('boulder') || t.includes('rocódromo')) return 'CLIMBING';
  if (t.includes('corr') || t.includes('running') || t.includes('carrera')) return 'RUNNING';
  if (t.includes('camin') || t.includes('cinta') || t.includes('andar') || t.includes('paseo')) return 'WALKING';
  if (t.includes('nad') || t.includes('natación') || t.includes('piscina')) return 'SWIMMING';
  if (t.includes('crossfit') || t.includes('cross fit') || t.includes('wod')) return 'CROSSFIT';
  if (t.includes('gym') || t.includes('gimnasio') || t.includes('pesas')) return 'GYM';
  return 'OTHER';
}
/** CrossFit cuenta como entreno (Hoy / Calendario) pero no como sesión del plan de gimnasio. */
export const countsAsTraining = (s) => s.isPlanWorkout || s.activityType === 'CROSSFIT';

// ---------- Objetivos y planes ----------
export const DEFAULT_GOALS = { dailyCalories: 2800, dailyProteinGrams: 160, dailyCarbsGrams: 370, dailyFatGrams: 78, activePlanPeriod: '', bodyWeightKg: 78.0, heightCm: 186 };
export const fallbackGoals = () => ({ ...DEFAULT_GOALS, ...(kv('goals') || {}) });

const byStartDesc = (a, b) => (a.startDateIso < b.startDateIso ? 1 : a.startDateIso > b.startDateIso ? -1 : (b.id || 0) - (a.id || 0));
export const plansSorted = () => [...S.plans].sort(byStartDesc);
export const workoutPlansSorted = () => [...S.workoutPlans].sort(byStartDesc);
const inRange = (p, iso) => p.startDateIso && p.endDateIso && iso >= p.startDateIso && iso <= p.endDateIso;
export const findPlanForDate = (iso) => plansSorted().find((p) => inRange(p, iso)) || null;
export const findWorkoutPlanForDate = (iso) => workoutPlansSorted().find((p) => inRange(p, iso)) || null;

export function goalsFor(iso) {
  const fb = fallbackGoals();
  const p = findPlanForDate(iso);
  if (!p) return fb;
  return { ...fb, dailyCalories: p.dailyCalories, dailyProteinGrams: p.dailyProteinGrams, dailyCarbsGrams: p.dailyCarbsGrams, dailyFatGrams: p.dailyFatGrams, activePlanPeriod: p.name };
}

// ---------- Consultas ----------
export const mealsOn = (iso) => S.meals.filter((m) => m.dateIso === iso).sort((a, b) => a.timestamp - b.timestamp);
export const completedSessions = () => S.sessions.filter((s) => s.status === 'COMPLETED');
export const sessionsOn = (iso) => completedSessions().filter((s) => s.dateIso === iso).sort((a, b) => (a.finishedAtMillis || 0) - (b.finishedAtMillis || 0));
export const inProgressSession = () => S.sessions.filter((s) => s.status === 'IN_PROGRESS').sort((a, b) => b.startedAtMillis - a.startedAtMillis)[0] || null;
export const setsFor = (sessionId) => S.sets.filter((x) => x.sessionId === sessionId).sort((a, b) => a.id - b.id);
export const sessionById = (id) => S.sessions.find((s) => s.id === id) || null;
export const dailyLog = (iso) => S.dailyLogs.find((l) => l.dateIso === iso) || null;
export const checkinsDesc = () => [...S.checkins].sort((a, b) => (a.dateIso < b.dateIso ? 1 : a.dateIso > b.dateIso ? -1 : b.timestamp - a.timestamp));
export const totals = (meals) => ({
  kcal: Math.round(meals.reduce((a, m) => a + num(m.calories), 0)),
  p: Math.round(meals.reduce((a, m) => a + num(m.proteinGrams), 0)),
  c: Math.round(meals.reduce((a, m) => a + num(m.carbsGrams), 0)),
  f: Math.round(meals.reduce((a, m) => a + num(m.fatGrams), 0))
});
export function bodyWeightKg() { return Math.max(40, num(fallbackGoals().bodyWeightKg, 78)); }

/** Recomendación de entreno para cualquier fecha (mismo ciclo del plan que en Android). */
export function computeRecommended(refIso) {
  const plan = findWorkoutPlanForDate(refIso) || workoutPlansSorted()[0] || null;
  const days = plan ? plan.days || [] : [];
  const monday = mondayOf(refIso); const sunday = addDays(monday, 6);
  const weekSessions = completedSessions().filter((s) => s.dateIso >= monday && s.dateIso <= sunday);
  const planSessions = weekSessions.filter((s) => s.isPlanWorkout);
  const weeklyKcal = weekSessions.reduce((a, s) => a + num(s.caloriesBurned), 0);
  const target = plan ? plan.weeklyTargetDays || days.length : days.length;
  const isPast = refIso < todayIso();
  let next = null;
  if (days.length) {
    const missing = days.find((d) => !planSessions.some((s) => s.dayNumber === d.dayNumber));
    if (isPast) next = (missing || days[0]).dayNumber;
    else if (!planSessions.length) next = days[0].dayNumber;
    else {
      const maxDone = Math.max(0, ...planSessions.map((s) => s.dayNumber || 0));
      const cand = days.find((d) => d.dayNumber === maxDone + 1);
      next = (cand || missing || days[0]).dayNumber;
    }
  }
  const suggested = days.find((d) => d.dayNumber === next) || days[0] || null;
  return { activePlan: plan, allDays: days, suggestedDay: suggested, completedPlanSessionsThisWeek: planSessions.length, weeklyTarget: target, weeklyCaloriesBurned: weeklyKcal };
}

export function loggedStreak(today = todayIso()) {
  const set = new Set(S.meals.map((m) => m.dateIso));
  let day = set.has(today) ? today : addDays(today, -1);
  let count = 0;
  while (set.has(day) && count < 3650) { count++; day = addDays(day, -1); }
  return count;
}

export function moodSummary(days = 7) {
  const t = todayIso(); const counts = {};
  for (let i = 0; i < days; i++) { const l = dailyLog(addDays(t, -i)); if (l && l.mood) counts[l.mood] = (counts[l.mood] || 0) + 1; }
  const entries = MOODS.filter((m) => counts[m.key]).map((m) => `${m.emoji} ${m.label}: ${counts[m.key]}`);
  return entries.length ? entries.join(' · ') : 'Sin registros de ánimo esta semana';
}

// ---------- Lista de la compra ----------
export const SHOP_CATS = [
  { key: 'PROTEINAS', label: 'Proteínas', emoji: '🍗' },
  { key: 'VERDURAS', label: 'Verduras', emoji: '🥬' },
  { key: 'FRUTA', label: 'Fruta', emoji: '🍌' },
  { key: 'LACTEOS', label: 'Lácteos y huevos', emoji: '🥛' },
  { key: 'DESPENSA', label: 'Despensa', emoji: '🌾' },
  { key: 'SALSAS', label: 'Salsas y condimentos', emoji: '🧂' }
];
export function shopCategoryOf(raw) {
  const n = stripAccents(String(raw || '')).trim().toUpperCase();
  if (SHOP_CATS.some((c) => c.key === n)) return n;
  if (n.startsWith('PROTE') || n.includes('CARNE') || n.includes('PESCADO')) return 'PROTEINAS';
  if (n.startsWith('VERDU') || n.includes('HORTALIZA')) return 'VERDURAS';
  if (n.startsWith('FRUT')) return 'FRUTA';
  if (n.startsWith('LACT') || n.includes('HUEVO')) return 'LACTEOS';
  if (n.startsWith('SALSA') || n.includes('CONDIMENT') || n.includes('ESPECIA')) return 'SALSAS';
  return 'DESPENSA';
}
export const shopKey = (item) => String(item.name || '').trim().toLowerCase();
export function formatShopQty(qty, unit) {
  const u = String(unit || '').trim().toLowerCase();
  const es = (v) => v.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/,00$/, '');
  if (!(qty > 0)) return '—';
  if (['g', 'gr', 'gramos'].includes(u)) return qty >= 1000 ? `${es(qty / 1000)} kg` : `${Math.max(10, Math.round(qty / 10) * 10)} g`;
  if (u === 'kg') return `${es(qty)} kg`;
  if (u === 'ml') return qty >= 1000 ? `${es(qty / 1000)} L` : `${Math.max(10, Math.round(qty / 10) * 10)} ml`;
  if (['l', 'litros'].includes(u)) return `${es(qty)} L`;
  return `${Math.ceil(qty)} ${String(unit || '').trim() || 'ud'}`;
}
export function shoppingPlanFor(iso) { return findPlanForDate(iso) || findPlanForDate(todayIso()) || plansSorted()[0] || null; }

// ---------- CrossFit ----------
export const SCORE_TYPES = ['NONE', 'TIME', 'ROUNDS_REPS', 'REPS', 'WEIGHT', 'CALORIES'];
export function scoreLabel(t) {
  return ({ TIME: 'Tiempo (mm:ss)', ROUNDS_REPS: 'Rondas + reps (ej. 5+12)', REPS: 'Repeticiones totales', WEIGHT: 'Peso máximo (kg)', CALORIES: 'Calorías totales' })[String(t || '').toUpperCase()] || 'Resultado';
}
export function crossfitKey(name) {
  const slug = stripAccents(String(name || '').trim().toLowerCase()).replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  return 'cf_' + (slug || 'movimiento');
}
/** Series anteriores con peso de un movimiento (excluyendo una sesión). */
export function recentWeightedSets(variantKey, excludeSessionId) {
  return S.sets
    .filter((x) => x.variantKey === variantKey && x.isCompleted && x.actualWeightKg > 0 && x.sessionId !== excludeSessionId)
    .sort((a, b) => (a.dateIso < b.dateIso ? 1 : a.dateIso > b.dateIso ? -1 : b.sessionId - a.sessionId || a.setNumber - b.setNumber));
}
export function bestWeight(variantKey, excludeSessionId) {
  const list = S.sets.filter((x) => x.variantKey === variantKey && x.isCompleted && x.sessionId !== excludeSessionId);
  return list.length ? Math.max(...list.map((x) => x.actualWeightKg)) : null;
}
export function crossfitMarks() {
  const sets = S.sets.filter((x) => String(x.variantKey).startsWith('cf_') && x.isCompleted && x.actualWeightKg > 0);
  const groups = {};
  sets.forEach((x) => { (groups[x.variantKey] = groups[x.variantKey] || []).push(x); });
  return Object.entries(groups).map(([key, list]) => {
    const best = list.reduce((a, b) => (b.actualWeightKg > a.actualWeightKg ? b : a));
    const lastDate = list.reduce((a, b) => (b.dateIso > a ? b.dateIso : a), '');
    const lastKg = Math.max(...list.filter((x) => x.dateIso === lastDate).map((x) => x.actualWeightKg));
    const sorted = [...list].sort((a, b) => (a.dateIso < b.dateIso ? -1 : 1));
    return { key, name: sorted[sorted.length - 1].displayName, bestKg: best.actualWeightKg, bestDateIso: best.dateIso, lastKg, lastDateIso: lastDate, sessions: new Set(list.map((x) => x.sessionId)).size };
  }).sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
}

// ---------- Entreno: series precargadas ----------
export function recentCompletedSetsForVariant(variantKey) {
  return S.sets.filter((x) => x.variantKey === variantKey && x.isCompleted)
    .sort((a, b) => (a.dateIso < b.dateIso ? 1 : a.dateIso > b.dateIso ? -1 : b.sessionId - a.sessionId || a.setNumber - b.setNumber))
    .slice(0, 12);
}
export function buildPreloadedSets(sessionId, dateIso, exercise, variant) {
  const recent = recentCompletedSetsForVariant(variant.variantKey);
  const lastId = recent[0] ? recent[0].sessionId : null;
  const lastSets = lastId != null ? recent.filter((x) => x.sessionId === lastId).sort((a, b) => a.setNumber - b.setNumber) : [];
  const defReps = firstIntFromReps(exercise.targetReps);
  const defKg = variant.suggestedStartKg ?? 0;
  const n = Math.max(1, exercise.targetSets || 1);
  const out = [];
  for (let i = 1; i <= n; i++) {
    const prev = lastSets[i - 1] || lastSets[lastSets.length - 1];
    out.push({
      sessionId, dateIso, exerciseSlotId: exercise.id, variantKey: variant.variantKey, displayName: variant.displayName,
      setNumber: i, targetReps: exercise.targetReps, actualWeightKg: prev ? prev.actualWeightKg : defKg,
      actualReps: prev ? prev.actualReps : defReps, isCompleted: false
    });
  }
  return out;
}
export function exerciseImageUrls(id) {
  const safe = String(id || '').trim().replace(/[ /\\]/g, '_');
  if (!safe) return [];
  return [0, 1].map((i) => `https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/${encodeURIComponent(safe)}/${i}.jpg`);
}
export function prefetchExerciseImages(days) {
  if (!('caches' in window)) return;
  const ids = [...new Set((days || []).flatMap((d) => (d.blocks || []).flatMap((b) => (b.exercises || []).flatMap((e) => (e.variants || []).map((v) => v.freeExerciseDbId)))).filter(Boolean))];
  caches.open('forjai-exercises').then(async (c) => {
    for (const id of ids) for (const u of exerciseImageUrls(id)) {
      try { if (!(await c.match(u))) { const r = await fetch(u); if (r.ok) await c.put(u, r); } } catch { /* sin conexión */ }
    }
  });
}
export const BODY_ANGLES = [
  { key: 'FRONT', label: 'Delante', short: 'Frontal' },
  { key: 'BACK', label: 'Detrás', short: 'Espalda' },
  { key: 'LEFT', label: 'Perfil Izquierdo', short: 'Perfil Izq.' },
  { key: 'RIGHT', label: 'Perfil Derecho', short: 'Perfil Der.' }
];
export { DOW_KEYS };
