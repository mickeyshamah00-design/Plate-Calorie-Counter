/* Plate — the page. Data lives in the artifact's db (owner-only), photos in assets,
   estimates come from Claude via sample. Every capability is optional. */
{
  const CT = window.CT;
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = n => Math.round(n).toLocaleString('en-US');
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  // ---------- state ----------
  const st = {
    meals: [], refs: [], settings: Object.assign({}, CT.DEFAULT_SETTINGS),
    loaded: false, db: null, assets: null, sample: null, imagesOK: false, dict: null,
    blobs: new Map(),          // mealId -> [Blob] model-size photos kept for this visit (recount, new angles)
    lastPhotoAt: 0, lastPhotoMeal: null,
    freshId: null, pending: null, dupNotice: null, weekDay: null,
    route: 'today'
  };
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';

  // ---------- storage: db when available, this device otherwise ----------
  const LS = 'plate.v1';
  const local = {
    read() { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) { return {}; } },
    write(o) { try { localStorage.setItem(LS, JSON.stringify(o)); } catch (e) { /* storage unavailable */ } }
  };
  const store = {
    async saveMeal(m) {
      m.updatedAt = Date.now();
      upsertLocal('meals', m);
      if (st.db) await dbWrite('meals/' + m.id, 'set', m);
      else persistLocal();
    },
    async deleteMeal(id) {
      st.meals = st.meals.filter(m => m.id !== id); render();
      if (st.db) await dbWrite('meals/' + id, 'delete'); else persistLocal();
    },
    async saveRef(r) {
      upsertLocal('refs', r);
      if (st.db) await dbWrite('refs/' + r.id, 'set', r); else persistLocal();
    },
    async deleteRef(id) {
      st.refs = st.refs.filter(r => r.id !== id); render();
      if (st.db) await dbWrite('refs/' + id, 'delete'); else persistLocal();
    },
    async saveSettings(s) {
      st.settings = s; render();
      if (st.db) await dbWrite('settings/main', 'set', s); else persistLocal();
    }
  };
  function upsertLocal(key, obj) {
    const list = st[key], i = list.findIndex(x => x.id === obj.id);
    if (i >= 0) list[i] = obj; else list.push(obj);
    render();
  }
  function persistLocal() { local.write({ meals: st.meals, refs: st.refs, settings: st.settings }); }

  // ---------- photos ----------
  function loadImage(blob) {
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(blob), img = new Image();
      img.onload = () => { res(img); setTimeout(() => URL.revokeObjectURL(url), 1000); };
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('That file could not be read as a photo.')); };
      img.src = url;
    });
  }
  function shrink(img, max, q) {
    const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return new Promise(r => c.toBlob(b => r(b), 'image/jpeg', q || 0.82));
  }
  // 64-bit average hash: the same photo, or a re-sent copy, hashes within a few bits.
  function aHash(img) {
    const c = document.createElement('canvas'); c.width = 8; c.height = 8;
    const x = c.getContext('2d'); x.drawImage(img, 0, 0, 8, 8);
    const d = x.getImageData(0, 0, 8, 8).data, g = [];
    for (let i = 0; i < 64; i++) g.push((d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]) / 3);
    const avg = g.reduce((a, b) => a + b, 0) / 64;
    let hex = '';
    for (let i = 0; i < 64; i += 4) hex += ((g[i] > avg) << 3 | (g[i + 1] > avg) << 2 | (g[i + 2] > avg) << 1 | (g[i + 3] > avg)).toString(16);
    return hex;
  }
  async function prepPhotos(files) {
    const out = [];
    for (const f of files) {
      const img = await loadImage(f);
      out.push({ model: await shrink(img, 1280, 0.82), keep: await shrink(img, 720, 0.72), hash: aHash(img) });
    }
    return out;
  }
  async function uploadKeep(ph) {
    if (!st.settings.keepPhotos || !st.assets) return [];
    const ids = [];
    for (const p of ph) {
      try { const a = await st.assets.upload(p.keep); ids.push(a.id); } catch (e) { /* the meal still logs without its photo */ }
    }
    return ids;
  }
  const photoUrl = id => '/_blob/' + encodeURIComponent(id);
  const memUrls = new Map();
  function memUrl(b) { if (!memUrls.has(b)) memUrls.set(b, URL.createObjectURL(b)); return memUrls.get(b); }
  async function blobsFor(meal) {
    if (st.blobs.has(meal.id)) return st.blobs.get(meal.id);
    const out = [];
    for (const id of meal.photos || []) {
      try { const r = await fetch(photoUrl(id)); if (r.ok) out.push(await r.blob()); } catch (e) { /* skip */ }
    }
    return out;
  }

  // ---------- estimating with Claude ----------
  function refBrief() {
    return CT.BUILTIN_REFS.concat(st.refs).map(r => '- ' + r.name + ': ' + r.lengthMm + ' mm' + (r.widthMm ? ' × ' + r.widthMm + ' mm' : '')).join('\n');
  }
  function regularsBrief() {
    return CT.regulars(st.meals).map(g0 => '- ' + g0.latest.name + ' (usually ' + g0.latest.kcal + ' kcal, ' + g0.latest.protein + ' g)').join('\n');
  }
  const SCHEMA = `Reply with JSON only, this shape:
{"name": short meal name,
 "items": [{"name": "...", "food": "key from the food table, or empty", "grams": weight eaten in grams, "portion": "e.g. 1.5 cups", "per100": {"kcal","protein","carbs","fat","fiber","sugar","sodium"} ONLY when food is empty, "kcal": your cross-check, "protein": your cross-check}],
 "checks": {"reference": "beside" if a reference item lies flat beside the plate, "rough" if one is visible but not beside it, else "none"; "sideView": true if any photo shows the food from the side; "label": true if a nutrition label gave the numbers; "mixedDish": true if parts are hidden (stew, casserole, burrito, sauce-covered); "hiddenFat": true if unseen oil, butter, dressing or sauce could add a lot; "portionStated": true if the person gave weights or amounts},
 "kcal": total, "protein": total grams, "carbs": total grams, "fat": total grams, "fiber": total grams, "sugar": total grams, "sodium": total milligrams,
 "kcalLow": number, "kcalHigh": number,
 "confidence": 0-100 (only used if checks are missing),
 "uncertainty": "the single biggest reason the number could be off",
 "assumptions": "portion assumptions that drive the result, one short sentence, or empty",
 "scale": {"ref": "name of the reference item you used", "implied": "what size it implied, e.g. plate about 26 cm across", "quality": "good" if it lies flat beside the plate at the same distance, else "rough"} or null,
 "question": one short question ONLY if a missing detail could swing the total by more than about 200 kcal, else "",
 "drinkSeen": true if a drink is in the photos or text,
 "privacy": short warnings for anything sensitive visible: card numbers, faces, documents, addresses or location clues; [] if none,
 "anglesTip": one short line on which photo angle would help, ONLY if confidence is below 60, else "",
 "sideShot": true if the food's depth or height changes the estimate (a bowl, a pile, layers, a tall glass, a thick piece) and none of the photos is a side view, else false,
 "changeNote": if a previous estimate is given, one short sentence on what changed and why, else ""}`;

  function buildPrompt(o) {
    const parts = [
      'You estimate calories, protein, carbs, fat, fiber, sugar and sodium for a food log. The person is ' + ({ bulk: 'bulking', cut: 'cutting (losing fat)', maintain: 'maintaining weight' })[(st.settings.profile && st.settings.profile.goal) || 'bulk'] + '; be accurate, not flattering, and never lecture.',
      'Rules:',
      '- Identify every item, including drinks, sauces, oils, butter, cheese, toppings and hidden bases such as rice or noodles under other food.',
      '- Judge portions from plate and bowl size, utensils, hands and any reference item. All photos are the SAME meal from different angles: top-down shows area, a side view shows depth, close-ups show hidden layers. Combine them into one estimate; never count an item twice because it appears in two photos.',
      '- Reference items have known sizes (listed below). A reference nearer the camera than the food looks too big; trust it fully only when it lies flat beside the plate at the same distance, otherwise mark scale quality "rough" and widen the range.',
      '- For a nutrition label or menu, read serving size, calories, protein, carbs, fat, fiber, sugar and sodium and scale by what was eaten.',
      '- Carbs, fat, fiber, sugar and sodium: use standard reference values for each item (USDA-style). Calories should roughly equal 4×protein + 4×carbs + 9×fat (+7×alcohol).',
      '- Extra details from the person override what the photo suggests (real portion, ate half, oil, brand). Take their corrections at face value.',
      '- Use typical restaurant portions for restaurant food, home portions otherwise.',
      '- Give a low–high range that honestly reflects uncertainty.',
      '- WEIGHT FIRST: for every item, estimate its weight in grams as eaten ("grams"), and set "food" to the closest key from the food table below. Plate calculates the calories and nutrients from the weight and the table, so put your effort into the weight. Use the typical portions in the table as anchors (a tender is about 20 g, a cup of rice about 158 g). Breaded or fried food goes under its fried key, which already includes the oil it soaked up; oil, butter or sauce added on top is its own item.',
      '- If no key fits, set "food" to "" and give "per100": the values per 100 g from standard references. For a nutrition label, set "food" to "" and convert the label to "per100" using its serving size in grams.',
      '- Also give your own kcal and protein per item, as a cross-check.',
      '- Fill in "checks" honestly; Plate works out the confidence score from them.',
      '',
      'Known reference items:', refBrief(),
      '',
      'Food table (key: food, typical portion):', CT.foodTableText()
    ];
    const regs = regularsBrief();
    if (regs) parts.push('', "This person's regular meals (use their usual portion if this is one):", regs);
    if (o.refImages) parts.push('', 'The last ' + o.refImages + ' image(s) are photos of the person\'s own reference items, in this order: ' + o.refNames.join(', ') + '. They are not food.');
    if (o.photoCount) parts.push('', 'Meal photos attached: ' + o.photoCount + '.');
    if (o.text) parts.push('', 'Description of the meal: ' + o.text);
    if (o.details) parts.push('', 'Extra details about the food: ' + o.details);
    if (o.prev) parts.push('', 'Previous estimate for this same meal (update it, do not add to it): ' + JSON.stringify(Object.assign({ name: o.prev.name, items: o.prev.items, kcal: o.prev.kcal, protein: o.prev.protein }, CT.nutrientsOf(o.prev))));
    parts.push('', SCHEMA);
    return parts.join('\n');
  }

  async function estimate(o) {
    if (!st.sample) throw new Error('Estimates need Claude, which is not available in this view. Enter the numbers instead.');
    let images = o.blobs || [];
    if (images.length && !st.imagesOK) {
      if (!o.details && !o.text && !o.prev) throw new Error('Photo estimates are not available here. Describe the meal instead.');
      images = [];
    }
    const refPh = [];
    if (images.length) {
      for (const r of st.refs.filter(r => r.photo).slice(0, 3)) {
        try { const res = await fetch(photoUrl(r.photo)); if (res.ok) refPh.push({ b: await res.blob(), n: r.name }); } catch (e) { /* skip */ }
      }
    }
    const prompt = buildPrompt(Object.assign({}, o, {
      photoCount: images.length, refImages: refPh.length, refNames: refPh.map(x => x.n)
    }));
    const opts = { modelTier: 'default', cache: false };
    const all = images.concat(refPh.map(x => x.b));
    if (all.length) opts.images = all;
    const raw = await withTimeout(st.sample.json(prompt, opts), 90000);
    const n = CT.normalizeEstimate(raw, { photos: images.length, details: !!(o.details && o.details.trim()) });
    n.changeNote = raw && raw.changeNote ? String(raw.changeNote).slice(0, 200) : '';
    return n;
  }
  function withTimeout(p, ms) {
    return Promise.race([p, new Promise((_, no) => setTimeout(() => { const e = new Error('No answer: the connection may be down.'); e.code = 'timeout'; no(e); }, ms))]);
  }
  // A failure caused by having no connection, as opposed to a refusal or a bad photo.
  function isNetErr(e) {
    if (navigator.onLine === false) return true;
    if (!e) return false;
    if (['network', 'offline', 'timeout', 'unavailable', 'disconnected'].includes(e.code)) return true;
    return /network|offline|internet|connection|timed? ?out|failed to fetch|load failed|unreachable/i.test(e.message || '');
  }
  function errText(e) {
    if (!e) return 'Something went wrong.';
    if (e.code === 'not_granted') return 'Claude was not allowed to estimate. Enter the numbers instead.';
    if (e.code === 'rate_limited') return 'Claude is busy for a moment. Try again shortly, or enter the numbers.';
    return e.message || 'Something went wrong.';
  }

  // ---------- meals ----------
  function newMealBase(now) {
    return {
      id: uid(), ts: now.getTime(), day: CT.mealDay(now, st.settings.dayStartHour), time: CT.localTime(now),
      tz, source: 'app', photos: [], photoHashes: [], details: '', createdAt: Date.now()
    };
  }
  function applyEstimate(meal, est) {
    const keep = { id: meal.id, ts: meal.ts, day: meal.day, time: meal.time, tz: meal.tz, source: meal.source,
      photos: meal.photos, photoHashes: meal.photoHashes, details: meal.details, createdAt: meal.createdAt };
    const m = Object.assign({}, est, keep);
    m.regularKey = CT.regularKey(m.name);
    return m;
  }

  async function logPhotos(files, force) {
    if (!files.length) return;
    const now = new Date();
    let ph;
    try { ph = await prepPhotos(files); } catch (e) { toast(errText(e)); return; }
    // Photos back to back are another angle of the meal just logged.
    const last = st.lastPhotoMeal && st.meals.find(m => m.id === st.lastPhotoMeal);
    if (last && CT.isSameMealBurst(st.lastPhotoAt, now.getTime())) {
      st.lastPhotoAt = now.getTime();
      return addAngles(last, ph, true);
    }
    const details = $('draft').value.trim();
    const meal = Object.assign(newMealBase(now), { details, photoHashes: ph.map(p => p.hash) });
    // The same photo sent again (or already logged from chat with this photo) updates, never doubles.
    const dupPhoto = force ? null : CT.findDuplicate(st.meals, Object.assign({ name: '' }, meal), 180);
    if (dupPhoto && dupPhoto.sure) {
      toast('That photo looks already logged as ' + dupPhoto.meal.name + ' at ' + dupPhoto.meal.time + '.', 'Log anyway', () => logPhotos(files, true));
      return;
    }
    // No connection: keep the photos on this phone and count them later.
    const lastQ = queue.items.find(q => q.id === st.lastQueued);
    if (lastQ && !lastQ.angleOf && lastQ.photos.length && CT.isSameMealBurst(lastQ.ts, now.getTime()) && (navigator.onLine === false || lastQ.status === 'waiting')) {
      return queue.addPhotos(lastQ, ph);
    }
    if (navigator.onLine === false) return queue.add(meal, ph);
    st.pending = { id: meal.id, thumbs: ph.map(p => memUrl(p.keep)), msg: 'Counting your meal…' };
    st.blobs.set(meal.id, ph.map(p => p.model));
    st.lastPhotoAt = now.getTime(); st.lastPhotoMeal = meal.id;
    render();
    try {
      const [est, ids] = await Promise.all([estimate({ blobs: ph.map(p => p.model), details }), uploadKeep(ph)]);
      meal.photos = ids;
      const m = applyEstimate(meal, est);
      st.pending = null;
      memKeep.set(m.id, ph.map(p => p.keep));
      await finishLog(m, true);
    } catch (e) {
      st.lastPhotoMeal = null;
      if (isNetErr(e)) { st.pending = null; st.blobs.delete(meal.id); return queue.add(meal, ph); }
      st.pending = { id: meal.id, thumbs: st.pending.thumbs, msg: errText(e), failed: true, retry: () => { st.pending = null; logPhotos(files); } };
      render();
    }
  }
  const memKeep = new Map(); // mealId -> kept-size blobs, for thumbnails when photos are not stored

  async function finishLog(m, clearDraft) {
    const dup = CT.findDuplicate(st.meals, m, 45);
    await store.saveMeal(m);
    st.freshId = m.id;
    if (clearDraft) { $('draft').value = ''; }
    if (dup && !dup.sure) st.dupNotice = { newId: m.id, oldId: dup.meal.id };
    render();
    const t = CT.dayTotals(st.meals, m.day);
    toast(m.name + ': ' + fmt(m.kcal) + ' kcal, ' + m.protein + ' g. Today ' + fmt(t.kcal) + ' kcal.', 'Undo', () => store.deleteMeal(m.id));
  }

  async function addAngles(meal, ph, auto) {
    if (navigator.onLine === false) return queue.addAngle(meal, ph);
    const before = meal.kcal;
    st.pending = { id: meal.id, thumbs: ph.map(p => memUrl(p.keep)), msg: 'Adding this angle to ' + meal.name + '…' };
    render();
    try {
      const old = await blobsFor(meal);
      const blobs = old.concat(ph.map(p => p.model));
      const [est, ids] = await Promise.all([estimate({ blobs, details: meal.details, prev: meal }), uploadKeep(ph)]);
      st.blobs.set(meal.id, blobs);
      memKeep.set(meal.id, (memKeep.get(meal.id) || []).concat(ph.map(p => p.keep)));
      const m = applyEstimate(Object.assign({}, meal, { photos: (meal.photos || []).concat(ids), photoHashes: (meal.photoHashes || []).concat(ph.map(p => p.hash)) }), est);
      st.pending = null;
      await store.saveMeal(m);
      st.freshId = m.id; render();
      const change = m.kcal === before ? 'no change' : fmt(before) + ' → ' + fmt(m.kcal) + ' kcal';
      toast((auto ? 'Added as another angle of ' + m.name : 'Updated ' + m.name) + ' (' + change + ').' + (m.changeNote ? ' ' + m.changeNote : ''),
        auto ? 'Log separately' : null, auto ? () => splitAngle(m, meal, ph) : null);
    } catch (e) {
      if (isNetErr(e)) { st.pending = null; return queue.addAngle(meal, ph); }
      st.pending = { id: meal.id, thumbs: st.pending.thumbs, msg: errText(e), failed: true };
      render();
    }
  }
  // Undo an automatic merge: restore the meal and log the new photos as their own meal.
  async function splitAngle(merged, original, ph) {
    await store.saveMeal(Object.assign({}, original));
    st.blobs.set(original.id, (st.blobs.get(original.id) || []).slice(0, -ph.length));
    st.lastPhotoMeal = null;
    const files = ph.map(p => p.model);
    logPhotos(files);
  }

  async function logText(text) {
    const now = new Date();
    const details = $('draft').value.trim();
    const meal = Object.assign(newMealBase(now), { details: [text, details].filter(Boolean).join('\n') });
    meal.text = text;
    if (navigator.onLine === false) { $('draft').value = ''; return queue.add(meal, []); }
    st.pending = { id: meal.id, thumbs: [], msg: 'Counting your meal…' }; render();
    try {
      const est = await estimate({ text, details });
      st.pending = null;
      delete meal.text;
      await finishLog(applyEstimate(meal, est), true);
    } catch (e) {
      if (isNetErr(e)) { st.pending = null; $('draft').value = ''; return queue.add(meal, []); }
      st.pending = { id: meal.id, thumbs: [], msg: errText(e), failed: true }; render();
    }
  }

  // ---------- offline: meals waiting to be counted ----------
  // Photos taken with no connection are kept on this phone (IndexedDB, or localStorage if that
  // is blocked) with the time they were taken, and counted automatically once it is back.
  const dataUrl = b => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(b); });
  function toBlob(u) {
    const [head, b64] = String(u).split(','); const bin = atob(b64); const a = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
    return new Blob([a], { type: (head.match(/data:([^;]+)/) || [])[1] || 'image/jpeg' });
  }
  const qdb = {
    idb: null, mode: null,
    async open() {
      if (this.mode) return;
      try {
        this.idb = await withTimeout(new Promise((ok, no) => {
          const r = indexedDB.open('plate-offline', 1);
          r.onupgradeneeded = () => r.result.createObjectStore('items', { keyPath: 'id' });
          r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
        }), 3000);
        this.mode = 'idb';
      } catch (e) { this.mode = 'ls'; }
    },
    tx(kind, fn) { return new Promise((ok, no) => { const t = this.idb.transaction('items', kind); const s = t.objectStore('items'); const r = fn(s); t.oncomplete = () => ok(r && r.result); t.onerror = () => no(t.error); }); },
    async all() {
      await this.open();
      if (this.mode === 'idb') return (await this.tx('readonly', s => s.getAll())) || [];
      try { return JSON.parse(localStorage.getItem('plate.offline')) || []; } catch (e) { return []; }
    },
    async put(item, list) {
      await this.open();
      if (this.mode === 'idb') return this.tx('readwrite', s => s.put(item));
      localStorage.setItem('plate.offline', JSON.stringify(list));   // throws when the phone's storage is full
    },
    async del(id, list) {
      await this.open();
      if (this.mode === 'idb') return this.tx('readwrite', s => s.delete(id));
      localStorage.setItem('plate.offline', JSON.stringify(list));
    }
  };
  const queue = {
    items: [], busy: false, thumbs: new Map(),
    async load() { this.items = (await qdb.all()).sort((a, b) => a.ts - b.ts); render(); this.drainSoon(); },
    async save(item) {
      try { await qdb.put(item, this.items); return true; }
      catch (e) { toast('Your phone is out of space for offline photos. This meal is kept only until you close Plate.'); return false; }
    },
    async add(meal, ph) {
      const item = { id: meal.id, ts: meal.ts, day: meal.day, time: meal.time, tz: meal.tz, details: meal.details || '', text: meal.text || '',
        angleOf: meal.angleOf || null, hashes: ph.map(p => p.hash), status: 'waiting', error: '',
        photos: await Promise.all(ph.map(p => dataUrl(p.model))), keeps: await Promise.all(ph.map(p => dataUrl(p.keep))) };
      this.items.push(item);
      if (!item.angleOf && ph.length) st.lastQueued = item.id;
      await this.save(item);
      if (!item.angleOf && meal.details) $('draft').value = '';
      render();
      const what = item.angleOf ? 'This photo' : 'This meal';
      toast(navigator.onLine === false ? 'No connection. ' + what + ' is saved on your phone and will be counted automatically when you are back online.'
        : 'Could not reach Claude. ' + what + ' is saved on your phone and will be counted automatically.', 'Count now', () => this.drain(true));
      this.drainSoon(30000);
    },
    // Extra photos of a meal that is already counted join one waiting item for that meal.
    addAngle(meal, ph) {
      const same = this.items.find(q => q.angleOf === meal.id && q.status === 'waiting');
      return same ? this.addPhotos(same, ph) : this.add(Object.assign(newMealBase(new Date()), { angleOf: meal.id, details: meal.details }), ph);
    },
    async addPhotos(item, ph) {
      item.hashes = item.hashes.concat(ph.map(p => p.hash));
      item.photos = item.photos.concat(await Promise.all(ph.map(p => dataUrl(p.model))));
      item.keeps = item.keeps.concat(await Promise.all(ph.map(p => dataUrl(p.keep))));
      await this.save(item); render();
      toast('Added as another angle. It will be counted with the rest when you are back online.');
    },
    async remove(id) {
      this.items = this.items.filter(q => q.id !== id); this.thumbs.delete(id);
      await qdb.del(id, this.items).catch(() => {}); render();
    },
    timer: null,
    drainSoon(ms) { clearTimeout(this.timer); if (this.items.length) this.timer = setTimeout(() => this.drain(), ms || 1500); },
    // Count waiting meals one at a time, oldest first. Stops at the first connection failure.
    async drain(manual) {
      if (this.busy || !this.items.length) return;
      if (!st.sample) { if (manual) toast('Claude is not available in this view yet.'); return; }
      if (navigator.onLine === false) { if (manual) toast('Still no connection. These will be counted when you are back online.'); this.drainSoon(30000); return; }
      this.busy = true; render();
      const done = [];
      try {
        for (const item of this.items.slice()) {
          if (item.status === 'failed' && !manual) continue;
          if (st.meals.some(m => m.id === item.id)) { await this.remove(item.id); continue; }
          try {
            const blobs = item.photos.map(toBlob), keeps = item.keeps.map(toBlob);
            const ph = keeps.map((k, i) => ({ keep: k, model: blobs[i], hash: item.hashes[i] }));
            const target = item.angleOf && st.meals.find(m => m.id === item.angleOf);
            if (target) {
              const old = await blobsFor(target);
              const [est, ids] = await Promise.all([estimate({ blobs: old.concat(blobs), details: target.details, prev: target }), uploadKeep(ph)]);
              const m = applyEstimate(Object.assign({}, target, { photos: (target.photos || []).concat(ids), photoHashes: (target.photoHashes || []).concat(item.hashes) }), est);
              st.blobs.set(m.id, old.concat(blobs)); memKeep.set(m.id, (memKeep.get(m.id) || []).concat(keeps));
              await store.saveMeal(m); done.push(m.name + ' updated (' + fmt(target.kcal) + ' → ' + fmt(m.kcal) + ' kcal)');
            } else {
              const [est, ids] = await Promise.all([estimate({ blobs, details: item.details, text: item.text || undefined }), uploadKeep(ph)]);
              const base = Object.assign(newMealBase(new Date(item.ts)), { id: item.id, details: item.details, photos: ids, photoHashes: item.hashes, offline: true });
              const m = Object.assign(applyEstimate(base, est), { offline: true });
              if (blobs.length) { st.blobs.set(m.id, blobs); memKeep.set(m.id, keeps); }
              await store.saveMeal(m); done.push(m.name + ' ' + fmt(m.kcal) + ' kcal');
            }
            await this.remove(item.id);
          } catch (e) {
            if (isNetErr(e)) { this.drainSoon(30000); break; }
            item.status = 'failed'; item.error = errText(e); await this.save(item);
          }
        }
      } finally { this.busy = false; render(); }
      if (done.length) toast('Counted ' + (done.length === 1 ? 'your offline meal: ' : done.length + ' offline meals: ') + done.join(', ') + '.');
    },
    thumb(item) {
      if (!item.keeps.length) return '';
      if (!this.thumbs.has(item.id)) this.thumbs.set(item.id, URL.createObjectURL(toBlob(item.keeps[0])));
      return this.thumbs.get(item.id);
    }
  };
  window.addEventListener('online', () => { queue.drainSoon(1500); outbox.flushSoon(500); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { queue.drainSoon(800); outbox.flushSoon(300); } });
  setInterval(() => { if (navigator.onLine !== false) { queue.drainSoon(100); outbox.flushSoon(50); } }, 60000);
  function renderQueue() {
    const w = $('queueWrap');
    const n = queue.items.length, ob = outbox.items.length;
    if (!n && !ob) { w.classList.add('hidden'); w.innerHTML = ''; return; }
    w.classList.remove('hidden');
    const head = n ? '<h3 style="margin:0 0 4px">' + (n === 1 ? '1 meal' : n + ' meals') + ' saved on your phone</h3><p class="small muted" style="margin:0 0 8px">' +
      (queue.busy ? '<span class="spin" aria-hidden="true"></span> Counting now…' : navigator.onLine === false ? 'No connection. They will be counted automatically when you are back online, at the time you took them.' : 'Waiting to be counted. They will be counted automatically.') + '</p>' : '';
    const rows = queue.items.map(q => '<div class="qrow" data-q="' + esc(q.id) + '">' +
      (q.keeps.length ? '<img src="' + esc(queue.thumb(q)) + '" alt="" class="qth">' : '<div class="qth none" aria-hidden="true">Aa</div>') +
      '<div><b>' + esc(q.time) + '</b> · ' + (q.angleOf ? 'extra photo for ' + esc((st.meals.find(m => m.id === q.angleOf) || {}).name || 'a meal') : q.text ? esc(q.text.slice(0, 60)) : (q.photos.length === 1 ? '1 photo' : q.photos.length + ' photos')) +
      (q.details && !q.text ? '<div class="small muted">' + esc(q.details.slice(0, 80)) + '</div>' : '') +
      (q.status === 'failed' ? '<div class="small warn">' + esc(q.error) + '</div>' : '') +
      '<div class="row" style="margin-top:6px">' +
        (!q.angleOf && q.photos.length ? '<button type="button" class="chip" data-qa="side">Add side photo</button>' : '') +
        (q.status === 'failed' ? '<button type="button" class="chip" data-qa="man">Enter numbers</button>' : '') +
        '<button type="button" class="chip" data-qa="del">Remove</button></div></div></div>').join('');
    const foot = '<div class="row" style="margin-top:8px">' + (n && !queue.busy ? '<button type="button" class="btn pri sm" id="qNow">Count now</button>' : '') + '</div>' +
      (ob ? '<p class="small muted" style="margin:6px 0 0">' + (ob === 1 ? '1 change' : ob + ' changes') + ' waiting to sync. Saved on this phone until then.</p>' : '');
    w.innerHTML = '<div class="meal offline">' + head + rows + foot + '</div>';
    if ($('qNow')) $('qNow').onclick = () => queue.drain(true);
  }
  let queueSide = null;
  const qSideInput = document.createElement('input');
  qSideInput.type = 'file'; qSideInput.accept = 'image/*'; qSideInput.setAttribute('capture', 'environment'); qSideInput.className = 'hidden';
  document.body.append(qSideInput);
  qSideInput.onchange = async () => {
    const item = queue.items.find(q => q.id === queueSide); const files = Array.from(qSideInput.files || []); qSideInput.value = '';
    if (item && files.length) { try { await queue.addPhotos(item, await prepPhotos(files)); } catch (e) { toast(errText(e)); } }
  };
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-qa]'); if (!b) return;
    const item = queue.items.find(q => q.id === b.closest('[data-q]').dataset.q); if (!item) return;
    const a = b.dataset.qa;
    if (a === 'side') { queueSide = item.id; qSideInput.click(); }
    else if (a === 'del') { const copy = Object.assign({}, item); await queue.remove(item.id); toast('Removed the saved meal.', 'Undo', async () => { queue.items.push(copy); queue.items.sort((x, y) => x.ts - y.ts); await queue.save(copy); render(); }); }
    else if (a === 'man') { await queue.remove(item.id); openSheet('sMan'); }
  });

  // ---------- offline: saves waiting to sync ----------
  // When the database can't be reached, changes are kept here (newest per document) and sent later.
  const outbox = {
    items: (() => { try { return JSON.parse(localStorage.getItem('plate.outbox')) || []; } catch (e) { return []; } })(),
    persist() { try { localStorage.setItem('plate.outbox', JSON.stringify(this.items)); } catch (e) { /* kept in memory */ } },
    put(path, op, data) {
      this.items = this.items.filter(x => x.path !== path).concat([{ path, op, data: data ? JSON.parse(JSON.stringify(data)) : null }]);
      this.persist(); render(); this.flushSoon(30000);
    },
    busy: false, timer: null,
    flushSoon(ms) { clearTimeout(this.timer); if (this.items.length) this.timer = setTimeout(() => this.flush(), ms || 1000); },
    async flush() {
      if (this.busy || !st.db || !this.items.length || navigator.onLine === false) { this.flushSoon(30000); return; }
      this.busy = true;
      try {
        for (const x of this.items.slice()) {
          try {
            await withTimeout(x.op === 'delete' ? st.db.doc(x.path).delete() : st.db.doc(x.path).set(x.data), 15000);
            this.items = this.items.filter(y => y !== x); this.persist();
          } catch (e) { this.flushSoon(30000); break; }
        }
      } finally { this.busy = false; render(); }
    },
    // Lay changes that haven't synced yet over what the database sent, so they don't vanish.
    overlay(col, list) {
      const pre = col + '/';
      this.items.filter(x => x.path.startsWith(pre)).forEach(x => {
        const id = x.path.slice(pre.length); list = list.filter(m => m.id !== id);
        if (x.op === 'set') list.push(Object.assign({}, x.data, { id }));
      });
      return list;
    }
  };
  // One database write: if it fails or hangs, keep it in the outbox instead of losing it.
  async function dbWrite(path, op, data) {
    if (navigator.onLine === false || outbox.items.some(x => x.path === path)) return outbox.put(path, op, data);
    try { await withTimeout(op === 'delete' ? st.db.doc(path).delete() : st.db.doc(path).set(JSON.parse(JSON.stringify(data))), 15000); }
    catch (e) { if (isNetErr(e)) outbox.put(path, op, data); else throw e; }
  }

  async function recount(meal) {
    st.pending = { id: meal.id, thumbs: [], msg: 'Recounting ' + meal.name + ' with your details…' }; render();
    try {
      const blobs = await blobsFor(meal);
      const before = meal.kcal;
      const est = await estimate({ blobs, details: meal.details, prev: meal });
      const m = applyEstimate(meal, est);
      st.pending = null;
      await store.saveMeal(m);
      toast(m.name + ': ' + fmt(before) + ' → ' + fmt(m.kcal) + ' kcal.' + (m.changeNote ? ' ' + m.changeNote : ''), 'Undo', () => store.saveMeal(meal));
    } catch (e) {
      st.pending = { id: meal.id, thumbs: [], msg: errText(e), failed: true }; render();
    }
  }

  async function repeatMeal(src) {
    const now = new Date();
    const m = Object.assign({}, src, newMealBase(now), {
      photos: src.photos || [], photoHashes: [], details: src.details || '', source: 'repeat', repeatOf: src.id
    });
    delete m.changeNote; delete m.question; delete m.privacy; delete m.anglesTip;
    await store.saveMeal(m);
    st.freshId = m.id; render();
    const t = CT.dayTotals(st.meals, m.day);
    toast('Logged ' + m.name + ' again: ' + fmt(m.kcal) + ' kcal. Today ' + fmt(t.kcal) + ' kcal.', 'Undo', () => store.deleteMeal(m.id));
  }

  async function changeMeal(meal, next, label) {
    await store.saveMeal(next);
    toast(label + ': ' + fmt(next.kcal) + ' kcal, ' + next.protein + ' g.', 'Undo', () => store.saveMeal(meal));
  }

  // ---------- rendering ----------
  const confWord = c => c >= 75 ? 'High confidence' : c >= 50 ? 'Medium confidence' : 'Low confidence';
  function thumbsHtml(m) {
    const kept = memKeep.get(m.id);
    let srcs = (m.photos || []).map(photoUrl);
    if (!srcs.length && kept) srcs = kept.map(memUrl);
    if (!srcs.length) return '<div class="ph" aria-hidden="true">' + (m.source === 'chat' ? 'from chat' : 'no photo') + '</div>';
    return '<div class="thumbs">' + srcs.slice(0, 2).map(s => '<img src="' + esc(s) + '" alt="Photo of ' + esc(m.name) + '" loading="lazy">').join('') +
      (srcs.length > 2 ? '<div class="ph">+' + (srcs.length - 2) + '</div>' : '') + '</div>';
  }
  const NUT_LABEL = [['carbs', 'Carbs', ' g'], ['fat', 'Fat', ' g'], ['fiber', 'Fiber', ' g'], ['sugar', 'Sugar', ' g'], ['sodium', 'Sodium', ' mg']];
  function nutLine(m) {
    const parts = NUT_LABEL.filter(([k]) => m[k] != null).map(([k, l, u]) => l + ' ' + fmt(m[k]) + u);
    return parts.length ? '<div class="nut">' + esc(parts.join(' · ')) + '</div>' : '';
  }
  // Ask for a side view when the estimate said depth matters and only one photo was sent.
  function wantsSide(m) {
    return !!st.sample && st.imagesOK && m.sideShot === true && !m.sideDone && (m.photoHashes || []).length === 1 &&
      m.source === 'app' && m.day === CT.mealDay(new Date(), st.settings.dayStartHour);
  }
  function mealHtml(m, open) {
    const range = m.kcalLow != null ? '<span class="muted small">' + fmt(m.kcalLow) + '–' + fmt(m.kcalHigh) + '</span>' : '';
    const conf = m.confidence && m.source !== 'import' ? '<span class="pill ' + (m.confidence < 60 ? 'lo' : '') + '">' + confWord(m.confidence) + ' · ' + m.confidence + '%</span>' : '';
    const items = (m.items || []).length > 1 ? '<ul class="items">' + m.items.map(i =>
      '<li><span>' + esc(i.name) + (i.portion ? ' <span class="muted">· ' + esc(i.portion) + '</span>' : '') + '</span><span>' + fmt(i.kcal) + ' kcal · ' + i.protein + ' g</span></li>').join('') + '</ul>' : '';
    const notes = [
      m.uncertainty ? '<div class="note"><b>Main uncertainty:</b> ' + esc(m.uncertainty) + '</div>' : '',
      (m.confWhy || []).length && m.source !== 'import' ? '<details class="why"><summary>Why ' + m.confidence + '%' + ((m.confRaise || []).length ? ' · how to raise it' : '') + '</summary><ul>' +
        m.confWhy.map(r => '<li>' + esc(r) + '</li>').join('') + '</ul>' +
        ((m.confRaise || []).length ? '<div class="small"><b>To raise it next time:</b> ' + m.confRaise.map(esc).join('; ') + '</div>' : '') +
        (m.gramsFirst ? '<div class="small muted">Weights estimated from the photo; calories from Plate\'s food table (USDA values).</div>' : '') + '</details>' : '',
      m.assumptions ? '<div class="note muted">' + esc(m.assumptions) + '</div>' : '',
      m.scale ? '<div class="note">Scale from ' + esc(m.scale.ref) + ': ' + esc(m.scale.implied) + (m.scale.quality === 'rough' ? ' <span class="muted">(rough: the item was not beside the plate)</span>' : '') + '</div>' : '',
      (m.privacy || []).length ? '<div class="note warn">Privacy: ' + m.privacy.map(esc).join('; ') + '. Consider deleting this photo.</div>' : '',
      m.question ? '<div class="q">' + esc(m.question) + ' <span class="muted small">Answer below and press Recount.</span></div>' : '',
      wantsSide(m) ? '<div class="q side"><b>Add a side photo?</b> From above it is hard to see how deep or thick this is. A photo from the side, at about 45 degrees, makes the count more accurate.<div class="row" style="margin-top:8px"><button type="button" class="btn pri sm" data-a="side">Take side photo</button><button type="button" class="btn ghost sm" data-a="noside">Skip</button></div></div>'
        : m.anglesTip && m.confidence < 60 ? '<div class="note muted">Tip: ' + esc(m.anglesTip) + '</div>' : '',
      !m.drinkSeen && m.id === st.freshId && m.source !== 'repeat' ? '<div class="row" style="margin-top:8px"><button type="button" class="chip" data-a="drink">Had a drink with it?</button></div>' : ''
    ].join('');
    const hasAi = !!st.sample;
    return `<article class="meal ${m.id === st.freshId ? 'fresh' : ''}" data-id="${esc(m.id)}">
      <div class="mtop">${thumbsHtml(m)}
        <div><h3>${esc(m.name)}</h3><div class="muted small">${esc(m.time)}${m.source === 'chat' ? ' · logged in chat' : ''}${m.source === 'repeat' ? ' · repeated' : ''}${m.source === 'import' ? ' · imported' : ''}${m.offline ? ' · saved offline' : ''}</div><div class="row" style="margin-top:4px">${conf}${range}</div></div>
        <div class="kc">${fmt(m.kcal)}<small>kcal · ${m.protein} g</small></div>
      </div>
      ${nutLine(m)}${items}${notes}
      <label class="lbl" for="det-${esc(m.id)}">Extra details about the food</label>
      <div class="field"><textarea class="det" id="det-${esc(m.id)}" data-a="det" placeholder="Rice underneath, ate half, cooked in oil…">${esc(m.details || '')}</textarea><button class="mic" type="button" data-for="det-${esc(m.id)}" aria-label="Speak extra details">${MIC}</button></div>
      <div class="row" style="margin-top:8px">
        ${hasAi ? '<button type="button" class="btn pri sm" data-a="recount">Recount</button>' : ''}
        <button type="button" class="chip" data-a="x" data-f="0.5">Half</button>
        <button type="button" class="chip" data-a="x" data-f="2">Double</button>
      </div>
      <details class="more" ${open ? 'open' : ''}><summary>More fixes and actions</summary>
        <div class="row" aria-label="Quick fixes">
          <button type="button" class="btn sm" data-a="angle">Add a photo angle</button>
          <button type="button" class="chip" data-a="x" data-f="1.5">×1.5</button>
          <button type="button" class="chip" data-a="add" data-k="rice">+ Rice</button>
          <button type="button" class="chip" data-a="add" data-k="oil">+ Oil</button>
          <button type="button" class="chip" data-a="add" data-k="sauce">+ Sauce</button>
          <button type="button" class="chip" data-a="add" data-k="bread">+ Bread</button>
        </div>
        <div class="slider"><label class="small" for="sl-${esc(m.id)}">Portion</label><input type="range" id="sl-${esc(m.id)}" data-a="slide" min="25" max="300" step="5" value="100"><output class="small" for="sl-${esc(m.id)}">100%</output></div>
        <div class="row" style="margin-top:6px">
          <button type="button" class="btn sm" data-a="repeat">Log again</button>
          <button type="button" class="btn sm" data-a="edit">Edit name, time, numbers</button>
          <button type="button" class="btn ghost sm" data-a="del">Delete</button>
        </div>
      </details>
    </article>`;
  }
  const MIC = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';

  // Patch cards in place: a card holding the focused field is never rebuilt.
  const cardCache = new Map();
  function renderList(el, list, openId) {
    if (!list.length) {
      el.innerHTML = '<div class="empty">Nothing logged yet. Snap your first meal above.</div>'; cardCache.clear(); return;
    }
    const empty = el.querySelector('.empty'); if (empty) empty.remove();
    const want = list.map(m => m.id);
    Array.from(el.children).forEach(c => { if (!want.includes(c.dataset.id)) c.remove(); });
    let prev = null;
    for (const m of list) {
      const key = el.id + ':' + m.id;
      const sig = JSON.stringify(m) + (m.id === st.freshId) + !!st.sample + (memKeep.has(m.id));
      let node = el.querySelector('[data-id="' + CSS.escape(m.id) + '"]');
      if (!node || (cardCache.get(key) !== sig && !node.contains(document.activeElement))) {
        const t = document.createElement('div');
        t.innerHTML = mealHtml(m, !!(node && node.querySelector('details[open]')));
        const fresh = t.firstElementChild;
        if (node) node.replaceWith(fresh); node = fresh;
        cardCache.set(key, sig);
      }
      if (prev ? prev.nextElementSibling !== node : el.firstElementChild !== node) {
        prev ? prev.after(node) : el.prepend(node);
      }
      prev = node;
    }
    markMics(el);
  }

  function render() {
    const s = st.settings;
    document.documentElement.style.setProperty('--ts', s.textScale || 1);
    const now = new Date(), today = CT.mealDay(now, s.dayStartHour);
    const t = CT.dayTotals(st.meals, today);
    const left = s.kcalTarget - t.kcal;
    $('left').textContent = left >= 0 ? fmt(left) : '+' + fmt(-left);
    $('leftlbl').textContent = left >= 0 ? 'kcal left of ' + fmt(s.kcalTarget) + ' · ' + fmt(t.kcal) + ' eaten' : 'kcal over ' + fmt(s.kcalTarget) + ' · ' + fmt(t.kcal) + ' eaten';
    $('prot').textContent = t.protein + ' g';
    $('protlbl').textContent = 'protein of ' + s.proteinMin + '–' + s.proteinMax + ' g';
    $('kbar').style.width = Math.min(100, t.kcal / s.kcalTarget * 100) + '%';
    $('pbar').style.width = Math.min(100, t.protein / s.proteinMin * 100) + '%';
    const macroHtml = [
      ['Carbs', t.carbs, s.carbTarget, ' g', 'of '], ['Fat', t.fat, s.fatTarget, ' g', 'of '],
      ['Fiber', t.fiber, s.fiberTarget, ' g', 'of '], ['Sodium', t.sodium, s.sodiumMax, ' mg', 'max ']
    ].map(([l, v, tg, u, pre]) => {
      const val = v == null ? (t.count ? '—' : '0') : fmt(v);
      const over = l === 'Sodium' ? v > tg : (l === 'Fiber' ? v >= tg : false);
      return '<div class="mac' + (over ? ' hi' : '') + '"><span>' + l + '</span><b>' + val + '<small style="font-size:.7em">' + u + '</small></b><span>' + pre + fmt(tg) + '</span>' +
        '<div class="mb"><i style="width:' + Math.min(100, tg ? (v || 0) / tg * 100 : 0) + '%"></i></div></div>';
    }).join('');
    if ($('macros').innerHTML !== macroHtml) $('macros').innerHTML = macroHtml;
    $('macros').setAttribute('aria-label', 'Today: ' + [['carbs', t.carbs, s.carbTarget, 'g'], ['fat', t.fat, s.fatTarget, 'g'], ['fiber', t.fiber, s.fiberTarget, 'g'], ['sodium', t.sodium, s.sodiumMax, 'mg']]
      .map(([l, v, tg, u]) => l + ' ' + (v == null ? 0 : v) + ' of ' + tg + ' ' + u).join(', '));
    const p = CT.pace(t, s, now);
    let pace;
    if (!st.loaded) pace = 'Loading your day…';
    else if (p.status === 'early') pace = 'Your eating day starts around ' + s.wakeHour + ':00.';
    else if (p.status === 'behind' && CT.goalOf(s) === 'cut') pace = fmt(left) + ' kcal left today. Next meal up to about ' + fmt(p.nextMealKcal) + ' kcal' + (p.nextMealProtein ? ', with about ' + p.nextMealProtein + ' g protein.' : '. Protein covered.');
    else if (p.status === 'behind') pace = 'Behind pace by ' + fmt(p.behindBy) + ' kcal. Next meal around ' + fmt(p.nextMealKcal) + ' kcal' + (p.nextMealProtein ? ' and ' + p.nextMealProtein + ' g protein' : '') + ' keeps you on target.';
    else if (left < -s.kcalTarget * 0.05) pace = 'Over target by ' + fmt(-left) + ' kcal today.' + (p.proteinLeft ? ' ' + p.proteinLeft + ' g protein still to go.' : '');
    else if (left <= 0) pace = 'Target reached for today.' + (p.proteinLeft ? ' ' + p.proteinLeft + ' g protein still to go.' : ' Protein covered too.');
    else if (p.status === 'ahead') pace = 'Ahead of pace. ' + fmt(left) + ' kcal left for the rest of the day.';
    else pace = 'On pace. ' + (p.proteinLeft ? p.proteinLeft + ' g protein still to go.' : 'Protein covered.');
    $('pace').textContent = pace;

    renderQueue();
    // pending
    const pw = $('pendingWrap');
    if (st.pending) {
      const P = st.pending;
      pw.classList.remove('hidden');
      pw.innerHTML = '<div class="meal fresh"><div class="row">' + P.thumbs.map(u => '<img src="' + esc(u) + '" alt="" style="width:64px;height:64px;object-fit:cover;border-radius:12px">').join('') +
        '<div>' + (P.failed ? '<span class="warn">' + esc(P.msg) + '</span>' : '<span class="spin" aria-hidden="true"></span> ' + esc(P.msg)) + '</div></div>' +
        (P.failed ? '<div class="row" style="margin-top:10px">' + (P.retry ? '<button class="btn pri sm" type="button" id="pRetry">Try again</button>' : '') + '<button class="btn sm" type="button" id="pMan">Enter numbers</button><button class="btn ghost sm" type="button" id="pX">Dismiss</button></div>' : '') + '</div>';
      if (P.failed) {
        if (P.retry) $('pRetry').onclick = P.retry;
        $('pMan').onclick = () => { st.pending = null; render(); openSheet('sMan'); };
        $('pX').onclick = () => { st.pending = null; render(); };
      }
    } else { pw.classList.add('hidden'); pw.innerHTML = ''; }

    // duplicate notice
    const dn = st.dupNotice && st.meals.find(m => m.id === st.dupNotice.newId);
    const old = st.dupNotice && st.meals.find(m => m.id === st.dupNotice.oldId);
    let ban = $('dupBan');
    if (dn && old) {
      if (!ban) { ban = document.createElement('div'); ban.id = 'dupBan'; ban.className = 'banner'; $('meals').before(ban); }
      ban.innerHTML = 'This looks like <b>' + esc(old.name) + '</b>, already logged at ' + esc(old.time) + (old.source === 'chat' ? ' from chat' : '') + '. <div class="row" style="margin-top:8px"><button class="btn pri sm" type="button" id="dupMerge">Same meal: keep the new one</button><button class="btn sm" type="button" id="dupKeep">Different meals</button></div>';
      $('dupMerge').onclick = async () => {
        const merged = Object.assign({}, dn, { details: [old.details, dn.details].filter(Boolean).join('\n'), photos: (old.photos || []).concat(dn.photos || []), photoHashes: (old.photoHashes || []).concat(dn.photoHashes || []) });
        st.dupNotice = null; await store.saveMeal(merged); await store.deleteMeal(old.id); toast('Merged into one meal.');
      };
      $('dupKeep').onclick = () => { st.dupNotice = null; render(); };
    } else if (ban) { ban.remove(); }

    // regulars
    const regs = CT.regulars(st.meals);
    $('regWrap').classList.toggle('hidden', !regs.length);
    $('regs').innerHTML = regs.map(g0 => '<button type="button" class="chip" data-reg="' + esc(g0.latest.id) + '">' + esc(g0.latest.name) + ' · ' + fmt(g0.latest.kcal) + '</button>').join('');

    const todays = st.meals.filter(m => m.day === today).sort((a, b) => b.ts - a.ts);
    renderList($('meals'), todays, st.freshId);
    $('sync').textContent = st.db ? '' : 'Saved on this device only';

    renderWeek(today); renderRefs(); renderTargets(); renderProfile();
  }

  const STATUS_WORD = { hit: 'on target', over: 'over target', under: 'under target' };
  // e.g. "1,900 kcal · 95 g protein · 900 kcal under target, 40 g protein short"
  function dayTotalText(day) {
    const s = st.settings, t = CT.dayTotals(st.meals, day);
    if (!t.count) return 'Nothing logged this day.';
    const gap = t.kcal - s.kcalTarget, notes = [];
    const cut = CT.goalOf(s) === 'cut', floor = CT.safeMin(s);
    if (Math.abs(gap) <= s.kcalTarget * 0.1) notes.push(gap === 0 ? 'calories on target' : 'calories on target (' + (gap > 0 ? '+' : '−') + fmt(Math.abs(gap)) + ')');
    else if (gap < 0 && cut) notes.push(fmt(-gap) + ' kcal under target, ' + (t.kcal >= floor ? 'fine on a cut' : 'below your safe minimum of ' + fmt(floor)));
    else notes.push(fmt(Math.abs(gap)) + ' kcal ' + (gap > 0 ? 'over' : 'under') + ' target');
    if (t.protein < s.proteinMin) notes.push((s.proteinMin - t.protein) + ' g protein short');
    else notes.push('protein covered');
    return fmt(t.kcal) + ' kcal · ' + t.protein + ' g protein · ' + notes.join(', ');
  }
  function weekKey(w) {
    const s = st.settings, k = c => '<span class="key" style="background:var(' + c + ')"></span>';
    const pre = 'Tap a day to see its meals. The line on each bar is your calorie target. ';
    if (w.goal === 'cut') return pre + k('--ok') + 'On target: protein at least ' + s.proteinMin + ' g and calories anywhere from your safe minimum (' + fmt(w.band.lo) + ') to 10% over target. ' +
      k('--tom') + 'Under: too little protein, or calories below the safe minimum. ' + k('--over') + 'Over: calories more than 10% above target.';
    return pre + k('--ok') + 'On target: calories within 10% and protein at least ' + s.proteinMin + ' g. ' +
      k('--tom') + 'Under: too few calories or too little protein. ' + k('--over') + 'Over: calories more than 10% above target.';
  }
  function renderWeek(today) {
    const s = st.settings, w = CT.weekSummary(st.meals, s, today);
    const keyHtml = weekKey(w);
    if ($('wkey').innerHTML !== keyHtml) $('wkey').innerHTML = keyHtml;
    const dname = d => CT.fromLocal(d, '12:00').toLocaleDateString(undefined, { weekday: 'short' });
    const dlong = d => CT.fromLocal(d, '12:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' });
    const gw = ({ bulk: 'bulk', cut: 'cut', maintain: 'maintenance' })[(s.profile && s.profile.goal) || 'bulk'];
    $('weekH').textContent = w.loggedDays < 3 ? 'This week' : w.onTrack ? 'You are hitting your ' + gw + ' target'
      : w.avgKcal > w.band.hi ? 'Above your ' + gw + ' target this week'
      : w.avgKcal < w.band.lo ? 'Below your ' + gw + ' target this week'
      : 'Calories on track, protein short this week';
    $('wstats').innerHTML = [
      ['Average calories', fmt(w.avgKcal), 'target ' + fmt(s.kcalTarget)],
      ['Average protein', w.avgProtein + ' g', 'target ' + s.proteinMin + '–' + s.proteinMax + ' g'],
      ['Days on target', w.hitDays + ' of 7', w.loggedDays + (w.loggedDays === 1 ? ' day logged' : ' days logged')],
      ['Best day', w.best ? dname(w.best.day) + ' · ' + fmt(w.best.kcal) : '—', w.worst ? 'furthest off: ' + dname(w.worst.day) + ' · ' + fmt(w.worst.kcal) : '']
    ].map(x => '<div class="stat"><span class="small muted">' + x[0] + '</span><b>' + esc(x[1]) + '</b><span class="small muted">' + esc(x[2]) + '</span></div>').join('');
    const an = w.avgNut || {};
    const nutAvg = NUT_LABEL.filter(([k]) => an[k] != null).map(([k, l, u]) => l.toLowerCase() + ' ' + fmt(an[k]) + u);
    $('wnut').textContent = nutAvg.length ? 'Daily averages: ' + nutAvg.join(', ') + '. Targets: carbs ' + s.carbTarget + ' g, fat ' + s.fatTarget + ' g, fiber at least ' + s.fiberTarget + ' g, sodium under ' + fmt(s.sodiumMax) + ' mg.' : '';
    const max = Math.max(s.kcalTarget * 1.25, ...w.days.map(d => d.kcal));
    $('wbars').innerHTML = w.days.map(d => '<button type="button" class="wd" data-day="' + d.day + '" aria-pressed="' + (st.weekDay === d.day) + '" aria-label="' + esc(dlong(d.day)) + ': ' + fmt(d.kcal) + ' kcal, ' + d.protein + ' g protein' + (d.status === 'empty' ? ', nothing logged' : ', ' + STATUS_WORD[d.status]) + '">' +
      '<span>' + esc(dname(d.day)) + '</span><span class="track"><span class="fill ' + d.status + '" style="width:' + (d.kcal / max * 100) + '%"></span><span class="goal" style="left:' + (s.kcalTarget / max * 100) + '%"></span></span>' +
      '<b>' + fmt(d.kcal) + '<br><span class="small muted">' + d.protein + ' g</span></b></button>').join('');
    const dm = $('dayMeals');
    if (st.weekDay) {
      const list = st.meals.filter(m => m.day === st.weekDay).sort((a, b) => b.ts - a.ts);
      if (!dm.querySelector('h3') || dm.dataset.day !== st.weekDay) {
        dm.innerHTML = '<h3 style="margin:18px 0 2px">' + esc(dlong(st.weekDay)) + '</h3><p class="small" id="dayTot" style="margin:0 0 10px"></p><div id="dayList"></div>'; dm.dataset.day = st.weekDay;
      }
      $('dayTot').textContent = dayTotalText(st.weekDay);
      renderList($('dayList'), list, null);
    } else dm.innerHTML = '';
  }

  function renderRefs() {
    const card = r => '<div class="ref">' + (r.photo ? '<img src="' + esc(photoUrl(r.photo)) + '" alt="' + esc(r.name) + '">' : '') +
      '<b>' + esc(r.name) + '</b><div class="small muted">' + r.lengthMm + ' mm' + (r.widthMm && r.widthMm !== r.lengthMm ? ' × ' + r.widthMm + ' mm' : r.kind === 'coin' ? ' across' : '') + '</div>' +
      (r.builtin ? '' : '<button type="button" class="btn ghost sm" data-delref="' + esc(r.id) + '">Delete</button>') + '</div>';
    $('stdRefs').innerHTML = CT.BUILTIN_REFS.map(card).join('');
    $('myRefs').innerHTML = st.refs.length ? st.refs.map(card).join('') : '<div class="empty" style="grid-column:1/-1">None yet. A fork, your phone or the back of a gym card make good references.</div>';
  }

  let targetsDirty = false;
  function renderTargets() {
    if (targetsDirty || document.activeElement && $('tform').contains(document.activeElement)) return;
    const s = st.settings;
    $('tK').value = s.kcalTarget; $('tPmin').value = s.proteinMin; $('tPmax').value = s.proteinMax;
    $('tC').value = s.carbTarget; $('tF').value = s.fatTarget; $('tFi').value = s.fiberTarget; $('tNa').value = s.sodiumMax;
    $('tWake').value = s.wakeHour; $('tSleep').value = s.sleepHour; $('tDay').value = s.dayStartHour;
    $('tPhotos').checked = !!s.keepPhotos; $('tText').value = String(s.textScale || 1);
    $('storeNote').textContent = (st.db ? 'Your log is saved to this page and follows you to any device where you open it.' : 'Your log is saved in this browser only.') +
      (st.sample ? '' : ' Estimates from photos are unavailable in this view; describing or entering numbers still works.') + (tz ? ' Times use your timezone, ' + tz + '.' : '');
  }

  // ---------- profile & recommendation ----------
  const RATE_TEXT = {
    bulk: { gentle: 'Gentle: 5% over maintenance', standard: 'Standard: 10% over', aggressive: 'Aggressive: 15% over' },
    cut: { gentle: 'Gentle: 10% under maintenance', standard: 'Standard: 20% under', aggressive: 'Aggressive: 25% under' },
    maintain: { gentle: 'Not used when maintaining', standard: 'Not used when maintaining', aggressive: 'Not used when maintaining' }
  };
  const GOAL_WORD = { bulk: 'bulk', cut: 'cut', maintain: 'maintenance' };
  $('pAct').innerHTML = Object.keys(CT.ACTIVITY).map(k => '<option value="' + k + '"' + (k === 'moderate' ? ' selected' : '') + '>' + esc(CT.ACTIVITY[k].label) + '</option>').join('');
  let profDirty = false, profFilled = false, profTimer = null;
  const num = id => { const v = $(id).value.trim(); return v === '' ? null : Number(v); };
  function readProfile() {
    const us = $('pUnits').value === 'us';
    const w = num('pW'), cm = num('pHcm'), ft = num('pFt'), inch = num('pIn');
    return {
      goal: $('pGoal').value, rate: $('pRate').value, units: us ? 'us' : 'metric', sex: $('pSex').value,
      age: num('pAge'), activity: $('pAct').value, bodyFat: num('pBf'),
      weightKg: w == null ? null : Math.round((us ? w * CT.LB : w) * 10) / 10,
      heightCm: us ? (ft == null ? null : Math.round(((ft * 12) + (inch || 0)) * CT.IN)) : cm
    };
  }
  function setUnits(us) {
    $('hMetric').classList.toggle('hidden', us); $('hUs').classList.toggle('hidden', !us);
    $('pWl').textContent = us ? 'Weight (lb)' : 'Weight (kg)';
  }
  function fillProfile(p) {
    const us = p.units === 'us';
    $('pGoal').value = p.goal || 'bulk'; $('pRate').value = p.rate || 'standard'; $('pUnits').value = us ? 'us' : 'metric';
    $('pSex').value = p.sex || 'male'; $('pAge').value = p.age ?? ''; $('pAct').value = p.activity || 'moderate';
    $('pBf').value = p.bodyFat ?? '';
    $('pW').value = p.weightKg == null ? '' : us ? Math.round(p.weightKg / CT.LB * 10) / 10 : p.weightKg;
    if (p.heightCm != null) {
      const totalIn = p.heightCm / CT.IN;
      $('pHcm').value = Math.round(p.heightCm);
      $('pFt').value = Math.floor(totalIn / 12); $('pIn').value = Math.round((totalIn % 12) * 2) / 2;
    }
    setUnits(us); rateLabels();
  }
  function rateLabels() {
    const g = $('pGoal').value;
    Array.from($('pRate').options).forEach(o => { o.textContent = RATE_TEXT[g][o.value]; });
    $('pRate').disabled = g === 'maintain';
  }
  function renderProfile() {
    const saved = st.settings.profile;
    if (!profFilled && !profDirty && saved) { fillProfile(saved); profFilled = true; }
    updateReco();
  }
  let lastReco = null, recoHtml = '';
  const setReco = h => { if (h !== recoHtml) { recoHtml = h; $('recoOut').innerHTML = h; } };
  function updateReco() {
    const p = readProfile(), r = CT.recommend(p);
    lastReco = r ? { r, p } : null;
    if (!r) {
      const miss = [['age', p.age], ['weight', p.weightKg], ['height', p.heightCm]].filter(x => x[1] == null).map(x => x[0]);
      setReco('<p class="small muted" style="margin-top:14px">' + (miss.length ? 'Add your ' + miss.join(', ').replace(/, ([^,]*)$/, ' and $1') + ' to see a recommendation.' : 'Check the numbers: age 13–100, weight and height in a normal human range.') + '</p>');
      return;
    }
    const us = p.units === 'us', s = st.settings;
    const wk = us ? (r.weeklyKg / CT.LB).toFixed(2).replace(/0$/, '') + ' lb' : r.weeklyKg.toFixed(2).replace(/0$/, '') + ' kg';
    const rateWord = p.goal === 'maintain' ? 'no change from maintenance' : RATE_TEXT[p.goal][p.rate].split(': ')[1].replace(' maintenance', '');
    const basis = r.proteinBasis === 'lean' ? 'per kg of your lean mass (' + (us ? Math.round(r.lbm / CT.LB) + ' lb' : r.lbm + ' kg') + ')'
      : r.proteinBasis === 'reference' ? 'per kg of a healthy-range reference weight (' + (us ? Math.round(r.refWeight / CT.LB) + ' lb' : r.refWeight + ' kg') + '), since total weight would overstate it'
      : 'per kg of body weight';
    const pr = r.proteinBasis === 'lean' ? (p.goal === 'cut' ? [2.3, 3.1] : [2.0, 2.6]) : (p.goal === 'cut' ? [1.8, 2.2] : [1.6, 2.0]);
    const per = pr[0] + '–' + pr[1] + ' g';
    const perLb = us ? ', which is ' + (pr[0] * CT.LB).toFixed(1) + '–' + (pr[1] * CT.LB).toFixed(1) + ' g per lb' : '';
    const same = s.kcalTarget === r.kcal && s.proteinMin === r.proteinMin && s.proteinMax === r.proteinMax && s.carbTarget === r.carbTarget && s.fatTarget === r.fatTarget && s.fiberTarget === r.fiberTarget;
    setReco('<div class="rec"><div class="nums"><div><span class="small">Daily calories</span><b>' + fmt(r.kcal) + '</b></div><div><span class="small">Protein</span><b>' + r.proteinMin + '–' + r.proteinMax + ' g</b></div></div><ul>' +
      '<li>Resting burn: ' + fmt(r.bmr) + ' kcal, ' + (r.method === 'katch' ? 'from your lean mass (Katch-McArdle), which is more accurate because you gave body fat.' : 'from weight, height, age and sex (Mifflin-St Jeor). Adding body fat % makes this more accurate.') + '</li>' +
      '<li>Maintenance at your activity level: ' + fmt(r.tdee) + ' kcal.</li>' +
      '<li>' + (p.goal === 'maintain' ? 'Maintaining: target equals maintenance.' : GOAL_WORD[p.goal][0].toUpperCase() + GOAL_WORD[p.goal].slice(1) + ', ' + rateWord + ': expect about ' + (r.weeklyKg > 0 ? '+' : '') + wk.replace('-', '−') + ' a week.') + '</li>' +
      '<li>Protein: ' + per + ' ' + basis + perLb + '.</li>' +
      '<li>Carbs ' + r.carbTarget + ' g and fat ' + r.fatTarget + ' g: fat at 25% of calories' + (r.fatTarget * 9 > r.kcal * 0.26 ? ' (raised to 0.6 g per kg of body weight)' : '') + ', carbs fill the rest. Fiber at least ' + r.fiberTarget + ' g; sodium under 2,300 mg.</li>' +
      (r.floored ? '<li class="warn">This pace would go below a safe minimum, so the target is held at ' + fmt(r.kcal) + ' kcal. Consider a gentler pace.</li>' : '') +
      (r.minor ? '<li class="warn">Under 18: please set targets with a doctor or dietitian rather than this calculator.</li>' : '') +
      '</ul><div class="row"><button class="btn pri" type="button" id="useReco"' + (same ? ' disabled' : '') + '>' + (same ? 'These are your targets' : 'Use these targets') + '</button>' +
      (same ? '' : '<span class="small muted">Now: ' + fmt(s.kcalTarget) + ' kcal, ' + s.proteinMin + '–' + s.proteinMax + ' g</span>') + '</div>' +
      '<p class="small muted">Formulas are a starting point and can be off by 10% for any one person. After 2–3 weeks, compare your weight trend with the expected change and adjust by 100–200 kcal. Not medical advice: check with a doctor if you are pregnant, under 18 or managing a health condition.</p></div>');
  }
  function saveProfileSoon() {
    clearTimeout(profTimer);
    profTimer = setTimeout(() => {
      const p = readProfile();
      if (!CT.recommend(p)) return;
      if (JSON.stringify(p) === JSON.stringify(st.settings.profile)) return;
      store.saveSettings(Object.assign({}, st.settings, { profile: p }));
    }, 1200);
  }
  $('pform').addEventListener('input', e => {
    profDirty = true;
    if (e.target.id === 'pGoal') rateLabels();
    if (e.target.id === 'pUnits') {
      // Convert what is already typed so switching units keeps the same person.
      const us = e.target.value === 'us', w = num('pW');
      if (w != null) $('pW').value = Math.round((us ? w / CT.LB : w * CT.LB) * 10) / 10;
      if (us && num('pHcm') != null) { const t = num('pHcm') / CT.IN; $('pFt').value = Math.floor(t / 12); $('pIn').value = Math.round((t % 12) * 2) / 2; }
      if (!us && num('pFt') != null) $('pHcm').value = Math.round((num('pFt') * 12 + (num('pIn') || 0)) * CT.IN);
      setUnits(us);
    }
    updateReco(); saveProfileSoon();
  });
  $('pform').addEventListener('change', e => { if (e.target.tagName === 'SELECT') $('pform').dispatchEvent(new Event('input')); });
  $('pform').addEventListener('submit', e => e.preventDefault());
  document.addEventListener('click', async e => {
    if (!e.target.closest('#useReco') || !lastReco) return;
    const { r, p } = lastReco;
    clearTimeout(profTimer); targetsDirty = false;
    await store.saveSettings(Object.assign({}, st.settings, { kcalTarget: r.kcal, proteinMin: r.proteinMin, proteinMax: r.proteinMax,
      carbTarget: r.carbTarget, fatTarget: r.fatTarget, fiberTarget: r.fiberTarget, sodiumMax: r.sodiumMax, profile: p }));
    toast('Targets set: ' + fmt(r.kcal) + ' kcal, ' + r.proteinMin + '–' + r.proteinMax + ' g protein, ' + r.carbTarget + ' g carbs and ' + r.fatTarget + ' g fat a day.');
  });
  rateLabels();

  // ---------- routing ----------
  const ROUTES = ['today', 'week', 'refs', 'targets'];
  function route() {
    const r = location.hash.slice(1);
    st.route = ROUTES.includes(r) ? r : 'today';
    ROUTES.forEach(x => { $('v-' + x).hidden = x !== st.route; });
    document.querySelectorAll('nav a').forEach(a => { if (a.dataset.r === st.route) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    snap();
  }
  addEventListener('hashchange', route);

  // ---------- toast & sheets ----------
  let toastTimer = null, toastFn = null;
  function toast(msg, act, fn) {
    $('toastMsg').textContent = msg;
    const b = $('toastAct');
    b.classList.toggle('hidden', !act); b.textContent = act || ''; toastFn = fn || null;
    $('toast').hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').hidden = true; }, act ? 9000 : 5000);
  }
  $('toastAct').onclick = () => { $('toast').hidden = true; if (toastFn) toastFn(); };
  $('toastX').onclick = () => { $('toast').hidden = true; };

  let lastFocus = null;
  function openSheet(id) {
    lastFocus = document.activeElement;
    $(id).hidden = false;
    const f = $(id).querySelector('input:not([type=file]):not(.hidden),textarea,button.btn');
    if (f) f.focus();
  }
  function closeSheets() {
    document.querySelectorAll('.sheet').forEach(s => { s.hidden = true; });
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  document.querySelectorAll('.sheet').forEach(s => {
    s.addEventListener('click', e => { if (e.target === s || e.target.closest('[data-close]')) closeSheets(); });
  });
  addEventListener('keydown', e => { if (e.key === 'Escape') closeSheets(); });

  // ---------- food search & barcode ----------
  // A "food" here is one serving: {name, brand, serving, kcal, protein, carbs, fat, fiber, sugar, sodium, note, fromLog}.
  const FOOD_JSON = '{"name": "food name", "brand": "brand or restaurant, or empty", "serving": "serving size as printed or a common one, e.g. 1 medium (118 g)", "kcal": number, "protein": grams, "carbs": grams, "fat": grams, "fiber": grams, "sugar": grams, "sodium": milligrams, "note": "short caveat, or empty"}';
  const cleanFood = f => f && f.name && isFinite(Number(f.kcal)) ? Object.assign({
    name: String(f.name).slice(0, 80), brand: f.brand ? String(f.brand).slice(0, 60) : '', serving: String(f.serving || '1 serving').slice(0, 80),
    kcal: Math.max(0, Number(f.kcal) || 0), protein: Math.max(0, Number(f.protein) || 0), note: f.note ? String(f.note).slice(0, 140) : ''
  }, rawNut(f)) : null;
  // Per-serving values stay unrounded so that 1.5 servings is rounded once, after scaling.
  function rawNut(f) { const o = {}; CT.NUTRIENTS.forEach(k => { const v = f && f[k]; o[k] = v == null || v === '' || !isFinite(Number(v)) ? null : Math.max(0, Number(v)); }); return o; }
  const httpsOnly = list => (Array.isArray(list) ? list : []).filter(x => x && /^https:\/\//.test(String(x.url || ''))).slice(0, 4)
    .map(x => ({ url: String(x.url), title: String(x.title || x.url).slice(0, 80) }));
  const foodTitle = f => (f.brand && !f.name.toLowerCase().includes(f.brand.toLowerCase()) ? f.brand + ' ' : '') + f.name;

  // Results from the person's own log: each distinct meal once, latest version, best word match first.
  function logMatches(q) {
    const words = q.toLowerCase().split(/\s+/).filter(w => w.length > 1);
    if (!words.length) return [];
    const seen = new Set(), out = [];
    st.meals.slice().sort((a, b) => b.ts - a.ts).forEach(m => {
      const key = m.regularKey || CT.regularKey(m.name), name = m.name.toLowerCase();
      if (seen.has(key) || !words.every(w => name.includes(w))) return;
      seen.add(key);
      out.push(Object.assign({ name: m.name, brand: '', serving: 'your portion on ' + m.day.slice(5).replace('-', '/'), kcal: m.kcal, protein: m.protein, note: '', fromLog: true }, CT.nutrientsOf(m)));
    });
    return out.slice(0, 4);
  }
  function foodRow(f, i) {
    return '<button type="button" class="fres" data-i="' + i + '"><span><b>' + esc(foodTitle(f)) + '</b><span class="small muted">' + esc(f.serving) + (f.fromLog ? ' · from your log' : '') + '</span></span>' +
      '<span class="kc">' + fmt(CT.round10(f.kcal)) + '<small>kcal · ' + Math.round(f.protein) + ' g</small></span></button>';
  }
  const srcHtml = src => src.length ? '<p class="small muted src">Sources: ' + src.map(x => '<a href="' + esc(x.url) + '" target="_blank" rel="noopener noreferrer">' + esc(x.title) + '</a>').join(', ') + '</p>' : '';

  // The serving picker shared by search and barcode: choose how many servings, see the totals, log it.
  function showPick(el, f, sources, via, extra) {
    const P = el.id; // ids are per sheet, so the search and barcode pickers never share one
    el.innerHTML = '<div class="pick"><h3>' + esc(foodTitle(f)) + '</h3><div class="small muted">Per serving: ' + esc(f.serving) + '</div>' +
      (f.note ? '<div class="note muted">' + esc(f.note) + '</div>' : '') +
      '<label class="lbl" for="' + P + 'N">Servings</label><div class="step"><button type="button" data-d="-0.25" aria-label="Fewer servings">−</button>' +
      '<input type="number" id="' + P + 'N" inputmode="decimal" min="0.25" max="20" step="0.25" value="1"><button type="button" data-d="0.25" aria-label="More servings">+</button></div>' +
      '<p class="small" id="' + P + 'Tot" aria-live="polite" style="margin:10px 0 0"></p>' + srcHtml(sources || []) +
      '<div class="row" style="margin-top:10px"><button type="button" class="btn pri" id="' + P + 'Log">Log it</button>' + (extra || '') + '</div></div>';
    const n = () => Math.max(0.25, Math.min(20, Number(el.querySelector('#' + P + 'N').value) || 1));
    const tot = () => {
      const k = n(), x = rawNut(f);
      el.querySelector('#' + P + 'Tot').textContent = fmt(CT.round10(f.kcal * k)) + ' kcal · ' + Math.round(f.protein * k) + ' g protein' +
        NUT_LABEL.filter(([key]) => x[key] != null).map(([key, l, u]) => ' · ' + l.toLowerCase() + ' ' + fmt(key === 'sodium' ? CT.round10(x[key] * k) : Math.round(x[key] * k)) + u).join('');
    };
    el.querySelectorAll('.step button').forEach(b => { b.onclick = () => { el.querySelector('#' + P + 'N').value = Math.max(0.25, Math.round((n() + Number(b.dataset.d)) * 4) / 4); tot(); }; });
    el.querySelector('#' + P + 'N').oninput = tot; tot();
    el.querySelector('#' + P + 'Log').onclick = async () => {
      const k = n(), x = rawNut(f);
      const scaled = {}; CT.NUTRIENTS.forEach(key => { scaled[key] = x[key] == null ? null : x[key] * k; });
      const portion = (k === 1 ? '' : k + ' × ') + f.serving;
      const est = CT.normalizeEstimate(Object.assign({
        name: foodTitle(f), confidence: f.fromLog ? 90 : via === 'barcode' ? 95 : 85,
        items: [Object.assign({ name: foodTitle(f), portion, kcal: f.kcal * k, protein: f.protein * k }, scaled)],
        kcal: f.kcal * k, protein: f.protein * k, assumptions: 'Serving: ' + portion + (f.note ? '. ' + f.note : '')
      }, scaled));
      const meal = Object.assign(newMealBase(new Date()), est, { details: $('draft').value.trim(), source: 'app', via });
      if (extra && st.lastBarcode) meal.barcode = st.lastBarcode;
      meal.regularKey = CT.regularKey(meal.name);
      closeSheets();
      await finishLog(meal, true);
    };
    const first = el.querySelector('#' + P + 'N'); if (first) first.focus();
  }

  let foodList = [], foodSources = [], foodSeq = 0, lastFoodPart = null;
  function showFoods(claudePart) {
    const local = logMatches($('foodQ').value);
    foodList = local.concat(claudePart && claudePart.list || []);
    foodSources = claudePart && claudePart.sources || [];
    $('foodRes').innerHTML = (local.length ? '<h3 style="margin:14px 0 0">From your log</h3>' + local.map(foodRow).join('') : '') +
      (claudePart ? claudePart.html : '');
  }
  $('foodQ').addEventListener('input', () => showFoods(null));
  async function searchFoods(web) {
    const q = $('foodQ').value.trim(); if (!q) return;
    const seq = ++foodSeq;
    if (!st.sample) { showFoods({ html: '<p class="small muted" style="margin-top:12px">Search needs Claude, which is not available in this view. Use Enter numbers instead.</p>' }); return; }
    showFoods({ html: '<p class="small" style="margin-top:14px"><span class="spin"></span> ' + (web ? 'Searching the web…' : 'Searching…') + '</p>' });
    const prompt = ['You are a nutrition database for a food log. Find foods matching this search: ' + JSON.stringify(q.slice(0, 120)),
      'Return up to 6 matches, most likely first: the plain food in its common serving sizes (for example 1 medium, 100 g, 1 cup), and branded or restaurant items when the search names a brand or restaurant.',
      'Use standard reference values: USDA FoodData Central for generic foods, the maker\'s or restaurant\'s published nutrition for branded items. Do not invent a branded product you do not know; if a value is uncertain, say so in note.',
      web ? 'Search the web for branded or restaurant items to get their published numbers.' : '',
      'Reply with JSON only: {"results": [' + FOOD_JSON + '], "sources": [{"title": "...", "url": "https://..."}] (pages you used, or [])}'].filter(Boolean).join('\n');
    try {
      const opts = { modelTier: 'default' };
      if (web) { opts.webSearch = true; opts.cache = false; }
      const r = await st.sample.json(prompt, opts);
      if (seq !== foodSeq) return;
      const list = (r && Array.isArray(r.results) ? r.results : []).map(cleanFood).filter(Boolean).slice(0, 6);
      const start = logMatches(q).length;
      const more = !web && st.webOK ? '<button type="button" class="btn sm" id="foodWeb" style="margin-top:10px">Not here? Search the web</button>' : '';
      showFoods(lastFoodPart = { list, sources: httpsOnly(r && r.sources),
        html: (list.length ? '<h3 style="margin:16px 0 0">' + (web ? 'From the web' : 'Foods') + '</h3>' + list.map((f, i) => foodRow(f, start + i)).join('') : '<p class="small muted" style="margin-top:12px">Nothing found. Try other words, or Describe it instead.</p>') + more });
    } catch (e) {
      if (seq === foodSeq) showFoods({ html: '<p class="small warn" style="margin-top:12px">' + esc(errText(e)) + '</p>' });
    }
  }
  $('fFood').onsubmit = e => { e.preventDefault(); searchFoods(false); };
  $('foodRes').addEventListener('click', e => {
    if (e.target.closest('#foodWeb')) { searchFoods(true); return; }
    if (e.target.closest('#foodBack')) { showFoods(lastFoodPart); return; }
    const b = e.target.closest('.fres'); if (!b) return;
    const f = foodList[Number(b.dataset.i)]; if (!f) return;
    showPick($('foodRes'), f, f.fromLog ? [] : foodSources, 'search', '');
    $('foodRes').querySelector('.row').insertAdjacentHTML('beforeend', '<button type="button" class="btn ghost" id="foodBack">Back to results</button>');
  });
  $('bFood').onclick = () => { lastFoodPart = null; $('foodQ').value = ''; $('foodRes').innerHTML = ''; foodSeq++; openSheet('sFood'); setTimeout(() => $('foodQ').focus(), 50); };

  // Barcode: read the digits from a photo, then look the product up (with web search where allowed).
  const barMsg = (html) => { $('barOut').innerHTML = html; };
  const labelBtn = '<button type="button" class="btn" id="barLabel">Photograph the nutrition label instead</button>';
  async function lookupBarcode(code, seen) {
    st.lastBarcode = code;
    barMsg('<p class="small" style="margin-top:14px"><span class="spin"></span> Looking up ' + esc(code) + '…</p>');
    const prompt = ['Look up the packaged food with barcode (EAN/UPC) ' + code + (seen ? '. The photo of the pack also shows: ' + JSON.stringify(String(seen).slice(0, 80)) : '') + '.',
      st.webOK ? 'Search the web for this exact barcode (Open Food Facts, the maker\'s site, retailers) and read its nutrition label.' : 'Use what you know about this exact barcode.',
      'Give nutrition per serving as printed on the label; if only per 100 g is known, use 100 g as the serving.',
      'If you cannot confirm this exact barcode, set "found" to false. Never substitute a different product.',
      'Reply with JSON only: {"found": true|false, "product": ' + FOOD_JSON + ' or null, "sources": [{"title": "...", "url": "https://..."}]}'].join('\n');
    try {
      const opts = { modelTier: 'default', cache: false };
      if (st.webOK) opts.webSearch = true;
      const r = await st.sample.json(prompt, opts);
      const f = r && r.found ? cleanFood(r.product) : null;
      if (!f) { barMsg('<p class="small" style="margin-top:14px">Could not find barcode ' + esc(code) + '. Check the number, or log it from the nutrition label: Plate reads labels from a photo.</p><div class="row">' + labelBtn + '</div>'); return; }
      if (!st.webOK) f.note = (f.note ? f.note + ' ' : '') + 'From Claude\'s memory, not a web lookup: check it against the pack.';
      showPick($('barOut'), f, httpsOnly(r.sources), 'barcode', ' ');
    } catch (e) { barMsg('<p class="small warn" style="margin-top:14px">' + esc(errText(e)) + '</p>'); }
  }
  $('barSnap').onclick = () => { $('barCam').value = ''; $('barCam').click(); };
  $('barCam').onchange = async e => {
    const file = e.target.files && e.target.files[0]; if (!file) return;
    if (!st.sample || !st.imagesOK) { barMsg('<p class="small muted" style="margin-top:12px">Reading photos is not available here. Type the number instead.</p>'); return; }
    barMsg('<p class="small" style="margin-top:14px"><span class="spin"></span> Reading the barcode…</p>');
    try {
      const img = await shrink(await loadImage(file), 1600, 0.85);
      const r = await st.sample.json('Read the barcode in this photo. Give the digits printed under the bars (EAN-13, UPC-A or EAN-8), with no spaces, and the product name if any packaging text is readable. Reply with JSON only: {"code": "digits or empty if unreadable", "name": "product name or empty"}', { images: [img], modelTier: 'default', cache: false });
      const code = String(r && r.code || '').replace(/\D/g, '');
      if (code.length < 8) {
        barMsg('<p class="small" style="margin-top:14px">Could not read the barcode. Try again closer and in good light, or type the number above.</p>' + (r && r.name ? '<p class="small muted">It looks like ' + esc(String(r.name).slice(0, 80)) + '.</p>' : ''));
        return;
      }
      $('barNum').value = code;
      await lookupBarcode(code, r.name);
    } catch (err) { barMsg('<p class="small warn" style="margin-top:14px">' + esc(errText(err)) + '</p>'); }
  };
  $('fBar').onsubmit = e => {
    e.preventDefault();
    const code = $('barNum').value.replace(/\D/g, '');
    if (code.length < 8 || code.length > 14) { barMsg('<p class="small warn" style="margin-top:12px">A barcode number has 8 to 14 digits.</p>'); return; }
    if (!st.sample) { barMsg('<p class="small muted" style="margin-top:12px">Lookups need Claude, which is not available in this view.</p>'); return; }
    lookupBarcode(code, '');
  };
  $('barOut').addEventListener('click', e => { if (e.target.closest('#barLabel')) { closeSheets(); $('draft').value = ($('draft').value ? $('draft').value + '\n' : '') + 'Photo of the nutrition label'; $('cam').value = ''; $('cam').click(); } });
  $('bBar').onclick = () => { $('barNum').value = ''; barMsg(''); openSheet('sBar'); };

  // ---------- capture controls ----------
  $('shutter').onclick = () => { $('cam').value = ''; $('cam').click(); };
  $('bGal').onclick = () => { $('gal').value = ''; $('gal').click(); };
  $('cam').onchange = e => logPhotos(Array.from(e.target.files || []));
  $('gal').onchange = e => {
    // Photos chosen together are one meal, so the burst window does not merge them into an older meal.
    st.lastPhotoMeal = null; logPhotos(Array.from(e.target.files || []));
  };
  $('bDesc').onclick = () => openSheet('sDesc');
  $('bMan').onclick = () => openSheet('sMan');
  $('bRef').onclick = () => { location.hash = '#refs'; openRef(); };
  $('bRef2').onclick = openRef;
  $('fDesc').onsubmit = e => { e.preventDefault(); const t = $('descText').value.trim(); if (!t) return; closeSheets(); $('descText').value = ''; logText(t); };
  $('fMan').onsubmit = async e => {
    e.preventDefault();
    const now = new Date();
    const m = Object.assign(newMealBase(now), CT.normalizeEstimate({ name: $('mName').value.trim(), kcal: +$('mK').value, protein: +$('mP').value,
      carbs: num('mC'), fat: num('mF'), fiber: num('mFi'), sugar: num('mS'), sodium: num('mNa'), confidence: 100 }),
      { details: $('draft').value.trim(), source: 'app', manual: true });
    m.regularKey = CT.regularKey(m.name);
    closeSheets(); $('fMan').reset();
    await finishLog(m, true);
  };

  // drafts survive a republish or reload
  let draftTimer = null;
  $('draft').addEventListener('input', () => { clearTimeout(draftTimer); draftTimer = setTimeout(snap, 400); });

  // ---------- meal card actions (delegated) ----------
  const detTimers = new Map();
  function mealOf(el) { const c = el.closest('.meal[data-id]'); return c && st.meals.find(m => m.id === c.dataset.id); }
  document.addEventListener('click', async e => {
    const reg = e.target.closest('[data-reg]');
    if (reg) { const m = st.meals.find(x => x.id === reg.dataset.reg); if (m) repeatMeal(m); return; }
    const wd = e.target.closest('.wd');
    if (wd) { st.weekDay = st.weekDay === wd.dataset.day ? null : wd.dataset.day; render(); return; }
    const dr = e.target.closest('[data-delref]');
    if (dr) { const r = st.refs.find(x => x.id === dr.dataset.delref); if (r) { await store.deleteRef(r.id); toast('Deleted ' + r.name + '.', 'Undo', () => store.saveRef(r)); } return; }
    const b = e.target.closest('button[data-a]');
    if (!b) return;
    const m = mealOf(b); if (!m) return;
    const a = b.dataset.a;
    if (a === 'recount') { await flushDetails(m.id); recount(st.meals.find(x => x.id === m.id)); }
    else if (a === 'angle') { pendingAngle = m.id; $('gal').value = ''; angleInput.click(); }
    else if (a === 'side') { pendingAngle = m.id; sideInput.value = ''; sideInput.click(); }
    else if (a === 'noside') { await store.saveMeal(Object.assign({}, m, { sideDone: true })); }
    else if (a === 'x') { const f = +b.dataset.f; changeMeal(m, CT.scaleMeal(m, f), f === 0.5 ? 'Half portion' : f === 2 ? 'Double portion' : '×' + f); }
    else if (a === 'add') { const it = CT.ADDONS[b.dataset.k]; changeMeal(m, CT.addItem(m, it), 'Added ' + it.name.toLowerCase()); }
    else if (a === 'repeat') repeatMeal(m);
    else if (a === 'del') { await store.deleteMeal(m.id); toast('Deleted ' + m.name + '.', 'Undo', () => store.saveMeal(m)); }
    else if (a === 'edit') openEdit(m);
    else if (a === 'drink') { st.freshId = null; render(); openSheet('sDesc'); $('descText').value = 'Drink: '; }
  });
  // Extra details under each meal save as you type; Recount uses them.
  document.addEventListener('input', e => {
    const el = e.target;
    if (el.dataset && el.dataset.a === 'det') {
      const m = mealOf(el); if (!m) return;
      clearTimeout(detTimers.get(m.id));
      detTimers.set(m.id, setTimeout(() => flushDetails(m.id), 700));
    }
    if (el.dataset && el.dataset.a === 'slide') { el.nextElementSibling.textContent = el.value + '%'; }
  });
  document.addEventListener('change', e => {
    const el = e.target;
    if (el.dataset && el.dataset.a === 'slide') {
      const m = mealOf(el); const f = +el.value / 100;
      if (m && f !== 1) changeMeal(m, CT.scaleMeal(m, f), 'Portion ' + el.value + '%');
    }
  });
  async function flushDetails(id) {
    clearTimeout(detTimers.get(id));
    const ta = document.getElementById('det-' + id), m = st.meals.find(x => x.id === id);
    if (!ta || !m || ta.value === (m.details || '')) return;
    await store.saveMeal(Object.assign({}, m, { details: ta.value }));
  }

  // add an angle to a specific saved meal
  const angleInput = document.createElement('input');
  angleInput.type = 'file'; angleInput.accept = 'image/*'; angleInput.multiple = true; angleInput.className = 'hidden';
  document.body.append(angleInput);
  let pendingAngle = null;
  // The side-photo request opens the camera straight away.
  const sideInput = document.createElement('input');
  sideInput.type = 'file'; sideInput.accept = 'image/*'; sideInput.setAttribute('capture', 'environment'); sideInput.className = 'hidden';
  document.body.append(sideInput);
  sideInput.onchange = () => { angleFiles(Array.from(sideInput.files || [])); sideInput.value = ''; };
  angleInput.onchange = () => { angleFiles(Array.from(angleInput.files || [])); angleInput.value = ''; };
  async function angleFiles(files) {
    const m = st.meals.find(x => x.id === pendingAngle);
    if (!m || !files.length) return;
    try { addAngles(m, await prepPhotos(files), false); } catch (e) { toast(errText(e)); }
  }

  // ---------- edit ----------
  let editing = null;
  function openEdit(m) {
    editing = m;
    $('eName').value = m.name; $('eK').value = m.kcal; $('eP').value = m.protein; $('eD').value = m.day; $('eT').value = m.time;
    [['eC', 'carbs'], ['eF', 'fat'], ['eFi', 'fiber'], ['eS', 'sugar'], ['eNa', 'sodium']].forEach(([id, k]) => { $(id).value = m[k] == null ? '' : m[k]; });
    openSheet('sEdit');
  }
  $('fEdit').onsubmit = async e => {
    e.preventDefault(); if (!editing) return;
    const m = editing, day = $('eD').value, time = $('eT').value;
    const kcal = CT.round10(+$('eK').value), protein = CT.roundG(+$('eP').value);
    const next = Object.assign({}, m, { name: $('eName').value.trim() || m.name, day, time, ts: CT.fromLocal(day, time).getTime() });
    if (kcal !== m.kcal || protein !== m.protein) {
      // A typed correction is taken at face value: items are scaled to match, the range is dropped.
      const f = m.kcal ? kcal / m.kcal : 1;
      next.items = (m.items || []).map(i => Object.assign({}, i, { kcal: CT.round10(i.kcal * f) }));
      Object.assign(next, { kcal, protein, kcalLow: null, kcalHigh: null, confidence: 100, uncertainty: '', corrected: true, confWhy: null, confRaise: null });
    }
    const typed = CT.nutrientsOf({ carbs: num('eC'), fat: num('eF'), fiber: num('eFi'), sugar: num('eS'), sodium: num('eNa') });
    if (CT.NUTRIENTS.some(k => typed[k] !== (m[k] == null ? null : m[k]))) Object.assign(next, typed, { corrected: true });
    next.regularKey = CT.regularKey(next.name);
    closeSheets(); editing = null;
    await changeMeal(m, next, 'Saved ' + next.name);
  };

  // ---------- references ----------
  let refBlob = null;
  function openRef() { refBlob = null; $('fRef').reset(); $('refPrev').classList.add('hidden'); $('refWarn').textContent = ''; openSheet('sRef'); }
  $('refPick').onclick = () => { $('refFile').value = ''; $('refFile').click(); };
  $('refFile').onchange = async e => {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    try {
      const img = await loadImage(f);
      refBlob = await shrink(img, 720, 0.75);
      $('refPrev').src = memUrl(refBlob); $('refPrev').classList.remove('hidden');
      $('refWarn').textContent = '';
      if (st.sample && st.imagesOK) {
        $('refWarn').textContent = 'Checking the photo for card numbers…';
        try {
          const r = await st.sample.json('This photo is a reference object for measuring food portions. Is any card number, name, barcode with personal data, face, document text or address readable in it? Reply JSON only: {"sensitive": true|false, "what": "short description or empty", "item": "what the object is, 1-3 words"}', { images: [refBlob], modelTier: 'default' });
          $('refWarn').textContent = r && r.sensitive ? 'Warning: ' + String(r.what || 'sensitive text') + ' is visible. Retake it with the blank side up.' : '';
          if (r && r.item && !$('rName').value) $('rName').value = String(r.item).slice(0, 40);
        } catch (e2) { $('refWarn').textContent = ''; }
      }
    } catch (err) { $('refWarn').textContent = errText(err); }
  };
  $('fRef').onsubmit = async e => {
    e.preventDefault();
    const L = +$('rL').value, W = +$('rW').value || null;
    if (!(L > 0)) return;
    const r = { id: uid(), name: $('rName').value.trim(), lengthMm: L, widthMm: W, kind: 'custom', photo: null, createdAt: Date.now() };
    if (refBlob && st.assets) { try { r.photo = (await st.assets.upload(refBlob)).id; } catch (e2) { /* saved without photo */ } }
    closeSheets();
    await store.saveRef(r);
    toast('Saved ' + r.name + ' (' + L + ' mm). Put it flat beside your plate.');
  };

  // ---------- targets ----------
  const hours = (sel, from, to) => { let h = ''; for (let i = from; i <= to; i++) h += '<option value="' + (i % 24) + '">' + String(i % 24).padStart(2, '0') + ':00</option>'; $(sel).innerHTML = h; };
  hours('tWake', 4, 12); hours('tSleep', 19, 26); hours('tDay', 0, 6);
  $('tform').addEventListener('input', () => { targetsDirty = true; });
  $('tFill').onclick = () => {
    const k = +$('tK').value || st.settings.kcalTarget, pm = ((+$('tPmin').value || 0) + (+$('tPmax').value || +$('tPmin').value || 0)) / 2;
    const w = st.settings.profile && st.settings.profile.weightKg;
    const m = CT.macroTargets(k, pm, w);
    $('tC').value = m.carbTarget; $('tF').value = m.fatTarget; $('tFi').value = m.fiberTarget; $('tNa').value = m.sodiumMax;
    targetsDirty = true;
    $('tMsg').textContent = 'Filled in. Press Save targets to keep them.';
  };
  $('tform').onsubmit = async e => {
    e.preventDefault();
    const s = Object.assign({}, st.settings, {
      kcalTarget: CT.round10(+$('tK').value || 2800), proteinMin: +$('tPmin').value || 0, proteinMax: Math.max(+$('tPmax').value || 0, +$('tPmin').value || 0),
      wakeHour: +$('tWake').value, sleepHour: +$('tSleep').value, dayStartHour: +$('tDay').value,
      keepPhotos: $('tPhotos').checked, textScale: +$('tText').value,
      carbTarget: Math.max(0, Math.round(+$('tC').value || 0)), fatTarget: Math.max(0, Math.round(+$('tF').value || 0)),
      fiberTarget: Math.max(0, Math.round(+$('tFi').value || 0)), sodiumMax: Math.max(0, Math.round(+$('tNa').value || 2300))
    });
    targetsDirty = false;
    await store.saveSettings(s);
    $('tMsg').textContent = 'Saved.'; setTimeout(() => { $('tMsg').textContent = ''; }, 2500);
  };

  // ---------- backup & import ----------
  $('bBackup').onclick = async () => {
    const json = JSON.stringify(CT.backupOf(st.meals, st.refs, st.settings));
    try {
      await navigator.clipboard.writeText(json);
      $('dataMsg').textContent = 'Copied a backup of ' + st.meals.length + (st.meals.length === 1 ? ' meal' : ' meals') + '. Paste it into a note or file to keep it, or into Import data in another Plate.';
    } catch (e) {
      // Copying can be refused; show the backup selected so it can be copied by hand.
      $('dataMsg').textContent = 'Copying was blocked, so here is the backup. Select all of it and copy it.';
      $('bkText').value = json; $('bkText').classList.remove('hidden'); $('bkText').focus(); $('bkText').select();
    }
  };
  let impParsed = null;
  $('bImport').onclick = () => { impParsed = null; $('impText').value = ''; $('impOut').innerHTML = ''; openSheet('sImp'); };
  // Paste a meal: the same import, for a "PLATE MEAL:" line an AI gave in another chat.
  $('bPaste').onclick = () => { $('bImport').onclick(); setTimeout(() => $('impText').focus(), 50); };
  $('impPick').onclick = () => { $('impFile').value = ''; $('impFile').click(); };
  $('impFile').onchange = async e => {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    if (f.size > 15 * 1024 * 1024) { $('impOut').innerHTML = '<p class="small warn">That file is over 15 MB, too big to import.</p>'; return; }
    $('impText').value = await f.text();
    checkImport();
  };
  $('impCheck').onclick = () => checkImport();
  function checkImport() {
    const r = CT.parseImport($('impText').value);
    if (r.kind === 'empty') { $('impOut').innerHTML = '<p class="small muted">Choose a file or paste something first.</p>'; return; }
    if (r.kind === 'bad') { $('impOut').innerHTML = '<p class="small warn">' + esc(r.error) + '</p>'; return; }
    const fresh = CT.newImports(r.meals, st.meals), dupes = r.meals.length - fresh.length;
    impParsed = { r, fresh };
    const days = fresh.map(m => m.day).sort();
    const lines = [
      fresh.length ? '<b>' + fmt(fresh.length) + (fresh.length === 1 ? ' meal' : ' meals') + ' to import</b>' + (days.length ? ', ' + esc(days[0]) + (days.length > 1 && days.at(-1) !== days[0] ? ' to ' + esc(days.at(-1)) : '') : '') + '.' : '<b>Nothing new to import.</b>',
      dupes ? fmt(dupes) + ' already in your log will be skipped.' : '',
      r.skipped ? fmt(r.skipped) + (r.skipped === 1 ? ' row has' : ' rows have') + ' no usable date or calories and will be skipped.' : '',
      r.kind === 'csv' ? 'Columns used: ' + esc(r.columns.map(c => ({ day: 'date', time: 'time', name: 'meal name', kcal: 'calories', protein: 'protein', carbs: 'carbs', fat: 'fat', fiber: 'fiber', sugar: 'sugar', sodium: 'sodium', details: 'notes' })[c] || c).join(', ')) + '.' : '',
      r.refs.length ? fmt(r.refs.length) + ' reference ' + (r.refs.length === 1 ? 'item' : 'items') + ' will be added.' : ''
    ].filter(Boolean).map(l => '<p class="small" style="margin:6px 0 0">' + l + '</p>').join('');
    const sample = fresh.slice().sort((a, b) => b.ts - a.ts).slice(0, 3).map(m => '<li>' + esc(m.day + ' ' + m.time + ' · ' + m.name + ' · ' + fmt(m.kcal) + ' kcal, ' + m.protein + ' g') + '</li>').join('');
    $('impOut').innerHTML = '<div class="pick">' + lines + (sample ? '<ul class="small" style="margin:8px 0 0;padding-left:18px">' + sample + '</ul>' : '') +
      (r.settings ? '<label class="check"><input type="checkbox" id="impSet"> Also use the targets from this backup' + (r.settings.kcalTarget ? ' (' + fmt(r.settings.kcalTarget) + ' kcal)' : '') + '</label>' : '') +
      (fresh.length || r.refs.length ? '<div class="row" style="margin-top:10px"><button type="button" class="btn pri" id="impGo">Import</button></div>' : '') + '</div>';
  }
  $('impOut').addEventListener('click', async e => {
    if (!e.target.closest('#impGo') || !impParsed) return;
    const { r, fresh } = impParsed; impParsed = null;
    const useSet = $('impSet') && $('impSet').checked;
    $('impOut').innerHTML = '<p class="small"><span class="spin"></span> Importing ' + fmt(fresh.length) + ' meals…</p>';
    let done = 0, failed = 0;
    // Save in small batches and redraw once at the end, not once per meal.
    for (let i = 0; i < fresh.length; i += 25) {
      const batch = fresh.slice(i, i + 25);
      batch.forEach(m => { m.updatedAt = Date.now(); const j = st.meals.findIndex(x => x.id === m.id); if (j >= 0) st.meals[j] = m; else st.meals.push(m); });
      if (st.db) {
        const res = await Promise.allSettled(batch.map(m => st.db.collection('meals').doc(m.id).set(JSON.parse(JSON.stringify(m)))));
        failed += res.filter(x => x.status === 'rejected').length;
      }
      done += batch.length;
      const p = $('impOut').querySelector('p'); if (p) p.lastChild.textContent = ' Importing… ' + fmt(done) + ' of ' + fmt(fresh.length);
    }
    if (!st.db) persistLocal();
    for (const ref of r.refs) if (!st.refs.some(x => x.name.toLowerCase() === ref.name.toLowerCase())) await store.saveRef(ref);
    if (useSet && r.settings) await store.saveSettings(Object.assign({}, st.settings, r.settings));
    render();
    closeSheets();
    toast('Imported ' + fmt(done - failed) + (done - failed === 1 ? ' meal' : ' meals') + (failed ? '; ' + failed + ' could not be saved, try importing again' : '') + '.');
  });

  // ---------- week: copy markdown ----------
  $('copyMd').onclick = async () => {
    const today = CT.mealDay(new Date(), st.settings.dayStartHour);
    const md = CT.toMarkdown(st.meals, st.settings, CT.addDays(today, -6), today);
    try { await navigator.clipboard.writeText(md); $('copyMsg').textContent = 'Copied the last 7 days.'; }
    catch (e) { $('copyMsg').textContent = 'Copying is blocked here.'; }
  };
  addEventListener('claude:export', e => {
    const rows = st.meals.slice().sort((a, b) => b.ts - a.ts).map(m => ({ Day: m.day, Time: m.time, Meal: m.name, Calories: String(m.kcal), 'Protein (g)': String(m.protein),
      'Carbs (g)': m.carbs == null ? '' : String(m.carbs), 'Fat (g)': m.fat == null ? '' : String(m.fat), 'Fiber (g)': m.fiber == null ? '' : String(m.fiber),
      'Sugar (g)': m.sugar == null ? '' : String(m.sugar), 'Sodium (mg)': m.sodium == null ? '' : String(m.sodium), 'Extra details': m.details || '' }));
    e.detail.setRows('#meals', rows);
  });

  // ---------- dictation ----------
  let dictTarget = null;
  function markMics(root) { if (st.dict) (root || document).querySelectorAll('.field').forEach(f => f.classList.add('has-mic')); }
  document.addEventListener('click', e => {
    const b = e.target.closest('.mic'); if (!b || !st.dict) return;
    const ta = $(b.dataset.for); if (!ta) return;
    if (dictTarget === ta) { st.dict.stop().catch(() => {}); return; }
    dictTarget = ta;
    document.querySelectorAll('.mic').forEach(x => x.classList.toggle('on', x === b));
    st.dict.start().catch(err => {
      dictTarget = null; b.classList.remove('on');
      if (err && err.code === 'not_granted') { st.dict = null; document.querySelectorAll('.has-mic').forEach(f => f.classList.remove('has-mic')); }
    });
  });

  // ---------- hot reload: keep the route and the unsent note ----------
  function snap() { const h = window.claude && window.claude.hot; if (h) h.snapshot(() => ({ route: st.route, draft: $('draft').value })); }

  // ---------- boot ----------
  function start(data) {
    if (data && data.draft) $('draft').value = data.draft;
    if (data && data.route && !location.hash) location.hash = '#' + data.route;
    route();
    render();
    connect();
    queue.load();
  }
  document.querySelectorAll('.mic').forEach(b => { b.innerHTML = MIC; });

  async function connect() {
    const use = n => (window.claude && window.claude.use) ? window.claude.use(n).catch(() => null) : Promise.resolve(null);
    // Local data first, so the page works even with no capabilities.
    const fallback = () => {
      if (st.db) { st.loaded = true; render(); return; }
      const L = local.read();
      st.meals = L.meals || []; st.refs = L.refs || []; st.settings = Object.assign({}, CT.DEFAULT_SETTINGS, L.settings || {});
      st.loaded = true; render();
    };
    const timer = setTimeout(() => { if (!st.loaded) { fallback(); toast('Your saved log could not be reached yet; showing this device.'); } }, 10000);
    use('sample').then(async s => {
      st.sample = s;
      if (s) { try { const l = await s.limits(); st.imagesOK = !!(l && l.images); st.webOK = !!(l && l.webSearch); } catch (e) { st.imagesOK = false; st.webOK = false; } }
      render();
      queue.drainSoon(2000);
    });
    use('assets').then(a => { st.assets = a; });
    use('dictation').then(d => {
      if (!d) return;
      st.dict = d;
      d.onFinal(({ text }) => { if (dictTarget) { dictTarget.value = (dictTarget.value ? dictTarget.value.trimEnd() + ' ' : '') + text; dictTarget.dispatchEvent(new Event('input', { bubbles: true })); } });
      d.onState(({ state }) => { if (state !== 'listening') { dictTarget = null; document.querySelectorAll('.mic.on').forEach(x => x.classList.remove('on')); } });
      markMics();
    });
    const db = await use('db');
    if (!db) { clearTimeout(timer); fallback(); return; }
    st.db = db;
    let gotMeals = false;
    db.collection('meals').orderBy('ts', 'desc').limit(1000).onSnapshot(snapQ => {
      st.meals = outbox.overlay('meals', snapQ.docs.map(d => Object.assign({}, d.data(), { id: d.id })));
      if (!snapQ.metadata.fromCache) { gotMeals = true; clearTimeout(timer); }
      st.loaded = true; render();
    }, () => { clearTimeout(timer); st.loaded = true; render(); toast('Live updates stopped. Reopen the page to reconnect.'); });
    db.collection('refs').onSnapshot(q => { st.refs = outbox.overlay('refs', q.docs.map(d => Object.assign({}, d.data(), { id: d.id }))); render(); }, () => {});
    db.doc('settings/main').onSnapshot(d => {
      const pend = outbox.items.find(x => x.path === 'settings/main');
      if (pend) st.settings = Object.assign({}, CT.DEFAULT_SETTINGS, pend.data);
      else if (d.exists) st.settings = Object.assign({}, CT.DEFAULT_SETTINGS, d.data());
      render();
    }, () => {});
    outbox.flushSoon(2000);
    // Refresh pace and the day boundary once a minute.
    setInterval(render, 60000);
    void gotMeals;
  }

  const hot = window.claude && window.claude.hot;
  if (hot && hot.ready) hot.ready(start); else start((hot && hot.data) || {});
}
