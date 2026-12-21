# Plate: build spec

This is the exact description of **Plate**, a camera-first calorie and macro tracker. An AI assistant builds it inside its own app builder (Claude artifacts, Gemini Canvas, ChatGPT Canvas and similar) by following `BUILD-PROMPTS.md` one stage at a time. Where this spec gives exact words, numbers or formulas, use them as written. Where it doesn't, choose the simplest thing that fits.

## 1. Ground rules

- **One self-contained HTML file.** Plain HTML, CSS and JavaScript: no build step, no framework, no outside scripts. The only outside resource is the Google Font "Archivo".
- **Phone first.** It must work at 360 px wide with nothing spilling sideways. Every button is at least 44 px tall, and inputs use a 16 px font so phones don't zoom in.
- **Light and dark** follow the device (`prefers-color-scheme`).
- **Put the calculations in one object, `Plate.logic`**, with no screen code in it: rounding, totals, pace, week, targets, import. Screen code calls it. This keeps later edits safe.
- **Put everything that depends on the host AI in one object, `Plate.host`** (section 10). The rest of the app never talks to the AI or to storage directly.
- **Never insert text from the AI, a file or the user as HTML.** Use `textContent`, or escape `& < > " '` first.
- **No alerts, confirms or prompts.** Use the app's own sheets and toasts.
- Treat a version number as part of the app: show "Plate v1.0" in small text at the bottom of the Targets tab, and bump it with each upgrade.

## 2. Look

- **Colours (light / dark):**

  | Name | Light | Dark | Used for |
  |---|---|---|---|
  | background | `#ffffff` | `#121110` | page background |
  | ink | `#1c1917` | `#f4f1ee` | text |
  | soft | `#6b625c` | `#b3aba4` | secondary text |
  | line | `#e8e2dc` | `#2c2825` | borders, empty bar tracks |
  | card | `#faf7f4` | `#1c1a18` | card backgrounds |
  | tomato | `#d8402b` | `#b9361f` | header, hero, primary buttons |
  | tomato deep | `#b02f1d` | `#8f2816` | capture band |
  | yolk | `#ffc94a` | `#ffc94a` | protein bar, focus ring, highlights |
  | ok | `#1d7a46` | `#5fd08f` | days on target |
  | over | `#6e3290` | `#c58ee6` | days over target |
  | warn | `#a3360f` | `#ff9b73` | warnings |

- **Type:** Archivo (400, 600, 800), falling back to system-ui. Body 16 px. The big "kcal left" number is 800 weight, `clamp(3rem, 13vw, 4.6rem)`.
- **Shapes:** cards with an 18 px radius and a 1.5 px `line` border; pill-shaped chips; sheets slide up from the bottom with a 22 px top radius (centred dialogs on screens wider than 700 px).
- **Focus:** a 3 px yolk outline on keyboard focus.

## 3. Layout

A sticky tomato header holds "Plate" on the left and tabs on the right: **Today · Week · References · Targets**. The tabs are `#today`, `#week`, `#refs` and `#targets` in the address, so reloading keeps the tab.

### Today

1. **Hero** (tomato band, white text):
   - Left: the big number of kcal left. When over target, show it as "+560" with the label "kcal over 2,800 · 3,360 eaten". Otherwise the label is "kcal left of 2,800 · 1,240 eaten".
   - Right: protein eaten ("104 g") with "protein of 135–145 g" under it.
   - Two bars: calories (white fill) and protein (yolk fill), each filled to eaten ÷ target, capped at 100%.
   - Four small boxes: **Carbs · Fat · Fiber · Sodium**, each showing the amount eaten, "of 380" (sodium "max 2,300"), and a thin bar. Sodium over its maximum, or fiber at or above its target, turns the bar yolk.
   - The **pace line** in a darker box (section 7.3).
2. **Capture band** (tomato deep):
   - A large white **"Snap a meal"** button with a camera icon, at least 76 px tall. It opens the phone camera through `<input type="file" accept="image/*" capture="environment">`. Under it: "Opens your phone's camera. The meal is counted as soon as you take the photo."
   - Six outlined buttons in a 3 × 2 grid: **Search foods · Scan barcode · Choose photos · Describe it · Enter numbers · Reference picture**.
   - **"Extra details about the food"**, a text box with the placeholder "Rice underneath, 1 tbsp oil, I ate half…". Whatever is typed here goes to the estimate for the next meal, then clears.
3. **Your regulars:** up to 6 chips for meals logged on at least 3 different days, newest first. Tapping one logs it again.
4. **Today's meals:** meal cards, newest first. Empty state: "Nothing logged yet. Snap your first meal above."

### Meal card

- **Top row:** photo thumbnails (64 px, rounded; a grey "no photo" square when there are none) · the name, time, and a tag ("logged in chat", "repeated", "imported") · calories, big and bold, with "kcal · 33 g" under them.
- **A confidence pill:** "High confidence · 80%" (75 and up), "Medium" (50–74), "Low" (under 50, yolk background). When the estimate gives a range, show it beside the pill: "650–850".
- **A nutrient line:** "Carbs 45 g · Fat 12 g · Fiber 6 g · Sugar 4 g · Sodium 620 mg". Leave out any value that isn't known.
- **Items:** for meals with more than one item, a list showing each item's name, portion, kcal and protein.
- **Notes, only when present:**
  - "Main uncertainty: …"
  - the assumptions
  - the scale reference used, with "(rough: the item was not beside the plate)" when it applies
  - a privacy warning in warn colour
  - the one question, on a yolk background, followed by "Answer below and press Recount."
  - an angle tip when confidence is under 60.
- **"Extra details about the food":** a text box that is always visible on every card and saves as you type.
- **Buttons:** **Recount** (primary) · **Half** · **Double**.
- **A collapsible "More fixes and actions" section:**
  - Add a photo angle · ×1.5 · + Rice · + Oil · + Sauce · + Bread
  - a **Portion** slider from 25% to 300% in steps of 5, starting at 100%
  - Log again · Edit name, time, numbers · Delete

### Week

1. **Heading, following the goal:** "You are hitting your bulk target", "Above your cut target this week", "Below your maintenance target this week", or "Calories on track, protein short this week". Show "This week" when fewer than 3 days are logged.
2. **Four stat boxes:** Average calories (target under it) · Average protein (target range under it) · Days on target ("3 of 7", with "7 days logged" under it) · Best day ("Thu · 2,750", with "furthest off: Fri · 1,900" under it).
3. **Seven day rows**, oldest first, today last. Each row: short weekday · a bar (width = kcal ÷ max(target × 1.25, the week's highest day)) with a 2 px vertical line at the target · kcal and protein on the right.
   - Bar colour is ok, tomato or over by day status (section 7.4).
   - Each row is a button; tapping it opens that day.
4. **A key under the bars,** explaining the three colours in words. The cut version is in section 7.4.
5. **"Daily averages: carbs …, fat …, fiber …, sugar …, sodium …"**, followed by the targets.
6. **The tapped day:** a heading like "Friday, Dec 18", a total line such as "1,900 kcal · 95 g protein · 900 kcal under target, 40 g protein short", and that day's meal cards, which are fully editable.
7. **A "Copy log as Markdown" button.**

### References

- **Intro:** a reference item laid flat beside the plate gives the estimate a known size. Longer items are better: a 1 mm slip is about 1% of a card but 6% of a dime.
- **A banner:** "Keep card numbers out of photos. Use the blank back of a card…"
- **A "Create a reference picture" sheet:**
  - take a photo, then name the item and give its length in mm (width optional);
  - the AI checks the photo for card numbers, faces or documents, and suggests a name.
- **Two lists:** "Yours" (each with a Delete button) and "Built in, no measuring needed": bank / ID / transit card 85.6 × 54 mm, US quarter 24.26 mm, US nickel 21.21 mm, US penny 19.05 mm, US dime 17.91 mm.

### Targets

1. **"Get a recommendation" form**, all inputs on the form itself:
   - Goal (Bulk / Maintain / Cut) and Pace (Gentle / Standard / Aggressive).
   - Units (kg and cm / lb and ft-in) and Sex (for the formula).
   - Age and Weight; Height (cm, or ft plus in); Body fat % (optional, placeholder "Skip if unsure").
   - Activity, one of:
     - "Desk job, little exercise"
     - "Light: training 1–3 days a week"
     - "Moderate: training 3–5 days a week"
     - "High: hard training 6–7 days a week"
     - "Very high: physical job plus training"
   - Switching units converts the numbers already typed.

   It updates live as the user types. The result shows:
   - large "Daily calories" and "Protein" figures
   - a short list: resting burn and which formula was used; maintenance; the goal and expected change per week; the protein basis; carbs, fat and fiber
   - a **"Use these targets"** button. It changes to a disabled "These are your targets" when they match.

   If anything is missing, say what: "Add your age and height to see a recommendation."
2. **"Your daily targets" form:**
   - Daily calories; Protein from / to; Carbs; Fat; Fiber at least; Sodium at most.
   - A **"Work out carbs, fat and fiber from my calories"** button.
   - Usually up at / Usually asleep by; A new day starts at (00:00–06:00, default 04:00).
   - A "Keep a small copy of each meal photo" checkbox; Text size (Standard / Large / Extra large).
   - **Save targets.**
3. **Your data:** **Copy backup** · **Import data** · **Paste a meal** (section 9).

### Feedback

- **Toast:** a dark bar at the bottom with a message, an optional action ("Undo", "Log anyway") and ✕. It hides after about 6 seconds.
- **While estimating,** show a card at the top of the list with the photo thumbnails, a spinner and "Counting your meal…". If the estimate fails, the card says what went wrong and offers **Try again** and **Enter numbers**.

## 4. Stored data

Store three things in the host's storage (section 10), or in `localStorage` under the key `plate.v1` as `{meals, refs, settings}`.

**Meal:**
```
{ id, ts (ms), day "YYYY-MM-DD", time "HH:MM", tz, source "app"|"chat"|"repeat"|"import",
  name, items: [{name, portion, kcal, protein, carbs, fat, fiber, sugar, sodium}],
  kcal, protein, carbs, fat, fiber, sugar, sodium,          // nutrients may be null = unknown
  kcalLow, kcalHigh (null unless confidence < 75), confidence 0-100,
  uncertainty, assumptions, scale {ref, implied, quality "good"|"rough"} or null,
  question, drinkSeen, privacy [], anglesTip, changeNote,
  details, photos [], photoHashes [], regularKey, createdAt, updatedAt, via?, barcode? }
```

**Settings**, with these defaults:
```
{ kcalTarget: 2800, proteinMin: 135, proteinMax: 145, carbTarget: 380, fatTarget: 80,
  fiberTarget: 40, sodiumMax: 2300, dayStartHour: 4, wakeHour: 8, sleepHour: 23,
  keepPhotos: true, textScale: 1, profile: {goal, rate, units, sex, age, weightKg, heightCm, bodyFat, activity} }
```

**Reference:** `{ id, name, lengthMm, widthMm, kind: "custom", photo, createdAt }`.

## 5. Asking the AI to estimate

Every estimate is one call, `Plate.host.askJSON(prompt, images)` (section 10), and it returns JSON. The prompt is built from these parts:

1. "You estimate calories, protein, carbs, fat, fiber, sugar and sodium for a food log. The person is {bulking | cutting (losing fat) | maintaining weight}; be accurate, not flattering, and never lecture."
2. Rules:
   - Identify every item, including drinks, sauces, oils, butter, cheese, toppings and hidden bases such as rice or noodles under other food.
   - Judge portions from plate and bowl size, utensils, hands and any reference item. All photos are the SAME meal from different angles: top-down shows area, a side view shows depth, close-ups show hidden layers. Combine them into one estimate; never count an item twice because it appears in two photos.
   - Reference items have known sizes (listed below). A reference nearer the camera than the food looks too big; trust it fully only when it lies flat beside the plate at the same distance, otherwise mark scale quality "rough" and widen the range.
   - For a nutrition label or menu, read serving size and every nutrient and scale by what was eaten.
   - Use standard reference values (USDA-style). Calories should roughly equal 4×protein + 4×carbs + 9×fat (+7×alcohol).
   - Extra details from the person override what the photo suggests. Take their corrections at face value.
   - Restaurant portions for restaurant food, home portions otherwise.
   - Give a low–high range that honestly reflects uncertainty.
   - **Weight first:** for every item, estimate its weight in grams as eaten and pick the closest key from the food table (Appendix A). Plate calculates calories and nutrients from the weight. Use the typical portions as anchors. Fried keys already include soaked-up oil; oil or sauce on top is its own item. If no key fits, give per-100 g values; for a nutrition label, convert it to per-100 g values. Also give your own kcal and protein per item as a cross-check.
   - Fill in "checks" honestly; Plate works out the confidence from them.
3. "Known reference items:", followed by the built-in list and the user's own. Then "Food table (key: food, typical portion):" with one line per row of Appendix A.
4. "This person's regular meals (use their usual portion if this is one):", followed by up to 10 regulars with their usual kcal and protein.
5. When relevant: the number of photos attached, the description, "Extra details about the food: …", and for a recount, "Previous estimate for this same meal (update it, do not add to it): {json}".
6. "Reply with JSON only, this shape:", followed by this shape:
```
{"name": short meal name,
 "items": [{"name", "food": table key or "", "grams": weight eaten, "portion",
            "per100": {"kcal","protein","carbs","fat","fiber","sugar","sodium"} only when food is "",
            "kcal", "protein": the AI's cross-check}],
 "checks": {"reference": "beside"|"rough"|"none", "sideView", "label", "mixedDish", "hiddenFat", "portionStated": true|false},
 "kcal","protein","carbs","fat","fiber","sugar","sodium": totals (ignored when items have grams),
 "kcalLow","kcalHigh": range, "confidence": 0-100 (used only when checks are missing),
 "uncertainty": the single biggest reason it could be off,
 "assumptions": one short sentence or "",
 "scale": {"ref","implied","quality":"good"|"rough"} or null,
 "question": one short question ONLY if a missing detail could swing the total by more than ~200 kcal, else "",
 "drinkSeen": true|false, "privacy": [short warnings for card numbers, faces, documents, addresses],
 "anglesTip": one line ONLY if confidence < 60, else "",
 "sideShot": true if depth or height changes the estimate (a bowl, a pile, layers, a tall glass, a thick piece) and no photo is a side view, else false,
 "changeNote": one sentence on what changed, if a previous estimate was given, else ""}
```

Clean up the reply before storing it:
- round everything (section 7.1);
- clamp confidence to 0–100;
- keep the range only when confidence is under 75 and low < high;
- trim strings: name 80 characters, uncertainty 160, assumptions 240;
- when a total is missing, use the sum of the items;
- grams-first and the confidence rules in §7.6.

**Card:** under the main uncertainty, a collapsed "Why 64% · how to raise it" section lists each reason with its points, "To raise it next time: …", and, for grams-first meals, "Weights estimated from the photo; calories from Plate's food table (USDA values)." Edit with typed calories clears it (confidence 100).

**Photos:** shrink to 1280 px on the long side for the AI, and to 720 px for keeping (JPEG at 0.75–0.8 quality). Store a 64-bit average hash of each photo (8 × 8 greyscale, each pixel above or below the mean) for duplicate checks.

## 6. Logging flows

- **Snap a meal / Choose photos:** the meal is counted straight away, with no confirm step. Photos chosen together are one meal.
  - **Same-meal burst:** a photo taken within **2 minutes** of the last photo meal is added to that meal as another angle and recounted, not logged separately.
  - **Same photo again:** a photo whose hash is within 6 bits of one logged in the last **3 hours** is not logged. Show the toast "That photo is already logged as X" with a **Log anyway** action.
- **Possible duplicate:** a new meal within 45 minutes of another with a similar name, or within 15% on calories with a partly similar name, gets a banner above the list: "This looks like **X**, already logged at 13:05 (from chat)." with **Same meal: keep the new one** and **Different meals**. Same meal keeps the newer estimate, joins the extra details and photos, and deletes the older meal.
- **Describe it:** a sheet with a text box and "Count it". It is estimated like a photo but without images.
- **Enter numbers:** name, calories and protein, plus an optional "Carbs, fat and more" section. It is logged with confidence 100.
- **Search foods and Scan barcode:** section 8.
- **After logging:** toast "Chicken bowl: 640 kcal, 48 g. Today 1,830 kcal." with **Undo**. The new card has a tomato border until the next meal.
- **Side photo for depth:** when the estimate says `sideShot` and the meal has one photo, today's card shows a yolk box: "**Add a side photo?** From above it is hard to see how deep or thick this is. A photo from the side, at about 45 degrees, makes the count more accurate." with **Take side photo** (opens the camera; the photo is added as another angle and recounted) and **Skip** (saves `sideDone: true`). It replaces the angle tip.
- **Drink check:** if a fresh photo meal shows no drink, the card offers a chip "Had a drink with it?", which opens Describe it.

### Fixes, all instant except Recount

- **Recount:** sends the photos, the card's extra details and the previous estimate, and replaces the numbers. Toast: "640 → 860 kcal. {changeNote}" with Undo.
- **Half, Double, ×1.5 and the slider:** scale every item and total by the factor, rounding again.
- **Add-ons**, added as an item:

  | Add-on | Portion | kcal | protein | carbs | fat | fiber | sugar | sodium |
  |---|---|---|---|---|---|---|---|---|
  | Extra rice | 1 cup cooked | 200 | 4 | 45 | 0 | 1 | 0 | 0 |
  | Cooking oil | 1 tbsp | 120 | 0 | 0 | 14 | 0 | 0 | 0 |
  | Sauce | 2 tbsp | 90 | 1 | 8 | 6 | 0 | 6 | 300 |
  | Bread / pita | 1 piece | 170 | 6 | 33 | 1 | 1 | 1 | 320 |

- **Edit:** name, every number, the day it counts toward and the time. Typed numbers are taken as given: the range is dropped and confidence becomes 100.
- **Delete:** removes the meal, with an Undo toast.
- **Log again:** a copy of the meal at the current time, tagged "repeated".
- **Every change offers Undo**, which restores the meal exactly as it was.

### Offline
- **Meals waiting to be counted.** If there's no connection (`navigator.onLine` is false), or a count fails because of the connection or takes over 90 seconds, keep the meal on the phone instead of failing. Store it in IndexedDB (database `plate-offline`, store `items`), or in `localStorage` key `plate.offline` if IndexedDB is blocked. Each item: `{id, ts, day, time, tz, details, text, angleOf, hashes, photos (data URLs, 1280 px), keeps (data URLs, 720 px), status "waiting"|"failed", error}`.
  - The meal keeps the time the photo was taken, so it counts toward the right day.
  - Photos taken within 2 minutes join the same waiting meal. Extra photos of a meal that's already counted join one waiting item for that meal (`angleOf`).
  - Toast: "No connection. This meal is saved on your phone and will be counted automatically when you are back online." with **Count now**.
  - A dashed card above Today's meals: "2 meals saved on your phone", a status line, a row per meal (thumbnail, time, number of photos or the description, **Add side photo**, **Remove** with Undo), and **Count now**.
  - Count them oldest first when the `online` event fires, when the page becomes visible, once a minute, and on load. Stop at the first connection failure. A meal that fails for another reason is marked failed with the reason, **Enter numbers** and **Remove**.
  - When done: "Counted 2 offline meals: Chicken bowl 640 kcal, …". Counted meals get `offline: true` and the tag "saved offline".
  - If the phone has no room: "Your phone is out of space for offline photos. This meal is kept only until you close Plate."
- **Saves waiting to sync.** When a save to the host's storage fails because of the connection or takes over 15 seconds, keep it in an outbox in `localStorage` key `plate.outbox` (newest change per document wins) and send it later on the same triggers. Lay outbox changes over what storage sends, so they don't disappear. The card says "1 change waiting to sync. Saved on this phone until then."
- Plate can only do this while it's open. If the page has to load from scratch with no connection, the AI app itself may not open.

## 7. Calculations (all in `Plate.logic`)

### 7.1 Rounding
Calories and sodium to the nearest 10. Protein, carbs, fat, fiber and sugar to whole grams. Round each item first, then sum the items for totals. A missing nutrient is `null`; sums skip nulls, and a total is `null` only if every value is null.

### 7.2 Days
The log day is the local calendar date, except that times before `dayStartHour` (04:00) count toward the previous day. Never use `toISOString()` for dates, because it gives UTC.

### 7.3 Pace (Today's pace line)
- The day share runs from wake to sleep (08:00–23:00 by default): `frac` = hours since waking ÷ hours awake, clamped 0–1. Expected = target × frac.
- Meals left = hours left ÷ 4, rounded, between 1 and 4.
- Next meal size = calories remaining ÷ meals left; protein the same way.
- Pick the line, checking each case in this order:
  1. Before wake time (frac = 0): "Your eating day starts around 8:00."
  2. Cut goal and more than 12% of target behind expected: "{left} kcal left today. Next meal up to about {next} kcal, with about {p} g protein."
  3. Other goals and more than 12% of target behind: "Behind pace by {x} kcal. Next meal around {next} kcal and {p} g protein keeps you on target."
  4. Over target by more than 5%: "Over target by {x} kcal today.", plus " {p} g protein still to go." if protein is short.
  5. Target reached: "Target reached for today.", plus " Protein covered too." or the protein still to go.
  6. More than 15% of target ahead of expected: "Ahead of pace. {left} kcal left for the rest of the day."
  7. Otherwise: "On pace. {p} g protein still to go." or "On pace. Protein covered."

### 7.4 Day status (Week colours)
- **Good band:**
  - Bulk and maintain: 90% to 110% of target.
  - Cut: from the safe minimum to 110%. Safe minimum = max(resting burn from the profile, or 80% of target if there's no profile, and 1,200 kcal for women or 1,500 for men).
- **Status:**
  - over: above the band;
  - hit: in the band and protein ≥ minimum;
  - under: anything else;
  - empty: nothing logged.
- **Colours:** hit ok, under tomato, over purple.
- **Key, bulk and maintain:** "On target: calories within 10% and protein at least 135 g. Under: too few calories or too little protein. Over: calories more than 10% above target."
- **Key, cut:** "On target: protein at least 150 g and calories anywhere from your safe minimum (1,750) to 10% over target. Under: too little protein, or calories below the safe minimum. Over: calories more than 10% above target."
- **Day total line** (the tapped day): "{kcal} kcal · {g} g protein · ", then:
  - "calories on target (+120)"; or
  - "900 kcal under target"; or, on a cut, "320 kcal under target, fine on a cut" / "below your safe minimum of 1,750";
  - then ", 40 g protein short" or ", protein covered".
- **Week on track:** at least 3 days logged, the average calories in the band, and the average protein ≥ minimum.
- **Best day and furthest off:** sorted by distance outside the band, then by distance from target, plus protein shortfall.

### 7.5 Targets
- **Resting burn:**
  - With body fat %: Katch-McArdle, 370 + 21.6 × lean kg.
  - Otherwise: Mifflin-St Jeor, 10 × kg + 6.25 × cm − 5 × age, + 5 for men or − 161 for women.
- **Maintenance:** resting burn × 1.2 / 1.375 / 1.55 / 1.725 / 1.9 by activity.
- **Goal change:**
  - Bulk: gentle +5%, standard +10%, aggressive +15%.
  - Cut: −10%, −20%, −25%.
  - Maintain: 0.
  - Never below max(resting burn, 1,200 for women or 1,500 for men). When this floor applies, say so in warn colour.
- **Protein**, rounded to 5 g; if the range is wider than 30 g, the top = bottom + 30:
  - With body fat: 2.0–2.6 g per lean kg, or 2.3–3.1 on a cut.
  - Without: 1.6–2.0 g per kg, or 1.8–2.2 on a cut.
  - With BMI over 30 and no body fat, use the BMI-25 weight instead of actual weight.
- **Fat:** max(25% of calories ÷ 9, 0.6 g per kg), rounded to 5.
- **Carbs:** (calories − mid-protein × 4 − fat × 9) ÷ 4, rounded to 5.
- **Fiber:** 14 g per 1,000 kcal, kept between 25 and 50, rounded to 5. **Sodium:** at most 2,300.
- **Weekly change:** (target − maintenance) × 7 ÷ 7,700 kg; show it in lb for US units.
- **Under 18:** show "please set targets with a doctor or dietitian" in warn colour.
- **Footnote:** "Formulas are a starting point and can be off by 10% for any one person. After 2–3 weeks, compare your weight trend with the expected change and adjust by 100–200 kcal. Not medical advice."

### 7.6 Grams-first counting and confidence
- **Grams-first.** For each item with `grams` > 0:
  - if `food` is a table key: each nutrient = table value × grams ÷ 100;
  - else if `per100` is given: the same, with those values;
  - else (no grams, or neither): keep the AI's own item numbers, and count it as "not in the table".

  When any item has grams, the meal totals are the sum of the items; the AI's totals are ignored. Store `grams` and `food` on the item, and add ", 75 g" to its portion. Half, Double and the slider scale the grams too. Mark the meal `gramsFirst: true`.
- **Confidence**, when the reply has `checks`, as `Plate.logic.confidenceFrom(checks, {photos, details}, unknownCount)` returning `{score, reasons, raise}`. Start at **55** for a photo, **45** for a description, then:

  | Factor | Points |
  |---|---|
  | Reference flat beside the plate (photos only) | +12 |
  | Reference visible but not beside it (photos only) | +5 |
  | Side view (photos only) | +10 |
  | The person gave weights or amounts | +15 |
  | Otherwise, extra details given | +5 |
  | Mixed dish, parts hidden | −10 |
  | Hidden oil, butter or sauce | −8 |
  | Each item not from the table or a label (at most 2) | −5 |
  | Nutrition label read | at least 90 |

  Clamp to 25–95. Store the reasons ("Card or coin flat beside the plate +12") as `confWhy`. Store at most 2 suggestions as `confRaise`:
  - "Put a card or coin flat beside the plate (+12)";
  - "Lay the card flat beside the plate, not in front (+7)";
  - "Add a side photo (+10)";
  - "Say how much oil or sauce (+5)";
  - for descriptions, 'Give amounts, such as "4 tenders and a medium fries" (+15)'.
- **Range** (only when confidence is under 75): spread = 0.05 + (100 − confidence) × 0.006; low = kcal × (1 − spread), high = kcal × (1 + 1.2 × spread), both rounded to 10. The high side is wider because portions are more often underestimated.
- Worked example: 75 g of `chicken_fried` = 210 kcal, 14 g protein. Photo with a card beside the plate and hidden fat: 55 + 12 − 8 = 59%.

## 8. Search foods and Scan barcode

- **Search foods:** a sheet with a search box.
  - As the user types, matches from their own log show first under "From your log": distinct meal names containing every word typed, at most 4.
  - On Search, ask the AI: "You are a nutrition database for a food log. Find foods matching this search: {q}. Return up to 6 matches… Use standard reference values: USDA FoodData Central for generic foods, the maker's or restaurant's published nutrition for branded items. Do not invent a branded product you do not know."
    - It replies with JSON `{"results":[{name, brand, serving, kcal, protein, carbs, fat, fiber, sugar, sodium, note}], "sources":[{title,url}]}`.
    - If the host offers web search, show "Not here? Search the web", which repeats the search with web search on.
  - Tapping a result opens the **serving picker**:
    - the per-serving line;
    - a Servings stepper (− / number / +, steps of 0.25, from 0.25 to 20);
    - live totals;
    - links to sources, https only;
    - **Log it** and **Back to results**.
  - Logged at confidence 85, or 90 when it came from the user's own log.
- **Scan barcode:** a sheet with **Take the barcode photo** and "Or type the number under the bars" plus **Look up**.
  1. From a photo, ask the AI to read the digits (8 to 14 of them).
  2. Then ask it to look up that exact barcode, with web search if the host has it. Never substitute a different product.
  3. If it's found, open the same serving picker; it's logged at confidence 95 and stores the barcode.
  4. If not, say so and offer "Photograph the nutrition label instead".

## 9. Your data

- **Copy backup:** copies `{"app":"plate","version":1,"exportedAt", meals, refs, settings}` as JSON, with photos removed.
  - Message: "Copied a backup of 38 meals. Paste it into a note or file to keep it, or into Import data in another Plate."
  - If copying is refused, show the JSON in a read-only box, already selected.
- **Import data:** a sheet with **Choose a file** (.json, .csv, .txt), a paste box and **Check it**, then a preview:
  - "{n} meals to import, {first day} to {last day}."
  - how many rows have no usable date or calories;
  - how many are already in the log;
  - the columns used;
  - the 3 newest meals;
  - for backups, a checkbox "Also use the targets from this backup";
  - an **Import** button.

  It accepts four formats:
  - a Plate backup (JSON);
  - a `PLATE LOG` block (below);
  - any CSV with a header row: columns are matched case-insensitively, ignoring "(g)"-style units:

    | Field | Header names accepted |
    |---|---|
    | Date | Date, Day |
    | Time | Time |
    | Name | Meal, Name, Food, Description, Item |
    | Calories | Calories, Kcal, Energy |
    | Protein | Protein |
    | Carbs | Carbs, Carbohydrates |
    | Fat | Fat, Total fat |
    | Fiber | Fiber, Fibre |
    | Sugar | Sugar, Sugars |
    | Sodium | Sodium |
    | Notes | Notes, Note, Extra details |

    - Dates: YYYY-MM-DD or US M/D/YYYY. Times: 24-hour or "7:30 PM".
    - With no time, "Breakfast" means 08:00, "Lunch" 13:00, "Dinner" 19:00 and "Snack" 16:00; anything else 12:00.
    - Commas, semicolons and tabs all work as separators, and double-quoted fields are supported.
  - `PLATE MEAL:` lines, one or many (below).

  Skip a meal that is already in the log: same id, or same day, time, name and calories.
- **Paste a meal:** the same parser as Import, for a meal the AI estimated in the chat. Opening the sheet puts the cursor in its paste box.

**PLATE LOG block** (what the chat instructions print):
```
PLATE LOG
# goal=bulk kcal=2800 protein=135-145 carbs=380 fat=80 fiber=40 sodium=2300
Date,Time,Meal,Calories,Protein (g),Carbs (g),Fat (g),Fiber (g),Sugar (g),Sodium (mg),Notes
2026-12-20,13:05,Chicken shawarma plate,1050,62,95,48,9,8,2100,"extra tahini, half the fries"
END PLATE LOG
```

**PLATE MEAL line** (one meal, same columns, no header):
```
PLATE MEAL: 2026-12-21,13:05,Chicken burrito bowl,640,48,60,18,4,3,800,"no sour cream"
```

## 10. Host layer (`Plate.host`)

Everything that differs between AI apps lives in this one object, so the rest of the app is the same everywhere:

```
Plate.host = {
  name: "claude" | "gemini" | "chatgpt" | "browser",
  canAskAI: boolean,            // can the page itself call the AI?
  canSeeImages: boolean,
  canSearchWeb: boolean,
  askJSON(prompt, images[], {webSearch}) -> Promise<object>,   // throws when it can't
  load() -> Promise<{meals, refs, settings}>,
  saveMeal(m), deleteMeal(id), saveRef(r), deleteRef(id), saveSettings(s) -> Promise,
  onChange(callback)            // optional: live updates from another device or the chat
}
```

- When `canAskAI` is false, every AI feature switches to a **chat hand-off**:
  1. Photo buttons still take the photo and show it in a card.
  2. The card says: "Send this photo to the chat and ask for a PLATE MEAL line, then tap Paste a meal."
  3. Recount, Search and Barcode become "Ask in chat" hints with a Copy button holding a ready-made request.

  Everything that isn't AI keeps working: manual entry, fixes, Week, Targets, backup and import.
- `PLATFORMS.md` says how to fill in `Plate.host` for each AI.

## 11. Accessibility and privacy

- Label every input. The bars have text equivalents, and the week rows say the day, kcal, protein and status out loud.
- Honour reduced motion and the text-size setting (scale the root font size).
- Meal photos are shrunk before saving and can be turned off ("Keep a small copy of each meal photo").
- The AI warns about card numbers, faces and documents it sees in photos.
- Nothing leaves the device except the host AI calls and the host's own storage.

## Appendix A. Food table

Approximate values per 100 g, rounded from USDA FoodData Central for the usual cooked or as-eaten form. Fried and breaded foods include the oil they soak up.

| Key | Food | kcal | Protein | Carbs | Fat | Fiber | Sugar | Sodium mg | Typical portion |
|---|---|---|---|---|---|---|---|---|---|
| `chicken_breast` | Chicken breast, grilled or roasted, no skin | 165 | 31 | 0 | 3.6 | 0 | 0 | 74 | 1 breast ≈ 170 g |
| `chicken_thigh` | Chicken thigh, roasted, no skin | 179 | 25 | 0 | 8.2 | 0 | 0 | 106 | 1 thigh ≈ 100 g |
| `chicken_wing` | Chicken wings, roasted, with skin, no sauce | 266 | 27 | 0 | 17 | 0 | 0 | 350 | 1 wing ≈ 30 g |
| `chicken_fried` | Chicken, breaded and fried (tenders, nuggets, cutlet) | 280 | 19 | 15 | 16 | 1 | 0 | 700 | 1 tender ≈ 20 g, 1 nugget ≈ 16 g |
| `beef_ground` | Ground beef 85% lean, cooked | 250 | 26 | 0 | 15 | 0 | 0 | 72 | 1 burger patty ≈ 85 g |
| `steak` | Beef steak, sirloin, cooked | 220 | 29 | 0 | 11 | 0 | 0 | 60 | 1 steak ≈ 200 g |
| `pork` | Pork chop or loin, cooked | 220 | 27 | 0 | 12 | 0 | 0 | 60 | 1 chop ≈ 150 g |
| `bacon` | Bacon, cooked | 541 | 37 | 1.4 | 42 | 0 | 0 | 1717 | 1 slice ≈ 8 g |
| `ham` | Ham, sliced deli | 120 | 18 | 2 | 4 | 0 | 1 | 1100 | 1 slice ≈ 28 g |
| `turkey` | Turkey breast, roasted or deli | 135 | 29 | 0 | 2 | 0 | 0 | 100 | 1 slice ≈ 28 g |
| `shawarma` | Shawarma or gyro meat | 230 | 20 | 4 | 15 | 0 | 1 | 800 | 1 wrap portion ≈ 120 g |
| `salmon` | Salmon, cooked | 206 | 22 | 0 | 12 | 0 | 0 | 61 | 1 fillet ≈ 150 g |
| `white_fish` | White fish (cod, tilapia), cooked | 120 | 25 | 0 | 2 | 0 | 0 | 60 | 1 fillet ≈ 140 g |
| `fish_fried` | Fish, breaded and fried | 230 | 15 | 15 | 12 | 1 | 0 | 450 | 1 piece ≈ 90 g |
| `tuna_canned` | Tuna, canned in water, drained | 116 | 26 | 0 | 1 | 0 | 0 | 250 | 1 can drained ≈ 120 g |
| `shrimp` | Shrimp, cooked | 99 | 24 | 0.2 | 0.3 | 0 | 0 | 111 | 1 large shrimp ≈ 7 g |
| `egg` | Egg, boiled or poached | 155 | 13 | 1.1 | 11 | 0 | 1.1 | 124 | 1 large egg ≈ 50 g |
| `egg_fried` | Egg, fried or scrambled with fat | 196 | 13.6 | 0.8 | 15 | 0 | 0.4 | 207 | 1 large egg ≈ 46 g |
| `tofu` | Tofu, firm | 144 | 17 | 3 | 9 | 2 | 1 | 14 | 1/2 block ≈ 200 g |
| `milk_2` | Milk, 2% | 50 | 3.3 | 4.8 | 2 | 0 | 5 | 44 | 1 cup ≈ 244 g |
| `milk_whole` | Milk, whole | 61 | 3.2 | 4.8 | 3.3 | 0 | 5 | 43 | 1 cup ≈ 244 g |
| `greek_yogurt` | Greek yogurt, plain, nonfat | 59 | 10 | 3.6 | 0.4 | 0 | 3.2 | 36 | 1 cup ≈ 170 g |
| `yogurt_sweet` | Yogurt, fruit or sweetened, low fat | 95 | 4 | 17 | 1.3 | 0 | 16 | 50 | 1 cup ≈ 170 g |
| `cheddar` | Cheese, cheddar or similar hard cheese | 403 | 25 | 1.3 | 33 | 0 | 0.5 | 650 | 1 slice ≈ 21 g |
| `mozzarella` | Cheese, mozzarella | 300 | 22 | 2.2 | 22 | 0 | 1 | 627 | 1 oz ≈ 28 g |
| `cottage_cheese` | Cottage cheese, 2% | 84 | 11 | 4.3 | 2.3 | 0 | 4 | 308 | 1 cup ≈ 226 g |
| `butter` | Butter | 717 | 0.9 | 0.1 | 81 | 0 | 0.1 | 643 | 1 tbsp ≈ 14 g |
| `whey` | Whey protein powder | 380 | 78 | 8 | 5 | 0 | 4 | 300 | 1 scoop ≈ 30 g |
| `ice_cream` | Ice cream, vanilla | 207 | 3.5 | 24 | 11 | 0.7 | 21 | 80 | 1/2 cup ≈ 66 g |
| `rice_white` | White rice, cooked | 130 | 2.7 | 28 | 0.3 | 0.4 | 0 | 1 | 1 cup ≈ 158 g |
| `rice_brown` | Brown rice, cooked | 123 | 2.7 | 25.6 | 1 | 1.6 | 0.2 | 4 | 1 cup ≈ 195 g |
| `pasta` | Pasta, cooked | 158 | 5.8 | 31 | 0.9 | 1.8 | 0.6 | 1 | 1 cup ≈ 140 g |
| `noodles` | Noodles (egg or ramen), cooked | 138 | 4.5 | 25 | 2 | 1.2 | 0.4 | 5 | 1 cup ≈ 160 g |
| `bread_white` | Bread, white | 265 | 9 | 49 | 3.2 | 2.7 | 5 | 490 | 1 slice ≈ 28 g |
| `bread_wheat` | Bread, whole wheat | 250 | 12 | 43 | 3.5 | 6 | 4 | 450 | 1 slice ≈ 32 g |
| `pita` | Pita bread | 275 | 9 | 56 | 1.2 | 2.2 | 1 | 536 | 1 pita ≈ 60 g |
| `tortilla` | Flour tortilla | 310 | 8 | 50 | 8 | 3 | 2 | 600 | 1 large (10 in) ≈ 70 g |
| `bagel` | Bagel, plain | 257 | 10 | 50 | 1.5 | 2 | 5 | 430 | 1 bagel ≈ 105 g |
| `oatmeal` | Oatmeal, cooked with water | 71 | 2.5 | 12 | 1.5 | 1.7 | 0.3 | 4 | 1 cup ≈ 234 g |
| `oats_dry` | Oats, dry | 379 | 13 | 68 | 6.5 | 10 | 1 | 6 | 1/2 cup ≈ 40 g |
| `granola` | Granola | 471 | 10 | 64 | 20 | 7 | 22 | 26 | 1/2 cup ≈ 60 g |
| `cereal` | Breakfast cereal, flakes | 357 | 7.5 | 84 | 0.4 | 3 | 10 | 700 | 1 cup ≈ 30 g |
| `fries` | French fries | 312 | 3.4 | 41 | 15 | 3.8 | 0.3 | 210 | medium order ≈ 115 g |
| `potato` | Potato, baked or boiled | 93 | 2.5 | 21 | 0.1 | 2.2 | 1.2 | 10 | 1 medium ≈ 170 g |
| `mashed_potato` | Mashed potatoes with milk and butter | 113 | 2 | 16 | 4.2 | 1.5 | 1.5 | 330 | 1 cup ≈ 210 g |
| `sweet_potato` | Sweet potato, baked | 90 | 2 | 21 | 0.2 | 3.3 | 6.5 | 36 | 1 medium ≈ 150 g |
| `quinoa` | Quinoa, cooked | 120 | 4.4 | 21 | 1.9 | 2.8 | 0.9 | 7 | 1 cup ≈ 185 g |
| `pizza_cheese` | Pizza, cheese | 266 | 11 | 33 | 10 | 2.3 | 3.6 | 598 | 1 large slice ≈ 107 g |
| `pizza_pepperoni` | Pizza, pepperoni | 298 | 12 | 32 | 13 | 2 | 3 | 680 | 1 large slice ≈ 110 g |
| `burger` | Hamburger with bun (fast-food style) | 250 | 13 | 25 | 11 | 1.5 | 5 | 500 | 1 single burger ≈ 110 g |
| `burrito` | Burrito with meat, rice and beans | 190 | 9 | 22 | 7 | 3 | 1 | 450 | 1 large burrito ≈ 400 g |
| `sushi` | Sushi roll (e.g. California) | 140 | 4.5 | 22 | 4 | 1 | 3 | 330 | 1 piece ≈ 30 g |
| `banana` | Banana | 89 | 1.1 | 23 | 0.3 | 2.6 | 12 | 1 | 1 medium ≈ 118 g |
| `apple` | Apple | 52 | 0.3 | 14 | 0.2 | 2.4 | 10 | 1 | 1 medium ≈ 182 g |
| `orange` | Orange | 47 | 0.9 | 12 | 0.1 | 2.4 | 9 | 0 | 1 medium ≈ 130 g |
| `strawberries` | Strawberries | 32 | 0.7 | 7.7 | 0.3 | 2 | 4.9 | 1 | 1 cup ≈ 150 g |
| `blueberries` | Blueberries | 57 | 0.7 | 14.5 | 0.3 | 2.4 | 10 | 1 | 1 cup ≈ 148 g |
| `grapes` | Grapes | 69 | 0.7 | 18 | 0.2 | 0.9 | 16 | 2 | 1 cup ≈ 151 g |
| `avocado` | Avocado | 160 | 2 | 8.5 | 14.7 | 6.7 | 0.7 | 7 | 1/2 avocado ≈ 70 g |
| `lettuce` | Salad greens | 15 | 1.4 | 2.9 | 0.2 | 1.3 | 0.8 | 28 | 1 cup ≈ 35 g |
| `tomato` | Tomato | 18 | 0.9 | 3.9 | 0.2 | 1.2 | 2.6 | 5 | 1 medium ≈ 123 g |
| `cucumber` | Cucumber | 15 | 0.7 | 3.6 | 0.1 | 0.5 | 1.7 | 2 | 1 cup sliced ≈ 120 g |
| `broccoli` | Broccoli, cooked | 35 | 2.4 | 7.2 | 0.4 | 3.3 | 1.4 | 41 | 1 cup ≈ 156 g |
| `carrots` | Carrots | 41 | 0.9 | 10 | 0.2 | 2.8 | 4.7 | 69 | 1 medium ≈ 61 g |
| `vegetables` | Mixed vegetables, cooked | 60 | 2.9 | 13 | 0.2 | 4 | 3 | 35 | 1 cup ≈ 180 g |
| `corn` | Corn, cooked | 96 | 3.4 | 21 | 1.5 | 2.4 | 4.5 | 1 | 1 ear ≈ 100 g |
| `beans` | Beans (black, pinto, kidney), cooked | 132 | 8.9 | 24 | 0.5 | 8.7 | 0.3 | 240 | 1 cup ≈ 172 g |
| `chickpeas` | Chickpeas, cooked | 164 | 8.9 | 27 | 2.6 | 7.6 | 4.8 | 7 | 1 cup ≈ 164 g |
| `lentils` | Lentils, cooked | 116 | 9 | 20 | 0.4 | 7.9 | 1.8 | 2 | 1 cup ≈ 198 g |
| `hummus` | Hummus | 166 | 7.9 | 14.3 | 9.6 | 6 | 0.3 | 379 | 2 tbsp ≈ 30 g |
| `oil` | Cooking or olive oil | 884 | 0 | 0 | 100 | 0 | 0 | 0 | 1 tbsp ≈ 13.5 g |
| `mayo` | Mayonnaise | 680 | 1 | 0.6 | 75 | 0 | 0.6 | 635 | 1 tbsp ≈ 14 g |
| `ketchup` | Ketchup | 101 | 1 | 27 | 0.1 | 0.3 | 22 | 907 | 1 tbsp ≈ 17 g |
| `ranch` | Ranch or creamy dressing | 450 | 1 | 6 | 47 | 0 | 4 | 900 | 2 tbsp ≈ 30 g |
| `vinaigrette` | Vinaigrette dressing | 270 | 0.3 | 9 | 26 | 0 | 8 | 700 | 2 tbsp ≈ 30 g |
| `tahini` | Tahini | 595 | 17 | 21 | 54 | 9 | 0.5 | 115 | 1 tbsp ≈ 15 g |
| `peanut_butter` | Peanut butter | 588 | 25 | 20 | 50 | 6 | 9 | 430 | 1 tbsp ≈ 16 g |
| `bbq_sauce` | BBQ sauce | 172 | 0.8 | 41 | 0.6 | 0.9 | 33 | 1027 | 2 tbsp ≈ 36 g |
| `soy_sauce` | Soy sauce | 53 | 8 | 4.9 | 0.6 | 0.8 | 0.4 | 5493 | 1 tbsp ≈ 16 g |
| `honey` | Honey | 304 | 0.3 | 82 | 0 | 0.2 | 82 | 4 | 1 tbsp ≈ 21 g |
| `almonds` | Almonds and similar nuts | 579 | 21 | 22 | 50 | 12.5 | 4.4 | 1 | 1 oz ≈ 28 g |
| `chocolate` | Milk chocolate | 535 | 7.7 | 59 | 30 | 3.4 | 52 | 79 | 1 bar ≈ 43 g |
| `cookie` | Cookie, chocolate chip | 488 | 5 | 64 | 24 | 2.4 | 35 | 350 | 1 medium ≈ 16 g |
| `chips` | Potato chips | 536 | 7 | 53 | 35 | 4.4 | 0.3 | 525 | 1 small bag ≈ 28 g |
| `donut` | Donut, glazed | 420 | 5 | 50 | 22 | 1.5 | 23 | 330 | 1 donut ≈ 60 g |
| `protein_bar` | Protein bar | 380 | 32 | 38 | 12 | 8 | 10 | 250 | 1 bar ≈ 60 g |
| `cola` | Soda, regular | 42 | 0 | 10.6 | 0 | 0 | 9 | 4 | 1 can ≈ 368 g |
| `juice` | Orange or apple juice | 45 | 0.7 | 10.4 | 0.2 | 0.2 | 8.4 | 1 | 1 cup ≈ 248 g |
| `beer` | Beer, regular | 43 | 0.5 | 3.6 | 0 | 0 | 0 | 4 | 1 can ≈ 356 g |
| `wine` | Wine | 85 | 0.1 | 2.6 | 0 | 0 | 0.6 | 4 | 1 glass ≈ 148 g |
| `latte` | Latte or cappuccino with 2% milk | 45 | 3 | 4.5 | 1.7 | 0 | 4.5 | 40 | 12 oz ≈ 355 g |
| `coffee` | Coffee or tea, black | 1 | 0.1 | 0 | 0 | 0 | 0 | 2 | 1 cup ≈ 240 g |
| `smoothie` | Fruit smoothie | 55 | 1 | 13 | 0.3 | 1.5 | 10 | 10 | 16 oz ≈ 470 g |
