# Plate build kit

Have any AI that builds apps (Claude, Gemini Canvas, ChatGPT Canvas and others) build its own copy of Plate, stage by stage.

| File | What it is |
|---|---|
| `SPEC.md` | The exact description of Plate: screens, wording, colours, formulas, data format |
| `BUILD-PROMPTS.md` | The prompts to send, in order, with a checklist after each stage, a fix prompt and an upgrade prompt |
| `PLATFORMS.md` | How to connect Plate to each AI, and what to do when the page can't call the AI |

**Quick start**
1. Open a new chat in the AI's app builder.
2. Attach `SPEC.md` and `PLATFORMS.md`.
3. Send the prompts in `BUILD-PROMPTS.md` one at a time, checking each stage before the next.

It takes about 10 messages. Weaker AIs may need a few fix prompts along the way.
