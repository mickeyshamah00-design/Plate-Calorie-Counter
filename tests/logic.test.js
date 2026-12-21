// Run: node --test tests/   or open tests/run.html in a browser.
const NODE = typeof require !== 'undefined';
const test = NODE ? require('node:test') : globalThis.test;
const assert = NODE ? require('node:assert/strict') : globalThis.assert;
const CT = NODE ? require('../app/logic.js') : globalThis.CT;
const S = CT.DEFAULT_SETTINGS;
// Read a file from the repository root (tests/ is one level down).
const require_text = NODE
  ? p => require('node:fs').readFileSync(require('node:path').join(__dirname, '..', p), 'utf8')
  : p => { const x = new XMLHttpRequest(); x.open('GET', '../' + p, false); x.send(); if (x.status !== 200) throw new Error('could not read ' + p); return x.responseText; };

test('timezone day boundary: 01:30 counts toward the previous day, 04:30 toward today', () => {
  assert.equal(CT.mealDay(new Date(2026, 11, 21, 1, 30), 4), '2026-12-20');
  assert.equal(CT.mealDay(new Date(2026, 11, 21, 4, 30), 4), '2026-12-21');
  assert.equal(CT.mealDay(new Date(2026, 11, 21, 23, 59), 4), '2026-12-21');
  // Month and year rollover
  assert.equal(CT.mealDay(new Date(2027, 0, 1, 0, 15), 4), '2026-12-31');
});

test('local date never shifts to UTC', () => {
  const d = new Date(2026, 11, 21, 23, 30);
  assert.equal(CT.localDate(d), '2026-12-21');
  assert.equal(CT.localTime(d), '23:30');
  assert.equal(CT.localDate(CT.fromLocal('2026-12-21', '00:05')), '2026-12-21');
  assert.equal(CT.addDays('2026-12-31', 1), '2027-01-01');
});

test('estimates round calories to 10 and protein to whole grams; range only when unsure', () => {
  const e = CT.normalizeEstimate({ name: 'Chicken rice', kcal: 734, protein: 41.6, kcalLow: 612, kcalHigh: 861, confidence: 55,
    items: [{ name: 'Chicken', kcal: 333, protein: 38.2 }, { name: 'Rice', kcal: 401, protein: 3.4 }] });
  assert.equal(e.kcal, 730); assert.equal(e.protein, 42);
  assert.deepEqual([e.kcalLow, e.kcalHigh], [610, 860]);
  assert.equal(e.items[0].kcal, 330);
  const sure = CT.normalizeEstimate({ kcal: 500, protein: 30, kcalLow: 450, kcalHigh: 550, confidence: 90 });
  assert.equal(sure.kcalLow, null);
});

test('quick corrections: half, double and extra rice recount instantly', () => {
  const m = { name: 'Bowl', kcal: 800, protein: 40, items: [{ name: 'a', kcal: 500, protein: 30 }, { name: 'b', kcal: 300, protein: 10 }] };
  assert.equal(CT.scaleMeal(m, 0.5).kcal, 400);
  assert.equal(CT.scaleMeal(m, 0.5).protein, 20);
  assert.equal(CT.scaleMeal(m, 2).items[1].kcal, 600);
  const r = CT.addItem(m, CT.ADDONS.rice);
  assert.equal(r.kcal, 1000); assert.equal(r.items.length, 3);
});

test('pace: behind at 15:00 with 700 kcal, next meal sized to close the gap', () => {
  const p = CT.pace({ kcal: 700, protein: 40 }, S, new Date(2026, 11, 21, 15, 0));
  assert.equal(p.status, 'behind');
  assert.equal(p.remaining, 2100);
  assert.ok(p.nextMealKcal >= 700 && p.nextMealKcal <= 1100);
  const early = CT.pace({ kcal: 0, protein: 0 }, S, new Date(2026, 11, 21, 7, 0));
  assert.equal(early.status, 'early');
});

test('duplicate prevention: same meal from chat and app is found; a different meal is not', () => {
  const t = new Date(2026, 11, 21, 13, 0).getTime();
  const meals = [{ id: 'c1', name: 'Chicken shawarma with rice', kcal: 950, ts: t, source: 'chat' },
    { id: 'c2', name: 'Greek yogurt', kcal: 200, ts: t - 4 * 3600e3 }];
  const dup = CT.findDuplicate(meals, { id: 'n', name: 'Shawarma chicken plate rice', kcal: 900, ts: t + 10 * 60e3 });
  assert.equal(dup.meal.id, 'c1');
  assert.equal(CT.findDuplicate(meals, { id: 'n', name: 'Protein shake', kcal: 300, ts: t + 5 * 60e3 }), null);
  // An hour and a half later is a new meal even with the same name
  assert.equal(CT.findDuplicate(meals, { id: 'n', name: 'Chicken shawarma with rice', kcal: 950, ts: t + 90 * 60e3 }), null);
  // A near-identical photo hash is a sure match
  const ph = [{ id: 'p', name: 'x', ts: t, photoHashes: ['ffff0000ffff0000'] }];
  assert.equal(CT.findDuplicate(ph, { id: 'q', name: 'y', ts: t + 60e3, photoHashes: ['ffff0000ffff0001'] }).sure, true);
});

test('multiple photos back to back are one meal', () => {
  const now = Date.now();
  assert.equal(CT.isSameMealBurst(now - 60e3, now), true);
  assert.equal(CT.isSameMealBurst(now - 5 * 60e3, now), false);
  assert.equal(CT.isSameMealBurst(null, now), false);
});

test('reference scaling: a card 214 px wide beside a 650 px plate implies a 26 cm plate', () => {
  const r = CT.impliedSize(85.6, 214, 650, 'beside');
  assert.equal(r.mm, 260); assert.equal(r.quality, 'good');
  const rough = CT.impliedSize(85.6, 214, 650, 'front');
  assert.equal(rough.quality, 'rough');
  assert.ok(rough.highMm - rough.lowMm > r.highMm - r.lowMm);
  // A 1 mm slip matters far more on a coin than on a card
  assert.ok(CT.slipError(17.91) > 4 * CT.slipError(85.6));
  assert.equal(CT.BUILTIN_REFS.find(x => x.id === 'usd25c').lengthMm, 24.26);
  assert.equal(CT.BUILTIN_REFS.some(x => /shekel|agorot/i.test(x.name)), false);
});

test('recommendation: Mifflin-St Jeor without body fat, Katch-McArdle with it', () => {
  const base = { goal: 'bulk', rate: 'standard', sex: 'male', age: 25, weightKg: 75, heightCm: 180, activity: 'moderate' };
  const r = CT.recommend(base);
  // BMR 10*75 + 6.25*180 - 125 + 5 = 1755; TDEE ×1.55 = 2720; +10% = 2992
  assert.equal(r.bmr, 1760); assert.equal(r.tdee, 2720); assert.equal(r.kcal, 2990);
  assert.equal(r.method, 'mifflin');
  assert.deepEqual([r.proteinMin, r.proteinMax], [120, 150]);
  assert.ok(r.weeklyKg > 0.2 && r.weeklyKg < 0.3);
  const k = CT.recommend(Object.assign({}, base, { bodyFat: 15 }));
  // LBM 63.75 kg; BMR 370 + 21.6*63.75 = 1747
  assert.equal(k.method, 'katch'); assert.ok(Math.abs(k.lbm - 63.75) < 0.1); assert.equal(k.proteinBasis, 'lean');
  assert.deepEqual([k.proteinMin, k.proteinMax], [130, 160]);
});

test('recommendation: cut lowers calories, raises protein and respects a floor', () => {
  const cut = CT.recommend({ goal: 'cut', rate: 'standard', sex: 'female', age: 30, weightKg: 62, heightCm: 165, activity: 'light' });
  assert.ok(cut.kcal < cut.tdee); assert.ok(cut.weeklyKg < 0);
  const hard = CT.recommend({ goal: 'cut', rate: 'aggressive', sex: 'female', age: 60, weightKg: 45, heightCm: 150, activity: 'sedentary' });
  assert.equal(hard.floored, true); assert.ok(hard.kcal >= 1200);
  // High BMI with no body fat: protein from a BMI-25 reference weight, not total weight
  const big = CT.recommend({ goal: 'cut', rate: 'standard', sex: 'male', age: 40, weightKg: 130, heightCm: 175, activity: 'sedentary' });
  assert.equal(big.proteinBasis, 'reference'); assert.ok(big.proteinMax < 130 * 1.8);
  assert.equal(CT.recommend({ goal: 'bulk', sex: 'male', age: 25, weightKg: 75, activity: 'moderate' }), null);
  assert.equal(CT.recommend(Object.assign({}, { goal: 'bulk', rate: 'standard', sex: 'male', weightKg: 60, heightCm: 170, activity: 'light' }, { age: 16 })).minor, true);
});

test('week days are marked hit, over, under or empty', () => {
  const day = '2026-12-21', m = (d, kcal, protein) => ({ day: CT.addDays(day, d), kcal, protein, name: 'x', ts: 0 });
  const w = CT.weekSummary([m(0, 2800, 140), m(-1, 3300, 160), m(-2, 1900, 95), m(-3, 2800, 100)], S, day);
  const st = Object.fromEntries(w.days.map(d => [d.day, d.status]));
  assert.equal(st[day], 'hit');
  assert.equal(st[CT.addDays(day, -1)], 'over');
  assert.equal(st[CT.addDays(day, -2)], 'under');
  assert.equal(st[CT.addDays(day, -3)], 'under'); // calories fine, protein short
  assert.equal(st[CT.addDays(day, -4)], 'empty');
});

test('week colours follow the goal: a cut forgives a bigger deficit, never a surplus', () => {
  const day = '2026-12-21', m = (d, kcal, protein) => ({ day: CT.addDays(day, d), kcal, protein, name: 'x', ts: 0 });
  const profile = { goal: 'cut', rate: 'standard', sex: 'male', age: 28, weightKg: 77, heightCm: 178, activity: 'moderate' };
  const cut = Object.assign({}, S, { kcalTarget: 2170, proteinMin: 150, proteinMax: 180, profile });
  const floor = CT.safeMin(cut);
  assert.ok(floor >= 1500 && floor < 2170 * 0.9);
  const meals = [m(0, 1900, 160), m(-1, 2500, 160), m(-2, 1950, 120), m(-3, floor - 100, 160)];
  const st = Object.fromEntries(CT.weekSummary(meals, cut, day).days.map(d => [d.day, d.status]));
  assert.equal(st[day], 'hit');                    // 270 under target with protein covered: fine on a cut
  assert.equal(st[CT.addDays(day, -1)], 'over');   // more than 10% over
  assert.equal(st[CT.addDays(day, -2)], 'under');  // protein short
  assert.equal(st[CT.addDays(day, -3)], 'under');  // below the safe minimum
  // The same 1,900 kcal day is a miss on a bulk
  const bulk = Object.assign({}, cut, { kcalTarget: 2800, proteinMin: 135, profile: Object.assign({}, profile, { goal: 'bulk' }) });
  assert.equal(CT.dayStatus({ kcal: 1900, protein: 160, count: 1 }, bulk), 'under');
  // No profile means bulk rules
  assert.equal(CT.goalOf(S), 'bulk');
});

test('carbs, fat, fiber, sugar and sodium: rounding, scaling, totals and unknowns', () => {
  const e = CT.normalizeEstimate({ name: 'Bowl', items: [
    { name: 'Rice', kcal: 305, protein: 6, carbs: 67.4, fat: 0.6, fiber: 1, sugar: 0, sodium: 2 },
    { name: 'Chicken', kcal: 248, protein: 46, carbs: 0, fat: 5.4, fiber: 0, sugar: 0, sodium: 114 }] });
  assert.equal(e.carbs, 67); assert.equal(e.fat, 6); assert.equal(e.sodium, 110);   // items rounded first (0 + 110 mg)
  assert.equal(CT.normalizeEstimate({ name: 'x', kcal: 100, carbs: 20, items: [{ name: 'a', kcal: 100, carbs: 5 }] }).carbs, 20); // stated total wins
  const half = CT.scaleMeal(e, 0.5);
  assert.equal(half.carbs, 34); assert.equal(half.items[0].carbs, 34);
  const oiled = CT.addItem(e, CT.ADDONS.oil);
  assert.equal(oiled.fat, 20);
  // A meal typed with calories only keeps its nutrients unknown, and day totals skip it.
  const typed = CT.normalizeEstimate({ name: 'Bar', kcal: 200, protein: 20 });
  assert.equal(typed.carbs, null);
  const day = '2026-12-21';
  const t = CT.dayTotals([Object.assign({ day }, e), Object.assign({ day }, typed)], day);
  assert.equal(t.carbs, 67); assert.equal(t.kcal, 760);   // 310 + 250 + 200
  assert.equal(CT.dayTotals([Object.assign({ day }, typed)], day).fat, null);
});

test('carb, fat and fiber targets fit the calorie and protein target', () => {
  const m = CT.macroTargets(2800, 140, 75);
  assert.equal(m.fatTarget, 80);                       // 25% of 2,800 / 9 = 77.8
  assert.equal(m.carbTarget, 380);                     // (2800 − 560 − 720) / 4
  assert.equal(m.fiberTarget, 40); assert.equal(m.sodiumMax, 2300);
  assert.equal(CT.macroTargets(2000, 150, 120).fatTarget, 70); // 0.6 g/kg × 120 kg beats 25%
  const r = CT.recommend({ goal: 'bulk', rate: 'standard', sex: 'male', age: 25, weightKg: 75, heightCm: 180, activity: 'moderate' });
  assert.ok(Math.abs(r.kcal - (r.proteinMin + r.proteinMax) / 2 * 4 - r.carbTarget * 4 - r.fatTarget * 9) <= 40);
});

test('import: CSV from another app, with US dates, AM/PM, quoted commas and junk rows', () => {
  const csv = 'Date,Meal,Time,Calories,Fat (g),Saturated Fat,Carbohydrates (g),Protein (g),Sodium (mg),Note\n' +
    '12/19/2026,Breakfast,,"1,050",20,5,150,45,900,"eggs, toast"\n' +
    '2026-12-20,Chicken bowl,7:30 PM,640,18,3,60,48,,\n' +
    'not a date,Lunch,,500,1,1,1,1,1,\n' +
    '2026-12-20,Mystery,,lots,,,,,,\n';
  const r = CT.parseImport(csv);
  assert.equal(r.kind, 'csv'); assert.equal(r.total, 4); assert.equal(r.meals.length, 2); assert.equal(r.skipped, 2);
  const [b, c] = r.meals;
  assert.equal(b.day, '2026-12-19'); assert.equal(b.time, '08:00');          // "Breakfast" with no time
  assert.equal(b.kcal, 1050); assert.equal(b.fat, 20); assert.equal(b.carbs, 150); assert.equal(b.details, 'eggs, toast');
  assert.equal(c.time, '19:30'); assert.equal(c.sodium, null); assert.equal(c.source, 'import');
  assert.equal(CT.parseImport('Food,Protein\nEgg,6').kind, 'bad');        // no date or calories column
  assert.equal(CT.parseImport('Date;Food;Kcal\n2026-12-01;Soup;180').meals[0].kcal, 180); // semicolons
});

test('import: a Plate backup round-trips, skips duplicates and drops photos', () => {
  const day = '2026-12-21';
  const m = Object.assign(CT.normalizeEstimate({ name: 'Oats', kcal: 420, protein: 30, carbs: 60 }),
    { id: 'abc123', day, time: '08:00', ts: CT.fromLocal(day, '08:00').getTime(), photos: ['blob1'], photoHashes: ['ff'], details: 'with whey' });
  const settings = Object.assign({}, CT.DEFAULT_SETTINGS, { kcalTarget: 2500 });
  const json = JSON.stringify(CT.backupOf([m], [{ id: 'r1', name: 'Gym card', lengthMm: 85.6, widthMm: 54, photo: 'blob2' }], settings));
  assert.ok(!json.includes('blob1') && !json.includes('blob2'));
  const r = CT.parseImport(json);
  assert.equal(r.kind, 'plate'); assert.equal(r.meals.length, 1); assert.equal(r.refs.length, 1);
  assert.equal(r.meals[0].id, 'abc123'); assert.equal(r.meals[0].carbs, 60); assert.equal(r.meals[0].details, 'with whey');
  assert.equal(r.meals[0].photos.length, 0); assert.equal(r.settings.kcalTarget, 2500);
  assert.equal(CT.newImports(r.meals, [m]).length, 0);                       // same id: skipped
  const copy = Object.assign({}, r.meals[0], { id: 'other' });
  assert.equal(CT.newImports([copy], [m]).length, 0);                          // same day, time, name, calories: skipped
  assert.equal(CT.newImports([copy, copy], []).length, 1);                     // repeated within the file: once
  assert.equal(CT.parseImport('{"meals": [{"day": "<b>", "kcal": 5}]}').meals.length, 0);
  assert.equal(CT.parseImport('{oops').kind, 'bad');
});

test('import: a PLATE LOG block from the universal instructions, with its targets line', () => {
  const md = require_text('universal/plate-instructions.md');
  const block = md.match(/```\n(PLATE LOG[\s\S]*?END PLATE LOG)\n```/)[1];
  const r = CT.parseImport('Here is your log:\n\n' + block + '\n\nKeep it somewhere safe.');
  assert.equal(r.kind, 'csv'); assert.equal(r.meals.length, 3); assert.equal(r.skipped, 0);
  assert.equal(r.meals[1].name, 'Chicken shawarma plate'); assert.equal(r.meals[1].details, 'extra tahini, half the fries');
  assert.equal(r.meals[1].sodium, 2100); assert.equal(r.meals[0].time, '08:10');
  assert.equal(r.settings.kcalTarget, 2800); assert.equal(r.settings.proteinMin, 135); assert.equal(r.settings.proteinMax, 145); assert.equal(r.settings.sodiumMax, 2300);
});

test('import: PLATE MEAL lines pasted from a chat reply', () => {
  const reply = 'Logged: Chicken burrito bowl, 640 kcal · 48 g protein\n\nPLATE MEAL: 2026-12-21,13:05,Chicken burrito bowl,640,48,60,18,4,3,800,"no sour cream"\n**PLATE MEAL: 2026-12-21,16:30,Apple,,0,25,0,4,19,0,**';
  const r = CT.parseImport(reply);
  assert.equal(r.kind, 'csv'); assert.equal(r.total, 2);
  assert.equal(r.meals.length, 1); assert.equal(r.skipped, 1);   // the apple has no calories
  const m = r.meals[0];
  assert.equal(m.name, 'Chicken burrito bowl'); assert.equal(m.kcal, 640); assert.equal(m.protein, 48);
  assert.equal(m.sodium, 800); assert.equal(m.details, 'no sour cream'); assert.equal(m.source, 'chat'); assert.equal(m.time, '13:05');
});

test('grams-first: items take their numbers from the food table or the label, never the AI guess', () => {
  const e = CT.normalizeEstimate({
    name: 'Chicken tenders', kcal: 999, protein: 99,       // the AI's own totals are ignored
    items: [
      { name: 'Chicken tenders', food: 'chicken_fried', grams: 75, kcal: 150, protein: 10 },
      { name: 'Honey mustard', food: '', grams: 30, per100: { kcal: 400, protein: 1, carbs: 20, fat: 35, fiber: 0, sugar: 18, sodium: 600 } },
      { name: 'Mystery side', kcal: 100, protein: 2 }     // no grams: kept as given
    ],
    checks: { reference: 'beside', sideView: false, hiddenFat: true }
  }, { photos: 1, details: false });
  const [t, h, x] = e.items;
  assert.equal(t.kcal, 210); assert.equal(t.protein, 14); assert.equal(t.grams, 75); assert.equal(t.food, 'chicken_fried');
  assert.equal(t.carbs, 11); assert.equal(t.fat, 12); assert.equal(t.sodium, 530);   // 280/19/15/16/700 per 100 g × 0.75
  assert.equal(t.portion, '75 g');
  assert.equal(h.kcal, 120); assert.equal(h.fat, 11); assert.equal(h.food, undefined);
  assert.equal(x.kcal, 100);
  assert.equal(e.kcal, 430); assert.equal(e.protein, 16);   // sum of items
  assert.equal(e.gramsFirst, true);
  // 55 photo + 12 card beside − 8 hidden fat − 5 one food not in the table = 54
  assert.equal(e.confidence, 54);
  assert.ok(e.confWhy.some(r => /beside the plate \+12/.test(r)));
  assert.ok(e.confRaise.some(r => /side photo/.test(r)));
  assert.ok(e.kcalLow < 430 && e.kcalHigh > 430);
  // Half halves the grams too.
  const half = CT.scaleMeal(e, 0.5);
  assert.equal(half.items[0].grams, 38); assert.equal(half.items[0].portion, '38 g');
});

test('confidence from checks: labels, side views, stated amounts and the limits', () => {
  assert.equal(CT.confidenceFrom({ reference: 'beside', sideView: true }, { photos: 2 }, 0).score, 77);
  assert.equal(CT.confidenceFrom({ label: true }, { photos: 1 }, 0).score, 90);
  assert.equal(CT.confidenceFrom({ portionStated: true }, { photos: 0 }, 0).score, 60);
  assert.equal(CT.confidenceFrom({ mixedDish: true, hiddenFat: true }, { photos: 0 }, 2).score, 25);   // floor
  assert.equal(CT.confidenceFrom({ reference: 'beside', sideView: true, portionStated: true }, { photos: 3 }, 0).score, 92);
  assert.deepEqual(CT.rangeFor(500, 80), [null, null]);
  assert.deepEqual(CT.rangeFor(500, 55), [340, 690]);
  // An old-style reply with no checks keeps its own confidence.
  assert.equal(CT.normalizeEstimate({ kcal: 500, protein: 30, confidence: 70 }).confidence, 70);
});

test('food table: every row is sane (calories roughly match the macros)', () => {
  Object.values(CT.FOODS).forEach(f => {
    const est = 4 * f.protein + 4 * f.carbs + 9 * f.fat;
    if (['beer', 'wine'].includes(f.key)) return;   // alcohol calories aren't in the macros
    assert.ok(Math.abs(est - f.kcal) <= Math.max(25, f.kcal * 0.2), f.key + ': ' + f.kcal + ' kcal vs ' + Math.round(est));
  });
});

test('regulars and week summary', () => {
  const day = '2026-12-21';
  const meals = [];
  for (let i = 0; i < 7; i++) {
    const d = CT.addDays(day, -i);
    meals.push({ id: 'o' + i, name: 'Oats with whey', kcal: 600, protein: 45, day: d, ts: i });
    meals.push({ id: 'd' + i, name: 'Dinner ' + i, kcal: 2200, protein: 100, day: d, ts: i });
  }
  const regs = CT.regulars(meals);
  assert.equal(regs[0].key, CT.regularKey('Oats with whey'));
  assert.equal(regs[0].count, 7);
  const w = CT.weekSummary(meals, S, day);
  assert.equal(w.avgKcal, 2800); assert.equal(w.hitDays, 7); assert.equal(w.onTrack, true);
  assert.match(CT.toMarkdown(meals, S, day, day), /## 2026-12-21 — 2800 kcal, 145 g protein/);
});
