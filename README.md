# Plate Calorie Counter: Claude skill

`calorie-logger` is a Claude skill for logging meals from a photo or a description. It works out calories, protein, carbs, fat, fiber, sugar and sodium, and keeps a running daily total against your target. It saves meals into the **Plate** tracker app (a Claude artifact), so meals logged in chat and in the app show up in both places.

## What it does

- Estimates every item in a meal photo, including oils, sauces, drinks and hidden layers such as rice under the food. Several photos of the same meal are counted once.
- Reads nutrition labels and menus, and looks up barcodes by number.
- Uses reference items in the photo for scale: a bank or ID card (85.6 × 54 mm), a US quarter, nickel, penny or dime, or your own measured items.
- Gives honest estimates: calories to the nearest 10, a range when it is unsure, and at most one question, asked only when a missing detail could change the total by more than about 200 kcal.
- Handles corrections ("I only ate half", "there was rice underneath"), deletions and repeat meals.
- Tracks pace through the day and gives a weekly summary that follows your goal (bulk, cut or maintain).

## Install

Download `calorie-logger.skill` and add it where you manage skills in Claude. You can also copy the `calorie-logger/` folder into your skills directory.

## Files

- `calorie-logger/SKILL.md`: the skill itself, covering the workflow, estimation rules and reply format
- `calorie-logger/references/data-model.md`: how meals, references and settings are stored in the Plate app's database
- `calorie-logger.skill`: the same skill, packaged for installing

The skill points to one specific Plate artifact. Only that artifact's owner can read or write its data. To use the skill with your own copy of Plate, change the artifact link and slug in `SKILL.md` and `references/data-model.md`.
