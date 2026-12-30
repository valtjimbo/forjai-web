// ===== NUTRI, AÑADIR COMIDA y LISTA DE LA COMPRA =====
import { S } from '../db.js';
import * as D from '../domain.js';
import * as SV from '../services.js';
import * as AI from '../ai.js';
import { UI, actions, icon, header, ring, sharedDateBar, spinner, toast, back, openSub, F, bind, val, resetForm, busy, isBusy, backBtn, fileBtn, emptyState } from '../ui.js';
import { esc, todayIso, fmtDow, fmtLong, fmtShort, num, int, compressImage, blobToBase64, fileToBase64, MONTHS_ES, daysInMonth, monthKey, fmtDateTime } from '../util.js';

// ---------- Tarjeta de anillos ----------
export function ringsCard(t, g) {
  const remaining = g.dailyCalories - t.kcal;
  const reached = t.kcal >= g.dailyCalories;
  const donut = (label, cur, target, color) => `<div class="donut">${ring(cur / Math.max(1, target), color, 56, 6, `<b>${Math.round((cur / Math.max(1, target)) * 100)}%</b>`)}<small class="muted">${label}</small><small>${cur}/${target}g</small></div>`;
  return `<div class="card rings">
    <div class="rings-main">${ring(t.kcal / Math.max(1, g.dailyCalories), '#FA114F', 132, 13, `<b class="kc">${t.kcal}</b><small class="muted">/${g.dailyCalories}</small><small class="kicker muted">KCAL</small>`)}
      <div class="rings-info"><div class="kicker ${reached ? 'c-green' : 'muted'}">${reached ? 'OBJETIVO CUMPLIDO' : 'FALTAN PARA OBJETIVO'}</div><div class="big ${reached ? 'c-green' : ''}">${remaining > 0 ? `${remaining} kcal` : `+${-remaining} kcal extra`}</div></div></div>
    <div class="donuts">${donut('Proteína', t.p, g.dailyProteinGrams, '#30D158')}${donut('Carbos', t.c, g.dailyCarbsGrams, '#00E5FF')}${donut('Grasas', t.f, g.dailyFatGrams, '#FF9F0A')}</div>
  </div>`;
}
export function mealRow(m, { editAct = 'meal-edit', delAct = 'meal-del' } = {}) {
  return `<div class="card meal-row" data-act="${editAct}" data-id="${m.id}">
    <div class="grow"><div class="semi">${esc(m.dishName)}</div><small class="muted">${esc(D.catLabel(m.category))}</small>
    <small class="c-cyan">${m.calories} kcal · P:${Math.round(m.proteinGrams)} C:${Math.round(m.carbsGrams)} G:${Math.round(m.fatGrams)}</small></div>
    <button class="icon-btn sm" data-act="${delAct}" data-id="${m.id}" aria-label="Borrar">${icon('trash', 18, 'c-muted')}</button></div>`;
}

// ---------- NUTRI ----------
export function view() {
  const iso = UI.selectedDate;
  const meals = D.mealsOn(iso); const g = D.goalsFor(iso); const t = D.totals(meals);
  const plan = D.findPlanForDate(iso);
  const checklist = D.buildPlanChecklist(plan?.meals || [], iso, meals);
  UI.checklist = checklist;
  const loggedIds = new Set(checklist.map((r) => r.loggedMeal?.id).filter(Boolean));
  const extra = meals.filter((m) => !loggedIds.has(m.id));
  const done = checklist.filter((r) => r.loggedMeal).length;
  const cart = `<button class="cart-btn" data-act="nutri-cart" aria-label="Lista de la compra">${icon('cart', 22)}</button>`;
  return `${header('Nutrición', g.activePlanPeriod ? `<span class="c-cyan">${esc(g.activePlanPeriod)}</span>` : '')}
  <main class="page stack">
    ${sharedDateBar(cart)}
    ${ringsCard(t, g)}
    ${checklist.length ? `<div class="sec-head"><span class="sec-label c-red">PLAN DEL DÍA</span><small class="muted">${done}/${checklist.length} hechas</small></div>
      <p class="muted small">Toca el círculo para marcarla como comida. Toca el plato si comiste otra cosa (foto / IA).</p>
      ${checklist.map((r, i) => `<div class="card plan-row ${r.loggedMeal ? 'done' : ''}">
        <button class="icon-btn" data-act="plan-toggle" data-i="${i}" aria-label="${r.loggedMeal ? 'Desmarcar' : 'Marcar como comida'}">${icon(r.loggedMeal ? 'checkCircle' : 'circle', 26, r.loggedMeal ? 'c-green' : 'c-muted')}</button>
        <div class="grow" data-act="plan-open" data-i="${i}"><small class="kicker ${r.loggedMeal ? 'c-green' : 'c-red'}">${esc(D.catLabel(r.category))}</small><div class="semi">${esc(r.item.dishName)}</div>
        <small class="muted">${r.item.calories} kcal · P:${Math.round(r.item.proteinGrams)} C:${Math.round(r.item.carbsGrams)} G:${Math.round(r.item.fatGrams)}</small></div></div>`).join('')}` : ''}
    <div class="sec-label c-red">${checklist.length ? 'FUERA DEL PLAN' : 'REGISTROS DEL DÍA'}</div>
    ${extra.length ? extra.map((m) => mealRow(m)).join('') : `<p class="muted small">${checklist.length ? 'Nada fuera del plan. Si tomas algo extra, pulsa el botón inferior.' : 'Sin registros este día. Pulsa el botón inferior para añadir una comida.'}</p>`}
    <div class="fab-space"></div>
  </main>
  <button class="fab" data-act="nutri-add" aria-label="Añadir comida">${icon('camera', 26)}</button>`;
}

export function openAddMeal({ presetCategory = null, editingId = null } = {}) {
  UI.addMeal = { presetCategory, editingId };
  resetForm('meal');
  openSub('add');
}

// ---------- AÑADIR / EDITAR COMIDA ----------
function guessCategory() {
  const h = new Date().getHours();
  return h < 11 ? 'DESAYUNO' : h < 14 ? 'PRE_ENTRENO' : h < 17 ? 'COMIDA' : h < 20 ? 'MERIENDA' : 'CENA';
}
function mealForm() {
  const ctx = UI.addMeal || {};
  return F('meal', () => {
    const m = ctx.editingId != null ? S.meals.find((x) => x.id === ctx.editingId) : null;
    if (m) return { category: m.category, dishName: m.dishName, calories: String(m.calories), proteinGrams: String(m.proteinGrams), carbsGrams: String(m.carbsGrams), fatGrams: String(m.fatGrams), note: '', declined: false };
    return { category: ctx.presetCategory || guessCategory(), dishName: '', calories: '', proteinGrams: '', carbsGrams: '', fatGrams: '', note: '', declined: false };
  });
}
export function addView() {
  const ctx = UI.addMeal || {};
  const f = mealForm();
  const editing = ctx.editingId != null ? S.meals.find((x) => x.id === ctx.editingId) : null;
  const iso = editing ? editing.dateIso : UI.selectedDate;
  const plan = D.findPlanForDate(iso);
  const presets = editing ? [] : D.plannedForCategory(plan?.meals || [], iso, f.category);
  const showPresets = !editing && presets.length && !f.declined;
  UI.presets = presets;
  const catChips = `<div class="chips-wrap">${D.MEAL_CATEGORIES.map((c) => `<button class="chip ${f.category === c.key ? 'chip-on' : ''}" data-act="meal-cat" data-cat="${c.key}">${esc(c.label)}</button>`).join('')}</div>`;
  let body;
  if (showPresets) {
    body = `<div class="sec-label c-red">PLAN DEL ${esc(fmtDow(iso).toUpperCase())} · ${esc(D.catLabel(f.category).toUpperCase())}</div>
    ${presets.map((p, i) => `<div class="card stack-sm"><div class="semi">${esc(p.dishName)}</div>
      <div class="macro-pills"><span class="c-red">${p.calories} kcal</span><span class="c-green">Prot: ${Math.round(p.proteinGrams)}g</span><span class="c-cyan">Carb: ${Math.round(p.carbsGrams)}g</span><span class="c-amber">Gras: ${Math.round(p.fatGrams)}g</span></div>
      <button class="btn btn-green" data-act="meal-preset-yes" data-i="${i}">${icon('check', 18)} Sí, es lo que he comido</button></div>`).join('')}
    <button class="btn btn-ghost" data-act="meal-preset-no">No, comí otra cosa (Foto / Manual)</button>`;
  } else {
    const loading = isBusy('mealAi');
    body = `${!editing && presets.length ? `<button class="btn btn-text c-red" data-act="meal-back-preset">← Volver al plato del plan</button>` : ''}
    ${editing ? '' : `<div class="card stack-sm">
      ${UI.mealPhotoUrl ? `<div class="photo-prev"><img src="${UI.mealPhotoUrl}" alt="Foto del plato"><button class="icon-btn sm over" data-act="meal-photo-clear" aria-label="Quitar foto">${icon('close', 18)}</button></div>` : ''}
      <div class="row2">${fileBtn(`${icon('camera', 18)} Cámara`, 'meal-photo', { capture: true })}${fileBtn(`${icon('image', 18)} Galería`, 'meal-photo')}</div>
      <input type="text" placeholder="Nota para foto/IA (ej: 200 g de arroz)" ${bind('meal.note')} value="${val('meal', 'note')}">
      <button class="btn btn-cyan" data-act="meal-ai" ${loading ? 'disabled' : ''}>${loading ? spinner() + ' Analizando…' : icon('spark', 18) + ' Calcular con IA'}</button>
      ${UI.mealAiNotes ? `<p class="small c-cyan">${esc(UI.mealAiNotes)}</p>` : ''}
    </div>`}
    <div class="card stack-sm"><div class="sec-label">DESGLOSE NUTRICIONAL</div>
      <label class="fld"><span>Nombre del plato</span><input type="text" ${bind('meal.dishName')} value="${val('meal', 'dishName')}"></label>
      <div class="grid4">
        <label class="fld"><span>Kcal</span><input type="number" inputmode="numeric" ${bind('meal.calories')} value="${val('meal', 'calories')}"></label>
        <label class="fld"><span>Prot</span><input type="number" inputmode="decimal" ${bind('meal.proteinGrams')} value="${val('meal', 'proteinGrams')}"></label>
        <label class="fld"><span>Carb</span><input type="number" inputmode="decimal" ${bind('meal.carbsGrams')} value="${val('meal', 'carbsGrams')}"></label>
        <label class="fld"><span>Gras</span><input type="number" inputmode="decimal" ${bind('meal.fatGrams')} value="${val('meal', 'fatGrams')}"></label>
      </div>
      <button class="btn btn-red" data-act="meal-save">${editing ? 'Guardar cambios' : `Guardar en ${esc(D.catLabel(f.category))}`}</button>
    </div>`;
  }
  return `${header(editing ? 'Editar Comida' : 'Registrar Comida', `${esc(fmtDow(iso))} ${esc(fmtShort(iso))}${plan ? ` · Plan: ${esc(plan.name)}` : ''}`, backBtn('meal-back'))}
  <main class="page stack">${catChips}${body}</main>`;
}

// ---------- LISTA DE LA COMPRA ----------
export function shoppingView() {
  const iso = UI.selectedDate;
  const plan = D.shoppingPlanFor(iso);
  const list = plan ? S.shoppingLists.find((l) => l.planId === plan.id) : null;
  const mode = UI.shopMode || 'WEEK';
  const ym = monthKey(iso); const dim = daysInMonth(ym); const monthName = MONTHS_ES[+ym.slice(5) - 1];
  const factor = mode === 'MONTH' ? dim / 7 : 1;
  const generating = isBusy('shopping');
  let body;
  if (!plan) body = emptyState(`<b>Sin plan nutricional</b><p class="muted small">Importa tu plan en Ajustes → Añadir Nuevo Plan (PDF). La lista de la compra se generará automáticamente.</p>`);
  else if (generating) body = `<div class="card empty">${spinner(28)}<p>La IA está preparando tu lista de la compra…</p></div>`;
  else if (!list) body = `<div class="card stack-sm"><b>Aún no hay lista para este plan</b><p class="muted small">Genérala una vez y quedará guardada en el móvil (funciona sin conexión en el súper). Con el PDF del plan la IA usa los gramos exactos (más preciso). Sin PDF, estima las cantidades a partir del menú guardado.</p>
      ${fileBtn(`${icon('file', 18)} Generar con el PDF del plan`, 'shop-gen-pdf', { accept: 'application/pdf', cls: 'btn btn-red' })}
      <button class="btn btn-ghost" data-act="shop-gen-plan">Generar desde el plan guardado</button></div>`;
  else {
    const checked = new Set(list.checked || []);
    const inCart = list.items.filter((it) => checked.has(D.shopKey(it))).length;
    body = `<div class="seg"><button class="${mode === 'WEEK' ? 'on' : ''}" data-act="shop-mode" data-mode="WEEK">Semana · 7 días</button><button class="${mode === 'MONTH' ? 'on' : ''}" data-act="shop-mode" data-mode="MONTH">${esc(monthName.charAt(0).toUpperCase() + monthName.slice(1))} · ${dim} días</button></div>
    <p class="muted small">${mode === 'MONTH' ? `Cantidades para los ${dim} días de ${monthName} (semana × ${dim}/7).` : 'Cantidades para 7 días siguiendo el plan.'}</p>
    <div class="sec-head"><span class="semi">${inCart} de ${list.items.length} en el carro</span>${inCart ? `<button class="btn-link" data-act="shop-clear">Desmarcar todo</button>` : ''}</div>
    ${D.SHOP_CATS.map((c) => {
      const items = list.items.filter((it) => D.shopCategoryOf(it.category) === c.key).sort((a, b) => a.name.localeCompare(b.name, 'es'));
      if (!items.length) return '';
      return `<div class="sec-label">${c.emoji}  ${c.label.toUpperCase()}  ·  ${items.length}</div><div class="card list">${items.map((it) => {
        const k = D.shopKey(it); const on = checked.has(k);
        return `<label class="shop-row ${on ? 'on' : ''}"><input type="checkbox" ${on ? 'checked' : ''} data-change="shop-toggle" data-key="${esc(k)}"><span class="grow">${esc(it.name)}${it.note ? ` <small class="muted">· ${esc(it.note)}</small>` : ''}</span><b>${esc(D.formatShopQty(it.weeklyQty * factor, it.unit))}</b></label>`;
      }).join('')}</div>`;
    }).join('')}
    <p class="muted small">Generada el ${esc(fmtDateTime(list.generatedAt))} · ${list.source === 'PDF' ? 'desde el PDF' : 'desde el plan guardado'}</p>
    <div class="row2">${fileBtn('Regenerar con PDF', 'shop-gen-pdf', { accept: 'application/pdf' })}<button class="btn btn-ghost" data-act="shop-gen-plan">Usar plan guardado</button></div>`;
  }
  return `${header('Lista de la compra', plan ? esc(plan.name) : '', backBtn('shop-back'))}<main class="page stack">${body}</main>`;
}

actions({
  'nutri-cart': () => { openSub('shopping'); return false; },
  'nutri-add': () => { openAddMeal({}); return false; },
  'plan-toggle': async (el) => {
    const r = UI.checklist?.[+el.dataset.i]; if (!r) return;
    if (r.loggedMeal) await SV.deleteMeal(r.loggedMeal.id); else await SV.logPlannedMeal(r.item, r.category, UI.selectedDate);
  },
  'plan-open': (el) => {
    const r = UI.checklist?.[+el.dataset.i]; if (!r) return;
    if (r.loggedMeal) openAddMeal({ editingId: r.loggedMeal.id });
    else {
      openAddMeal({ presetCategory: r.category });
      const f = mealForm();
      Object.assign(f, { declined: true, dishName: r.item.dishName, calories: String(r.item.calories), proteinGrams: String(r.item.proteinGrams), carbsGrams: String(r.item.carbsGrams), fatGrams: String(r.item.fatGrams) });
    }
    return false;
  },
  'meal-edit': (el) => { openAddMeal({ editingId: +el.dataset.id }); return false; },
  'meal-del': async (el, e) => { e.stopPropagation(); if (confirm('¿Borrar este registro?')) await SV.deleteMeal(+el.dataset.id); },
  'meal-back': () => { UI.mealPhoto = null; UI.mealPhotoUrl = null; UI.mealAiNotes = ''; back('nutri'); return false; },
  'meal-cat': (el) => { const f = mealForm(); f.category = el.dataset.cat; f.declined = false; },
  'meal-preset-yes': async (el) => {
    const p = UI.presets?.[+el.dataset.i]; if (!p) return;
    const f = mealForm();
    await SV.saveMeal({ dateIso: UI.selectedDate, category: f.category, dishName: p.dishName, calories: p.calories, proteinGrams: p.proteinGrams, carbsGrams: p.carbsGrams, fatGrams: p.fatGrams });
    UI.mealPhoto = null; UI.mealPhotoUrl = null; back('nutri');
  },
  'meal-preset-no': () => { mealForm().declined = true; },
  'meal-back-preset': () => { mealForm().declined = false; },
  'meal-photo': async (el) => {
    const file = el.files?.[0]; el.value = ''; if (!file) return false;
    try {
      UI.mealPhoto = await compressImage(file, 1024, 0.85);
      if (UI.mealPhotoUrl) URL.revokeObjectURL(UI.mealPhotoUrl);
      UI.mealPhotoUrl = URL.createObjectURL(UI.mealPhoto);
    } catch (e) { toast(e.message); }
  },
  'meal-photo-clear': () => { if (UI.mealPhotoUrl) URL.revokeObjectURL(UI.mealPhotoUrl); UI.mealPhoto = null; UI.mealPhotoUrl = null; },
  'meal-ai': () => busy('mealAi', async () => {
    const f = mealForm();
    const r = await AI.analyzeFood(UI.mealPhoto ? await blobToBase64(UI.mealPhoto) : null, f.note || '');
    Object.assign(f, { dishName: r.dishName, calories: String(r.calories), proteinGrams: String(r.proteinGrams), carbsGrams: String(r.carbsGrams), fatGrams: String(r.fatGrams) });
    UI.mealAiNotes = r.notes;
  }),
  'meal-save': async () => {
    const f = mealForm(); const ctx = UI.addMeal || {};
    if (!String(f.dishName).trim() && !int(f.calories)) { toast('Escribe el plato y sus calorías o usa la IA'); return false; }
    await SV.saveMeal({ id: ctx.editingId, dateIso: UI.selectedDate, category: f.category, dishName: f.dishName, calories: f.calories, proteinGrams: f.proteinGrams, carbsGrams: f.carbsGrams, fatGrams: f.fatGrams });
    if (UI.mealPhotoUrl) URL.revokeObjectURL(UI.mealPhotoUrl);
    UI.mealPhoto = null; UI.mealPhotoUrl = null; UI.mealAiNotes = '';
    back('nutri');
  },
  'shop-back': () => { back('nutri'); return false; },
  'shop-mode': (el) => { UI.shopMode = el.dataset.mode; },
  'shop-toggle': async (el) => {
    const plan = D.shoppingPlanFor(UI.selectedDate); const list = plan && S.shoppingLists.find((l) => l.planId === plan.id);
    if (list) await SV.toggleShopItem(list, el.dataset.key);
  },
  'shop-clear': async () => { const plan = D.shoppingPlanFor(UI.selectedDate); const list = plan && S.shoppingLists.find((l) => l.planId === plan.id); if (list) await SV.clearShopChecks(list); },
  'shop-gen-plan': async () => {
    const plan = D.shoppingPlanFor(UI.selectedDate); if (!plan) return;
    if (!(plan.meals || []).length) { toast('El plan guardado no tiene platos: usa el PDF'); return false; }
    await SV.generateShopping(plan, null);
  },
  'shop-gen-pdf': async (el) => {
    const file = el.files?.[0]; el.value = ''; const plan = D.shoppingPlanFor(UI.selectedDate);
    if (!file || !plan) return false;
    await SV.generateShopping(plan, await fileToBase64(file));
  }
});
