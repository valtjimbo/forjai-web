// ===== CUERPO: KPIs, valoración global IA, evolución, check-in semanal con 4 fotos =====
import { S } from '../db.js';
import * as D from '../domain.js';
import * as SV from '../services.js';
import { UI, actions, icon, header, spinner, toast, openModal, closeModal, F, bind, val, resetForm, busy, isBusy, fileBtn, render } from '../ui.js';
import { esc, todayIso, fmt1, fmtLong, fmtShort, num, int, compressImage, isoOf } from '../util.js';

const METRICS = [
  { key: 'weightKg', label: 'Peso', unit: 'kg', color: '#FA114F' },
  { key: 'bodyFatPercent', label: '% Grasa', unit: '%', color: '#FF9F0A' },
  { key: 'waistCm', label: 'Cintura', unit: 'cm', color: '#00E5FF' },
  { key: 'chestCm', label: 'Pecho', unit: 'cm', color: '#30D158' },
  { key: 'armCm', label: 'Brazo', unit: 'cm', color: '#BF5AF2' },
  { key: 'thighCm', label: 'Muslo', unit: 'cm', color: '#64D2FF' }
];
const photoImg = (key, cls = '') => (key ? `<img class="${cls}" data-photo="${esc(key)}" alt="">` : `<div class="${cls} nophoto">Sin foto</div>`);

function kpi(title, main, sub, color) { return `<div class="card kpi" style="border-color:${color}55"><small class="kicker" style="color:${color}">${title}</small><b>${main}</b><small class="muted">${sub}</small></div>`; }

function chart(points, unit, color) {
  const W = 320, H = 150, pl = 8, pr = 8, pt = 14, pb = 22;
  const vals = points.map((p) => p[1]); const min = Math.min(...vals), max = Math.max(...vals);
  const span = max - min || 1;
  const x = (i) => pl + (i * (W - pl - pr)) / Math.max(1, points.length - 1);
  const y = (v) => pt + (1 - (v - min) / span) * (H - pt - pb);
  const pts = points.map((p, i) => `${x(i).toFixed(1)},${y(p[1]).toFixed(1)}`).join(' ');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
    <polyline points="${pts}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
    ${points.map((p, i) => `<circle cx="${x(i)}" cy="${y(p[1])}" r="3.2" fill="${color}"/>`).join('')}
  </svg><div class="row-between small muted"><span>${esc(fmtShort(points[0][0]))}</span><span>Mín: ${fmt1(min)} ${unit} · Máx: ${fmt1(max)} ${unit}</span><span>${esc(fmtShort(points[points.length - 1][0]))}</span></div>
  <small style="color:${color}">Actual: ${fmt1(vals[vals.length - 1])} ${unit}</small>`;
}

function assessmentCard(checkins) {
  const list = [...S.assessments].sort((a, b) => b.createdAt - a.createdAt);
  const enough = checkins.length >= 2;
  const typeLabel = (t) => (t === 'WEEKLY' ? 'Semanal' : 'Detallado');
  const item = (a) => `<div class="assess"><small class="kicker c-cyan">${typeLabel(a.periodType).toUpperCase()} · ${esc(fmtLong(isoOf(new Date(a.createdAt))))}</small>
    <p>${esc(a.verdict)}</p>${(a.strengths || []).map((s) => `<small class="c-green">✓ ${esc(s)}</small>`).join('')}${a.recommendation ? `<small class="c-amber">➜ ${esc(a.recommendation)}</small>` : ''}</div>`;
  let hist;
  if (UI.busy.weekly) hist = `<p class="small c-cyan">${spinner(14)} Generando tu valoración semanal…</p>`;
  else if (!list.length) hist = `<p class="small muted">La valoración semanal se genera sola al guardar tu check-in (necesitas al menos 2 check-ins y la API Key).</p>`;
  else hist = item(list[0]) + (list.length > 1 ? `<button class="btn-link" data-act="assess-toggle">${UI.showAssessHistory ? 'Ocultar histórico' : `Ver histórico (${list.length - 1} anteriores)`}</button>${UI.showAssessHistory ? list.slice(1).map(item).join('') : ''}` : '');
  return `<div class="card stack-sm" style="border-color:#00E5FF55"><div class="row-between"><span class="kicker c-cyan">${icon('spark', 15)} VALORACIÓN GLOBAL IA</span><small class="muted">${checkins.length} check-ins</small></div>
    ${hist}
    ${!enough ? `<p class="small muted">Aún faltan datos para una valoración fiable (mínimo 7 días / 2 check-ins). Sigue registrando comidas, entrenos y ánimo.</p><div class="progress"><span style="width:${Math.min(1, checkins.length / 2) * 100}%"></span></div>`
      : `<p class="small">${esc(UI.quickSummary || `Datos suficientes para cruzar peso, medidas y ánimo (${D.moodSummary(7)}).`)}</p>
        <div class="row2"><button class="btn btn-ghost btn-sm" data-act="assess-quick">Resumen rápido</button><button class="btn btn-cyan btn-sm" data-act="assess-report">Informe + nota</button></div>`}
  </div>`;
}

export function view() {
  const checkins = D.checkinsDesc(); const g = D.fallbackGoals();
  const latest = checkins[0]; const prev = checkins[1];
  const w = latest?.weightKg ?? g.bodyWeightKg; const h = latest?.heightCm ?? g.heightCm;
  const bf = latest?.bodyFatPercent || 0; const lean = bf > 0 ? w * (1 - bf / 100) : 0;
  const wth = latest && latest.waistCm > 0 && h > 0 ? latest.waistCm / h : 0;
  const delta = latest && prev ? latest.weightKg - prev.weightKg : null;
  const metric = METRICS.find((m) => m.key === (UI.chartMetric || 'weightKg'));
  const points = [...checkins].reverse().map((c) => [c.dateIso, num(c[metric.key])]).filter((p) => p[1] > 0);
  return `${header('Seguimiento Corporal', `${h} cm · ${fmt1(w)} kg actual`, '', checkins.length >= 2 ? `<button class="icon-btn" data-act="open-compare" aria-label="Comparar">${icon('compare')}</button>` : '')}
  <main class="page stack">
    <div class="grid2">
      ${kpi('PESO ACTUAL', `${fmt1(w)} kg`, delta != null ? `${delta >= 0 ? '+' : ''}${fmt1(delta)} kg vs anterior` : 'Sin comparativa previa', '#FA114F')}
      ${kpi('% GRASA EST.', bf > 0 ? `${fmt1(bf)}%` : '--', lean > 0 ? `Magra: ${fmt1(lean)} kg` : 'Haz tu 1er check-in', '#FF9F0A')}
      ${kpi('CINTURA / ALTURA', wth > 0 ? wth.toFixed(2) : '--', wth === 0 ? 'Objetivo < 0.48' : wth < 0.48 ? 'Rango atlético limpio' : 'Controlar superávit', wth > 0 && wth < 0.48 ? '#30D158' : '#00E5FF')}
      ${kpi('PERÍMETROS CLAVE', latest ? `P:${Math.round(latest.chestCm)} · B:${fmt1(latest.armCm)}` : '--', latest ? `Cint:${Math.round(latest.waistCm)} · Mus:${Math.round(latest.thighCm)} cm` : 'Pecho / Brazo / Muslo', '#00E5FF')}
    </div>
    ${assessmentCard(checkins)}
    <div class="card stack-sm"><span class="kicker">EVOLUCIÓN TEMPORAL</span>
      <div class="chips-wrap">${METRICS.map((m) => `<button class="chip ${m.key === metric.key ? 'chip-on' : ''}" data-act="chart-metric" data-key="${m.key}">${m.label}</button>`).join('')}</div>
      ${points.length < 2 ? `<p class="muted small center">${points.length ? `Añade al menos 2 registros para dibujar la tendencia (${fmt1(points[0][1])} ${metric.unit})` : 'Registra tu primer check-in para ver la gráfica'}</p>` : chart(points, metric.unit, metric.color)}
    </div>
    ${latest?.aiSummary ? `<div class="card stack-sm"><span class="kicker c-amber">VALORACIÓN VISUAL (${esc(latest.dateIso)})</span><p class="small">${esc(latest.aiSummary)}</p></div>` : ''}
    <div class="sec-head"><span class="sec-label">HISTÓRICO DE REVISIONES (${checkins.length})</span>${checkins.length >= 2 ? `<button class="btn-link" data-act="open-compare">Comparar fechas</button>` : ''}</div>
    ${checkins.length ? checkins.map((c) => `<div class="card ci-row" data-act="ci-inspect" data-id="${c.id}">${photoImg(c.photos?.FRONT, 'ci-thumb')}
      <div class="grow"><b>${esc(c.dateIso)} · ${fmt1(c.weightKg)} kg</b><small class="muted">Grasa: ${fmt1(c.bodyFatPercent)}% · Cint: ${fmt1(c.waistCm)}cm · Pecho: ${fmt1(c.chestCm)}cm</small><small class="muted">Brazo: ${fmt1(c.armCm)}cm · Muslo: ${fmt1(c.thighCm)}cm</small></div>
      <div class="col"><button class="icon-btn sm" data-act="ci-edit" data-id="${c.id}" aria-label="Editar">${icon('edit', 17)}</button><button class="icon-btn sm" data-act="ci-del" data-id="${c.id}" aria-label="Borrar">${icon('trash', 17, 'c-muted')}</button></div></div>`).join('')
      : `<div class="card empty"><b>Sin check-ins corporales todavía</b><p class="small muted">Pulsa 'Check-in Semanal' para hacer tus 4 fotos en ropa interior (Delante, Detrás, Izquierda y Derecha) y estimar tus medidas con IA.</p></div>`}
    <div class="fab-space"></div>
  </main>
  <button class="fab fab-ext" data-act="open-checkin">${icon('camera', 22)} Check-in Semanal</button>`;
}

// ---------- Nuevo check-in ----------
function checkinDialog() {
  const f = F('ci');
  const last = D.checkinsDesc()[0];
  const photos = UI.ciPhotos || {};
  const n = D.BODY_ANGLES.filter((a) => photos[a.key]).length;
  const analyzing = isBusy('bodyAi');
  return `<div class="row-between"><div><h3>Check-in Corporal Semanal</h3><small class="muted">4 ángulos en ropa interior + datos base · Ayunas · Misma luz</small></div><button class="icon-btn" data-act="ci-close" aria-label="Cerrar">${icon('close')}</button></div>
  <div class="stack">
    <div class="sec-label c-red">1. DATOS BASE (PRECARGADOS)</div>
    <label class="fld"><span>Fecha</span><input type="date" max="${todayIso()}" ${bind('ci.dateIso')} value="${val('ci', 'dateIso')}"></label>
    <div class="row2"><label class="fld"><span>Peso actual (kg) *</span><input type="number" inputmode="decimal" step="0.1" ${bind('ci.weightKg')} value="${val('ci', 'weightKg')}"></label>
      <label class="fld"><span>Altura (cm) *</span><input type="number" inputmode="numeric" ${bind('ci.heightCm')} value="${val('ci', 'heightCm')}"></label></div>
    <div class="sec-label c-red">2. FOTOS (${n}/4 ÁNGULOS)</div>
    ${last ? '<p class="small muted">Mantén la misma distancia, luz y postura en ropa interior que en tu toma anterior para que la IA compare con precisión.</p>' : ''}
    <div class="angles">${D.BODY_ANGLES.map((a) => `<div class="angle">
      <div class="angle-img">${UI.ciUrls?.[a.key] ? `<img src="${UI.ciUrls[a.key]}" alt="${a.label}">` : last?.photos?.[a.key] ? `<div class="ghost">${photoImg(last.photos[a.key])}<span>Guía anterior</span></div>` : `<div class="nophoto">${icon('body', 28)}</div>`}</div>
      <b class="small">${a.label}</b>
      <div class="row2">${fileBtn(icon('camera', 16), 'ci-photo', { capture: true, cls: 'btn btn-ghost btn-sm', data: `data-angle="${a.key}"` })}${fileBtn(icon('image', 16), 'ci-photo', { cls: 'btn btn-ghost btn-sm', data: `data-angle="${a.key}"` })}</div></div>`).join('')}</div>
    <button class="btn btn-cyan" data-act="ci-ai" ${n < 4 || analyzing ? 'disabled' : ''}>${analyzing ? spinner() + ' Analizando 4 ángulos con IA...' : icon('spark', 18) + ' Detectar Medidas con IA (4 Fotos)'}</button>
    <div class="sec-label c-red">3. MEDIDAS (EDITABLES MANUALMENTE)</div>
    <div class="grid3">
      <label class="fld"><span>% Grasa</span><input type="number" inputmode="decimal" step="0.1" ${bind('ci.bodyFatPercent')} value="${val('ci', 'bodyFatPercent')}"></label>
      <label class="fld"><span>Cintura (cm)</span><input type="number" inputmode="decimal" step="0.1" ${bind('ci.waistCm')} value="${val('ci', 'waistCm')}"></label>
      <label class="fld"><span>Pecho (cm)</span><input type="number" inputmode="decimal" step="0.1" ${bind('ci.chestCm')} value="${val('ci', 'chestCm')}"></label>
      <label class="fld"><span>Brazo (cm)</span><input type="number" inputmode="decimal" step="0.1" ${bind('ci.armCm')} value="${val('ci', 'armCm')}"></label>
      <label class="fld"><span>Muslo (cm)</span><input type="number" inputmode="decimal" step="0.1" ${bind('ci.thighCm')} value="${val('ci', 'thighCm')}"></label></div>
    ${f.aiSummary ? `<p class="small c-cyan">${esc(f.aiSummary)}</p>` : ''}
    <label class="fld"><span>Notas</span><input type="text" placeholder="Notas opcionales (ej: en ayunas, buen bombeo)" ${bind('ci.notes')} value="${val('ci', 'notes')}"></label>
    <button class="btn btn-red" data-act="ci-save" ${isBusy('ciSave') ? 'disabled' : ''}>${isBusy('ciSave') ? spinner() : 'Guardar Check-in Semanal'}</button>
  </div>`;
}
function openCheckin() {
  const last = D.checkinsDesc()[0]; const g = D.fallbackGoals();
  resetForm('ci');
  F('ci', { dateIso: todayIso(), weightKg: String(last?.weightKg ?? g.bodyWeightKg), heightCm: String(last?.heightCm ?? g.heightCm), bodyFatPercent: last ? String(last.bodyFatPercent) : '', waistCm: last ? String(last.waistCm) : '', chestCm: last ? String(last.chestCm) : '', armCm: last ? String(last.armCm) : '', thighCm: last ? String(last.thighCm) : '', notes: '', aiSummary: '' });
  clearCiPhotos();
  openModal('checkin', checkinDialog, { full: true, onClose: clearCiPhotos });
}
function clearCiPhotos() { Object.values(UI.ciUrls || {}).forEach((u) => URL.revokeObjectURL(u)); UI.ciPhotos = {}; UI.ciUrls = {}; }

// ---------- Inspeccionar / editar / comparar ----------
function inspectDialog() {
  const c = S.checkins.find((x) => x.id === UI.ciId); if (!c) return '';
  return `<div class="row-between"><h3>Check-in ${esc(c.dateIso)}</h3><button class="icon-btn" data-act="modal-close" data-id="inspect">${icon('close')}</button></div>
  <div class="photo-grid">${D.BODY_ANGLES.map((a) => `<figure>${photoImg(c.photos?.[a.key])}<figcaption>${a.short}</figcaption></figure>`).join('')}</div>
  <p><b>${fmt1(c.weightKg)} kg · ${c.heightCm} cm</b></p>
  <p class="small">Grasa est.: ${fmt1(c.bodyFatPercent)}% · Cintura: ${fmt1(c.waistCm)} cm</p>
  <p class="small">Pecho: ${fmt1(c.chestCm)} cm · Brazo: ${fmt1(c.armCm)} cm · Muslo: ${fmt1(c.thighCm)} cm</p>
  ${c.aiSummary ? `<p class="small c-cyan">${esc(c.aiSummary)}</p>` : ''}${c.notes ? `<p class="small muted">${esc(c.notes)}</p>` : ''}
  <div class="modal-actions"><button class="btn btn-ghost" data-act="ci-edit" data-id="${c.id}">${icon('edit', 16)} Editar medidas</button></div>`;
}
function editDialog() {
  const c = S.checkins.find((x) => x.id === UI.ciId); if (!c) return '';
  const fld = (k, l) => `<label class="fld"><span>${l}</span><input type="number" inputmode="decimal" step="0.1" ${bind('ciEdit.' + k)} value="${val('ciEdit', k)}"></label>`;
  return `<h3>Editar Medidas (${esc(c.dateIso)})</h3><div class="grid2">${fld('weightKg', 'Peso (kg)')}${fld('heightCm', 'Altura (cm)')}${fld('bodyFatPercent', '% Grasa')}${fld('waistCm', 'Cintura (cm)')}${fld('chestCm', 'Pecho (cm)')}${fld('armCm', 'Brazo (cm)')}${fld('thighCm', 'Muslo (cm)')}</div>
  <label class="fld"><span>Notas</span><input type="text" ${bind('ciEdit.notes')} value="${val('ciEdit', 'notes')}"></label>
  <div class="modal-actions"><button class="btn btn-text" data-act="modal-close" data-id="ciedit">Cancelar</button><button class="btn btn-green" data-act="ci-edit-save">Guardar</button></div>`;
}
function compareDialog() {
  const list = D.checkinsDesc();
  const before = S.checkins.find((x) => x.id === UI.cmpBefore) || list[list.length - 1];
  const after = S.checkins.find((x) => x.id === UI.cmpAfter) || list[0];
  const angle = UI.cmpAngle || 'FRONT';
  const opt = (sel) => list.map((c) => `<option value="${c.id}" ${c.id === sel.id ? 'selected' : ''}>${esc(c.dateIso)} (${fmt1(c.weightKg)} kg)</option>`).join('');
  const drow = (l, a, b, u) => { const d = b - a; return `<div class="row-between small"><span>${l}</span><span>${fmt1(a)} → ${fmt1(b)} ${u} <b class="${d > 0 ? 'c-amber' : 'c-green'}">(${d >= 0 ? '+' : ''}${fmt1(d)})</b></span></div>`; };
  return `<div class="row-between"><h3>Comparativa Visual</h3><button class="icon-btn" data-act="modal-close" data-id="compare">${icon('close')}</button></div>
  <div class="row2"><label class="fld"><span>Antes</span><select data-change="cmp-before">${opt(before)}</select></label><label class="fld"><span>Después</span><select data-change="cmp-after">${opt(after)}</select></label></div>
  <div class="chips-wrap">${D.BODY_ANGLES.map((a) => `<button class="chip ${a.key === angle ? 'chip-on' : ''}" data-act="cmp-angle" data-key="${a.key}">${a.short}</button>`).join('')}</div>
  <div class="cmp"><figure>${photoImg(before.photos?.[angle])}<figcaption>Antes: ${esc(before.dateIso)}</figcaption></figure><figure>${photoImg(after.photos?.[angle])}<figcaption>Después: ${esc(after.dateIso)}</figcaption></figure></div>
  <div class="card stack-sm"><span class="kicker">DIFERENCIA DE MEDIDAS</span>${drow('Peso', before.weightKg, after.weightKg, 'kg')}${drow('% Grasa', before.bodyFatPercent, after.bodyFatPercent, '%')}${drow('Cintura', before.waistCm, after.waistCm, 'cm')}${drow('Pecho', before.chestCm, after.chestCm, 'cm')}${drow('Brazo', before.armCm, after.armCm, 'cm')}${drow('Muslo', before.thighCm, after.thighCm, 'cm')}</div>`;
}
function reportDialog() {
  const loading = isBusy('report');
  return `<h3>Informe detallado + nota</h3><p class="small muted">Añade contexto opcional (sueño, estrés, molestias, objetivo) para personalizar la recomendación:</p>
  <textarea rows="3" placeholder="Ej: Esta semana dormí menos por trabajo..." ${bind('report.note')}>${val('report', 'note')}</textarea>
  ${UI.reportText ? `<div class="card report">${esc(UI.reportText)}</div>` : ''}
  <div class="modal-actions"><button class="btn btn-text" data-act="modal-close" data-id="report">Cerrar</button><button class="btn btn-cyan" data-act="report-gen" ${loading ? 'disabled' : ''}>${loading ? spinner() + ' Generando…' : 'Generar informe'}</button></div>`;
}

export function after() {
  if (UI.openCheckIn) { UI.openCheckIn = false; openCheckin(); }
}

actions({
  'chart-metric': (el) => { UI.chartMetric = el.dataset.key; },
  'assess-toggle': () => { UI.showAssessHistory = !UI.showAssessHistory; },
  'assess-quick': () => {
    const [l, p] = D.checkinsDesc(); if (!l || !p) return;
    const d = l.weightKg - p.weightKg;
    UI.quickSummary = `Peso ${d >= 0 ? '+' : ''}${fmt1(d)} kg vs revisión anterior · Ánimo: ${D.moodSummary(7)}.`;
  },
  'assess-report': () => { UI.reportText = ''; openModal('report', reportDialog); return false; },
  'report-gen': () => busy('report', async () => { UI.reportText = await SV.generateDetailedAssessment(F('report').note || ''); }),
  'open-checkin': () => { openCheckin(); return false; },
  'ci-close': () => { if (Object.keys(UI.ciPhotos || {}).length && !confirm('¿Salir sin guardar el check-in?')) return false; closeModal('checkin'); },
  'ci-photo': async (el) => {
    const file = el.files?.[0]; const angle = el.dataset.angle; el.value = ''; if (!file) return false;
    try {
      const blob = await compressImage(file, 1280, 0.86);
      UI.ciPhotos = { ...(UI.ciPhotos || {}), [angle]: blob };
      if (UI.ciUrls?.[angle]) URL.revokeObjectURL(UI.ciUrls[angle]);
      UI.ciUrls = { ...(UI.ciUrls || {}), [angle]: URL.createObjectURL(blob) };
    } catch (e) { toast(e.message); }
  },
  'ci-ai': () => busy('bodyAi', async () => {
    const f = F('ci');
    const r = await SV.analyzeBody(UI.ciPhotos || {}, num(f.weightKg), int(f.heightCm));
    Object.assign(f, { bodyFatPercent: String(r.bodyFatPercent), waistCm: String(r.waistCm), chestCm: String(r.chestCm), armCm: String(r.armCm), thighCm: String(r.thighCm), aiSummary: r.summary });
    toast('Medidas estimadas. Revisa o ajusta si lo deseas.');
  }),
  'ci-save': () => busy('ciSave', async () => {
    const f = F('ci');
    if (!(num(f.weightKg) > 0) || !(int(f.heightCm) > 0)) { toast('Indica peso y altura'); return; }
    await SV.saveCheckIn({ ...f, dateIso: f.dateIso || todayIso() }, UI.ciPhotos || {});
    closeModal('checkin');
  }),
  'ci-inspect': (el) => { UI.ciId = +el.dataset.id; openModal('inspect', inspectDialog); return false; },
  'ci-edit': (el, e) => {
    e.stopPropagation();
    const c = S.checkins.find((x) => x.id === +el.dataset.id); if (!c) return false;
    UI.ciId = c.id; resetForm('ciEdit');
    F('ciEdit', { weightKg: String(c.weightKg), heightCm: String(c.heightCm), bodyFatPercent: String(c.bodyFatPercent), waistCm: String(c.waistCm), chestCm: String(c.chestCm), armCm: String(c.armCm), thighCm: String(c.thighCm), notes: c.notes || '' });
    UI.modals = UI.modals.filter((m) => m.id !== 'inspect');
    openModal('ciedit', editDialog); return false;
  },
  'ci-edit-save': async () => { const c = S.checkins.find((x) => x.id === UI.ciId); if (c) await SV.updateCheckIn(c, F('ciEdit')); closeModal('ciedit', true); },
  'ci-del': async (el, e) => { e.stopPropagation(); const c = S.checkins.find((x) => x.id === +el.dataset.id); if (c && confirm('¿Borrar este check-in y sus fotos?')) await SV.deleteCheckIn(c); },
  'open-compare': () => { const l = D.checkinsDesc(); UI.cmpBefore = l[l.length - 1]?.id; UI.cmpAfter = l[0]?.id; openModal('compare', compareDialog); return false; },
  'cmp-before': (el) => { UI.cmpBefore = +el.value; },
  'cmp-after': (el) => { UI.cmpAfter = +el.value; },
  'cmp-angle': (el) => { UI.cmpAngle = el.dataset.key; }
});
