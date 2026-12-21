# Plate data model

The database belongs to the user's own artifact titled "Plate" (find its slug as SKILL.md describes). Only the owner can read or write (database rule `{path: "", read: "owner", write: "owner"}`), so writes from chat go through as the user.

## `meals/<id>`: one document per meal

| Field | Type | Notes |
|---|---|---|
| `id` | string | Same as the document id. From chat use `chat-<epoch ms>`. |
| `name` | string | Short meal name, e.g. "Chicken shawarma plate". |
| `items` | array | `[{name, portion, kcal, protein, carbs, fat, fiber, sugar, sodium}]`; kcal and sodium rounded to 10, grams whole. |
| `kcal` | number | Total, rounded to 10. |
| `protein` | number | Total grams, whole. |
| `carbs`, `fat`, `fiber`, `sugar` | number or null | Total grams, whole. null = not known (older meals, or numbers typed without them); totals skip nulls. |
| `sodium` | number or null | Total milligrams, rounded to 10. |
| `via` | string, optional | `search` or `barcode` when logged from those screens; `barcode` holds the digits. |
| `kcalLow`, `kcalHigh` | number or null | Range; only when confidence < 75. |
| `confidence` | number | 0–100. |
| `uncertainty` | string | Biggest reason it could be off. |
| `assumptions` | string | Portion assumptions that drive the number. |
| `scale` | object or null | `{ref, implied, quality: "good" or "rough"}` when a reference item was used. |
| `question` | string | The one open question, or "". |
| `drinkSeen` | boolean | |
| `privacy` | string[] | Warnings about sensitive things in the photos. |
| `details` | string | "Extra details about the food": everything the user said about this meal. Keep and append; never drop. |
| `day` | "YYYY-MM-DD" | Log day in the user's local time (before the day-start hour counts as the previous day). |
| `time` | "HH:MM" | Local time eaten. |
| `ts` | number | Epoch milliseconds of `day` + `time` in the user's timezone. Used for ordering and duplicate checks. |
| `tz` | string | IANA timezone, e.g. "Asia/Jerusalem". |
| `source` | "app" / "chat" / "repeat" | Write `"chat"` from chat. |
| `photos` | string[] | Asset ids (the app stores small photo copies). Chat leaves this `[]`. |
| `photoHashes` | string[] | Written by the app; chat leaves `[]`. |
| `regularKey` | string | Lower-case sorted words of the name without filler words, e.g. "chicken rice shawarma". Lets the app find regulars. |
| `createdAt`, `updatedAt` | number | Epoch ms. |
| `corrected` | boolean | Set true when the user typed exact numbers. |
| `changeNote` | string | One line on what the last re-estimate changed. |
| `items[].grams`, `items[].food` | number, string | Weight eaten and the food-table key it was counted from (grams-first). |
| `checks` | object | `{reference: "beside"/"rough"/"none", sideView, label, mixedDish, hiddenFat, portionStated}`: what the confidence was worked out from. |
| `confWhy`, `confRaise` | string[] | The reasons behind the confidence, with points, and up to 2 ways to raise it. |
| `gramsFirst` | boolean | Calories came from weights and the food table, not a direct guess. |
| `sideShot` | boolean or null | The estimate said a side photo would help (depth or height matters and no side view was sent). The app asks for one. |
| `sideDone` | boolean | The user skipped the side-photo request. |
| `offline` | boolean | Photographed with no connection and counted later. `ts`, `day` and `time` are when the photo was taken. |

To change a meal, read it first (you need its `version` for `ifVersion`), then `update` or `set` it. To delete one, `delete` it with its `ifVersion`.

## `refs/<id>`: the user's own reference items

`{id, name, lengthMm, widthMm|null, kind: "custom", photo: assetId|null, createdAt}`. The built-in card and US coins are not stored; they're fixed (see SKILL.md).

## `settings/main`

`{kcalTarget: 2800, proteinMin: 135, proteinMax: 145, carbTarget: 380, fatTarget: 80, fiberTarget: 40, sodiumMax: 2300, dayStartHour: 4, wakeHour: 8, sleepHour: 23, keepPhotos: true, textScale: 1}`. If the document doesn't exist, those defaults apply. Write it only when the user asks to change a target.

Optional `profile`, saved by the Targets tab: `{goal: "bulk"|"cut"|"maintain", rate: "gentle"|"standard"|"aggressive", units: "metric"|"us", sex: "male"|"female", age, weightKg, heightCm, bodyFat: number|null, activity: "sedentary"|"light"|"moderate"|"high"|"athlete"}`. Weight and height are always stored in kg and cm; `units` is only how the user likes to see them.

## Daily totals

Not stored: sum `kcal`, `protein` and the other nutrients over `meals` where `day` = the date you want, skipping null values.
