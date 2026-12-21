/* Plate — pure logic shared by the page and the tests. No DOM, no network. */
(function (g) {
  'use strict';

  // Standard references that need no measuring (millimetres).
  const BUILTIN_REFS = [
    { id: 'card', name: 'Bank, ID or transit card', lengthMm: 85.6, widthMm: 54, kind: 'card', builtin: true },
    { id: 'usd25c', name: 'US quarter', lengthMm: 24.26, widthMm: 24.26, kind: 'coin', builtin: true },
    { id: 'usd5c', name: 'US nickel', lengthMm: 21.21, widthMm: 21.21, kind: 'coin', builtin: true },
    { id: 'usd1c', name: 'US penny', lengthMm: 19.05, widthMm: 19.05, kind: 'coin', builtin: true },
    { id: 'usd10c', name: 'US dime', lengthMm: 17.91, widthMm: 17.91, kind: 'coin', builtin: true }
  ];

  const DEFAULT_SETTINGS = {
    kcalTarget: 2800,
    proteinMin: 135,
    proteinMax: 145,
    carbTarget: 380,   // g
    fatTarget: 80,     // g
    fiberTarget: 40,   // g
    sodiumMax: 2300,   // mg
    dayStartHour: 4,   // meals before 04:00 count toward the previous day
    wakeHour: 8,
    sleepHour: 23,
    keepPhotos: true,
    textScale: 1
  };

  const pad = n => String(n).padStart(2, '0');

  // Local calendar date of a Date, as YYYY-MM-DD (never toISOString, which is UTC).
  function localDate(d) {
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function localTime(d) { return pad(d.getHours()) + ':' + pad(d.getMinutes()); }

  // The log day a moment belongs to: after-midnight snacks before dayStartHour
  // count toward the day you were still awake for.
  function mealDay(d, dayStartHour) {
    const h = dayStartHour == null ? DEFAULT_SETTINGS.dayStartHour : dayStartHour;
    const x = new Date(d.getTime());
    if (x.getHours() < h) x.setDate(x.getDate() - 1);
    return localDate(x);
  }

  // Parse a local YYYY-MM-DD + HH:MM into a Date in the viewer's own timezone.
  function fromLocal(day, time) {
    const [y, m, dd] = day.split('-').map(Number);
    const [hh, mm] = (time || '12:00').split(':').map(Number);
    return new Date(y, m - 1, dd, hh, mm, 0, 0);
  }

  function addDays(day, n) {
    const d = fromLocal(day, '12:00');
    d.setDate(d.getDate() + n);
    return localDate(d);
  }

  const round10 = n => Math.round((Number(n) || 0) / 10) * 10;
  const roundG = n => Math.round(Number(n) || 0);

  // Nutrients tracked beside calories and protein. Sodium is in mg, the rest in grams.
  // A value of null means "not known" (meals logged before these were tracked, or a number the
  // person typed without them); totals skip unknowns rather than counting them as zero.
  const NUTRIENTS = ['carbs', 'fat', 'fiber', 'sugar', 'sodium'];
  const roundN = (k, v) => v == null || v === '' || !isFinite(Number(v)) ? null : k === 'sodium' ? round10(Math.max(0, v)) : roundG(Math.max(0, v));
  function nutrientsOf(src) { const o = {}; NUTRIENTS.forEach(k => { o[k] = roundN(k, src && src[k]); }); return o; }
  function sumNutrients(list) {
    const o = {};
    NUTRIENTS.forEach(k => {
      const known = list.filter(x => x && x[k] != null);
      o[k] = known.length ? roundN(k, known.reduce((s, x) => s + Number(x[k]), 0)) : null;
    });
    return o;
  }
  function scaleNutrients(src, f) { const o = {}; NUTRIENTS.forEach(k => { o[k] = src[k] == null ? null : roundN(k, src[k] * f); }); return o; }
  function addNutrients(a, b) { const o = {}; NUTRIENTS.forEach(k => { o[k] = a[k] == null && b[k] == null ? null : roundN(k, (a[k] || 0) + (b[k] || 0)); }); return o; }

  // Daily carb, fat and fiber targets that fit a calorie and protein target.
  // Fat: 25% of calories, and at least 0.6 g per kg when weight is known. Carbs: what is left.
  // Fiber: 14 g per 1,000 kcal (US dietary guidelines), 25–50 g. Sodium: 2,300 mg limit.
  function macroTargets(kcal, proteinMid, weightKg) {
    const r5 = n => Math.round(n / 5) * 5;
    const fat = r5(Math.max(kcal * 0.25 / 9, (Number(weightKg) || 0) * 0.6));
    const carbs = r5(Math.max(0, (kcal - proteinMid * 4 - fat * 9) / 4));
    const fiber = r5(Math.min(50, Math.max(25, kcal / 1000 * 14)));
    return { carbTarget: carbs, fatTarget: fat, fiberTarget: fiber, sodiumMax: 2300 };
  }

  // Normalise a raw estimate (from Claude or manual entry) to the stored shape.
  function normalizeEstimate(e) {
    e = e || {};
    const items = Array.isArray(e.items) ? e.items.map(i => ({
      name: String(i.name || 'Item').slice(0, 80),
      portion: String(i.portion || '').slice(0, 80),
      kcal: round10(i.kcal),
      protein: roundG(i.protein),
      ...nutrientsOf(i)
    })) : [];
    let kcal = e.kcal != null ? round10(e.kcal) : round10(items.reduce((s, i) => s + i.kcal, 0));
    let protein = e.protein != null ? roundG(e.protein) : roundG(items.reduce((s, i) => s + i.protein, 0));
    const conf = Math.max(0, Math.min(100, Math.round(Number(e.confidence) || 0)));
    let lo = e.kcalLow != null ? round10(e.kcalLow) : null;
    let hi = e.kcalHigh != null ? round10(e.kcalHigh) : null;
    // A range is only worth showing when confidence is low.
    if (conf >= 75 || lo == null || hi == null || hi <= lo) { lo = null; hi = null; }
    // Meal nutrient totals: the stated total when given, else the sum of the items.
    const nut = nutrientsOf(e), fromItems = sumNutrients(items);
    NUTRIENTS.forEach(k => { if (nut[k] == null) nut[k] = fromItems[k]; });
    return {
      name: String(e.name || (items[0] && items[0].name) || 'Meal').slice(0, 80),
      items, kcal, protein, ...nut, kcalLow: lo, kcalHigh: hi, confidence: conf,
      uncertainty: e.uncertainty ? String(e.uncertainty).slice(0, 160) : '',
      assumptions: e.assumptions ? String(e.assumptions).slice(0, 240) : '',
      scale: e.scale && e.scale.ref ? {
        ref: String(e.scale.ref).slice(0, 60),
        implied: String(e.scale.implied || '').slice(0, 120),
        quality: e.scale.quality === 'good' ? 'good' : 'rough'
      } : null,
      question: e.question ? String(e.question).slice(0, 160) : '',
      drinkSeen: !!e.drinkSeen,
      privacy: Array.isArray(e.privacy) ? e.privacy.map(String).slice(0, 4) : [],
      anglesTip: e.anglesTip ? String(e.anglesTip).slice(0, 120) : '',
      // true when depth or height matters and no side view was sent; null when the reply didn't say
      sideShot: e.sideShot == null ? null : !!e.sideShot
    };
  }

  // Instant portion change: scale every item and the totals by a factor.
  function scaleMeal(meal, factor) {
    const f = Math.max(0.05, Number(factor) || 1);
    const items = (meal.items || []).map(i => Object.assign({}, i, {
      kcal: round10(i.kcal * f), protein: roundG(i.protein * f), ...scaleNutrients(nutrientsOf(i), f)
    }));
    return Object.assign({}, meal, {
      items,
      kcal: round10(meal.kcal * f),
      protein: roundG(meal.protein * f),
      ...scaleNutrients(nutrientsOf(meal), f),
      kcalLow: meal.kcalLow != null ? round10(meal.kcalLow * f) : null,
      kcalHigh: meal.kcalHigh != null ? round10(meal.kcalHigh * f) : null
    });
  }

  // Quick add-ons that need no recount.
  const ADDONS = {
    rice: { name: 'Extra rice', portion: '1 cup cooked', kcal: 200, protein: 4, carbs: 45, fat: 0, fiber: 1, sugar: 0, sodium: 0 },
    oil: { name: 'Cooking oil', portion: '1 tbsp', kcal: 120, protein: 0, carbs: 0, fat: 14, fiber: 0, sugar: 0, sodium: 0 },
    sauce: { name: 'Sauce', portion: '2 tbsp', kcal: 90, protein: 1, carbs: 8, fat: 6, fiber: 0, sugar: 6, sodium: 300 },
    bread: { name: 'Bread / pita', portion: '1 piece', kcal: 170, protein: 6, carbs: 33, fat: 1, fiber: 1, sugar: 1, sodium: 320 },
    cheese: { name: 'Cheese', portion: '30 g', kcal: 110, protein: 7, carbs: 0, fat: 9, fiber: 0, sugar: 0, sodium: 180 }
  };
  function addItem(meal, item) {
    const items = (meal.items || []).concat([Object.assign({}, item)]);
    return Object.assign({}, meal, {
      items,
      kcal: round10(meal.kcal + item.kcal),
      protein: roundG(meal.protein + item.protein),
      ...addNutrients(nutrientsOf(meal), nutrientsOf(item)),
      kcalLow: meal.kcalLow != null ? round10(meal.kcalLow + item.kcal) : null,
      kcalHigh: meal.kcalHigh != null ? round10(meal.kcalHigh + item.kcal) : null
    });
  }

  function dayTotals(meals, day) {
    const list = meals.filter(m => m.day === day);
    return {
      kcal: list.reduce((s, m) => s + (m.kcal || 0), 0),
      protein: list.reduce((s, m) => s + (m.protein || 0), 0),
      ...sumNutrients(list),
      count: list.length
    };
  }

  // How far through the eating day we are, 0..1, from wake to sleep hour.
  function dayFraction(now, s) {
    const wake = s.wakeHour, sleep = s.sleepHour > s.wakeHour ? s.sleepHour : s.sleepHour + 24;
    let h = now.getHours() + now.getMinutes() / 60;
    if (h < s.dayStartHour) h += 24; // after midnight, still yesterday
    return Math.max(0, Math.min(1, (h - wake) / (sleep - wake)));
  }

  // Pace against the time of day, and the size of the next meal that keeps you on target.
  function pace(totals, s, now) {
    const frac = dayFraction(now, s);
    const expected = round10(s.kcalTarget * frac);
    const remaining = Math.max(0, s.kcalTarget - totals.kcal);
    const proteinLeft = Math.max(0, s.proteinMin - totals.protein);
    const sleep = s.sleepHour > s.wakeHour ? s.sleepHour : s.sleepHour + 24;
    let h = now.getHours() + now.getMinutes() / 60;
    if (h < s.dayStartHour) h += 24;
    const hoursLeft = Math.max(0, sleep - h);
    const mealsLeft = Math.max(1, Math.min(4, Math.round(hoursLeft / 4)));
    const behindBy = expected - totals.kcal;
    let status = 'on';
    if (frac === 0) status = 'early';
    else if (behindBy > s.kcalTarget * 0.12) status = 'behind';
    else if (totals.kcal > expected + s.kcalTarget * 0.15) status = 'ahead';
    return {
      frac, expected, remaining, proteinLeft, mealsLeft, hoursLeft, status,
      behindBy: Math.max(0, round10(behindBy)),
      nextMealKcal: round10(remaining / mealsLeft),
      nextMealProtein: roundG(proteinLeft / mealsLeft)
    };
  }

  // ---- duplicate detection ----
  const STOP = new Set(['with', 'and', 'the', 'a', 'of', 'on', 'in', 'plate', 'bowl', 'some']);
  function tokens(s) {
    return new Set(String(s || '').toLowerCase().replace(/[^a-z0-9\u0590-\u05ff ]+/g, ' ')
      .split(/\s+/).filter(w => w.length > 1 && !STOP.has(w)));
  }
  function nameSimilarity(a, b) {
    const A = tokens(a), B = tokens(b);
    if (!A.size || !B.size) return 0;
    let inter = 0; A.forEach(w => { if (B.has(w)) inter++; });
    return inter / (A.size + B.size - inter);
  }
  // Hamming distance between two 64-bit average hashes stored as 16-char hex.
  function hashDistance(a, b) {
    if (!a || !b || a.length !== b.length) return 64;
    let d = 0;
    for (let i = 0; i < a.length; i++) {
      let x = parseInt(a[i], 16) ^ parseInt(b[i], 16);
      while (x) { d += x & 1; x >>= 1; }
    }
    return d;
  }
  // Find an existing meal that is probably the same one (e.g. logged in chat and in the app).
  function findDuplicate(meals, cand, windowMin) {
    const win = (windowMin || 45) * 60000;
    let best = null, bestScore = 0;
    for (const m of meals) {
      if (m.id === cand.id) continue;
      if (Math.abs((m.ts || 0) - (cand.ts || 0)) > win) continue;
      const samePhoto = (cand.photoHashes || []).some(h => (m.photoHashes || []).some(k => hashDistance(h, k) <= 6));
      if (samePhoto) return { meal: m, sure: true };
      const sim = nameSimilarity(m.name, cand.name);
      const kc = m.kcal && cand.kcal ? Math.abs(m.kcal - cand.kcal) / Math.max(m.kcal, cand.kcal) : 1;
      const score = sim + (kc <= 0.15 ? 0.5 : 0);
      if (sim >= 0.5 || (sim >= 0.25 && kc <= 0.15)) {
        if (score > bestScore) { best = m; bestScore = score; }
      }
    }
    return best ? { meal: best, sure: false } : null;
  }

  // Photos taken within this window of the last photo meal are another angle of it.
  function isSameMealBurst(lastPhotoAt, now, windowMs) {
    return !!lastPhotoAt && now - lastPhotoAt >= 0 && now - lastPhotoAt <= (windowMs || 120000);
  }

  // ---- reference-item scale ----
  // Size implied for an object, given a reference of known length and both measured in pixels.
  // Perspective: a reference nearer the camera looks bigger, so the result is less trustworthy.
  function impliedSize(refMm, refPx, objPx, placement) {
    if (!(refMm > 0 && refPx > 0 && objPx > 0)) return null;
    const mm = refMm * objPx / refPx;
    const p = placement || 'beside';
    const quality = p === 'beside' ? 'good' : 'rough';
    // Rough rule: in front or behind can be off by about 20%; beside about 7%.
    const err = p === 'beside' ? 0.07 : 0.2;
    return { mm: Math.round(mm), lowMm: Math.round(mm * (1 - err)), highMm: Math.round(mm * (1 + err)), quality };
  }
  // A 1 mm measuring slip as a share of the reference's length: why long references win.
  function slipError(refMm, slipMm) { return (slipMm || 1) / refMm; }

  // ---- regulars ----
  function regularKey(name) { return Array.from(tokens(name)).sort().join(' '); }
  function regulars(meals, minCount) {
    const groups = new Map();
    for (const m of meals) {
      const k = m.regularKey || regularKey(m.name);
      if (!k) continue;
      const g0 = groups.get(k) || { key: k, count: 0, latest: null };
      g0.count++;
      if (!g0.latest || (m.ts || 0) > (g0.latest.ts || 0)) g0.latest = m;
      groups.set(k, g0);
    }
    return Array.from(groups.values()).filter(x => x.count >= (minCount || 2))
      .sort((a, b) => b.count - a.count || (b.latest.ts - a.latest.ts)).slice(0, 8);
  }

  // ---- week ----
  const goalOf = s => (s.profile && GOAL_RATE[s.profile.goal]) ? s.profile.goal : 'bulk';
  // The lowest daily intake that still counts as a good day on a cut: resting burn from the
  // profile when it is filled in (as on the Targets tab), else 80% of target; never under 1,200 / 1,500.
  function safeMin(s) {
    const p = s.profile || {};
    const r = recommend(p);
    const base = r ? r.bmr : s.kcalTarget * 0.8;
    return round10(Math.max(base, p.sex === 'female' ? 1200 : 1500));
  }
  // The calorie band that counts as a good day for the goal.
  // Bulk and maintain: within 10% either side. Cut: anywhere from the safe minimum up to 10% over.
  function calorieBand(s) {
    const t = s.kcalTarget;
    if (goalOf(s) === 'cut') return { lo: Math.min(safeMin(s), round10(t * 0.9)), hi: t * 1.1 };
    return { lo: t * 0.9, hi: t * 1.1 };
  }
  function dayStatus(t, s) {
    if (!t.count) return 'empty';
    const b = calorieBand(s);
    if (t.kcal > b.hi) return 'over';
    if (t.kcal >= b.lo && t.protein >= s.proteinMin) return 'hit';
    return 'under';
  }

  function weekSummary(meals, s, today) {
    const days = [], band = calorieBand(s);
    for (let i = 6; i >= 0; i--) {
      const d = addDays(today, -i);
      const t = dayTotals(meals, d);
      const status = dayStatus(t, s);
      days.push({ day: d, kcal: t.kcal, protein: t.protein, count: t.count, hit: status === 'hit', status });
    }
    const logged = days.filter(d => d.count > 0);
    const n = logged.length || 1;
    const avgKcal = round10(logged.reduce((s0, d) => s0 + d.kcal, 0) / n);
    const avgProtein = roundG(logged.reduce((s0, d) => s0 + d.protein, 0) / n);
    // Average of each nutrient over the logged days that have it.
    const avgNut = {};
    NUTRIENTS.forEach(k => {
      const known = logged.map(d => dayTotals(meals, d.day)[k]).filter(v => v != null);
      avgNut[k] = known.length ? roundN(k, known.reduce((a, b) => a + b, 0) / known.length) : null;
    });
    // How far a day sits outside the good band, with distance from target as a tie-break.
    const miss = d => Math.max(0, band.lo - d.kcal, d.kcal - band.hi) * 10 + Math.abs(d.kcal - s.kcalTarget) / 10 +
      (d.protein < s.proteinMin ? (s.proteinMin - d.protein) * 5 : 0);
    const byMiss = logged.slice().sort((a, b) => miss(a) - miss(b));
    return {
      days, avgKcal, avgProtein, avgNut, loggedDays: logged.length, goal: goalOf(s), band,
      hitDays: days.filter(d => d.hit).length,
      best: byMiss[0] || null, worst: byMiss.length > 1 ? byMiss[byMiss.length - 1] : null,
      onTrack: logged.length >= 3 && avgKcal >= band.lo && avgKcal <= band.hi && avgProtein >= s.proteinMin
    };
  }

  function nutText(x) {
    const parts = [['carbs', ' g carbs'], ['fat', ' g fat'], ['fiber', ' g fiber'], ['sugar', ' g sugar'], ['sodium', ' mg sodium']]
      .filter(([k]) => x[k] != null).map(([k, u]) => x[k] + u);
    return parts.length ? ', ' + parts.join(', ') : '';
  }
  function toMarkdown(meals, s, fromDay, toDay) {
    const days = Array.from(new Set(meals.map(m => m.day))).filter(d => d >= fromDay && d <= toDay).sort();
    const out = ['# Food log', '', 'Target: ' + s.kcalTarget + ' kcal, ' + s.proteinMin + '–' + s.proteinMax + ' g protein', ''];
    for (const d of days) {
      const t = dayTotals(meals, d);
      out.push('## ' + d + ' — ' + t.kcal + ' kcal, ' + t.protein + ' g protein' + nutText(t), '');
      meals.filter(m => m.day === d).sort((a, b) => a.time < b.time ? -1 : 1).forEach(m => {
        out.push('- ' + m.time + ' ' + m.name + ': ' + m.kcal + ' kcal, ' + m.protein + ' g protein' + nutText(m) +
          (m.details ? ' — ' + m.details.replace(/\s+/g, ' ') : ''));
      });
      out.push('');
    }
    return out.join('\n');
  }

  // ---- target recommendation ----
  // Activity multipliers on resting energy (standard Harris-Benedict style factors).
  const ACTIVITY = {
    sedentary: { f: 1.2, label: 'Desk job, little exercise' },
    light: { f: 1.375, label: 'Light: training 1–3 days a week' },
    moderate: { f: 1.55, label: 'Moderate: training 3–5 days a week' },
    high: { f: 1.725, label: 'High: hard training 6–7 days a week' },
    athlete: { f: 1.9, label: 'Very high: physical job plus training' }
  };
  // Calorie change from maintenance, as a share of maintenance.
  const GOAL_RATE = {
    cut: { gentle: -0.10, standard: -0.20, aggressive: -0.25 },
    maintain: { gentle: 0, standard: 0, aggressive: 0 },
    bulk: { gentle: 0.05, standard: 0.10, aggressive: 0.15 }
  };
  const LB = 0.45359237, IN = 2.54;

  // profile: {goal, rate, sex, age, weightKg, heightCm, bodyFat (optional %), activity}
  function recommend(p) {
    const w = Number(p.weightKg), h = Number(p.heightCm), age = Number(p.age);
    if (!(w >= 30 && w <= 300) || !(h >= 120 && h <= 230) || !(age >= 13 && age <= 100) || !ACTIVITY[p.activity] || !GOAL_RATE[p.goal]) return null;
    const bf = p.bodyFat === '' || p.bodyFat == null ? null : Number(p.bodyFat);
    const hasBf = bf != null && bf >= 3 && bf <= 60;
    const lbm = hasBf ? w * (1 - bf / 100) : null;
    // Resting energy: Katch-McArdle from lean mass when body fat is known, otherwise Mifflin-St Jeor.
    const bmr = hasBf ? 370 + 21.6 * lbm
      : 10 * w + 6.25 * h - 5 * age + (p.sex === 'female' ? -161 : 5);
    const tdee = bmr * ACTIVITY[p.activity].f;
    const rate = GOAL_RATE[p.goal][p.rate] != null ? GOAL_RATE[p.goal][p.rate] : GOAL_RATE[p.goal].standard;
    let kcal = tdee * (1 + rate);
    const floor = Math.max(bmr, p.sex === 'female' ? 1200 : 1500);
    let floored = false;
    if (kcal < floor) { kcal = floor; floored = true; }
    // Protein: from lean mass when known; otherwise body weight, capped at a BMI-25 weight for
    // higher-BMI bodies so the number is not inflated by fat mass.
    const bmi = w / ((h / 100) ** 2);
    const refW = hasBf ? lbm : (bmi > 30 ? 25 * (h / 100) ** 2 : w);
    const per = hasBf
      ? (p.goal === 'cut' ? [2.3, 3.1] : [2.0, 2.6])   // g per kg lean mass
      : (p.goal === 'cut' ? [1.8, 2.2] : [1.6, 2.0]);  // g per kg body (or reference) weight
    let pMin = roundG(refW * per[0] / 5) * 5, pMax = roundG(refW * per[1] / 5) * 5;
    if (pMax - pMin > 30) pMax = pMin + 30;           // keep the range usable as a daily goal
    const diff = kcal - tdee;
    return {
      kcal: round10(kcal), proteinMin: pMin, proteinMax: pMax,
      ...macroTargets(round10(kcal), (pMin + pMax) / 2, w),
      bmr: round10(bmr), tdee: round10(tdee), method: hasBf ? 'katch' : 'mifflin',
      lbm: lbm ? Math.round(lbm * 10) / 10 : null, bmi: Math.round(bmi * 10) / 10,
      proteinBasis: hasBf ? 'lean' : (bmi > 30 ? 'reference' : 'weight'), refWeight: Math.round(refW),
      // About 7,700 kcal per kg of body weight change.
      weeklyKg: Math.round(diff * 7 / 7700 * 100) / 100,
      floored, minor: age < 18
    };
  }

  // ---- backup & import ----
  // A backup is plain JSON: {app: "plate", version: 1, exportedAt, meals, refs, settings}.
  // Photos are left out: they live with the artifact they were taken in and would not load elsewhere.
  function backupOf(meals, refs, settings) {
    const strip = o => { const c = Object.assign({}, o); delete c.photos; delete c.photoHashes; delete c.photo; return c; };
    return { app: 'plate', version: 1, exportedAt: new Date().toISOString(), meals: meals.map(strip), refs: refs.map(strip), settings: Object.assign({}, settings) };
  }

  // Tiny CSV reader: commas or semicolons or tabs, double-quoted fields, "" inside quotes.
  function parseCsv(text) {
    const first = text.split(/\r?\n/)[0] || '';
    const sep = [',', ';', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0];
    const rows = []; let row = [], f = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"' && text[i + 1] === '"') { f += '"'; i++; } else if (c === '"') q = false; else f += c;
      } else if (c === '"') q = true;
      else if (c === sep) { row.push(f); f = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
      else f += c;
    }
    if (f !== '' || row.length) { row.push(f); rows.push(row); }
    return rows.filter(r => r.some(x => x.trim() !== ''));
  }

  // Column names other apps use, after lower-casing and dropping "(g)"-style units.
  const COLS = {
    day: ['date', 'day'], time: ['time'],
    name: ['meal', 'name', 'food', 'food name', 'description', 'item'],
    kcal: ['calories', 'kcal', 'energy', 'energy kcal', 'calories kcal'],
    protein: ['protein'], carbs: ['carbs', 'carbohydrates', 'total carbohydrate', 'carbohydrate'],
    fat: ['fat', 'total fat'], fiber: ['fiber', 'fibre', 'dietary fiber'], sugar: ['sugar', 'sugars', 'total sugars'],
    sodium: ['sodium'], details: ['extra details', 'notes', 'note', 'details']
  };
  const MEAL_TIME = { breakfast: '08:00', lunch: '13:00', dinner: '19:00', supper: '19:00', snack: '16:00', snacks: '16:00' };
  const pad2 = n => String(n).padStart(2, '0');
  function parseDay(v) {
    v = String(v || '').trim();
    let m = v.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
    if (m) return m[1] + '-' + pad2(m[2]) + '-' + pad2(m[3]);
    m = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);           // US month/day/year
    if (m) return (m[3].length === 2 ? '20' + m[3] : m[3]) + '-' + pad2(m[1]) + '-' + pad2(m[2]);
    return null;
  }
  function parseTime(v) {
    const m = String(v || '').trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap]\.?m\.?)?$/i);
    if (!m) return null;
    let h = Number(m[1]);
    if (m[3]) { const pm = /p/i.test(m[3]); if (h === 12) h = pm ? 12 : 0; else if (pm) h += 12; }
    return h < 24 && Number(m[2]) < 60 ? pad2(h) + ':' + m[2] : null;
  }
  const validDay = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(fromLocal(d, '12:00'));
  // "1,050", "25 g" and " 12.5 " read as numbers; blanks and words read as unknown (null).
  const num = v => {
    if (v == null) return null;
    const c = String(v).replace(/,/g, '').replace(/[^\d.\-]/g, '');
    if (!/\d/.test(c)) return null;
    const n = Number(c); return isFinite(n) ? n : null;
  };

  // Turn one imported record into a stored meal. Returns null when it lacks a valid day or calories.
  function importedMeal(r, i) {
    const day = validDay(r.day) ? r.day : parseDay(r.day);
    const kcal = num(r.kcal);
    if (!day || kcal == null || kcal < 0 || kcal > 20000) return null;
    const time = (typeof r.time === 'string' && /^\d{2}:\d{2}$/.test(r.time) ? r.time : parseTime(r.time)) || MEAL_TIME[String(r.name || '').trim().toLowerCase()] || '12:00';
    const e = normalizeEstimate(Object.assign({}, r, { name: r.name || 'Imported meal', kcal, protein: num(r.protein) || 0,
      carbs: num(r.carbs), fat: num(r.fat), fiber: num(r.fiber), sugar: num(r.sugar), sodium: num(r.sodium),
      items: Array.isArray(r.items) ? r.items : [], confidence: r.confidence != null ? r.confidence : 100 }));
    const meal = Object.assign(e, {
      id: typeof r.id === 'string' && /^[\w-]{1,64}$/.test(r.id) ? r.id : 'imp-' + day.replace(/-/g, '') + '-' + i + '-' + Math.random().toString(36).slice(2, 7),
      day, time, ts: fromLocal(day, time).getTime(), tz: typeof r.tz === 'string' ? r.tz.slice(0, 60) : '',
      source: 'import', photos: [], photoHashes: [], details: r.details ? String(r.details).slice(0, 1000) : '',
      createdAt: Number(r.createdAt) || Date.now(), importedAt: Date.now()
    });
    meal.regularKey = regularKey(meal.name);
    return meal;
  }

  const SETTING_KEYS = ['kcalTarget', 'proteinMin', 'proteinMax', 'carbTarget', 'fatTarget', 'fiberTarget', 'sodiumMax', 'dayStartHour', 'wakeHour', 'sleepHour'];

  // Read a Plate backup (JSON) or a CSV from any app. Returns
  // {kind, meals, refs, settings, skipped, total}; meals are ready to store, before duplicate checks.
  function parseImport(text) {
    text = String(text || '').replace(/^\uFEFF/, '').trim();
    if (!text) return { kind: 'empty', meals: [], refs: [], settings: null, skipped: 0, total: 0 };
    if (/^[\[{]/.test(text)) {
      let data;
      try { data = JSON.parse(text); } catch (e) { return { kind: 'bad', error: 'This looks like JSON but could not be read.', meals: [], refs: [], settings: null, skipped: 0, total: 0 }; }
      const list = Array.isArray(data) ? data : Array.isArray(data.meals) ? data.meals : [];
      const meals = list.slice(0, 20000).map((r, i) => r && typeof r === 'object' ? importedMeal(r, i) : null);
      let settings = null;
      if (data && data.settings && typeof data.settings === 'object') {
        settings = {};
        SETTING_KEYS.forEach(k => { const v = num(data.settings[k]); if (v != null && v >= 0) settings[k] = v; });
        const p = data.settings.profile;
        if (p && typeof p === 'object' && recommend(p)) settings.profile = JSON.parse(JSON.stringify(p));
        if (!Object.keys(settings).length) settings = null;
      }
      const refs = (data && Array.isArray(data.refs) ? data.refs : []).filter(r => r && r.name && num(r.lengthMm) > 0).slice(0, 50)
        .map(r => ({ id: 'imp-ref-' + Math.random().toString(36).slice(2, 9), name: String(r.name).slice(0, 40), lengthMm: num(r.lengthMm), widthMm: num(r.widthMm) || null, kind: 'custom', photo: null, createdAt: Date.now() }));
      return { kind: 'plate', meals: meals.filter(Boolean), refs, settings, skipped: meals.filter(m => !m).length, total: list.length };
    }
    // A PLATE LOG block from the universal instructions: keep what is between the markers and
    // read the targets from its "# goal=bulk kcal=2800 protein=135-145 …" line.
    let settings = null;
    // "PLATE MEAL: date,time,name,kcal,…" lines that an AI gives in the chat (build kit hand-off mode).
    const mealLines = /PLATE LOG/.test(text) ? [] : text.split(/\r?\n/).map(l => l.match(/^\s*[*_`>-]*\s*PLATE MEAL:\s*(.+?)[`*_]*\s*$/)).filter(Boolean).map(x => x[1]);
    if (mealLines.length) {
      text = 'Date,Time,Meal,Calories,Protein,Carbs,Fat,Fiber,Sugar,Sodium,Notes\n' + mealLines.join('\n');
    }
    const block = text.match(/PLATE LOG\s*\n([\s\S]*?)(?:\n\s*END PLATE LOG|$)/);
    if (block) {
      text = block[1];
      const tl = text.match(/^#(.*)$/m);
      if (tl) {
        const kv = {}; tl[1].replace(/(\w+)=([^\s]+)/g, (_, k, v) => { kv[k.toLowerCase()] = v; });
        settings = {};
        const set = (k, v) => { const n = num(v); if (n != null && n >= 0) settings[k] = n; };
        set('kcalTarget', kv.kcal); set('carbTarget', kv.carbs); set('fatTarget', kv.fat); set('fiberTarget', kv.fiber); set('sodiumMax', kv.sodium);
        if (kv.protein) { const [a, b] = kv.protein.split('-'); set('proteinMin', a); set('proteinMax', b || a); }
        if (!Object.keys(settings).length) settings = null;
      }
    }
    // Skip comment lines and anything above the header row (a title, notes, a "Food log" line).
    let rows = parseCsv(text.split(/\r?\n/).filter(l => !/^\s*#/.test(l)).join('\n'));
    const isHead = r => { const h = r.map(x => x.toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim()); return h.some(x => COLS.day.includes(x)) && h.some(x => COLS.kcal.includes(x)); };
    const hi = rows.slice(0, 10).findIndex(isHead);
    if (hi > 0) rows = rows.slice(hi);
    if (rows.length < 2) return { kind: 'bad', error: 'Need a header row and at least one row of data.', meals: [], refs: [], settings: null, skipped: 0, total: 0 };
    const head = rows[0].map(h => h.toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim());
    const col = {};
    Object.keys(COLS).forEach(k => { const i = head.findIndex(h => COLS[k].includes(h)); if (i >= 0) col[k] = i; });
    if (col.day == null || col.kcal == null) return { kind: 'bad', error: 'Could not find a Date column and a Calories column in the first row.', meals: [], refs: [], settings: null, skipped: 0, total: rows.length - 1 };
    const meals = rows.slice(1).map((r, i) => {
      const o = {}; Object.keys(col).forEach(k => { o[k] = r[col[k]]; });
      return importedMeal(o, i);
    });
    if (mealLines.length) meals.forEach(m => { if (m) m.source = 'chat'; });
    return { kind: 'csv', meals: meals.filter(Boolean), refs: [], settings, skipped: meals.filter(m => !m).length, total: rows.length - 1, columns: Object.keys(col) };
  }

  // Leave out meals already in the log: same id, or same day, time, name and calories.
  function newImports(incoming, existing) {
    const key = m => m.day + '|' + m.time + '|' + regularKey(m.name) + '|' + m.kcal;
    const ids = new Set(existing.map(m => m.id)), keys = new Set(existing.map(key)), out = [];
    incoming.forEach(m => { const k = key(m); if (ids.has(m.id) || keys.has(k)) return; ids.add(m.id); keys.add(k); out.push(m); });
    return out;
  }

  const api = {
    BUILTIN_REFS, DEFAULT_SETTINGS, ADDONS, localDate, localTime, mealDay, fromLocal, addDays,
    round10, roundG, normalizeEstimate, scaleMeal, addItem, dayTotals, dayFraction, pace,
    nameSimilarity, hashDistance, findDuplicate, isSameMealBurst, impliedSize, slipError,
    regularKey, regulars, weekSummary, toMarkdown, recommend, NUTRIENTS, nutrientsOf, sumNutrients, macroTargets, backupOf, parseCsv, parseImport, newImports, goalOf, safeMin, calorieBand, dayStatus, ACTIVITY, GOAL_RATE, LB, IN
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  g.CT = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
