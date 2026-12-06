# `_base`: neutral base for "Autre idée" (GB-003)

Not a genre template (no `template.json`, not listed by `GET /api/templates`). `POST /generate`
copies `game/` into a project whose genre is `custom`; an AI generation turn
(`ChatRequest.generate`) then builds the whole game on it and picks the technology (Canvas,
Phaser or Three.js), recorded in `game/game-info.json`.

What the base provides, and what the AI must keep:

- `index.html`: viewport, full-window canvas, no scrollbars. The `<meta name="gb-base">` marker
  says "nothing built yet": a generation turn is refused by the server while it is still there.
- `src/main.js`: the boot sequence of the contract (`loadConfig` -> `loadAssetSlots` -> build ->
  `ready`), live `onConfigUpdate`, `onRestart`, `reportError` through `/vendor/gb-bridge.js`.
- `src/input.js`: keyboard (arrows/WASD, Space/Z, R) merged with the touch overlay of
  `/vendor/gb-touch.js` into one state.
- `src/strings.js`: in-game texts in `fr` and `en`, language from `?lang=`.
- `game.config.json`: one parameter (`gameSpeed`), literal labels in both languages.
- `assets.json`: asset slots; `hero` is the player character chosen in the wizard.
- `game-info.json`: `{ schemaVersion, engine, why: { fr, en } }`, rewritten by the AI.

While waiting for the AI, the base shows the hero walking around a "building site" screen.
