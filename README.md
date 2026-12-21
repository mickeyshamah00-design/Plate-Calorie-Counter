# Plate Calorie Counter

Plate is a calorie and macro tracker that lives in your own Claude artifacts. Snap a photo of a meal, search a food or scan a barcode, and Claude works out calories, protein, carbs, fat, fiber, sugar and sodium. It logs the meal and updates your day against your targets.

The `calorie-logger` Claude skill is the matching way to log in chat: send Claude a food photo or a sentence and it saves the meal into your Plate.

## Use it with any AI (no app, no API key)

`universal/plate-instructions.md` turns almost any AI assistant into Plate: Muse, ChatGPT, Gemini, Claude, Copilot or others. The AI does the estimating itself, so there's nothing to install and no key to paste.

1. Give the AI the file in whichever way it accepts:
   - **Attach** it to a chat, or add it to a project or knowledge files if the AI has them.
   - **Paste** its text into custom instructions.
   - If the instructions box is small, paste `universal/plate-instructions-short.txt` instead (about 1,200 characters).
2. Say **"start"**. It asks your goal and stats, suggests targets, and you start sending food photos or descriptions.
3. Say **"save log"** now and then. It prints your log as a `PLATE LOG` block: keep it in a note, and paste it into a new chat to carry on. The same block imports into the Plate app (Targets → Your data → Import data) and into spreadsheet apps.

In this mode the log lives in the chat, so there are no app screens, and how well photos are read depends on the AI.

## Have any AI build its own Plate app

`build-kit/` lets an AI that builds apps (Gemini Canvas, ChatGPT Canvas, Claude and others) build Plate with its screens, connected to that AI, with no API key:

1. Open a new chat in the AI's app builder, and attach `build-kit/SPEC.md` and `build-kit/PLATFORMS.md`.
2. Send the prompts in `build-kit/BUILD-PROMPTS.md` one at a time, about 10 in all, ticking off the checks after each.
3. Later, send the upgrade prompt to bring that Plate up to a newer spec, or to add a feature.

Where the AI's apps can't call the AI, Plate uses the chat instead: the chat estimates the meal and gives you a `PLATE MEAL:` line, and you tap **Paste a meal**. `build-kit/PLATFORMS.md` covers each AI.

## Get the app (Claude)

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
| `universal/plate-instructions.md` | Plate as plain instructions for any AI |
| `universal/plate-instructions-short.txt` | A short version for small custom-instructions boxes |
| `build-kit/` | Spec, staged build prompts and per-AI notes for building Plate in any AI's app builder |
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
