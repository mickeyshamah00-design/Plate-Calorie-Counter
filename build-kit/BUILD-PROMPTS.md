# Plate: build prompts

Build Plate in stages. Each stage is one message to the AI, and each is small enough to finish in one reply.

**Before you start**
1. Open a new chat in the AI's app builder: Claude, Gemini Canvas, ChatGPT Canvas or similar.
2. Attach `SPEC.md` and `PLATFORMS.md`, or paste them in.
   - If the AI can't take files that long, paste only the sections each stage names.
3. Send **Stage 0**.
4. Then send each stage in order. After each one:
   - open the app and run that stage's checks;
   - if a check fails, send the fix prompt at the bottom of this page;
   - move on only when all the checks pass.

Each prompt says "rewrite the whole file". That's on purpose. A full file is easy to copy, and nothing gets lost between edits. If the AI's builder edits files in place (Claude artifacts and the Canvas apps do), it can just edit.

---

## Stage 0: Set-up

```
I'm going to have you build an app called Plate, in stages. The attached SPEC.md is the
exact description and PLATFORMS.md says how to connect it to you. Read both now.

Rules for the whole build:
- One self-contained HTML file, phone first, light and dark, exactly as SPEC.md §1 says.
- Use the exact wording, numbers, colours and formulas in the spec.
- Keep the calculations in Plate.logic and everything AI- or storage-related in Plate.host.
- After each stage, give me the complete updated app and a one-line list of what changed.
- If something in the spec is impossible on this platform, say so plainly and do the
  closest thing. Never fake a feature (for example, never pretend to save when you can't).

Don't build anything yet. Reply with: which platform you are (from PLATFORMS.md), whether
your apps can call you, whether they can keep data between visits, and whether they can
search the web. If you don't know one of those, say you don't know.
```

**Checks**
- [ ] It names its platform and answers the three questions.
- [ ] It doesn't claim abilities its section of `PLATFORMS.md` says it lacks. If it does, ask it to try them in Stage 1, and trust that test over its claim.

---

## Stage 1: The frame, storage and Today

```
Stage 1. Build the frame:
- The header and four tabs (SPEC §3), with the tab in the address so a reload keeps it.
- The colours, type and shapes in SPEC §2.
- Plate.logic with rounding (§7.1), the log day (§7.2) and pace (§7.3).
- Plate.host for this platform, following PLATFORMS.md, with load/save and a
  localStorage fallback (key "plate.v1").
- The Today hero with the big kcal-left number, protein, the two bars and the pace line.
  Leave the four nutrient boxes out for now.
- The Targets tab's "Your daily targets" form (SPEC §3 Targets, point 2) without the carbs,
  fat, fiber or sodium fields. Save writes settings with the defaults in SPEC §4.
- "Enter numbers" (SPEC §6) so I can log a meal by hand, and the meal card's top row,
  with Delete and an Undo toast.
- Add one test button at the bottom of Targets, "Test storage", that saves a note, reads
  it back and shows "Storage works" or the exact error.
```

**Checks**
- [ ] The default targets show 2,800 kcal and 135–145 g.
- [ ] Enter numbers with Test, 500 kcal and 30 g: the hero shows 2,300 kcal left and the bars move.
- [ ] **Reload the page.** The meal is still there. If not, storage isn't working: look up your AI in `PLATFORMS.md`.
- [ ] Delete it, then press Undo: it comes back.
- [ ] Set your phone to dark mode: the colours flip and the text is still readable.
- [ ] At phone width nothing scrolls sideways.
- [ ] "Test storage" says "Storage works".

---

## Stage 2: Photo logging

```
Stage 2. Add photo logging:
- The capture band (SPEC §3 Today, point 2) with "Snap a meal", "Choose photos",
  "Describe it" and the "Extra details about the food" box. Leave the other tool
  buttons out for now.
- The estimate exactly as SPEC §5: the prompt, Plate.host.askJSON, cleaning the reply,
  shrinking photos and the 64-bit photo hash.
- Grams-first counting with the food table in Appendix A, and confidence worked out from
  the checks, with the "Why …%" section on the card (SPEC §7.6).
- The pending card "Counting your meal…" with Try again and Enter numbers on failure.
- The logging rules in SPEC §6: count straight away, the 2-minute same-meal burst,
  the same-photo check, the possible-duplicate banner and the toast with Undo.
- The full meal card (SPEC §3 Meal card): confidence pill, range, items, notes,
  the always-visible extra-details box. Leave the fix buttons out for now.
- The side-photo request (SPEC §6 "Side photo for depth").
- Offline (SPEC §6 Offline): meals waiting on the phone, counted automatically when the
  connection is back, and the outbox for saves.
- If Plate.host.canAskAI is false, use the chat hand-off from SPEC §10 instead.
```

**Checks**
- [ ] Photograph any meal. It's counted with no confirm step, and the card shows a name, kcal, protein, a confidence pill and the main uncertainty.
- [ ] Take a second photo of the same plate within 2 minutes: it joins the first meal (still one card) and the numbers update.
- [ ] Choose the same photo again later: "That photo is already logged as …", with Log anyway.
- [ ] Open "Why …%" on a photo meal: it lists the points (photo 55, card beside +12, …) and how to raise it. The items show grams.
- [ ] In the browser console, `Plate.logic.confidenceFrom({reference:'beside', sideView:true}, {photos:2}, 0)` scores 77.
- [ ] Photograph a bowl of food from above: the card asks for a side photo. Take it: the meal is recounted and the request goes away. On another meal, Skip hides it.
- [ ] Turn on airplane mode and photograph a meal: "saved on your phone" appears. Turn airplane mode off: it's counted within a minute, at the time you took it.
- [ ] Describe it with "2 eggs and toast with butter": it gives a sensible estimate, about 300–400 kcal.
- [ ] Type "fried in 2 tbsp oil" in Extra details, then describe "chicken breast": the oil is counted.
- [ ] **No-AI platforms only:** the photo card says to send the photo to the chat and paste the reply.

---

## Stage 3: Fixing meals

```
Stage 3. Add the fixes (SPEC §6 Fixes and §3 Meal card):
- Recount (sends photos, the card's extra details and the previous estimate), Half, Double.
- "More fixes and actions": add a photo angle, ×1.5, the four add-ons with the exact
  numbers in the table, the Portion slider, Log again, Edit, Delete.
- Every change offers Undo, which restores the meal exactly.
- "Your regulars" chips (meals on 3 or more different days, up to 6).
- The "Had a drink with it?" chip.
```

**Checks**
- [ ] Half on a 640 kcal meal gives 320. Undo gives 640 again.
- [ ] + Oil adds exactly 120 kcal and 14 g fat. + Rice adds 200 kcal and 4 g protein.
- [ ] Moving the slider to 150% scales every item.
- [ ] Type "there was rice underneath" in a card's details and press Recount: the toast shows old → new kcal and what changed.
- [ ] Edit: type 700 kcal. The pill shows 100% and the range disappears.
- [ ] Log again makes a copy at the current time, tagged "repeated".

---

## Stage 4: Week

```
Stage 4. Build the Week tab exactly as SPEC §3 Week and §7.4: the goal-aware heading,
four stat boxes, seven day rows with the target line and the three status colours, the key
in words (the cut version when the goal is cut), tapping a day to open it with its total
line and editable meal cards, and "Copy log as Markdown". Add the day totals line under
Today's meals too.
```

**Checks**
- [ ] With 2,800 / 135 and a bulk goal, log 2,700 kcal and 140 g on one day: that bar is green.
- [ ] Log 3,300 kcal on another day: purple, with "+500" in its total line.
- [ ] Log 1,800 kcal: red, with "1,000 kcal under target".
- [ ] Switch the goal to cut (in Stage 5, or by editing settings): 2,300 kcal with enough protein turns green and reads "fine on a cut".
- [ ] Today's bar is last. A meal at 01:30 counts toward yesterday.
- [ ] Tap a day, edit a meal in it: the bar updates.

---

## Stage 5: Targets calculator and References

```
Stage 5. Add:
- The "Get a recommendation" form and result on Targets, exactly SPEC §3 Targets point 1
  and the formulas in §7.5, live as I type, with unit switching, the safety floor note,
  the under-18 note, the footnote and "Use these targets".
- The rest of the Targets form: wake, sleep, day start, keep photos, text size.
- The References tab (SPEC §3 References), including "Create a reference picture" with
  the AI privacy check, and the user's references in the estimate prompt.
- The version line "Plate v1.0" at the bottom of Targets.
```

**Checks** (worked example: male, 30, 180 cm, 80 kg, moderate activity, bulk standard, no body fat)
- [ ] Resting burn 1,780 (Mifflin-St Jeor), maintenance about 2,760, target **3,030** kcal (calories round to 10).
- [ ] Protein **130–160 g**, carbs 420, fat 85, fiber 40.
- [ ] Add body fat 15%: it switches to Katch-McArdle: resting burn 1,840, protein 135–165 g.
- [ ] Switch to lb and ft-in: 80 kg becomes 176 lb, 180 cm becomes 5 ft 11 in.
- [ ] Age 16: the under-18 note appears.
- [ ] "Use these targets" changes to "These are your targets".

---

## Stage 6: Carbs, fat and the other nutrients

```
Stage 6. Add carbs, fat, fiber, sugar and sodium everywhere (SPEC §3, §4, §5, §7):
- The four hero boxes with bars, the nutrient line on meal cards, nutrients in items,
  add-ons, scaling, Edit and Enter numbers (in an optional "Carbs, fat and more" section).
- Unknown values stay null and totals skip them (SPEC §7.1).
- Targets: carbs, fat, fiber and sodium fields, the "Work out carbs, fat and fiber from my
  calories" button (§7.5), and the recommendation's macros.
- The Week daily-averages line.
```

**Checks**
- [ ] At 2,800 kcal and a mid-protein of 140, with 75 kg: fat 80, carbs 380, fiber 40.
- [ ] Enter numbers with only calories and protein: the card shows no nutrient line, and the hero's carbs don't change.
- [ ] Double a meal: carbs and fat double, sodium rounds to 10.
- [ ] Sodium over 2,300 turns its bar yolk.

---

## Stage 7: Search foods and Scan barcode

```
Stage 7. Add "Search foods" and "Scan barcode" exactly as SPEC §8: own-log matches first,
the nutrition-database prompt, "Search the web" only if Plate.host.canSearchWeb, the
serving picker with the 0.25 stepper, https-only source links, the barcode photo read,
typed barcode lookup, and "Photograph the nutrition label instead" when not found.
Show all six tool buttons now. If the platform can't call the AI, make these two buttons
copy a ready-made request for the chat instead.
```

**Checks**
- [ ] Search "banana": your own logged bananas show first, then results. 1.5 servings scales the totals.
- [ ] A result with odd characters such as `<b>` shows them as plain text.
- [ ] Type a 12-digit barcode from a product you have: it finds that product or says it can't. It never swaps in a different product.
- [ ] Type "123": it asks for 8 to 14 digits.

---

## Stage 8: Your data

```
Stage 8. Add "Your data" on Targets exactly as SPEC §9: Copy backup (with the read-only
box fallback), Import data (file or paste, Check it, the preview, duplicates skipped,
"Also use the targets"), and Paste a meal. The import must read all four formats:
a Plate backup, a PLATE LOG block, a CSV with a header row, and PLATE MEAL lines.
```

**Checks**
- [ ] Copy backup, then paste it into Import: "Nothing new to import" (everything is already in the log).
- [ ] Paste the example `PLATE LOG` block from SPEC §9: 1 meal, 2026-12-20, with the targets checkbox.
- [ ] Paste `PLATE MEAL: 2026-12-21,13:05,Chicken burrito bowl,640,48,60,18,4,3,800,"no sour cream"`: one meal is added, with the note "no sour cream".
- [ ] Import a CSV with `Date,Meal,Calories,Protein` and `12/20/2026,Lunch,700,40`: 13:00 on 2026-12-20.

---

## Stage 9: Final check

```
Stage 9. Go through SPEC.md section by section and list anything that is missing or
different from the spec in the app as it stands. Then fix all of it and give me the
complete final app. Also check: every button is at least 44 px tall, inputs are 16 px,
there are no alert/confirm/prompt calls, no text from the AI or files is inserted as HTML,
and nothing scrolls sideways at 360 px.
```

**Checks:** run every check from Stages 1–8 once more.

---

## When a check fails: the fix prompt

```
This check failed: <paste the check>.
What happened instead: <what you saw, or the exact error>.
Fix only that, following SPEC §<section>, and keep everything else the same.
Give me the complete updated app.
```

If the same thing fails twice, add: "Explain what is causing it before changing anything."

---

## Later: upgrading an existing Plate

When `SPEC.md` gets a new version, open the chat with your Plate in it (or attach the Plate file) and send:

```
Here is the new SPEC.md for Plate. Compare it with the app as it stands and list every
difference. Then update the app to match the new spec in one go, without losing any data
format: meals, refs and settings saved by the old version must still load. Bump the
version line at the bottom of Targets. Give me the complete updated app and the list of
what changed.
```

Then run the checks for whichever stages changed.

To add something new that isn't in the spec:

```
Add this to Plate: <what you want>. First tell me where it fits in SPEC.md and write the
new spec text for it. Then build it in the same style, keeping Plate.logic and
Plate.host separate, and give me the complete updated app.
```

Keep the new spec text it writes, and add it to your copy of `SPEC.md`, so the next upgrade includes it.
