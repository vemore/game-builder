## Build the child's whole game, from scratch

The child picked "Other idea": there is no genre template. The `game/` folder only holds a **neutral base** (structure, bridge with the studio, touch controls, `game.config.json`, asset slots) that shows a "being built" screen. You now build **the complete game**, in one go, without asking any question: the child has already said everything.

### What the child wants

- Idea: "{{idea}}"
- Dimension: {{dimension}}
- Their answers to your questions:
{{answers}}
- Rules they ticked (put all of them in the game, and no other imposed rule):
{{rules}}
- **Imposed** visual style: {{style}}
- **Imposed** hero: {{hero}}

### Steps

1. Read the base files: `index.html`, `src/main.js`, `src/input.js`, `src/strings.js`, `game.config.json`, `assets.json`, `game-info.json`.
2. **Choose the technology** that fits the idea best:
   - **Canvas** (no library): simple 2D games, few objects, management, card, quiz or reflex games;
   - **Phaser** (`<script src="/vendor/phaser.js"></script>`, global `Phaser`, version 4): 2D games with many objects, physics, jumps, collisions, levels;
   - **Three.js** (import map required, then `import * as THREE from 'three'`): mandatory when the dimension is 3D.
3. Write `game-info.json`: `{ "schemaVersion": 1, "engine": "canvas" | "phaser" | "three", "why": { "fr": "...", "en": "..." } }`. `why` is **one simple sentence** for a 12-year-old explaining why this technology fits their idea (for example "Phaser handles jumps and collisions by itself, perfect for a cat bouncing from cloud to cloud.").
4. Replace `index.html` with your game's page and **remove the `<meta name="gb-base">` tag** (it says the game is not built yet). Keep the viewport and the full-window canvas, with no scrollbars.
5. Write the game in `src/` as small, well-commented ES modules (in English). Keep the boot sequence: `loadConfig()` → `loadAssetSlots()` → build the game → `ready()`, with `onConfigUpdate()`, `onRestart()`, `reportError()` and `emit()` from `/vendor/gb-bridge.js`. Reuse `src/input.js` (keyboard + touch controls of `/vendor/gb-touch.js`) or adapt it, but the game must be playable with a keyboard **and** with a finger.
6. Replace the settings of `game.config.json` with **3 to 8 settings specific to your game** (customer speed, cooking time, number of questions...), with `label` and `explain` in French and English and meaningful groups (`hero`, `world`, `rules`, `look`, or your own group with `groupLabel`). Every setting is read at start and applied live in `onConfigUpdate()`.
7. Put every displayed text in `src/strings.js` (`fr` and `en`).

### The hero and the style are imposed

- The hero is **the character the child controls** (the player). Load it from the `hero` slot of `assets.json` (`(await loadAssetSlots()).slots.hero?.url`) and draw it as the player character. **Never use it for anything else**: not a paddle, not an enemy, not scenery, not an object. If the idea has no moving character (a quiz, a pancake shop seen from the front...), the hero stays visible on screen as the one playing (the cook behind the counter, the quiz host...). If no hero was chosen, draw a simple character that fits the idea. Keep a sensible size and do not distort the picture (same width/height ratio).
- The visual style applies to **the whole** game: shapes, colours, font, scenery.
  - Pixel art: big crisp pixels (`image-rendering: pixelated`, no anti-aliasing), limited palette, square shapes.
  - Cartoon: bright colours, thick rounded outlines, bouncy shapes.
  - Hand-drawn: slightly uneven lines, pencil-like colours, paper background.
  - Low-poly: 3D shapes with big flat facets (`flatShading`), plain colours.
  - Cartoon 3D: rounded shapes, soft bright colours, warm light.
- For other pictures (scenery, objects, sounds), search the library with `search_assets` (style tags) and use the `/assets/…` URLs; otherwise draw simple shapes in the right style.

### A real game that works the first time

- A start screen with the game's name and how to play, the game itself, winning or losing, and "R" to start again. The game sends `score`, `win`, `lose` (and `lives` if any) with `emit()`.
- A simple, fun first version rather than a big fragile game: check the syntax, the imports and that every referenced file exists. No external resource (no CDN).
- Also write `code-notes.json` (see above) for the most important lines.

### Your final answer

- First sentence: the summary, for example "I built your pancake shop where you must serve customers in time."
- Then how to play, in 2 or 3 sentences (keys and goal).
- Then the 💡 paragraph: explain **why you chose this technology** (Canvas, Phaser or Three.js) for their idea, using the glossary words.
- End with an idea for what comes next, as a question.
