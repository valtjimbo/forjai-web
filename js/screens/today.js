// ===== Pantalla HOY (dashboard) =====
import { S, kv, kvSet } from '../db.js';
import * as D from '../domain.js';
import * as SV from '../services.js';
import { apiKey } from '../ai.js';
import { UI, actions, icon, header, miniBar, spinner, toast, openModal, closeModal, go, openSub, selectDate, F, bind, val, render } from '../ui.js';
import { esc, todayIso, fmtDayLabel, fmt1, dowNum, addDays, diffDays } from '../util.js';

const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

function banners(today) {
  const out = [];
  if (isIOS() && !isStandalone() && !kv('hideInstall')) {
    out.push(`<div class="banner banner-cyan">${icon('share', 20)}<div><b>Instálala en tu iPhone</b><p>Safari → botón Compartir → «Añadir a pantalla de inicio». Abre siempre ForjAI desde ese icono: tus datos se guardan ahí.</p></div><button class="icon-btn sm" data-act="banner-hide" data-key="hideInstall" aria-label="Ocultar">${icon('close', 18)}</button></div>`);
  }
  const lastCheck = D.checkinsDesc()[0];
  const daysSince = lastCheck ? diffDays(lastCheck.dateIso, today) : 999;
  if (dowNum(today) === 1 && daysSince >= 5 && kv('checkinBannerHidden') !== today) {
    out.push(`<div class="banner banner-red" data-act="banner-checkin">${icon('camera', 20)}<div><b>Check-in semanal 📸</b><p>Toca subir peso y fotos en Cuerpo para que la IA ajuste tu semana.</p></div><button class="icon-btn sm" data-act="banner-hide" data-key="checkinBannerHidden" data-val="${today}" aria-label="Ocultar">${icon('close', 18)}</button></div>`);
  }
  const lastBackup = kv('lastBackupAt', 0);
  const hasData = S.meals.length + S.sessions.length + S.checkins.length > 20;
  if (hasData && Date.now() - lastBackup > 21 * 86400000 && kv('backupBannerHidden') !== today) {
    out.push(`<div class="banner banner-amber" data-act="open-settings">${icon('download', 20)}<div><b>Haz una copia de seguridad</b><p>Tus datos solo están en este móvil. Exporta el JSON desde Ajustes.</p></div><button class="icon-btn sm" data-act="banner-hide" data-key="backupBannerHidden" data-val="${today}" aria-label="Ocultar">${icon('close', 18)}</button></div>`);
  }
  return out.join('');
}

function moodBar(today) {
  const cur = D.moodOf(D.dailyLog(today)?.mood);
  if (cur && !UI.moodExpanded) {
    return `<button class="mood-chip" style="border-color:${cur.color}88;color:${cur.color}" data-act="mood-expand">${cur.emoji} Ánimo hoy: ${cur.label}</button>`;
  }
  return `<div class="card pad-sm"><div class="lbl-white">¿Cómo te encuentras hoy?</div><div class="mood-row">${D.MOODS.map((m) => `<button class="mood-opt ${cur && cur.key === m.key ? 'sel' : ''}" style="--mc:${m.color}" data-act="mood-set" data-mood="${m.key}"><span>${m.emoji}</span><small>${m.label}</small></button>`).join('')}</div></div>`;
}

function coachCard(today) {
  const log = D.dailyLog(today);
  const loading = !!UI.busy.coach;
  const text = log?.coachPhrase ? esc(log.coachPhrase) : loading ? 'Tu coach está pensando…' : !apiKey() ? 'Añade tu API Key de Gemini en Ajustes para activar el coach diario.' : 'Toca ↻ para recibir el consejo de hoy.';
  return `<div class="card coach">${icon('spark', 20, 'c-cyan')}<p>${text}</p><button class="icon-btn sm" data-act="coach-refresh" aria-label="Nuevo consejo" ${loading ? 'disabled' : ''}>${loading ? spinner(16) : icon('refresh', 18, 'c-cyan')}</button></div>`;
}

function quickEntry() {
  const loading = !!UI.quick?.loading;
  return `<div class="quick">
    <button class="icon-btn" data-act="quick-mic" aria-label="Dictar">${icon('mic', 22, 'c-red')}</button>
    <input type="text" placeholder="Ej: comí 2 huevos y jugué 1h al pádel" ${bind('quick.text')} value="${val('quick', 'text')}" enterkeyhint="send" data-enter="quick-send">
    <button class="icon-btn" data-act="quick-send" aria-label="Analizar" ${loading ? 'disabled' : ''}>${loading ? spinner(18) : icon('send', 20, 'c-red')}</button>
  </div>`;
}

function quickDialog() {
  const q = UI.quick; if (!q) return '';
  if (q.error) {
    return `<h3>No he podido registrarlo</h3><p class="muted">${esc(q.error)}</p><div class="modal-actions"><button class="btn" data-act="quick-cancel">Vale</button></div>`;
  }
  const r = q.result;
  const any = r.meals.some((m) => m.selected) || r.workouts.some((w) => w.selected);
  return `<h3>¿Registro esto para hoy?</h3><p class="muted small">"${esc(q.transcript)}"</p>
    ${r.meals.length ? `<div class="sec-label c-red">COMIDAS</div>${r.meals.map((m, i) => `<label class="check-row"><input type="checkbox" ${m.selected ? 'checked' : ''} data-change="quick-toggle" data-kind="meals" data-i="${i}"><div><b>${esc(m.slotName)}: ${esc(m.description)}</b><small class="c-cyan">${m.calories} kcal · P ${m.proteinG}g · C ${m.carbsG}g · G ${m.fatG}g</small></div></label>`).join('')}` : ''}
    ${r.workouts.length ? `<div class="sec-label c-green">ENTRENOS / ACTIVIDADES</div>${r.workouts.map((w, i) => `<label class="check-row"><input type="checkbox" ${w.selected ? 'checked' : ''} data-change="quick-toggle" data-kind="workouts" data-i="${i}"><div><b>${esc(w.title)}</b><small class="muted">${w.matchedPlanDay ? esc(w.matchedPlanDay) + ' · ' : w.isExtraActivity ? 'Actividad extra · ' : ''}${w.durationMinutes} min${w.estimatedCalories ? ` · -${w.estimatedCalories} kcal` : ''}</small></div></label>`).join('')}` : ''}
    <div class="modal-actions"><button class="btn btn-text" data-act="quick-cancel">Cancelar</button><button class="btn btn-red" data-act="quick-confirm" ${any ? '' : 'disabled'}>Confirmar</button></div>`;
}

export function view() {
  const today = todayIso();
  const meals = D.mealsOn(today); const g = D.goalsFor(today); const t = D.totals(meals);
  const workouts = D.sessionsOn(today); const rec = D.computeRecommended(today);
  const inProg = D.inProgressSession();
  const planToday = workouts.find(D.countsAsTraining);
  const burned = workouts.reduce((a, s) => a + (s.caloriesBurned || 0), 0);
  const accent = inProg ? '#FF9F0A' : planToday ? '#30D158' : '#00E5FF';
  let wTitle, wSub;
  if (inProg) { wTitle = 'ENTRENO EN CURSO'; wSub = inProg.customTitle; }
  else if (planToday) { wTitle = 'ENTRENO HECHO ✓'; wSub = [planToday.customTitle, planToday.durationMinutes > 0 ? `${planToday.durationMinutes} min` : '', burned > 0 ? `-${burned} kcal` : ''].filter(Boolean).join(' · '); }
  else if (rec.suggestedDay) { wTitle = 'TOCA HOY'; wSub = `Iniciar Día ${rec.suggestedDay.dayNumber}: ${rec.suggestedDay.title}`; }
  else { wTitle = 'SIN RUTINA ACTIVA'; wSub = 'Toca para registrar un entreno o actividad (CrossFit, pádel…)'; }
  const streak = D.loggedStreak(today);
  const lastW = D.checkinsDesc()[0]?.weightKg;
  return `${header('Hoy', esc(fmtDayLabel(today)), '', `<button class="icon-btn" data-act="open-settings" aria-label="Ajustes">${icon('gear')}</button>`)}
  <main class="page stack">
    ${banners(today)}
    ${moodBar(today)}
    ${coachCard(today)}
    ${quickEntry()}
    <div class="card nutri-card" data-act="today-open-nutri">
      <div class="grow"><div class="kicker c-red">NUTRICIÓN</div><div class="big">${t.kcal} / ${g.dailyCalories} kcal</div>
        ${miniBar('Prot', t.p, g.dailyProteinGrams, '#30D158')}${miniBar('Carb', t.c, g.dailyCarbsGrams, '#00E5FF')}${miniBar('Gras', t.f, g.dailyFatGrams, '#FF9F0A')}</div>
      <button class="fab-sm" data-act="today-add-meal" aria-label="Añadir comida">${icon('plus', 26)}</button>
    </div>
    <div class="card row-card" style="border-color:${accent}8c" data-act="today-open-workout">
      <span style="color:${accent}">${icon(planToday ? 'checkCircle' : 'workout', 28)}</span>
      <div class="grow"><div class="kicker" style="color:${accent}">${wTitle}</div><div class="semi">${esc(wSub)}</div></div>
    </div>
    <div class="chips3">
      <button class="stat" data-act="today-open-nutri"><small>Racha</small><b class="c-red">${streak === 1 ? '1 día' : `${streak} días`}</b></button>
      <button class="stat" data-act="today-open-workout"><small>Entrenos sem.</small><b class="c-green">${rec.completedPlanSessionsThisWeek}/${rec.weeklyTarget}</b></button>
      <button class="stat" data-act="today-open-body"><small>Último peso</small><b class="c-cyan">${lastW ? fmt1(lastW) + ' kg' : '—'}</b></button>
    </div>
  </main>`;
}

let coachTriedFor = null;
export function after() {
  const today = todayIso();
  if (apiKey() && coachTriedFor !== today) { coachTriedFor = today; if (!D.dailyLog(today)?.coachPhrase) SV.ensureDailyCoach(false).then(render); }
  const q = UI.quick;
  const open = q && (q.error || q.result);
  if (open && !UI.modals.some((m) => m.id === 'quick')) openModal('quick', quickDialog);
  if (!open && UI.modals.some((m) => m.id === 'quick')) closeModal('quick', true);
}

let recognition = null;
actions({
  'open-settings': () => openSub('settings'),
  'banner-hide': async (el, e) => { e.stopPropagation(); await kvSet(el.dataset.key, el.dataset.val || true); },
  'banner-checkin': () => { UI.openCheckIn = true; go('body'); return false; },
  'mood-expand': () => { UI.moodExpanded = true; },
  'mood-set': async (el) => { await SV.saveMood(todayIso(), el.dataset.mood); UI.moodExpanded = false; },
  'coach-refresh': async () => { const p = SV.ensureDailyCoach(true); render(); await p; },
  'quick-send': async () => {
    const text = F('quick').text || '';
    if (!text.trim()) { toast('Escribe o dicta qué has comido o entrenado'); return false; }
    const p = SV.runQuickEntry(text); render(); await p;
    if (UI.quick?.result) F('quick').text = '';
  },
  'quick-mic': () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const fallback = () => { toast('Pulsa en el campo de texto y usa el micrófono del teclado para dictar.'); document.querySelector('.quick input')?.focus(); };
    if (!SR) { fallback(); return false; }
    try {
      if (recognition) recognition.abort();
      recognition = new SR(); recognition.lang = 'es-ES'; recognition.interimResults = false; recognition.maxAlternatives = 1;
      recognition.onresult = (ev) => { const txt = ev.results[0][0].transcript; F('quick').text = txt; render(); ACTIONS_LOCAL.send(); };
      recognition.onerror = (ev) => { if (ev.error !== 'aborted' && ev.error !== 'no-speech') fallback(); };
      recognition.start(); toast('Te escucho… ¿qué has comido o entrenado?');
    } catch { fallback(); }
    return false;
  },
  'quick-toggle': (el) => { const r = UI.quick?.result; if (r) r[el.dataset.kind][+el.dataset.i].selected = el.checked; },
  'quick-cancel': () => { UI.quick = null; closeModal('quick', true); },
  'quick-confirm': async () => { await SV.confirmQuickEntry(); closeModal('quick', true); },
  'today-add-meal': (el, e) => { e.stopPropagation(); selectDate(todayIso()); UI.addMeal = { presetCategory: null, editingId: null }; openSub('add'); return false; },
  'today-open-nutri': () => { selectDate(todayIso()); go('nutri'); return false; },
  'today-open-workout': () => { selectDate(todayIso()); go('workout'); return false; },
  'today-open-body': () => { go('body'); return false; }
});
const ACTIONS_LOCAL = { send: async () => { const p = SV.runQuickEntry(F('quick').text || ''); render(); await p; if (UI.quick?.result) F('quick').text = ''; render(); } };
