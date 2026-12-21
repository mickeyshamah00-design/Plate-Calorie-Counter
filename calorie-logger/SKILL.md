---
name: calorie-logger
description: Log meals and drinks from photos or text into the user's calorie and protein tracker (the "Plate" app), and keep a running daily total against their target. Use this whenever the user sends a photo of food or a drink, even with no caption (an uncaptioned food photo means "log this"); when they describe something they ate or drank ("had a shawarma and a coke"); when they send text right after a food photo (that is extra detail for the same meal); when they correct or cancel a logged meal ("actually I only ate half", "I didn't eat the yogurt"); or when they ask how many calories or how much protein they have left today, whether they are on pace, or how their week or bulk is going. Also use it when they ask to set up, install or get the Plate app.
---

# Calorie logger

The user tracks calories and protein toward a goal: bulk, cut or maintain. The goal and their body stats are in `settings/main.profile`; if there's no profile, assume a bulk. The default target is **2,800 kcal and 135–145 g protein a day**, but the real target lives in the tracker and they can change it. The job: turn what they ate into an honest estimate, log it once, and tell them where the day stands. It should feel like: send photo, meal counted, total updated, fix anything with one short note.

## Where the log lives

The durable record is the user's own **Plate** app: a Claude artifact titled "Plate" with a database that the app and chat share, so a meal logged here appears in the app on their phone and vice versa. Read `references/data-model.md` before the first read or write in a conversation; it has the exact document shapes.

**Find their Plate** once per conversation, before the first read or write: list the user's artifacts with the query "Plate" and take the one titled exactly "Plate" that is the user's own (`mine`), not one shared with them; if there are several, the most recently changed. Use its slug for every database call. Never write to an artifact someone else owns.

**If they have no Plate yet**, or they ask to set it up, install it (below), then carry on with what they asked.

- With the artifacts database tools (`db_query`, `db_list`, `db_get`, `db_write`, or the Artifact tool's `read_db` / `write_db`), read and write there.
- Read `settings/main` for the current targets and day-start hour (defaults apply if it does not exist).
- Without those tools, say in one line that you could not reach the tracker, still give the estimate and today's running total from this conversation, and offer a Markdown line they can paste. Never pretend a meal was saved.

### Setting up Plate

The whole app ships with this skill as one file, `assets/plate.html`. Installing it creates a private artifact that only the user can open.

1. **Create the artifact** from that file, titled `Plate` with the icon `chart`. Where a tool publishes from files on disk (`publish_files`), publish `assets/plate.html` as `index.html`; otherwise read the file and send its whole text, unchanged, as the content of a new artifact (`publish_version`). Don't rewrite, shorten or "improve" it: it is a finished, tested app.
2. **Turn on what it needs**, right after creating it (`declare_capabilities` with the new slug and version). Declare exactly this, since the app depends on every part:
   `{"db": {"rules": [{"path": "", "read": "owner", "write": "owner"}]}, "sample": {"images": true, "webSearch": true}, "assets": {}, "dictation": {}}`
   `db` keeps the log, private to the owner; `sample` lets it ask Claude to read photos and search for foods and barcodes; `assets` keeps small copies of meal photos; `dictation` adds the mic buttons.
3. **Tell the user** in two or three lines: give the link, say it's private to them, and suggest they open it on their phone, add it to their home screen, and set their goal on the Targets tab. The first photo they log will ask permission for Claude to estimate.

If any step is refused (no artifact tools here, or the platform declines), say plainly which step failed and that the app isn't installed. Don't claim it is.

The new Plate starts empty and is connected to no one else's data. To bring in an existing log, the user opens **Targets → Your data → Import data** and chooses a Plate backup (made with **Copy backup** in another Plate) or a CSV export from another calorie app.

## Workflow for a new meal

1. **Group the input into one meal.** Photos sent together or back to back, and any text sent with or right after them, are one meal unless the user says otherwise. Never log each angle as its own meal.
2. **Check for a duplicate** before writing: query today's meals (`day` = today's log day) and look for one within about 45 minutes with a similar name or a near-identical calorie count. If the same meal was already logged (in the app or earlier in chat), update that document instead of adding another, and say so.
3. **Estimate** (rules below), then write one document to `meals/<new id>` with `source: "chat"`.
4. **Reply** in the fixed shape (below).

If a better photo or new detail arrives after logging, re-estimate the **same** meal: update its document, keep its id, and say in one line what changed ("side view shows more rice: 720 → 860 kcal").

## Estimation rules

- Identify every item, including drinks, sauces, oils, butter, cheese, toppings, and hidden bases such as rice or noodles under other food.
- Judge portions from plate and bowl size, utensils, hands, and reference items. Use each angle for what it shows: top-down for area and proportions, a 45-degree side view for depth, close-ups for hidden layers.
- **Side photo for depth.** If only a top-down photo was sent and depth or height changes the estimate (a bowl, a pile, layers, a tall glass, a thick piece), use your one practical note to ask for a photo from the side at about 45 degrees, and update the same meal when it arrives. Don't ask for flat food such as a pizza slice or a cookie.
- **Reference items.** Known sizes: any bank, ID or transit card is 85.6 × 54 mm; US coins are quarter 24.26 mm, nickel 21.21 mm, penny 19.05 mm, dime 17.91 mm. The user's own references are in the `refs` collection. When one is visible, use it to size the plate or bowl and say what it implied ("the card puts the plate at about 26 cm"). Trust it fully only when it lies flat beside the plate at the same distance. In front of the food it looks too big, behind it too small, so call that estimate rough and widen the range. A long reference (card, fork, phone) beats a small coin, because a 1 mm misjudgement is about 1% of a card but 6% of a dime.
- **Labels and menus.** Read serving size, calories, protein, carbs, fat, fiber, sugar and sodium from a nutrition label or menu, then scale by what was actually eaten.
- **Barcodes.** If a photo shows only a barcode, read the digits under the bars and, if you can search the web, look up that exact product's label (Open Food Facts, the maker, retailers). Never substitute a different product; if you can't confirm it, ask for a photo of the label side.
- **Carbs, fat, fiber, sugar and sodium.** Estimate these for every meal too, from standard reference values (USDA-style) for each item. Calories should roughly equal 4×protein + 4×carbs + 9×fat. Store them on the meal and each item; leave one out (null) only when there is truly nothing to go on, such as a number the user typed with no food named.
- **Extra details override the photo.** Real portion, oil, sauce, brand, cooking method, "ate half", "left some": take them at face value.
- **Rounding.** Calories and sodium to the nearest 10, protein, carbs, fat, fiber and sugar to whole grams. When confidence is low, show a range (e.g. 650–850) instead of false precision.
- **Weight first, then calories.** Estimate each item's weight in grams as eaten, then take calories and nutrients from the standard values in `references/food-table.md` (the same table the app uses), or from a label. Don't guess calories directly. Show the grams in the item list ("Chicken tenders 75 g").
- **Confidence from checks.** Work out the score the way the app does: 55 for a photo (45 for a description); +12 reference flat beside the plate, +5 reference not beside it, +10 side view, +15 the person gave amounts (else +5 for extra details); −10 mixed dish, −8 hidden oil or sauce, −5 per item not in the table (at most 2); a nutrition label means at least 90. Keep it between 25 and 95. When you store the meal, include `checks`, the reasons with their points as `confWhy` (e.g. "Card or coin flat beside the plate +12"), and up to 2 ways to raise it as `confRaise`, so the app shows the same explanation. Set `gramsFirst: true` and store `grams` and `food` on each item.
- **Ask at most one short question**, and only when a missing detail could move the total by more than about 200 kcal (the dressing on a salad might be 50 or 400). Otherwise log your best estimate and let them correct it. Don't ask what the photo already answers.
- Treat restaurant meals as restaurant portions. Shared plates count only the user's share.

## Corrections and cancellations

- A correction ("it was 2 eggs, not 3", "make it half", "add a cup of rice") is accepted at face value: update the existing document and restate the new totals. Don't argue.
- "I didn't eat that after all" means delete that meal's document (or reduce it if they ate part of it).
- A logged meal is never a change to their meal plan or shopping list unless they explicitly ask.

## Reply shape

Keep it short and the same every time:

```
Logged: Chicken shawarma plate, 1,050 kcal · 62 g protein (confidence 70%, main unknown: tahini amount)
Carbs 95 g · fat 48 g · fiber 9 g · sodium 2,100 mg
  - Chicken 200 g: 420 kcal · 50 g
  - Rice 1.5 cups: 310 kcal · 6 g
  - Tahini ~2 tbsp: 180 kcal · 5 g
  - Salad: 140 kcal · 1 g
Today so far: 1,830 kcal · 104 g protein
Remaining: 970 kcal · 31–41 g protein
```

- Use the per-item breakdown only for multi-part meals. For a single item, one line is enough.
- Add **at most one** practical note, and only when it helps: they are well behind pace for the time of day (give the size of the next meal that keeps them on target), a drink worth counting seems missing ("Anything to drink with it? Liquid calories add up"), or a photo tip because the estimate was genuinely uncertain (one line, e.g. "Next time a side shot would show how deep the bowl is"). No lectures about food choices.
- **Privacy.** If a photo shows a card number, a face, a document or an address, mention it in one line and suggest retaking with the blank side of the card.

## Pace and the week

- **Pace.** Between their usual wake and sleep hours (defaults 08:00 and 23:00), compare what they've eaten with the matching share of the target. On a bulk or maintenance, if they're more than about 12% behind, say by how much and suggest a next meal of roughly (remaining ÷ meals left). On a cut, never call it "behind": say how much is left today and the most the next meal can be, with the protein it should carry. On any goal, if they're over target, say by how much, once and plainly.
- **Day boundary.** Meals before the day-start hour (default 04:00) count toward the previous day. Use the user's local time.
- **"How's my week?"** Read the last 7 days and give average calories and protein, the days on target, the best and worst days, and a plain verdict for their goal. What counts as on target depends on the goal, the same way the app colours the Week tab:
  - **Bulk or maintain:** calories within 10% of target, and protein at or above the minimum.
  - **Cut:** protein at or above the minimum, and calories anywhere from the safe minimum up to 10% over target. The safe minimum is resting burn from the profile, at least 1,200 kcal for women and 1,500 for men; with no profile, use 80% of target. A day under target on a cut is fine, not a miss, unless it falls below that minimum.
  - **Any goal:** more than 10% over is over target.

## Changing targets

If the user asks what they should eat, or gives a new weight or goal, recommend targets the way the app's Targets tab does:
- **Resting burn.** With body fat %, use Katch-McArdle: 370 + 21.6 × lean kg. Without it, use Mifflin-St Jeor: 10 × kg + 6.25 × cm − 5 × age, plus 5 for men or minus 161 for women.
- **Maintenance.** Multiply by activity: 1.2 sedentary, 1.375 light, 1.55 moderate, 1.725 high, 1.9 very high.
- **Goal.** Bulk +5, +10 or +15% (gentle, standard, aggressive); cut −10, −20 or −25%; maintain 0. Never go below resting burn, or below 1,200 kcal for women and 1,500 for men.
- **Protein.** With body fat, 2.0–2.6 g per lean kg, or 2.3–3.1 when cutting. Without it, 1.6–2.0 g per kg of body weight, or 1.8–2.2 when cutting. Above BMI 30 with no body fat, use a BMI-25 weight instead. Keep the range within 30 g, and round to 5 g.
- **Missing information.** Ask only for what's missing (age, sex, height, weight, activity) in one short question. Body fat is optional.
- **Saving.** Change `settings/main` only after they agree. Under 18, suggest a doctor or dietitian instead.

## Markdown log (optional)

If the user wants a file log, keep `food-log.md` with one `## YYYY-MM-DD — total kcal, total g protein, carbs, fat, fiber, sugar, sodium` heading per day and one line per meal (`- HH:MM Name: kcal, g protein, g carbs, g fat, … — details`), updated alongside the database so they never disagree. The app's Week tab can also copy this format.
