# Real sprite sheets (calibration set)

Pictures downloaded from OpenGameArt pages whose licence is CC0 (checked with the strict CC0 rule
of `online-source.ts`). They calibrate the similarity thresholds of `sprite-sheet.ts` against real
art: `real-sheets.test.ts` says what is expected of each one. Add a sheet here (with its page)
when a real picture is cut wrongly, then fix the thresholds.

| File                         | OpenGameArt page                                                | Expected                                    |
| ---------------------------- | --------------------------------------------------------------- | ------------------------------------------- |
| old-hero.png                 | https://opengameart.org/content/classic-hero                    | walk of 6                                   |
| player-sprite.png            | https://opengameart.org/content/gudejump-art-pack               | walk of 8                                   |
| knight-guy.png               | https://opengameart.org/content/classic-knight-animated         | walk of 5                                   |
| girl-adventurer.png          | https://opengameart.org/content/plucky-girl-adventuror-animated | walk of 6                                   |
| miss-princess.png            | https://opengameart.org/content/miss-princess-animated-16x16    | walk of 2                                   |
| cat-idle.png                 | https://opengameart.org/content/a-cat                           | walk of 3                                   |
| zombies-skeletons.png        | https://opengameart.org/content/zombies-skeletons               | walk of 2                                   |
| piglook-32x32.png            | https://opengameart.org/content/piglook-sprite-sheet-32x32      | walk of 3 (cells edge to edge)              |
| classic-hero-and-baddies.png | https://opengameart.org/content/classic-hero-and-baddies-pack   | walk of the green hero (4), not a red enemy |
| egyptian-rpg.png             | https://opengameart.org/content/egyptian-rpg                    | walk of 4 (4 views of one character)        |
| critters-8x8.png             | https://opengameart.org/content/8x8-critter-pack                | refused (no plain background)               |
| arcade-atlas.png             | https://opengameart.org/content/arcade-platformer-assets        | refused (atlas)                             |

`npm run sheets:check` (GB-113, `tools/sheet-poses-check.mjs`) asks the real model to name the poses of
these sheets and prints its answers: run it after any change to the sheet-poses prompts
(`CLAUDE_CONFIG_DIR=~/.claude` or `CLAUDE_CODE_OAUTH_TOKEN`).

`expectations.json` (GB-160) records, for each sheet that has candidate rows, what the labeller
should answer for `jump` and `hurt` (row number as on the contact sheet, a list of acceptable rows,
`null` for "no such row" or `"skip"` when undecidable by eye). `sheets:check` compares every pass
with it (`--passes N`, default 3, the model varies) and exits with 1 on a mismatch. Rules and tests:
`tools/sheet-poses-expect.mjs`, `assets-tools/test/sheet-expectations.test.mjs`.
