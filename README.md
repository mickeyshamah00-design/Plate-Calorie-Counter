# Plate Calorie Counter

Plate is a calorie and macro tracker that lives in your own Claude artifacts. Snap a photo of a meal, search a food or scan a barcode, and Claude works out calories, protein, carbs, fat, fiber, sugar and sodium. It logs the meal and updates your day against your targets.

The `calorie-logger` Claude skill is the matching way to log in chat: send Claude a food photo or a sentence and it saves the meal into your Plate.

## Get it

1. Download `calorie-logger.skill` and add it where you manage skills in Claude.
2. In a Claude chat that can make artifacts, say **"set up Plate"**.

Claude creates Plate as a new artifact in your account. It is private to you and starts with an empty log, connected to nobody else's data. Open it on your phone, add it to your home screen, and set your goal on the **Targets** tab.

Downloading this repository alone can't add an app to your Claude account. Only Claude can create an artifact, which is why setup goes through the skill.

## What Plate does

- **One-tap photo logging.** Several photos of the same meal are counted once, and you can add details or recount.
- **Food search and barcode lookup**, with the source shown.
- **Calories, protein, carbs, fat, fiber, sugar and sodium**, with daily targets.
- **A target calculator** for bulking, cutting or maintaining.
- **Reference items for scale**: a bank or ID card, US coins, or your own measured objects.
- **A week view** whose colours follow your goal.
- **Your data:** **Copy backup** saves your whole log as text. **Import data** brings in a Plate backup or a CSV export from another calorie app, with columns such as Date, Time, Meal, Calories, Protein, Carbs and Fat. Meals already in your log are skipped.

## What's in this repository

| Path | What it is |
|---|---|
| `calorie-logger/SKILL.md` | The skill: logging in chat, estimation rules, and how to set up Plate |
| `calorie-logger/references/data-model.md` | How meals, references and settings are stored in Plate's database |
| `calorie-logger/assets/plate.html` | The whole app as one file. This is what the skill installs |
| `calorie-logger.skill` | The skill, packaged for installing |
| `app/` | The app's source: `index.html`, `logic.js` (calculations), `app.js` (screens) |
| `tools/build_single.py` | Rebuilds `assets/plate.html` from `app/` |
| `tests/` | Logic tests and a test page that runs the app with a stand-in for Claude |

## Changing the app

Edit the files in `app/`, then run:

```
python tools/build_single.py
```

Then repackage `calorie-logger.skill`, a zip of the `calorie-logger/` folder.

To test, serve the repository folder (for example `python -m http.server 8765`) and open:

- `tests/run.html` for the logic tests
- `tests/harness.html` for the app with a stand-in for Claude. Add `?f=single` to test the one-file build, or `?s=weekmixed` for a sample week.
