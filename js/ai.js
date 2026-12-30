// ===== IA (Google Gemini vía API REST, directamente desde el móvil) =====
import { kv } from './db.js';
import { num, int, uid, stripAccents } from './util.js';
import { shopCategoryOf } from './domain.js';

export const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
export const apiKey = () => String(kv('apiKey', '') || '').trim();
const model = () => String(kv('model', '') || '').trim() || DEFAULT_MODEL;

async function callGemini(parts, { temperature = 0.2, json = true } = {}) {
  const key = apiKey();
  if (!key) throw new Error('Configura tu API Key de Gemini en Ajustes primero.');
  if (!navigator.onLine) throw new Error('Sin conexión a internet.');
  const body = {
    contents: [{ role: 'user', parts }],
    generationConfig: { temperature, ...(json ? { responseMimeType: 'application/json' } : {}) }
  };
  let res;
  try {
    res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model())}:generateContent`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body)
    });
  } catch { throw new Error('No se pudo conectar con Gemini. Revisa tu conexión.'); }
  if (!res.ok) {
    let msg = '';
    try { msg = (await res.json()).error?.message || ''; } catch { /* sin cuerpo */ }
    if (res.status === 400 && /API key/i.test(msg)) msg = 'La API Key no es válida. Revísala en Ajustes.';
    if (res.status === 429) msg = 'Has superado el límite de uso de Gemini. Prueba en un rato.';
    if (res.status === 404) msg = `El modelo "${model()}" no está disponible. Cámbialo en Ajustes → Motor de IA.`;
    throw new Error(msg || `Error de Gemini (${res.status})`);
  }
  const data = await res.json();
  const text = (data.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || '').join('').trim();
  if (!text) throw new Error('Respuesta vacía de Gemini.');
  return text;
}
const T = (text) => ({ text });
const IMG = (b64, mime = 'image/jpeg') => ({ inline_data: { mime_type: mime, data: b64 } });

export function parseJson(raw) {
  let t = String(raw || '').trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a >= 0 && b > a) t = t.slice(a, b + 1);
  try { return JSON.parse(t); } catch { throw new Error('La IA devolvió un formato inesperado. Inténtalo de nuevo.'); }
}

// ---------- Comidas ----------
export async function analyzeFood(imageB64, description) {
  if (!imageB64 && !String(description || '').trim()) throw new Error('Haz una foto o escribe una descripción del plato.');
  const prompt = [
    'Eres un nutricionista deportivo experto.',
    'Analiza la comida y devuelve ÚNICAMENTE un objeto JSON válido con esta estructura:',
    '{"dishName":"Nombre en español","calories":450,"proteinGrams":35.5,"carbsGrams":40.0,"fatGrams":14.2,"notes":"Breve nota"}',
    description ? `Aclaración del usuario: ${description}` : ''
  ].join('\n');
  const parts = imageB64 ? [IMG(imageB64), T(prompt)] : [T(prompt)];
  const o = parseJson(await callGemini(parts, { temperature: 0.2 }));
  return { dishName: String(o.dishName || 'Plato'), calories: int(o.calories), proteinGrams: num(o.proteinGrams), carbsGrams: num(o.carbsGrams), fatGrams: num(o.fatGrams), notes: String(o.notes || '') };
}

// ---------- Cuerpo ----------
export async function estimateBody(photos, weightKg, heightCm, prevSummary) {
  const parts = [];
  photos.forEach(({ label, b64 }) => { parts.push(T(`Ángulo: ${label}`)); parts.push(IMG(b64)); });
  parts.push(T([
    'Eres un especialista en antropometría deportiva y composición corporal.',
    'Analiza las 4 fotografías corporales adjuntas tomadas en el mismo día desde los 4 ángulos (1: Delante, 2: Detrás, 3: Perfil Izquierdo, 4: Perfil Derecho).',
    `Datos reales anclados del sujeto: Altura = ${heightCm} cm, Peso corporal = ${weightKg} kg.`,
    prevSummary ? `Referencia del check-in anterior para mantener coherencia de escala: ${prevSummary}` : '',
    `Usando la proporción entre anchura frontal y profundidad sagital de los perfiles junto con su altura (${heightCm} cm) y peso (${weightKg} kg), estima:`,
    '- bodyFatPercent: porcentaje de grasa corporal estimado (%)',
    '- waistCm: perímetro de cintura a la altura del ombligo (cm)',
    '- chestCm: perímetro de pecho/torácico (cm)',
    '- armCm: perímetro de brazo relajado/medio (cm)',
    '- thighCm: perímetro de muslo medio (cm)',
    '- summary: diagnóstico visual breve y objetivo (máx 2 frases sobre definición, simetría y estado físico)',
    'Devuelve ÚNICAMENTE un objeto JSON válido con esta estructura exacta:',
    '{"bodyFatPercent": 14.5, "waistCm": 79.0, "chestCm": 102.5, "armCm": 36.5, "thighCm": 57.0, "summary": "Buen tono muscular en tren superior con abdomen marcado y bajo nivel de retención."}'
  ].join('\n')));
  const o = parseJson(await callGemini(parts, { temperature: 0.15 }));
  return { bodyFatPercent: num(o.bodyFatPercent), waistCm: num(o.waistCm), chestCm: num(o.chestCm), armCm: num(o.armCm), thighCm: num(o.thighCm), summary: String(o.summary || '') };
}

// ---------- Actividad ----------
export async function estimateActivityKcal(description, minutes, kg) {
  const prompt = `Eres un fisiólogo del ejercicio deportivo.\nCalcula las kilocalorías totales quemadas para una persona de ${kg} kg que realiza la actividad: "${description}" durante ${minutes} minutos.\nDevuelve ÚNICAMENTE un JSON válido con este formato exacto: {"calories": 420}`;
  const o = parseJson(await callGemini([T(prompt)], { temperature: 0.1 }));
  return Math.max(10, int(o.calories, 10));
}

// ---------- Planes PDF ----------
export async function parseNutritionPdf(pdfB64, label) {
  const prompt = [
    `Eres un nutricionista experto. Analiza el documento del plan nutricional adjunto (referencia: "${label}").`,
    'Extrae:',
    '1. Los objetivos diarios de calorías, proteína, carbohidratos y grasas del plan.',
    '2. Todas las comidas/menús preestablecidos del documento (especialmente si hay un calendario semanal de Lunes a Domingo o estructuras por toma). Estima sus calorías y macros con precisión según los gramajes indicados.',
    'Devuelve ÚNICAMENTE un JSON válido con esta estructura exacta:',
    `{"periodLabel":"${label}","dailyCalories":2900,"dailyProteinGrams":160,"dailyCarbsGrams":380,"dailyFatGrams":78,"meals":[{"id":"1","dayOfWeek":"MONDAY","category":"DESAYUNO","dishName":"Queso batido 0% + copos maíz + plátano + crema cacahuete","calories":620,"proteinGrams":32.0,"carbsGrams":82.0,"fatGrams":16.0}]}`,
    'Reglas estrictas:',
    '- dayOfWeek debe ser uno de: MONDAY, TUESDAY, WEDNESDAY, THURSDAY, FRIDAY, SATURDAY, SUNDAY, o ALL si aplica a cualquier día.',
    '- category debe ser estrictamente uno de: DESAYUNO, PRE_ENTRENO, COMIDA, MERIENDA, CENA, SNACK.',
    '- Si en el plan viene una tabla semanal de Lunes a Domingo, extrae cada comida con su dayOfWeek exacto (MONDAY..SUNDAY).'
  ].join('\n');
  const o = parseJson(await callGemini([IMG(pdfB64, 'application/pdf'), T(prompt)], { temperature: 0.1 }));
  const meals = (Array.isArray(o.meals) ? o.meals : []).map((m) => ({
    id: uid(), dayOfWeek: String(m.dayOfWeek || 'ALL').toUpperCase(), category: String(m.category || 'SNACK').toUpperCase(),
    dishName: String(m.dishName || ''), calories: int(m.calories), proteinGrams: num(m.proteinGrams), carbsGrams: num(m.carbsGrams), fatGrams: num(m.fatGrams)
  }));
  return { dailyCalories: int(o.dailyCalories, 2800), dailyProteinGrams: int(o.dailyProteinGrams, 160), dailyCarbsGrams: int(o.dailyCarbsGrams, 300), dailyFatGrams: int(o.dailyFatGrams, 70), meals };
}

export async function parseWorkoutPdf(pdfB64, label) {
  const prompt = [
    'Eres un entrenador personal y especialista en biomecánica.',
    `Analiza el PDF de entrenamiento adjunto (referencia: "${label}") y extrae todas las sesiones/días del plan con sus bloques y ejercicios.`,
    'Devuelve ÚNICAMENTE un JSON válido con esta estructura exacta:',
    `{"planTitle":"${label}","weeklyTargetDays":4,"days":[{"dayNumber":1,"title":"Empuje Pesado + Cuádriceps","estimatedMinutes":60,"warmupNotes":"3 min remo/bici + movilidad + 2x20 plancha","finisherNotes":"3x35 Hollow rock + 8 min cinta inclinada","blocks":[{"blockName":"Básico","restSeconds":90,"exercises":[{"id":"slot_1","orderIndex":0,"targetSets":4,"targetReps":"8","targetRir":"RIR 2","notes":"Retracción escapular","variants":[{"variantKey":"barbell_bench_press","displayName":"Press banca barra","englishName":"Barbell Bench Press - Medium Grip","freeExerciseDbId":"Barbell_Bench_Press_-_Medium_Grip","muscleGroup":"Pecho","suggestedStartKg":52.5,"previousPeakKg":75.0}]}]}]}]}`,
    'Reglas estrictas:',
    '1. weeklyTargetDays debe reflejar el número total de días distintos de la rutina semanal (ej. 4).',
    "2. Si un ejercicio ofrece dos opciones separadas por 'o' o '/' (ej: 'Sentadilla libre o Multipower', 'Peso muerto rumano (barra/manc.)', 'Hip thrust barra o Extensión 45°'), crea DOS objetos dentro de 'variants' para ese mismo ejercicio, cada uno con su propio variantKey único en snake_case, displayName, englishName y freeExerciseDbId.",
    "3. Para freeExerciseDbId usa el nombre exacto de carpeta del repositorio yuhonas/free-exercise-db (ej: 'Barbell_Squat', 'Romanian_Deadlift', 'Pullups', 'Dumbbell_Bench_Press', 'Side_Lateral_Raise', 'Triceps_Pushdown_-_Rope_Attachment', 'Leg_Extensions', 'Lying_Leg_Curls', 'Seated_Cable_Rows', 'Face_Pull', 'Hammer_Curls').",
    "4. Si el PDF indica un rango de peso de inicio (ej. 'inicio: 50-55 kg') usa el punto medio como suggestedStartKg; si indica 'Pico ant.: 75 kg' pon 75.0 en previousPeakKg. Si no hay peso, usa null.",
    "5. Si el bloque dice '3-4 rondas Descanso 75 s', pon targetSets: 3 (o 4 si es básico 4x8) y restSeconds: 75."
  ].join('\n');
  const o = parseJson(await callGemini([IMG(pdfB64, 'application/pdf'), T(prompt)], { temperature: 0.1 }));
  const days = (Array.isArray(o.days) ? o.days : []).map((d, di) => ({
    dayNumber: int(d.dayNumber, di + 1), title: String(d.title || `Día ${di + 1}`), estimatedMinutes: int(d.estimatedMinutes, 60),
    warmupNotes: String(d.warmupNotes || ''), finisherNotes: String(d.finisherNotes || ''),
    blocks: (Array.isArray(d.blocks) ? d.blocks : []).map((b) => ({
      blockName: String(b.blockName || 'Bloque'), restSeconds: int(b.restSeconds, 60),
      exercises: (Array.isArray(b.exercises) ? b.exercises : []).map((e, ei) => ({
        id: uid(), orderIndex: ei, targetSets: Math.max(1, int(e.targetSets, 3)), targetReps: String(e.targetReps ?? '10-12'),
        targetRir: String(e.targetRir ?? 'RIR 1-2'), notes: String(e.notes || ''),
        variants: (Array.isArray(e.variants) ? e.variants : []).map((v, vi) => ({
          variantKey: String(v.variantKey || `var_${di}_${ei}_${vi}`), displayName: String(v.displayName || v.englishName || 'Ejercicio'),
          englishName: String(v.englishName || ''), freeExerciseDbId: String(v.freeExerciseDbId || ''), muscleGroup: String(v.muscleGroup || ''),
          suggestedStartKg: v.suggestedStartKg == null ? null : num(v.suggestedStartKg), previousPeakKg: v.previousPeakKg == null ? null : num(v.previousPeakKg)
        }))
      })).filter((e) => e.variants.length)
    }))
  }));
  if (!days.length) throw new Error('La IA no encontró días de entrenamiento en el PDF.');
  return { weeklyTargetDays: Math.max(1, days.length), days };
}

// ---------- Coach, entrada rápida y valoración ----------
export async function generateText(prompt, { json = false, temperature = 0.7 } = {}) { return callGemini([T(prompt)], { json, temperature }); }

export function coachPrompt(todayIso, ctx) {
  return `Eres el coach personal de ForjAI. Genera UNA ÚNICA frase breve, cercana y accionable\n(máximo 22 palabras, en español) para mostrar hoy (${todayIso}) en el dashboard.\nSolo mira el contexto de los últimos 1 a 3 días:\n${ctx}\nSin comillas, sin emojis excesivos (máximo 1) y sin saludos largos.`;
}

export async function parseQuickEntry(transcript, plannedTxt, daysTxt, dayName) {
  const prompt = `Eres el asistente de registro rápido de ForjAI.
El usuario ha dicho: "${transcript}"

Plan de comidas de hoy (para mapear slots correctamente):
${plannedTxt}

Días del plan de entreno disponibles (para emparejar músculos como pecho/espalda/pierna):
${daysTxt}

Extrae TODAS las comidas y TODOS los entrenos o actividades extra (ej: pádel, snow, cardio, crossfit).
Estima macros realistas para las comidas que no coincidan exactamente con el plan.
Responde ÚNICAMENTE con JSON válido:
{
  "meals": [
    {"slotName": "Comida", "description": "Filete con patatas", "calories": 650, "proteinG": 48, "carbsG": 52, "fatG": 26, "selected": true}
  ],
  "workouts": [
    {"title": "Empuje (Pecho)", "matchedPlanDay": "Día 1 - Empuje", "isExtraActivity": false, "durationMinutes": 60, "estimatedCalories": 320, "selected": true},
    {"title": "Pádel", "matchedPlanDay": null, "isExtraActivity": true, "durationMinutes": 60, "estimatedCalories": 450, "selected": true}
  ]
}
Hoy es ${dayName}. slotName debe ser uno de: Desayuno, Pre-entreno, Comida, Merienda, Cena, Snack.
En matchedPlanDay usa el formato "Día N - Título" solo si es claramente un día del plan de gimnasio; si no, null.
Si el plato coincide con uno del plan, usa exactamente su nombre y sus macros.`;
  const o = parseJson(await callGemini([T(prompt)], { temperature: 0.2 }));
  const meals = (Array.isArray(o.meals) ? o.meals : []).map((m) => ({
    slotName: String(m.slotName || 'Comida'), description: String(m.description || ''), calories: int(m.calories), proteinG: int(m.proteinG), carbsG: int(m.carbsG), fatG: int(m.fatG), selected: m.selected !== false
  }));
  const workouts = (Array.isArray(o.workouts) ? o.workouts : []).map((w) => ({
    title: String(w.title || 'Entreno'), matchedPlanDay: w.matchedPlanDay ? String(w.matchedPlanDay) : null, isExtraActivity: !!w.isExtraActivity,
    durationMinutes: int(w.durationMinutes, 60), estimatedCalories: int(w.estimatedCalories), selected: w.selected !== false
  }));
  return { meals, workouts };
}

export async function globalAssessment(historyText) {
  const prompt = `Eres el coach físico y nutricional de ForjAI. Analiza TODA la historia disponible
del usuario (check-ins corporales, adherencia nutricional, entrenos, cargas y moods).
Responde ÚNICAMENTE con un JSON válido con este esquema exacto:
{
  "verdict": "Resumen claro del progreso global en 1-2 frases",
  "strengths": ["Punto fuerte 1", "Punto fuerte 2"],
  "adjustment": "1 ajuste concreto prioritario para las próximas semanas"
}
Histórico completo:
${historyText}`;
  const o = parseJson(await callGemini([T(prompt)], { temperature: 0.25 }));
  return { verdict: String(o.verdict || ''), strengths: (Array.isArray(o.strengths) ? o.strengths : []).map(String).filter((s) => s.trim()), adjustment: String(o.adjustment || '') };
}

// ---------- Lista de la compra ----------
const SHOPPING_RULES = [
  'Devuelve ÚNICAMENTE un JSON válido con esta estructura exacta:',
  '{"items":[{"name":"Pechuga de pollo","category":"PROTEINAS","weeklyQty":1400,"unit":"g","note":""}]}',
  'Reglas estrictas:',
  '- weeklyQty = cantidad TOTAL para 7 días siguiendo el plan (suma todas las tomas de lunes a domingo). Si una comida aplica a todos los días, multiplícala por 7.',
  '- Si el plan da opciones alternativas para una misma toma, usa la primera opción o la más habitual.',
  '- Cantidades en crudo/peso de compra. unit: "g" para sólidos, "ml" para líquidos, "ud" para piezas (huevos, plátanos, kiwis, latas, yogures, tortitas...).',
  '- category debe ser uno de: PROTEINAS (carne, pescado, pavo, atún, proteína en polvo), VERDURAS, FRUTA, LACTEOS (leche, yogur, queso, huevos, claras), DESPENSA (arroz, pasta, avena, pan, legumbres, aceite, frutos secos, cereales) o SALSAS (salsas, especias, condimentos, edulcorantes).',
  '- Agrupa el mismo alimento en una sola línea (ej. todo el pollo junto). Nombres cortos en español.',
  '- note: opcional y muy breve (ej. "0% grasa", "congelado vale").'
].join('\n');
function parseShopping(raw) {
  const o = parseJson(raw);
  const merged = new Map();
  for (const it of Array.isArray(o.items) ? o.items : []) {
    const name = String(it.name || '').trim(); if (!name) continue;
    const item = { name, category: shopCategoryOf(it.category), weeklyQty: Math.max(0, num(it.weeklyQty)), unit: String(it.unit || 'g').trim() || 'g', note: String(it.note || '').trim() };
    const k = stripAccents(name.toLowerCase()) + '|' + item.unit.toLowerCase();
    if (merged.has(k)) merged.get(k).weeklyQty += item.weeklyQty; else merged.set(k, item);
  }
  return [...merged.values()];
}
export async function shoppingFromPdf(pdfB64, planName) {
  const prompt = `Eres un nutricionista deportivo. A partir del plan nutricional adjunto ("${planName}"), genera la lista de la compra semanal con los gramajes indicados en el documento.\n${SHOPPING_RULES}`;
  return parseShopping(await callGemini([IMG(pdfB64, 'application/pdf'), T(prompt)], { temperature: 0.1 }));
}
export async function shoppingFromMeals(mealsJson, planName) {
  const prompt = `Eres un nutricionista deportivo. Este es el menú semanal del plan "${planName}" en JSON (dayOfWeek, category, dishName, calories y macros por toma).\nEstima los gramos de cada ingrediente de cada plato usando su nombre, sus calorías y macros, y genera la lista de la compra semanal.\nMENÚ: ${mealsJson}\n${SHOPPING_RULES}`;
  return parseShopping(await callGemini([T(prompt)], { temperature: 0.1 }));
}

// ---------- CrossFit ----------
export async function analyzeWod(imagesB64, extraText, refIso) {
  if (!imagesB64.length && !String(extraText || '').trim()) throw new Error('Añade al menos una captura o escribe el WOD.');
  const prompt = [
    'Eres un coach de CrossFit experto. Lee el WOD de las capturas adjuntas (app del box) y/o del texto del usuario.',
    `Fecha de referencia del registro: ${refIso} (año por defecto si la captura no lo indica).`,
    extraText ? `Texto o aclaraciones del usuario: ${extraText}` : '',
    'Devuelve ÚNICAMENTE un JSON válido con esta estructura exacta:',
    `{"title":"WOD 29 de diciembre","dateIso":"2026-12-29","boxName":"BOX N8","isPartner":false,"timeCapMinutes":18,"rawText":"Transcripción fiel del WOD, una línea por renglón","parts":[{"label":"B) Strength","format":"Every 90'' x6 (9')","scoreType":"WEIGHT","timeCapMinutes":null,"description":"2x3+3 65-70% · 2x2+2 75-80% · 2x1+1 85-90%","movements":[{"name":"Power Clean + Shoulder to Overhead","reps":"3+3 / 2+2 / 1+1","rxWeightKg":null,"rxWeightAltKg":null,"percentText":"65-90%","loadSets":6,"isWeighted":true}],"resultText":"","capped":false}]}`,
    'Reglas estrictas:',
    "- Crea una parte por cada bloque del WOD en orden (A) Warm up, B) Strength, C) Conditioning, Buy in + rondas, etc.). Si hay varios bloques separados por descansos (-2' REST-), cada bloque es una parte.",
    "- scoreType por parte: WARM UP o movilidad = NONE; For time / Time cap con trabajo a completar = TIME; AMRAP = ROUNDS_REPS; EMOM o Every X sin carga = NONE; fuerza con porcentajes o buscar peso = WEIGHT; máximo de reps = REPS; máximo de calorías = CALORIES. Si el WOD completo tiene un único time cap global (ej. TC: 45'), pon scoreType TIME solo en la ÚLTIMA parte y NONE en las anteriores.",
    '- name del movimiento: nombre estándar de CrossFit en inglés, siempre igual para el mismo ejercicio (STOH = Shoulder to Overhead, DU = Double Unders, SU = Single Unders, HSPU = Handstand Push-ups, T2B = Toes to Bar, DB = Dumbbell, KB = Kettlebell, C2B = Chest to Bar). Si es con mancuerna, inclúyelo (ej. Dumbbell Thruster, Dumbbell Box Step Up, Alternating Dumbbell Squat Clean, Devil Press).',
    '- reps: tal cual vienen (ej. "15-12-9-6-3", "12", "24 cal", "2027 m", "60/50 cm").',
    '- Pesos "60/40kg" o "(x1 DB 22,5/15)": rxWeightKg = primera cifra (hombre/RX), rxWeightAltKg = segunda. Usa números con punto decimal (22.5). Si no hay peso, null.',
    '- isWeighted = true solo si el movimiento lleva carga externa (barra, mancuerna, kettlebell, balón, chaleco) y NO es parte de calentamiento. En WARM UP pon siempre isWeighted false.',
    "- loadSets = número de series con carga que conviene registrar: en fuerza tipo 'Every 90'' x6' son 6; en conditioning con el mismo peso todo el rato es 1.",
    '- percentText: porcentajes indicados (ej. "65-70%"), si no hay deja "".',
    "- Marcas (S)/(R), 'a repartir', 'IGYG', 'por parejas' o 'solo uno realiza' indican WOD por parejas: isPartner = true.",
    '- Si alguna captura muestra resultados ya anotados (pizarra, pantalla de Resultados, tiempo, rondas), ponlos en resultText de la parte correspondiente; si no, "". capped = true solo si el resultado indica que no se terminó dentro del time cap.',
    '- dateIso: fecha del WOD si aparece (formato AAAA-MM-DD); si no aparece, "".',
    '- title: título del WOD si lo tiene (ej. "LAST DANCE OF 2026"), si no "WOD + fecha".'
  ].filter(Boolean).join('\n');
  const parts = [...imagesB64.map((b) => IMG(b)), T(prompt)];
  const o = parseJson(await callGemini(parts, { temperature: 0.1 }));
  return normalizeWod(o);
}
export function normalizeWod(o) {
  const optNum = (v) => (v === null || v === undefined || v === '' ? null : Number.isFinite(num(v, NaN)) ? num(v) : null);
  return {
    title: String(o.title || ''), dateIso: String(o.dateIso || ''), boxName: String(o.boxName || ''), isPartner: !!o.isPartner,
    timeCapMinutes: optNum(o.timeCapMinutes), rawText: String(o.rawText || ''), userNotes: String(o.userNotes || ''),
    parts: (Array.isArray(o.parts) ? o.parts : []).map((p) => ({
      label: String(p.label || ''), format: String(p.format || ''), scoreType: String(p.scoreType || 'NONE').toUpperCase(),
      timeCapMinutes: optNum(p.timeCapMinutes), description: String(p.description || ''), resultText: String(p.resultText || ''), capped: !!p.capped,
      movements: (Array.isArray(p.movements) ? p.movements : []).map((m) => ({
        name: String(m.name || ''), reps: String(m.reps ?? ''), rxWeightKg: optNum(m.rxWeightKg), rxWeightAltKg: optNum(m.rxWeightAltKg),
        percentText: String(m.percentText || ''), loadSets: Math.max(1, Math.min(10, int(m.loadSets, 1))), isWeighted: !!m.isWeighted,
        weightsKg: Array.isArray(m.weightsKg) ? m.weightsKg.map((x) => num(x)) : []
      }))
    }))
  };
}
