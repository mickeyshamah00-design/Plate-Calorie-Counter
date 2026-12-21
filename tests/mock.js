// Test stand-ins for the artifact runtime: an in-memory db, and a fake Claude that returns
// predictable estimates and records every prompt it was sent.
(function () {
  // Optional test clock: ?t=15:30 makes the page believe it is that time today.
  const tq = new URLSearchParams(location.search).get('t');
  if (tq) {
    const [hh, mm] = tq.split(':').map(Number);
    const RealDate = Date, real = new RealDate();
    const target = new RealDate(real.getFullYear(), real.getMonth(), real.getDate(), hh, mm || 0);
    const off = target.getTime() - real.getTime();
    window.Date = class extends RealDate {
      constructor(...a) { if (a.length) super(...a); else super(RealDate.now() + off); }
      static now() { return RealDate.now() + off; }
    };
  }
  // Network switch for offline tests: __mock.setOnline(false) makes navigator.onLine false and
  // makes Claude and the db fail the way a dropped connection does.
  let online = true;
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => online });
  const netFail = () => { if (!online) throw new TypeError('Failed to fetch'); };
  const docs = new Map(); // path -> data
  const listeners = [];
  const snapDoc = (id, data) => ({ id, exists: data !== undefined, data: () => data, metadata: { fromCache: false, hasPendingWrites: false } });
  function notify() {
    listeners.forEach(l => {
      if (l.kind === 'doc') l.next(snapDoc(l.path.split('/').pop(), docs.get(l.path)));
      else {
        let list = Array.from(docs.entries()).filter(([p]) => p.startsWith(l.path + '/') && p.split('/').length === l.path.split('/').length + 1)
          .map(([p, d]) => snapDoc(p.split('/').pop(), d));
        if (l.order) list.sort((a, b) => (b.data()[l.order] || 0) - (a.data()[l.order] || 0));
        l.next({ docs: list, size: list.length, empty: !list.length, metadata: { fromCache: false }, docChanges: () => [] });
      }
    });
  }
  const docRef = path => ({
    id: path.split('/').pop(), path,
    async get() { return snapDoc(this.id, docs.get(path)); },
    async set(d) { netFail(); docs.set(path, JSON.parse(JSON.stringify(d))); setTimeout(notify, 0); },
    async update(d) { docs.set(path, Object.assign({}, docs.get(path), d)); setTimeout(notify, 0); },
    async delete() { netFail(); docs.delete(path); setTimeout(notify, 0); },
    onSnapshot(next) { const l = { kind: 'doc', path, next }; listeners.push(l); setTimeout(notify, 0); return () => listeners.splice(listeners.indexOf(l), 1); }
  });
  const query = (path, order) => ({
    orderBy(f) { return query(path, f); }, limit() { return query(path, order); }, where() { return query(path, order); },
    doc(id) { return docRef(path + '/' + (id || Math.random().toString(36).slice(2))); },
    onSnapshot(next) { const l = { kind: 'col', path, order, next }; listeners.push(l); setTimeout(notify, 0); return () => {}; }
  });
  const db = { collection: p => query(p), doc: p => docRef(p) };

  const prompts = [];
  async function sample(p) { return { text: '' }; }
  sample.limits = async () => ({ images: true, webSearch: true });
  sample.json = async (prompt, opts) => {
    await new Promise(r => setTimeout(r, 150));
    netFail();
    prompts.push({ prompt, images: (opts && opts.images || []).length, webSearch: !!(opts && opts.webSearch) });
    if (/nutrition database/.test(prompt)) {
      if (/big mac/i.test(prompt) && !(opts && opts.webSearch)) return { results: [], sources: [] };
      if (/big mac/i.test(prompt)) return { results: [{ name: 'Big Mac', brand: "McDonald's", serving: '1 sandwich (219 g)', kcal: 590, protein: 25, carbs: 46, fat: 34, fiber: 3, sugar: 9, sodium: 1050, note: '' }],
        sources: [{ title: "McDonald's nutrition", url: 'https://www.mcdonalds.com/us/en-us/product/big-mac.html' }, { title: 'bad', url: 'javascript:alert(1)' }] };
      return { results: [
        { name: 'Banana', brand: '', serving: '1 medium (118 g)', kcal: 105, protein: 1.3, carbs: 27, fat: 0.4, fiber: 3.1, sugar: 14.4, sodium: 1, note: '' },
        { name: 'Banana', brand: '', serving: '100 g', kcal: 89, protein: 1.1, carbs: 22.8, fat: 0.3, fiber: 2.6, sugar: 12.2, sodium: 1, note: '' },
        { name: '<img src=x onerror=alert(1)>Banana chips', brand: '', serving: '1 oz (28 g)', kcal: 147, protein: 0.6, carbs: 16.6, fat: 9.5, fiber: 2.2, sugar: 10, sodium: 2, note: 'Fried; values vary by brand' }
      ], sources: [] };
    }
    if (/Read the barcode/.test(prompt)) return window.__barRead || { code: '0 12345 67890 5', name: 'Greek yogurt vanilla' };
    if (/barcode \(EAN\/UPC\) (\d+)/.test(prompt)) {
      if (/00000000/.test(prompt)) return { found: false, product: null, sources: [] };
      return { found: true, product: { name: 'Vanilla Greek Yogurt', brand: 'Hillside', serving: '1 cup (150 g)', kcal: 140, protein: 14, carbs: 16, fat: 2.5, fiber: 0, sugar: 11, sodium: 65, note: '' },
        sources: [{ title: 'Open Food Facts', url: 'https://world.openfoodfacts.org/product/0123456789005' }] };
    }
    if (/reference object/.test(prompt)) return { sensitive: /card/i.test(window.__refHint || '') , what: 'a 16-digit card number', item: 'Gym card' };
    const details = (prompt.match(/Extra details about the food: (.*)/) || [])[1] || '';
    const desc = (prompt.match(/Description of the meal: (.*)/) || [])[1] || '';
    const n = (prompt.match(/Meal photos attached: (\d+)/) || [])[1] | 0;
    // Photo estimates answer the grams-first way: a table key and a weight, plus checks.
    let items = [{ name: 'Grilled chicken', food: 'chicken_breast', grams: 150, portion: '1 breast', kcal: 250, protein: 46 },
      { name: 'Salad greens', food: 'lettuce', grams: 80, portion: '2 cups', kcal: 10, protein: 1 },
      { name: 'House dressing', food: '', grams: 30, portion: '2 tbsp', per100: { kcal: 380, protein: 1, carbs: 10, fat: 38, fiber: 0, sugar: 8, sodium: 800 }, kcal: 110, protein: 0 }];
    if (desc) items = [{ name: desc.slice(0, 30), portion: 'as described', kcal: 420, protein: 22, carbs: 40, fat: 18, fiber: 4, sugar: 6, sodium: 640 }];
    if (/rice/i.test(details)) items.push({ name: 'White rice', food: 'rice_white', grams: 240, portion: '1.5 cups', kcal: 310, protein: 6 });
    if (/half/i.test(details)) items = items.map(i => Object.assign({}, i, i.grams ? { grams: i.grams / 2 } : {}, { kcal: i.kcal / 2, protein: i.protein / 2 }, i.carbs != null ? { carbs: i.carbs / 2, fat: i.fat / 2, fiber: i.fiber / 2, sugar: i.sugar / 2, sodium: i.sodium / 2 } : {}));
    const kcal = items.reduce((s, i) => s + i.kcal, 0), protein = items.reduce((s, i) => s + i.protein, 0);
    return {
      name: desc ? desc.slice(0, 30) : 'Chicken with salad' + (/rice/i.test(details) ? ' and rice' : ''),
      items, kcal, protein, kcalLow: kcal * 0.8, kcalHigh: kcal * 1.25,
      confidence: n >= 2 ? 80 : 55, uncertainty: n >= 2 ? 'Dressing amount' : 'Depth of the bowl is hard to see',
      assumptions: 'Dinner plate about 26 cm', scale: /card/i.test(details) ? { ref: 'Bank, ID or transit card', implied: 'plate about 26 cm across', quality: 'good' } : null,
      checks: desc ? { reference: 'none', sideView: false, label: false, mixedDish: false, hiddenFat: false, portionStated: false }
        : { reference: /card/i.test(details) ? 'beside' : 'none', sideView: n >= 2, label: false, mixedDish: false, hiddenFat: true, portionStated: false },
      question: '', drinkSeen: false, privacy: [], sideShot: n === 1, anglesTip: n < 2 ? 'A 45-degree side shot would show depth.' : '',
      changeNote: /Previous estimate/.test(prompt) ? (n >= 2 ? 'The side view showed a deeper bowl.' : 'Added what you described.') : ''
    };
  };

  // Optional sample day: ?s=behind etc. Meals as [time, name, kcal, protein].
  const SCEN = {
    start: [],
    behind: [['07:50', 'Greek yogurt with granola', 380, 24], ['10:30', 'Iced latte', 190, 9]],
    onpace: [['08:00', 'Oats with whey and berries', 620, 42], ['10:30', 'Banana', 110, 1], ['13:00', 'Chicken rice bowl', 760, 52], ['15:30', 'Apple with peanut butter', 270, 7]],
    protein: [['08:00', 'Oats with whey and berries', 620, 42], ['12:30', 'Chicken rice bowl', 760, 46], ['15:30', 'Protein shake', 260, 30], ['18:30', 'Tuna sandwich', 430, 26]],
    both: [['08:00', 'Oats with whey and berries', 620, 38], ['12:30', 'Chicken rice bowl', 760, 44], ['15:30', 'Protein shake', 260, 24], ['19:00', 'Salmon with potatoes', 780, 33], ['21:00', 'Ice cream', 380, 6]],
    over: [['08:00', 'Oats with whey and berries', 620, 38], ['12:30', 'Chicken rice bowl', 760, 44], ['15:30', 'Protein shake', 260, 24], ['19:00', 'Salmon with potatoes', 780, 33], ['21:00', 'Ice cream', 380, 6], ['22:15', 'Two slices of pizza', 560, 24]]
  };
  // Sample weeks: [kcal, protein] per day, oldest first, today last. Each day is split into three meals.
  const WEEKS = {
    weekmixed: [[2950, 150], [2200, 110], [2750, 140], [1900, 95], [3300, 160], [2650, 138], [2400, 120]],
    weekcut: [[1950, 160], [2100, 155], [2500, 150], [1700, 165], [2050, 130], [2200, 170], [1850, 158]],
    weekgood: [[2850, 142], [2780, 138], [2900, 150], [2700, 136], [2820, 141], [3000, 145], [2760, 140]]
  };
  const MEALS3 = [['08:00', ['Oats with whey', 'Eggs on toast', 'Greek yogurt bowl']], ['13:00', ['Chicken rice bowl', 'Beef burrito', 'Turkey sandwich and fruit']], ['19:30', ['Salmon with potatoes', 'Pasta bolognese', 'Steak and rice']]];
  const wq = new URLSearchParams(location.search).get('s');
  if (wq && WEEKS[wq]) {
    const n = new Date(), pad = x => String(x).padStart(2, '0');
    WEEKS[wq].forEach(([k, p], i) => {
      const d = new Date(n.getFullYear(), n.getMonth(), n.getDate() - (6 - i));
      const day = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
      const split = [0.3, 0.35, 0.35];
      MEALS3.forEach(([time, names], j) => {
        const [h, m] = time.split(':').map(Number);
        const kc = j < 2 ? Math.round(k * split[j] / 10) * 10 : k - Math.round(k * 0.3 / 10) * 10 - Math.round(k * 0.35 / 10) * 10;
        const pr = j < 2 ? Math.round(p * split[j]) : p - Math.round(p * 0.3) - Math.round(p * 0.35);
        const id = 'w' + i + j;
        docs.set('meals/' + id, { id, name: names[i % 3], kcal: kc, protein: pr, items: [], confidence: 80, day, time, ts: new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m).getTime(), source: 'app', photos: [], photoHashes: [], details: '' });
      });
    });
  }
  // ?g=cut stores a cutting profile and the targets the Targets tab recommends for it.
  if (new URLSearchParams(location.search).get('g') === 'cut') {
    docs.set('settings/main', { kcalTarget: 2170, proteinMin: 150, proteinMax: 180, dayStartHour: 4, wakeHour: 8, sleepHour: 23, keepPhotos: true, textScale: 1,
      profile: { goal: 'cut', rate: 'standard', units: 'metric', sex: 'male', age: 28, weightKg: 77, heightCm: 178, bodyFat: null, activity: 'moderate' } });
  }
  const sq = new URLSearchParams(location.search).get('s');
  if (sq && SCEN[sq]) {
    const n = new Date(), pad = x => String(x).padStart(2, '0');
    const day = n.getFullYear() + '-' + pad(n.getMonth() + 1) + '-' + pad(n.getDate());
    SCEN[sq].forEach(([time, name, kcal, protein], i) => {
      const [h, m] = time.split(':').map(Number);
      const ts = new Date(n.getFullYear(), n.getMonth(), n.getDate(), h, m).getTime();
      docs.set('meals/s' + i, { id: 's' + i, name, kcal, protein, items: [], confidence: 85, day, time, ts, source: 'app', photos: [], photoHashes: [], details: '' });
    });
  }

  window.__mock = { docs, prompts, notify,
    setOnline(v) { online = v; window.dispatchEvent(new Event(v ? 'online' : 'offline')); },
    chatLog(m) { docs.set('meals/' + m.id, m); notify(); } };
  window.claude = {
    use: async name => ({ db, sample, dictation: null, assets: null }[name] || null),
    hot: null
  };
})();
