// ===== CALENDARIO diagonal (↖ Nutrición / ↘ Deporte) =====
import { S } from '../db.js';
import * as D from '../domain.js';
import * as SV from '../services.js';
import { UI, actions, icon, header, go, selectDate } from '../ui.js';
import { esc, todayIso, daysInMonth, addMonths, fmtMonthTitle, fmtDayLabel, dowNum, pad, monthKey } from '../util.js';
import { openAddMeal, mealRow } from './nutri.js';
import * as WOD from './wod.js';

const NUT = { green: 'rgba(48,209,88,.32)', amber: 'rgba(255,159,10,.32)', red: 'rgba(255,69,58,.32)' };
const SPORT = { gym: 'rgba(100,210,255,.32)', extra: 'rgba(255,159,10,.32)' };

export function view() {
  const ym = UI.calMonth; const today = todayIso(); const sel = UI.selectedDate;
  const dim = daysInMonth(ym); const first = `${ym}-01`; const lead = dowNum(first) - 1;
  const kcalByDate = {}; S.meals.forEach((m) => { if (m.dateIso.startsWith(ym)) kcalByDate[m.dateIso] = (kcalByDate[m.dateIso] || 0) + (m.calories || 0); });
  const wByDate = {}; D.completedSessions().forEach((s) => { if (s.dateIso.startsWith(ym)) (wByDate[s.dateIso] = wByDate[s.dateIso] || []).push(s); });
  const checkDates = new Set(S.checkins.map((c) => c.dateIso));
  let cells = '';
  for (let i = 0; i < lead; i++) cells += '<span class="cal-cell empty"></span>';
  for (let d = 1; d <= dim; d++) {
    const iso = `${ym}-${pad(d)}`; const future = iso > today;
    const kcal = kcalByDate[iso] || 0; const ws = wByDate[iso] || [];
    let nc = 'transparent', sc = 'transparent';
    if (!future && kcal > 0) {
      const target = Math.max(1, D.goalsFor(iso).dailyCalories);
      const r = Math.abs(kcal - target) / target;
      nc = r <= 0.10 ? NUT.green : r <= 0.20 ? NUT.amber : NUT.red;
    }
    if (!future && ws.length) sc = ws.some(D.countsAsTraining) ? SPORT.gym : SPORT.extra;
    const mood = D.moodOf(D.dailyLog(iso)?.mood);
    cells += `<button class="cal-cell ${future ? 'future' : ''} ${iso === sel ? 'sel' : ''} ${iso === today ? 'today' : ''}" ${nc !== 'transparent' || sc !== 'transparent' ? `style="background:linear-gradient(to bottom right, ${nc} 0 calc(50% - .5px), #0A0A0C calc(50% - .5px) calc(50% + .5px), ${sc} calc(50% + .5px)), #121214"` : ''} data-act="cal-pick" data-iso="${iso}" aria-label="${iso}">
      <span>${d}</span>${iso === today ? '<i class="dot"></i>' : ''}${checkDates.has(iso) ? '<i class="ci-dot"></i>' : ''}${mood ? `<i class="mood-dot" style="background:${mood.color}"></i>` : ''}</button>`;
  }
  const meals = D.mealsOn(sel); const t = D.totals(meals); const g = D.goalsFor(sel); const ws = D.sessionsOn(sel);
  const burned = ws.reduce((a, s) => a + (s.caloriesBurned || 0), 0);
  const mood = D.moodOf(D.dailyLog(sel)?.mood);
  const isCurMonth = ym === monthKey(today);
  return `${header('Calendario', '')}
  <main class="page stack">
    <div class="card stack-sm">
      <div class="row-between"><button class="icon-btn" data-act="cal-prev" aria-label="Mes anterior">${icon('left')}</button>
        <div class="row"><b class="month-title">${esc(fmtMonthTitle(ym))}</b><button class="pill ${isCurMonth && sel === today ? 'pill-muted' : 'pill-red'}" data-act="cal-today">Hoy</button></div>
        <button class="icon-btn" data-act="cal-next" aria-label="Mes siguiente">${icon('right')}</button></div>
      <div class="legend"><div><b>↖ Nutrición</b><span><i style="background:#30D158"></i>Cumplido</span><span><i style="background:#FF9F0A"></i>Cerca</span><span><i style="background:#FF453A"></i>Fuera</span></div>
        <div><b>↘ Deporte</b><span><i style="background:#64D2FF"></i>Plan / WOD</span><span><i style="background:#FF9F0A"></i>Actividad</span><span><i style="background:#3A3A3C"></i>Descanso</span></div></div>
      <div class="cal-grid">${['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((d) => `<span class="cal-h">${d}</span>`).join('')}${cells}</div>
    </div>
    <div class="card stack-sm">
      <div class="row-between"><b>${esc(fmtDayLabel(sel))}</b>${mood ? `<span class="small" style="color:${mood.color}">${mood.emoji} ${mood.label}</span>` : ''}</div>
      <small class="muted">Objetivo: ${g.dailyCalories} kcal</small>
      <div class="pills4"><div><small>Ingesta</small><b class="c-red">${t.kcal} kcal</b></div><div><small>Macros</small><b>P:${t.p} C:${t.c} G:${t.f}</b></div><div><small>Quemado</small><b class="c-amber">-${burned} kcal</b></div></div>
    </div>
    <div class="sec-head"><span class="sec-label c-red">COMIDAS (${meals.length})</span>${sel <= today ? `<button class="btn-link" data-act="cal-add-meal">+ Comida</button>` : ''}</div>
    ${meals.length ? meals.map((m) => mealRow(m, { editAct: 'cal-meal-edit', delAct: 'meal-del' })).join('') : '<p class="muted small">Sin comidas registradas este día.</p>'}
    <div class="sec-head"><span class="sec-label c-cyan">ENTRENOS (${ws.length})</span>${sel <= today ? `<button class="btn-link" data-act="cal-open-workout">Ir a Entreno</button>` : ''}</div>
    ${ws.map((s) => `<div class="card meal-row" data-act="cal-workout-edit" data-id="${s.id}"><span style="color:${D.countsAsTraining(s) ? '#64D2FF' : '#FF9F0A'}">${icon('workout', 22)}</span><div class="grow"><div class="semi">${esc(s.customTitle)}</div><small class="muted">${s.durationMinutes} min · -${s.caloriesBurned} kcal</small></div>
      <button class="icon-btn sm" data-act="session-del" data-id="${s.id}" aria-label="Borrar entreno">${icon('trash', 18, 'c-muted')}</button></div>`).join('')}
  </main>`;
}

actions({
  'cal-prev': () => { UI.calMonth = addMonths(UI.calMonth, -1); },
  'cal-next': () => { UI.calMonth = addMonths(UI.calMonth, 1); },
  'cal-today': () => { selectDate(todayIso()); },
  'cal-pick': (el) => { selectDate(el.dataset.iso); },
  'cal-add-meal': () => { openAddMeal({}); return false; },
  'cal-meal-edit': (el) => { openAddMeal({ editingId: +el.dataset.id }); return false; },
  'cal-open-workout': () => { go('workout'); return false; },
  'cal-workout-edit': async (el) => {
    const s = D.sessionById(+el.dataset.id); if (!s) return;
    if (s.activityType === 'CROSSFIT') { SV.openWodEditor(s); go('workout'); WOD.openFlow(); return false; }
    if (s.isPlanWorkout) {
      if (D.inProgressSession()) { go('workout'); return false; }
      await SV.startEditingCompleted(s); go('workout'); return false;
    }
    go('workout'); return false;
  }
});
