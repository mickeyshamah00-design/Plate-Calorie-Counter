# Plate: connecting to each AI

Plate keeps everything that differs between AI apps in one object, `Plate.host` (SPEC §10). This file says how to fill it in for each AI.

AI app builders change often. Treat what follows as the best guess as of December 2026, and test it: the **Test storage** button from Stage 1 and the first photo estimate from Stage 2 show what really works. Where a test disagrees with this file, trust the test.

## Pick the AI's way of working

Always try the first one that works, top to bottom:

| Order | Mode | When | What the user gets |
|---|---|---|---|
| 1 | **Built in** | The page can call the AI itself | The full app: snap a photo and it's counted |
| 2 | **Chat hand-off** | The page can't call the AI, but the chat can see photos | Snap in the app or the chat; the chat replies with a `PLATE MEAL:` line; tap **Paste a meal** |
| 3 | **Manual** | Neither works | Enter numbers, Search the user's own log, Week, Targets, backup and import |

Storage, separately, in this order:
1. The platform's own storage, if it has one.
2. `localStorage` under the key `plate.v1`.
3. Memory only: warn the user with a yolk banner saying "This app can't save here. Use Copy backup before you close it."

Never claim data is saved when it isn't.

---

## Claude (artifacts)

- **AI:** yes. Claude's artifact runtime gives the page a way to ask Claude, with images, and web search when the artifact declares it. Use what the runtime provides, and ask Claude in the build chat to look up its current artifact API, so the code doesn't rely on memory.
- **Storage:** yes, a per-user database the artifact declares, with owner-only read and write. Fall back to `localStorage`.
- **Ready-made:** the Plate skill in this repository already installs a finished Claude Plate. Use the build kit only if you want to build it yourself.
- **Prompt to add to Stage 0:**
  ```
  You are Claude, building a Claude artifact. Use the artifact runtime's own APIs for asking
  Claude (with images, and web search if available) and for per-user storage. Declare the
  capabilities the page needs before using them.
  ```

## Gemini (Canvas)

- **AI:** probably. Gemini Canvas apps can be "AI-powered", calling Gemini from inside the app with no key from the user. Ask Gemini to build Plate that way, and to use its current method for calling Gemini from a Canvas app with images.
- **Storage:** uncertain. Assume `localStorage` (it may only last in that browser) and test it with **Test storage**. If it doesn't survive a reload, use backups.
- **Prompt to add to Stage 0:**
  ```
  You are Gemini, building in Canvas. Make Plate an AI-powered Canvas app: Plate.host.askJSON
  should call Gemini from inside the app (with the photos as images), using the current
  supported method for Canvas apps, so I never need an API key. Ask Gemini for JSON output.
  Use localStorage for storage and tell me honestly if Canvas apps can't keep it.
  ```

## ChatGPT (Canvas)

- **AI:** as far as I know, no. A ChatGPT canvas can show and run a web page, but the page can't call ChatGPT. Use **chat hand-off** mode.
- **Storage:** `localStorage` at best; the preview may be reset. Test it, and use backups.
- **How hand-off works here:**
  - Send meal photos in the chat with "log this".
  - ChatGPT replies with a normal Plate summary plus a `PLATE MEAL:` line.
  - Copy that line and tap **Paste a meal** in the app.
  - Put the chat part in a ChatGPT Project's instructions, or in custom instructions: the universal instructions in `../universal/plate-instructions.md`, plus the hand-off rule below.
- **Prompt to add to Stage 0:**
  ```
  You are ChatGPT, building in Canvas. The page can't call you, so build Plate in chat
  hand-off mode (SPEC §10): every AI feature becomes a "send this to the chat" step, and
  "Paste a meal" reads the PLATE MEAL: line you will give me in the chat.
  ```

## Other AIs, including Muse

Ask the AI these three questions in Stage 0. Its answers pick the mode from the table above:
1. Can a page you build call you, with images, without an API key?
2. Can it keep data between visits?
3. Can it search the web?

If the AI can't build apps at all, use `../universal/plate-instructions.md` on its own. Then Plate runs in the chat, with no app screen.

---

## The chat hand-off rule

Add this to the chat's instructions on any AI that uses hand-off mode:

```
When I send a meal to log, reply in Plate's usual format, then add one last line:
PLATE MEAL: date,time,meal name,calories,protein g,carbs g,fat g,fiber g,sugar g,sodium mg,"notes"
Use YYYY-MM-DD and 24-hour time, leave an unknown number empty, and put the notes in
double quotes. For a correction to the last meal, give a new PLATE MEAL line and say
"replaces the previous line" so I can delete the old one in the app.
```

Example:

```
PLATE MEAL: 2026-12-21,13:05,Chicken burrito bowl,640,48,60,18,4,3,800,"no sour cream"
```

## Moving your log between AIs

Logs don't follow you between AIs on their own. To move one:
1. In the old Plate, use **Copy backup**.
2. In the new Plate, open **Import data** and paste the backup.

A `PLATE LOG` block from the chat-only instructions imports the same way.
