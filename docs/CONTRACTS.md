# game-builder — Contracts

Source of truth for everything the parallel builders (web, server, templates, assets tools) rely on. Product decisions live in [SPEC.md](SPEC.md); this document pins down the interfaces. Types are implemented in `packages/shared` (zod schemas, inferred TypeScript types); when this text and the code disagree, fix the one that is wrong and keep both aligned.

- Language rule: code, identifiers and comments in English; every user-facing string and AI prompt is French by default through i18n (FR/EN).
- Internal packages (`@game-builder/shared`, `@game-builder/quota`) export their TypeScript source (`exports` -> `./src/index.ts`). Consumers compile them: Vite for `apps/web`, an esbuild/tsup bundle (or `tsx` in dev) for `apps/server`. Do not add a build step to the packages.

## 0. Repository layout and conventions

```
apps/web                 React 19 + Vite + i18next SPA
apps/server              Fastify 5 API, ProjectStore, AgentRunner, static servers
packages/shared          zod schemas + types + static catalogues (wizard, template contract)
packages/quota           quota guard (policy, providers, pause/resume)
templates/<id>/          game templates (section B)
templates/_shared/       JS modules shared by all templates (gb-bridge.js, gb-touch.js)
config/quota.json        committed quota policy (no secret)
tools/quota-guard.mjs    dependency-free CLI used by the dev workflow
data/                    runtime volume, git-ignored (projects, assets, state)
```

Root scripts: `npm run dev | build | test | typecheck | lint | format`. Tests are Vitest (`vitest.config.ts` at the root runs every workspace as a project).

Runtime data (`data/`, overridable with env `GB_DATA_DIR`):

```
data/projects/<project-id>/        git repo of one project
  project.json                     Project (packages/shared ProjectSchema)
  game/                            the game; AI working directory
    index.html  src/*  game.config.json  assets.json  uploads/*
data/assets/<library>/...          shared CC0 libraries (read-only for the AI)
data/assets/manifest.json          AssetManifest (manifest.json.gz: gzip copy served to the games)
data/assets/heroes.json            HeroIndex (section G)
data/assets/animations.json        AnimationIndex: every animation of every pack (section I.5)
data/assets/packs.json             PackIndex v2: pack classification, compatibilities, themes (section I)
data/assets/_status.json           bootstrap status of the asset download (AssetsStatus, section I)
data/assets/_downloads/            archives in progress, checksums.local.json, report.json (never served)
data/state/quota.json              quota guard state
data/state/pack-vision.json      vision classification cache of the asset packs, by pack checksum (section I.4)
data/state/sessions.json           AI session ids per project (server-owned)
data/state/conversations/<id>.json  recorded conversation + advanced-mode switch per project (A.3)
```

Secrets: only `~/docker/game-builder/.env` (outside the repo) holds `CLAUDE_CODE_OAUTH_TOKEN`. No secret, token or personal data in any tracked file or test fixture.

---

## A. REST + SSE API (web <-> server)

All JSON bodies are validated with the zod schemas exported by `@game-builder/shared` (`api.ts`). Paths are built with the `API` object from the same file. Errors always use this shape (`ApiErrorSchema`): `{ "error": { "code", "messageKey", "detail?" } }` with `code` in `not_found | invalid_request | conflict | busy | quota_paused | upload_rejected | internal` and `messageKey` an i18n key of the `errors` namespace. Notable keys besides `errors:<code>`: `errors:not_generated` (config / chat before `POST /generate`, code `not_found`), `errors:agent_unavailable` (chat when the server has no Claude credentials), `errors:agent_failed`, `errors:game_invalid`. The server never leaks stack traces. Project ids are slugs (`ProjectIdSchema`); every route validates the id and refuses path traversal.

| Method and path                                  | Request                   | Response                  | Notes                                                                                                                                                                                                                                                                                                              |
| ------------------------------------------------ | ------------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /api/health`                                | -                         | `HealthResponse`          | liveness; `agentReady: false` when no Claude credentials are configured                                                                                                                                                                                                                                            |
| `GET /api/projects`                              | -                         | `ProjectListResponse`     | sorted by `updatedAt` desc                                                                                                                                                                                                                                                                                         |
| `POST /api/projects`                             | `CreateProjectRequest`    | 201 `ProjectResponse`     | creates folder, `git init`, `project.json`, first step "created"                                                                                                                                                                                                                                                   |
| `GET /api/projects/:id`                          | -                         | `ProjectResponse`         |                                                                                                                                                                                                                                                                                                                    |
| `PATCH /api/projects/:id`                        | `UpdateProjectRequest`    | `ProjectResponse`         | rename, emoji, wizard fields                                                                                                                                                                                                                                                                                       |
| `DELETE /api/projects/:id`                       | -                         | 204                       | deletes the whole project folder (UI asks for confirmation)                                                                                                                                                                                                                                                        |
| `POST /api/projects/:id/wizard`                  | `WizardAnswerRequest`     | `WizardAnswerResponse`    | validates against the catalogue (`isValidAnswer`), stores the answer in `project.wizard`, derives `dimension/genre/style/templateId` (`resolveTemplateId`), commits a `wizard` step                                                                                                                                |
| `POST /api/projects/:id/generate`                | -                         | `GenerateResponse`        | copies `templates/<templateId>/game/` (`templates/_base/game/` for "Autre idée", then `project.build = { status: 'pending' }`) into the project, applies `computeWizardValues` to `game.config.json`, commits. 409 if already generated                                                                            |
| `POST /api/projects/:id/idea/questions`          | `IdeaRequest`             | `IdeaQuestionsResponse`   | "Autre idée" (A.4): one short AI call writes 2-3 questions about the idea; kept in `project.wizard['idea.questions']`, no step. 503 `quota_paused` while paused                                                                                                                                                    |
| `POST /api/projects/:id/idea/rules`              | `IdeaRequest`             | `IdeaRulesResponse`       | "Autre idée" (A.4): custom rules once the questions are answered; kept in `project.wizard['idea.rules']`, no step                                                                                                                                                                                                  |
| `GET /api/projects/:id/history`                  | -                         | `HistoryResponse`         | newest first                                                                                                                                                                                                                                                                                                       |
| `POST /api/projects/:id/history/:stepId/restore` | -                         | `RestoreResponse`         | restores the content of that step and commits a NEW `restore` step; resets the AI session                                                                                                                                                                                                                          |
| `GET /api/projects/:id/config`                   | -                         | `ConfigResponse`          | reads `game/game.config.json`                                                                                                                                                                                                                                                                                      |
| `PATCH /api/projects/:id/config`                 | `PatchConfigRequest`      | `PatchConfigResponse`     | validates with `applyValues`; no AI, no quota. `commit` defaults to true (`slider` step)                                                                                                                                                                                                                           |
| `GET /api/projects/:id/code`                     | -                         | `CodeViewResponse`        | code changed by the last AI step with line notes (section F.3); no AI, no quota                                                                                                                                                                                                                                    |
| `POST /api/projects/:id/code/edit`               | `CodeEditRequest`         | `CodeEditResponse`        | the child changes one value (number, true/false, colour); 409 `errors:code_stale`, 400 `errors:code_value_invalid` / `errors:code_invalid`; commits a `code` step                                                                                                                                                  |
| `GET /api/projects/:id/conversation`             | -                         | `ConversationResponse`    | recorded messages (oldest first) and the advanced-mode switch of the project (section A.3)                                                                                                                                                                                                                         |
| `PUT /api/projects/:id/conversation/mode`        | `{ advanced }`            | `{ advanced }`            | remembers the switch; refused only for an unknown project (works while an AI turn runs)                                                                                                                                                                                                                            |
| `GET /api/projects/:id/diff`                     | query `to`, `from?`       | `StepDiffResponse`        | what changed between two steps (section A.3); no AI, no quota                                                                                                                                                                                                                                                      |
| `GET /api/projects/:id/files`                    | -                         | `FilesResponse`           | code files of the game (read only, same filter as the code view); no AI                                                                                                                                                                                                                                            |
| `GET /api/projects/:id/files/content`            | query `path`              | `FileContentResponse`     | content of one code file (cut at 200 KB); 404 for any other path (hidden, `..`, `uploads/`, `assets.json`...)                                                                                                                                                                                                      |
| `PUT /api/projects/:id/slots/:slot`              | `SetSlotRequest`          | `SetSlotResponse`         | fills an asset slot in `game/assets.json` with `assetId`, `uploadPath` or `heroId` (hero index)                                                                                                                                                                                                                    |
| `POST /api/projects/:id/uploads`                 | multipart, field `file`   | `UploadResponse`          | png/jpeg/webp/gif, max 5 MB (`UPLOAD_MAX_BYTES`), file name sanitised, stored in `game/uploads/`, `upload` step. SVG is refused                                                                                                                                                                                    |
| `PUT /api/projects/:id/thumbnail`                | `SaveThumbnailRequest`    | `SaveThumbnailResponse`   | home picture of the game (GB-001): `{ dataUrl }` = `data:image/jpeg;base64,...`, real JPEG, max 300 KB (`THUMBNAIL_MAX_BYTES`); stored in `<state>/thumbnails/<id>.jpg`, outside the game repository (no step). `GET` returns the JPEG (`Cache-Control: no-cache`), 404 until one exists; deleted with the project |
| `POST /api/projects/:id/chat`                    | `ChatRequest`             | SSE stream of `ChatEvent` | below                                                                                                                                                                                                                                                                                                              |
| `POST /api/projects/:id/chat/cancel`             | -                         | 204                       | aborts the running turn (also aborted when the client closes the stream)                                                                                                                                                                                                                                           |
| `GET /api/templates`                             | -                         | `TemplateListResponse`    | reads every `templates/*/template.json`                                                                                                                                                                                                                                                                            |
| `GET /api/assets`                                | query `AssetSearchQuery`  | `AssetSearchResponse`     | search in `manifest.json` (id, path, tags), filters `kind`, `library`, `tag`                                                                                                                                                                                                                                       |
| `GET /api/heroes`                                | query `HeroSearchQuery`   | `HeroSearchResponse`      | playable characters filtered for `genre` + `dimension`, free-text `q` (FR or EN), `suggestions` (section G)                                                                                                                                                                                                        |
| `GET /api/online-assets/search`                  | query `OnlineSearchQuery` | `OnlineSearchResponse`    | CC0 search on OpenGameArt, done by the server (section G); 503 `online_unavailable`                                                                                                                                                                                                                                |
| `POST /api/online-assets/download`               | `OnlineDownloadRequest`   | `OnlineDownloadResponse`  | strict CC0 re-check, download, hero added to the index; 429 `download_limit`, 400 `online_not_cc0` / `online_unsupported`                                                                                                                                                                                          |
| `GET /api/projects/:id/credits`                  | -                         | `CreditsResponse`         | where the pictures of the game come from (slot `credit` of `assets.json`)                                                                                                                                                                                                                                          |
| `GET /api/quota`                                 | -                         | `QuotaStatus`             | from `QuotaGuard.getStatus()`                                                                                                                                                                                                                                                                                      |
| `GET /api/quota/stream`                          | -                         | SSE                       | frames `event: quota_paused` / `quota_resumed`, `data: QuotaStatus`                                                                                                                                                                                                                                                |

Non-API routes:

| Path                             | Content                                                                                                        |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `/` and any unknown non-API path | SPA `index.html` (history fallback)                                                                            |
| `/play/:id`                      | SPA route: player mode, full-screen game, no editor (also works from another device of the LAN)                |
| `/games/:id/*`                   | working tree of `data/projects/:id/game/`. This is the iframe `src`: `/games/<id>/index.html?v=<cache-buster>` |
| `/vendor/*`                      | local libraries (section B.2), including `gb-hero.js` (section B.7) and `gb-anim.js` (section I.5)             |
| `/assets/*`                      | `data/assets/` (static, read-only; heroes downloaded from the web live in `online/<slug>/`)                    |

CORS: the game iframe is sandboxed without `allow-same-origin`, so its origin is opaque and every request it makes (module scripts, `fetch(game.config.json)`, images, audio) is cross-origin. `/vendor/*`, `/assets/*` and template thumbnails answer with `Content-Security-Policy: sandbox; frame-ancestors 'self'`, so no library file can run as a document of the app origin. `/games/*`, `/vendor/*` and `/assets/*` MUST answer with `Access-Control-Allow-Origin: *` (and `Cross-Origin-Resource-Policy: cross-origin`). The `/api/*` routes do NOT send CORS headers. Recommended `Content-Security-Policy` on `/games/*`: `sandbox allow-scripts allow-pointer-lock; frame-ancestors 'self'; default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' data: blob:; connect-src 'self'; worker-src 'self' blob:` (the import map of three.js games is inline). Responses of `/games/*` use `Cache-Control: no-store`.

Studio iframe: `<iframe src="/games/<id>/index.html?v=<n>" sandbox="allow-scripts" allow="fullscreen">`. Never add `allow-same-origin`, `allow-top-navigation` or `allow-forms`. Full-screen player mode uses the same sandbox.

### A.1 Chat: `POST /api/projects/:id/chat` -> SSE

The browser uses `fetch` and reads the response body stream (EventSource cannot POST). Response headers: `Content-Type: text/event-stream`, `Cache-Control: no-cache`, `X-Accel-Buffering: no`. Each frame is:

```
event: <type>
data: <JSON of the ChatEvent, including "type">

```

A comment line `: ping` is sent every 15 s. The stream ends after `done` or `error`. Only one AI turn runs per project at a time (a second request gets 409 `busy`). Events (`ChatEventSchema`):

| `type`          | Payload                                                                  | Meaning                                                                                                 |
| --------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| `text`          | `{ delta }`                                                              | streamed fragment of the answer (French by default, same language as `ChatRequest.locale`)              |
| `tool`          | `{ name, phase: 'start'\|'end', path? }`                                 | a tool is running; the UI maps it to a plain-language log line (`studio:progress.log.*`, see A.1.1)     |
| `plan`          | `{ title?, items[] }`                                                    | advanced mode: the AI proposes a plan; the game is NOT changed (A.3)                                    |
| `choices`       | `{ choices[] }`                                                          | advanced mode: ready-made answers to the AI's question (buttons)                                        |
| `status`        | `{ phase: 'queued'\|'thinking'\|'writing'\|'validating'\|'committing' }` | coarse progress, drives the phase bar (`studio:progress.steps.*`, see A.1.1)                            |
| `quota_paused`  | `{ resumeAt: ISO\|null, reason }`                                        | the guard paused AI work; the stream STAYS OPEN and the request waits (`QuotaGuard.waitUntilAvailable`) |
| `quota_resumed` | `{}`                                                                     | the guard released the request, work continues (`status` follows)                                       |
| `done`          | `{ step: Step\|null, reloadGame: boolean, messageId? }`                  | end of turn; `step` is the new commit if files changed                                                  |
| `error`         | `{ messageKey, detail? }`                                                | terminal failure (`errors:agent_failed`, `errors:game_invalid`, ...)                                    |

Turn lifecycle on the server: check quota (emit `quota_paused` and wait if needed) -> `status thinking` -> run the Agent SDK with working directory limited to `data/projects/:id/game/` (tools Read, Write, Edit, Glob, Grep + custom asset-search tool; no Bash, no network) -> forward `text`/`tool` events -> `status validating` (load check) -> if invalid, restore the working tree and emit `error game_invalid` -> `status committing` -> commit with a child-readable message -> `done`. Every SDK message goes through `QuotaGuard.ingestSdkMessage`; an SDK error of type `rate_limit` or an HTTP 429 goes through `QuotaGuard.reportRateLimitError` and the turn is retried after resume.

Turn log (server): every turn (including failed, aborted and unchanged ones) writes ONE structured line at the end, `info` level, message `ai turn <outcome> in <n>s`, object `{ event: 'ai_turn', projectId, outcome, durationMs, agentMs, attempts, toolCalls, tools: { <name>: count }, stepId?, usage?, detail? }`. `outcome` is one of `committed | no_change | aborted | error | invalid | rate_limited | not_generated | unavailable`; `durationMs` includes quota waits, `agentMs` only the time spent in the agent; `usage` (`AgentUsage`: input/output/cache tokens, `numTurns`, `costUsd`) comes from the SDK `result` message and is summed over retries, absent when the SDK reports nothing.

#### A.1.1 Progress of a turn in the studio (GB-004)

`apps/web/src/hooks/chatActivity.ts` folds the SSE events into `ChatActivity` (`phase`, current `tool`, `step`, `startedAt`, `log`); `<GenerationProgress>` renders it above the composer while a turn runs. No percentage: the duration is unknown.

- Phase bar `Comprendre -> Imaginer -> Écrire -> Vérifier -> Enregistrer` (`understand | imagine | write | verify | save`), monotonic during a turn: `understand` from the start and while reading; `imagine` after a read tool ends or text streams; `write` at the first `Write`/`Edit` (or `status writing`); `verify` at `status validating`; `save` at `status committing`.
- Elapsed timer (`m:ss`), last action in plain words, and an expandable activity log built from `tool` start events and statuses. File paths are mapped to kid-friendly names by `describeFile` (`game.config.json` -> "les réglages de ton jeu", `src/customers.js` -> "le fichier des clients"...; fallback "un fichier de ton jeu"); consecutive identical entries are merged. Texts: `studio:progress.log.<kind>` with `{{what}}` = `studio:progress.target.<target>`.
- "Le sais-tu ?" card (F.4) with `factActivityOf(activity)`, rotating every 20 s; a prominent Stop button (`POST /chat/cancel`, the working tree is restored, so the game stays as it was); the game panel is untouched during the turn (still playable) and reloads on `done.reloadGame`.

When the guard is paused, everything that does not use the AI (config PATCH, history, restore, uploads, assets, the game itself) keeps working; only `POST .../chat` waits, and `GET /api/quota` / `/api/quota/stream` let the UI show the "companion is resting" message (`quota:paused.withTime`).

### A.4 "Autre idée": a game built from scratch (GB-003)

- **Wizard.** Genre `custom` (with `customText`) adds the step `idea` (kind `questions`) after `genre`: the web calls `POST .../idea/questions` (`{ locale, refresh? }`), shows each `IdeaQuestion` (`{ id: q1.., text, choices[2..4] }`) with buttons and a free answer, then answers the step with `value: 'answered'` and `ideaAnswers: [{ question, answer }]` (stored in `idea.answers`). At the rules step it calls `POST .../idea/rules` and shows the `CustomRule`s (`{ id: r1.., label, explain, emoji }`, 3-6, texts in the project language) as checkable cards instead of the catalogue; the `rules` answer then holds `r<n>` ids (`validChoiceIds`). Changing the idea drops `idea.*`, `idea` and `rules`; other answers drop the custom rules. Both calls are one model call without tools (`AgentRunner.complete`, prompts `idea-system.md`, `idea-questions.md`, `idea-rules.md`); the result is cached in `project.wizard` (JSON strings) and the server rebuilds ids and limits. While the guard pauses the AI they answer 503 `quota_paused` at once: the wizard says the companion is resting (with the resume time), retries by itself when `/api/quota` turns available, and offers "Réessayer". Without credentials: 503 `errors:agent_unavailable`. The "Créer mon jeu" button stays disabled until the custom rules exist: there is no default game.
- **Base.** `resolveTemplateId` returns `_base` (`CUSTOM_BASE_TEMPLATE`, folder `templates/_base/`, not a catalogue template, no `template.json`): neutral page with the `<meta name="gb-base">` marker, the boot sequence and bridge, `src/input.js` (keyboard + `gb-touch.js`), `src/strings.js`, one parameter (`gameSpeed`), `assets.json` (the hero goes to the `hero` slot) and `game-info.json`. It shows the hero walking on a "being built" screen.
- **Generation.** Right after `POST /generate`, the web sends `ChatRequest.generate: true` (refused with `errors:build_unavailable` unless `project.build.status === 'pending'`). The turn goes through the normal chat pipeline (quota wait, SSE progress of A.1.1, cancel, validation, commit) but always in guided mode, on a fresh AI session, with the prompt `prompts/<lng>/generate.md` filled by `buildGenerationBrief` (idea, answers, ticked custom rules with their explanation, imposed style, imposed hero = the `hero` slot as the player character, never another object). The AI chooses Canvas, Phaser or Three.js (Three.js for 3D) and writes `game/game-info.json` `{ schemaVersion: 1, engine, why: { fr, en } }`. The turn is invalid (`errors:game_invalid`, working tree restored) if `index.html` still carries the `gb-base` marker, and an error if nothing changed. On success the server stores `project.build = { status: 'built', engine, why }` and commits (title from the AI, fallback `server:step.built`). While `pending` the chat panel shows "Construire mon jeu" to start again. The game sheet (F) shows the engine and the AI's reason.
- **Titles.** Wizard steps never have an empty title: `projects:step.customIdea` ("Mon idée : ..."), `projects:step.ideaAnswered`, custom rule labels, `projects:step.wizardNone` when nothing is ticked; the base copy is `server:step.baseReady`.

### A.2 History / step titles

A step is one commit; its `kind` is `wizard | slider | ai | restore | upload | code` (`code` = the child changed a value in the code view, title key `projects:step.code`). `StepSchema.title` is `{ text, key?, params? }`: `text` is always present (written in the project language, used verbatim for AI-written titles); `key` + `params` let the UI re-render the title in the current UI language (`projects:step.*`). Git vocabulary (commit, sha, branch) never appears in UI strings. `index` is 1-based, oldest first. `restore` never rewrites history.

### A.3 Conversation and advanced mode (GB-005)

- **Record.** `apps/server/src/chat/conversation-store.ts` writes `data/state/conversations/<projectId>.json` (`{ version: 1, advanced, messages[] }`, at most 400 messages, 20,000 characters each). It lives outside the project's git repository on purpose: restoring a step never rewrites what was said. `GET .../conversation` returns it (invalid entries are dropped). The web loads it when a project opens (both modes) and `send` waits for it. Deleting the project deletes it.
- **Message** (`ConversationMessageSchema`): `{ id, role, text, createdAt, mode: 'guided'|'advanced', stepId?, plan?, choices?, errorKey? }`. `ChatService` appends the child's message at the start of a turn and the assistant message at its end (also for aborted or failed turns when something was said); `done.messageId` is the id of the latter. `stepId` is the full commit id of the step the turn created. `ChatRequest.hidden` (automatic repair) records only the assistant's answer.
- **Mode.** `ChatRequest.advanced` (optional) wins over the stored switch; unless the request is `hidden`, it is stored too. The web always sends its current switch (`false` for automatic requests). `PUT .../conversation/mode` changes it without a turn.
- **Advanced turn** (`AgentTurnInput.advanced = { allowWrite, planAnswer? }`): the system prompt gets `prompts/<lng>/advanced.md` (four ways to answer: discuss without modifying, ask one question with `offer_choices`, propose a plan with `propose_plan`, or act at once for a small and clear request) and the in-process MCP server `dialog` (`agent/dialog-tools.ts`) with two tools that touch no file: `propose_plan({ items[1..8], title? })` -> SSE `plan`, `offer_choices({ choices[2..4] })` -> SSE `choices`. Both end the turn.
- **Guarantees (server side).** Once the AI called `propose_plan` or `offer_choices`, or when the child modifies or refuses a plan (`allowWrite: false`), the PreToolUse hook refuses `Write`, `Edit` and `copy_asset`, and `ChatService` discards any change in the working tree at the end of the turn (no step, `reloadGame: false`). Only an approved plan (or a small request the AI judges clear) can create a step.
- **Plan answer.** `ChatRequest.planAction = { messageId, action: 'approve'|'modify'|'refuse' }` with `message` = the child's text (for `modify`, the changes asked). The plan is read from the recorded message, never from the request; it must be `pending` (else SSE `error` `errors:plan_unavailable`, no AI call). The status becomes `approved | modified | refused` at once; a failed or cancelled approval puts it back to `pending`. The turn prompt is `prompts/<lng>/chat-turn-plan-<action>.md` with `{{plan}}` as numbered lines. `modify` makes the AI propose a new plan (a new message), `refuse` makes it ask what to do instead.
- **Diff and files.** `GET .../diff?to=<stepId>&from=<stepId>`: `from` absent = the step just before `to` (`from: null` for the first step, compared with an empty tree); either id may be abbreviated; 400 on a malformed id, 404 on an unknown step. Response `{ from: Step|null, to: Step, files: CodeFileView[] }` with the same line format and notes as the code view (F.3) but without `literals` (values are those of step `to`); at most 8 files, 220 lines each. `GET .../files` and `.../files/content?path=` expose the code files of the working tree, read only.
- **Web.** `useChat` exposes `advanced`, `setAdvanced`, `loaded`; messages carry `serverId`, `stepId`, `plan`, `choices`. `ChatPanel` shows the switch (`role="switch"`), the plan card (validate / change / refuse), the answer buttons (last message only), and the marks "the game changed" (links "Step N" -> history tab, "See the changes" -> files tab) or "just a chat". The `Files` tab (`FilesPanel`) exists only in advanced mode: changes between two steps (`DiffFiles`), read-only file viewer, and a button to the explained code view (F.3). The history shows "See the changes" for the selected step in advanced mode.

---

## B. Game template contract

### B.1 Folder layout

```
templates/<id>/                  <id> in TEMPLATE_IDS: platformer-2d | topdown-2d | explore-3d | arcade-canvas
  template.json                  TemplateMeta (packages/shared TemplateMetaSchema)
  thumbnail.svg | preview.png    optional image named by template.json `preview`, served at /templates/<id>/<file>
  locales/{fr,en}.json           `params` and `templates` namespaces for this template (merged into the web locales)
  game/                          copied as is into data/projects/<pid>/game/
    index.html                   entry point
    src/*.js                     ES modules, small files, English comments (the AI extends them)
    game.config.json             GameConfig: exposed parameters (sliders)
    assets.json                  AssetSlotsFile: assets filling the slots (hero, world...)
templates/_shared/               gb-bridge.js, gb-touch.js (served as /vendor/gb-bridge.js, /vendor/gb-touch.js)
templates/_base/game/            neutral base of "Autre idée" (A.4), copied like a template, not listed
```

`template.json` carries: `id` (= folder name), `engine` (`phaser|three|canvas`), `dimension`, `genres` (wizard genre ids it serves), `nameKey`/`descriptionKey` (i18n keys in namespace `templates`), optional `preview`, `assetSlots` (`key`, `labelKey`, accepted asset `kinds`) and `wizardMapping` (how wizard answers set `game.config.json` values, see `computeWizardValues`). Example:

```json
{
  "schemaVersion": 1,
  "id": "platformer-2d",
  "engine": "phaser",
  "dimension": "2d",
  "genres": ["platformer"],
  "nameKey": "templates:platformer-2d.name",
  "descriptionKey": "templates:platformer-2d.description",
  "assetSlots": [
    { "key": "hero", "labelKey": "templates:platformer-2d.slots.hero", "kinds": ["sprite"] }
  ],
  "wizardMapping": [
    {
      "when": { "step": "rules", "choice": "enemies" },
      "set": { "enemies": true },
      "otherwise": { "enemies": false }
    },
    { "when": { "step": "style", "choice": "pixel-art" }, "set": { "visualStyle": "pixel-art" } }
  ]
}
```

`game.config.json` (`GameConfigSchema`): `{ "schemaVersion": 1, "params": [ { key, type: number|boolean|select|color, min/max/step | options, default, value, labelKey, explainKey, group } ] }`. Labels and explanations are i18n keys in namespace `params`, convention `params:<templateId>.<key>.label` / `.explain` (one simple sentence with a concrete example, e.g. "Plus la gravité est forte, plus ton héros retombe vite, comme sur une grosse planète."). Suggested groups: `hero`, `world`, `rules`, `look`; the AI may invent its own group (any slug) and then gives its title in the optional `groupLabel` (string or `{ fr, en }`) on the params of that group. `value` is the live value, `default` the template default; PATCH changes `value` only. Every key MUST be read by the game (no dead slider). Parameters may also carry optional literal `label` / `explain` (and `label` on select options), either a string or `{ fr, en }` so they follow a language switch: the AI adds parameters but cannot edit locale files, so the UI renders `labelKey` when it exists and falls back to `label`, then to a humanised key.

Template texts live in `templates/<id>/locales/{fr,en}.json`, shaped `{ "params": { "<id>": {...} }, "templates": { "<id>": { name, description, slots } } }`. `npm run i18n:templates` (`tools/sync-template-locales.mjs`) merges them into `apps/web/src/locales/<lng>/{params,templates}.json` (generated, committed, read by both the web app and the server); a test fails when they are out of date.

### B.2 Libraries and assets (no CDN)

The server maps these URLs to `node_modules` (fixed allowlist, nothing else under `/vendor`), constants in `VENDOR_URLS`:

| URL                                           | Source                                                                   |
| --------------------------------------------- | ------------------------------------------------------------------------ |
| `/vendor/phaser.js`                           | `node_modules/phaser/dist/phaser.js` (UMD, global `Phaser`, Phaser 4)    |
| `/vendor/three.module.js`                     | `node_modules/three/build/three.module.js`                               |
| `/vendor/three.core.js`                       | `node_modules/three/build/three.core.js` (imported by the previous file) |
| `/vendor/three-addons/*`                      | `node_modules/three/examples/jsm/*` (GLTFLoader, OrbitControls...)       |
| `/vendor/gb-bridge.js`, `/vendor/gb-touch.js` | `templates/_shared/`                                                     |
| `/vendor/gb-hero.js`, `/vendor/gb-anim.js`    | `templates/_shared/` (the hero, section B.7; pack animations, I.5)       |

Three.js games declare, verbatim, in `index.html` before any module script:

```html
<script type="importmap">
  { "imports": { "three": "/vendor/three.module.js", "three/addons/": "/vendor/three-addons/" } }
</script>
```

(`THREE_IMPORT_MAP` in shared), then `import * as THREE from 'three'`. Phaser games use `<script src="/vendor/phaser.js"></script>`. Canvas games use no library.

Library assets are normally not copied into the project: games reference them by absolute URL `/assets/<manifest path>` (`assetUrl()`), normally through `game/assets.json` slots, or hard-coded from the asset-search tool by the AI. Uploads are project files referenced relatively (`uploads/hero.png`). Games must not reference any other host (CSP `connect-src 'self'`). The AI also has a `copy_asset` tool that copies a library file into `game/assets/` when a game really needs a local copy; the prompt asks it to prefer `/assets/` URLs.

Thumbnails: `assets-tools` writes `data/assets/_thumbs/<entry.path>.png` (max 128 px) for images larger than 128 px; smaller images are their own thumbnail. The server serves `/assets/_thumbs/*` and refuses every other underscore-prefixed folder of `data/assets/` (`_downloads`...).

### B.7 The hero in the games (GB-002)

The `hero` slot of `game/assets.json` (`AssetSlotsFileSchema`) carries, besides `url`: `heroId`, `name { fr, en }`, `facing` (`side` = profile facing right, `rotate` = seen from above facing right, `front` = facing the viewer), `pixelArt`, `preview` (still picture), `frames` (URLs per animation `idle`, `walk`, `jump`, `hurt`, 2D only) and `credit { source, author? }`. A drawing sent by the child only has `url`. For a 3D hero `url` is a `.glb`/`.gltf` model with its own animation clips (`idle`, `walk`, `sprint`...).

`/vendor/gb-hero.js` (`templates/_shared/gb-hero.js`) reads the slot (`readHero`), lists the pictures to load (`heroTextures`), picks the frame (`pickHeroFrame`: hurt, jump, walk, idle) and loads images for canvas games (`loadHeroImages`, `heroImageFor`). Every template uses the chosen hero as THE player character, whatever the `useLibraryArt` switch says: the platformer and the top-down game swap walk/jump frames (a single picture gets a small bounce, `rotate` heroes turn toward the walking direction), the arcade game stands the hero on the paddle (the paddle itself stays a drawn bar), the 3D game clones the model with `SkeletonUtils` and cross-fades `idle` / `walk` / `run` (in vehicle mode the character drives the vehicle). With no hero the procedural graphics are used: the games never look up a "player" sprite in the manifest by themselves.

### B.3 Boot sequence and `gb-bridge.js`

`index.html` -> load the engine -> `const { config, values } = await loadConfig()` (fetch of `./game.config.json`, returns the validated config and the flat values map) -> `loadAssetSlots()` (fetch `./assets.json`) -> build the game with `values` -> `ready()`.

`templates/_shared/gb-bridge.js` (owned by the template builder) is an ES module exporting:

| Export                         | Role                                                                                                                         |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| `loadConfig()`                 | fetch and return `{ config, values }`                                                                                        |
| `loadAssetSlots()`             | fetch `./assets.json`, return `{ slots }` (empty when absent)                                                                |
| `ready()`                      | `postMessage({type:'ready'})` to the parent                                                                                  |
| `emit(name, data?)`            | `postMessage({type:'event', name, data})`                                                                                    |
| `onConfigUpdate(fn)`           | `fn(valuesMap)` on each `config:update`                                                                                      |
| `onRestart(fn)`                | `fn()` on each `restart`                                                                                                     |
| `captureScreenshot(maxWidth?)` | JPEG data URL of the biggest `<canvas>` of the page (null when none or tainted); used for the `screenshot` message (GB-001)  |
| `reportError(message, stack?)` | `postMessage({type:'error', ...})`; the module also installs `window.onerror` and `unhandledrejection` handlers that call it |

### B.4 postMessage protocol (`StudioToGameMessageSchema`, `GameToStudioMessageSchema`)

The iframe origin is opaque, so `targetOrigin` is `'*'` in both directions and the receiver checks the source window instead: the studio accepts only messages with `event.source === iframe.contentWindow`; the game accepts only `event.source === window.parent`. Messages are plain JSON objects; unknown or malformed messages are ignored.

| Direction      | Message                                                  | Meaning                                                                                                                                                                                                                                                                                                                                                                                       |
| -------------- | -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| studio -> game | `{ type: 'config:update', config: { key: value, ... } }` | flat map of changed (or all) values; the game applies them live, without reload, whenever possible (speed, gravity, colours, toggles). If a value cannot be applied live the game restarts its scene by itself                                                                                                                                                                                |
| studio -> game | `{ type: 'restart' }`                                    | restart the level / game state, keeping the current config                                                                                                                                                                                                                                                                                                                                    |
| game -> studio | `{ type: 'ready' }`                                      | booted; the studio then sends the current values once (`config:update`)                                                                                                                                                                                                                                                                                                                       |
| game -> studio | `{ type: 'error', message, stack? }`                     | load or runtime error; the studio shows `studio:game.loadError` and can offer to ask the AI to fix it. Right after an AI turn that reloaded the game (20 s window), the studio also sends one automatic repair request (hidden from the chat, told to the child with `studio:chat.autoFixNotice`); a turn started this way never arms another retry. Not done while the quota guard is paused |
| studio -> game | `{ type: 'screenshot:request', maxWidth }`               | (GB-001) ask for a picture of the canvas, for the home thumbnail; `maxWidth` 64..1280                                                                                                                                                                                                                                                                                                         |
| game -> studio | `{ type: 'screenshot', dataUrl }`                        | answer to `screenshot:request`, one frame later: `data:image/jpeg;base64,...` or `null` when the game has no usable canvas. `gb-bridge.js` makes every WebGL context created after it loads keep its drawing buffer (`preserveDrawingBuffer`) so a 3D canvas can be read                                                                                                                      |
| game -> studio | `{ type: 'event', name, data? }`                         | gameplay events. Templates SHOULD emit `score` (`{value}`), `lives` (`{value}`), `win`, `lose` (`STANDARD_GAME_EVENTS`)                                                                                                                                                                                                                                                                       |

Slider flow: while dragging, the studio sends `config:update` directly to the iframe (instant feedback, no server); on release it calls `PATCH /api/projects/:id/config` (debounced ~800 ms), which persists the values and commits a `slider` step. A reload of the iframe (`?v=` changes) reads the persisted `game.config.json`.

### B.5 Touch controls (mandatory)

Every template is playable on a phone or tablet and on a keyboard:

- Keyboard: arrows and WASD to move, Space (and Z) for the main action, `R` restarts.
- Touch: `templates/_shared/gb-touch.js` draws an on-screen overlay (virtual D-pad or joystick on the left, one or two action buttons on the right) with Pointer Events, shown when `matchMedia('(pointer: coarse)')` matches or after the first touch, and hidden otherwise. Buttons are at least 56 CSS px, `touch-action: none` on the game surface and the overlay, multi-touch supported (move + jump together).
- The overlay exposes a simple state `{ left, right, up, down, a, b }` that the template merges with its keyboard state, so game code reads one input source.
- API (`/vendor/gb-touch.js`): `createTouchControls({ parent?, mode?, buttons? })` returns the state object, updated in place: `{ left, right, up, down, a, b, ax, ay }` (`ax`/`ay` analog -1..1 in stick mode; `state.state` is the same object). `mode` is `'dpad'` (left/right arrows, default) or `'stick'` (analog joystick, alias `'joystick'`); `buttons` is `[{ id: 'a'|'b', label }]` or `['a', 'b']`. Templates may keep a built-in fallback overlay used only when the import fails.
- Layout: `<meta name="viewport" content="width=device-width, initial-scale=1, user-scalable=no">`, the canvas fits the iframe (Phaser `Scale.FIT` / `autoCenter`, three.js `ResizeObserver`), no scrollbars, `overscroll-behavior: none`.
- Text drawn inside the game (score, messages) goes through the config or `assets.json` and is French by default; templates keep the few strings in `game/src/strings.js` keyed by `fr`/`en` and pick the language from the query string `?lang=fr|en` (the studio appends it to the iframe URL).

### B.6 What the AI may touch

The AI edits files under `game/` only: `src/*`, `index.html`, `game.config.json` (add parameters following the same schema), `assets.json`. It must keep `ready()`/`reportError()` wiring, the import map, and the touch controls. Files in `uploads/` are read-only for it. It may write library copies into `game/assets/` (see B.2). Each turn that changes code it also writes `game/code-notes.json` (see F.3).

---

## C. Wizard step catalogue

Implemented as data in `packages/shared/src/wizard.ts` (`WIZARD_STEPS`). The UI renders it; the server validates answers with `isValidAnswer` and resolves the template with `resolveTemplateId`. Keys follow `wizard:<stepId>.title`, `wizard:<stepId>.explain`, `wizard:<stepId>.choices.<choiceId>.label|explain` (strings in `apps/web/src/locales/{fr,en}/wizard.json`, a unit test keeps FR/EN and the catalogue in sync). Step 0 (name + emoji) is the project creation form (`projects:new.*`).

| Step id     | Kind                   | Choices                                                                                                                                                                | Effect                                                                                                                                                                                                                   |
| ----------- | ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `dimension` | single                 | `2d`, `3d`                                                                                                                                                             | filters genres and styles                                                                                                                                                                                                |
| `genre`     | single (+ custom text) | 2D: `platformer`, `topdown-adventure`, `arcade`; 3D: `race-3d`, `explore-3d`; both: `custom`                                                                           | resolves the template: platformer -> `platformer-2d`; topdown-adventure -> `topdown-2d`; arcade -> `arcade-canvas`; race-3d and explore-3d -> `explore-3d`; custom -> neutral base `_base`, the AI builds the game (A.4) |
| `idea`      | questions              | `answered` (only when genre is `custom`, `WizardStep.genres`)                                                                                                          | the AI's questions about the idea, answers in `ideaAnswers` (A.4)                                                                                                                                                        |
| `style`     | single                 | 2D: `pixel-art`, `cartoon`, `hand-drawn`; 3D: `low-poly`, `cartoon-3d`                                                                                                 | maps to a `visualStyle` parameter and asset tags (`previewTags`)                                                                                                                                                         |
| `hero`      | single (+ upload)      | `library` (pick an asset, then `PUT .../slots/hero`), `upload` (upload an image, then the same route with `uploadPath`)                                                | fills the `hero` asset slot                                                                                                                                                                                              |
| `rules`     | multi                  | `collect-coins`, `reach-the-end`, `enemies`, `score`, `lives`, `timer` (each shown only if a compatible template supports it); custom idea: `r1..r6` from `idea.rules` | toggles parameters through `wizardMapping`; custom rules go into the generation prompt                                                                                                                                   |

After `rules`, the UI calls `POST /generate`, then switches to the free loop (test -> sliders or chat -> history). Each answer is committed as a `wizard` step so the timeline starts with the wizard choices.

Integration notes (MVP):

- A slot filled before generation (hero step) is kept in `project.wizard['slot.<key>']` (JSON string) and written into `game/assets.json` by `POST /generate`. 3D heroes list assets of kind `model`, 2D heroes kind `sprite`.
- Hero step (GB-002): four ways, chosen on cards, `library` (hero index filtered for the project), `online` (CC0 search and download by the server), `generate` (the companion draws the hero in code: the description is kept in `wizard['hero.customText']`, the `slot.hero` is removed; for a catalogue game the studio asks the AI right after generation, for "Autre idée" the generation brief carries it) and `upload` (the child's drawing). The `online` way is hidden for 3D projects (section G). After a pick the step shows the chosen hero (its walk frames cycle so the child sees how it will move, name, source, "Changer de héros") and the recap of the last step shows it too.
- `PATCH /api/projects/:id` with `wizard` REPLACES the whole record; `POST .../wizard` also drops later answers that became invalid.
- The web treats a project as "not generated" when `GET .../config` answers 404 (`errors:not_generated`). Restoring a step from before generation returns an empty config (`params: []`); the web then shows the wizard again.
- The rules step pre-ticks `collect-coins` and `reach-the-end` (an empty selection switches every goal off).
- Step titles without an i18n key (generation, AI turns, slot choices) are rendered from `title.text`.

---

## G. Heroes: index, filtering, online source (GB-002)

**Index.** `assets-tools/src/lib/heroes.mjs` turns the manifest into `data/assets/heroes.json` (`HeroIndexSchema` in `packages/shared/src/heroes.ts`, written by `npm run assets:index`): one entry per character grouping its frames (2D: `frames` by animation, `image` = still picture, `facing`, `pixelArt`) or its glTF model (3D: `model`, `image` = the pack's preview picture), with `views` (`side`, `topdown`, `3d`), readable `name { fr, en }` (never file names) and English `tags` (translated for display by `heroTagLabel`). Sources today: Kenney Platformer Pack Redux, New Platformer Pack, Jumper Pack, Platformer Art Deluxe (aliens, astronauts, bunnies with walk/jump frames), Animal Pack Redux (30 animals), Top-down Shooter (9 characters seen from above), Tiny Dungeon (10 pixel-art characters), and for 3D Kenney Blocky Characters (18), Mini Characters (20), Cube Pets (15) with their animation clips. Quaternius packs on OpenGameArt are FBX only: not indexed (the 3D template loads glTF).

**Filtering.** `heroViewsFor(genre, dimension)` / `heroFitsProject`: platformer = `side`; top-down adventure = `topdown`; arcade = `side` or `topdown`; explore and race 3D = `3d`; "Autre idée" = every view of its dimension. Each template has at least 12 heroes (55 / 49 / 64 / 53 with the starter packs). `GET /api/heroes` also returns `suggestions`: example words for the search box (`suggestHeroWords`), each of which returns at least one hero for this filter, in the language `lng`. Search words may be French or English (`expandSearchTerm`); matching uses tags and both names.

**Online source (server only, the AI has no network tool).** Only OpenGameArt is used: its advanced search filters on the CC0 licence (`field_art_licenses_tid` 4) without any API key and by art type (2D 9, 3D 10). Kenney.nl answers 403 to non-browser clients, Poly Pizza and Freesound need an API key: not used. Rules: only `https://opengameart.org` is contacted (redirects re-checked, 12 s timeout, size caps); before any download the asset page is fetched again and **every** licence it lists must be exactly `CC0` (otherwise `400 errors:online_not_cc0`) and its art type must match the dimension; files are checked by their bytes (2D: PNG only, up to 2048 px, because only PNG can be cut; JPEG/GIF/WebP are not used; 3D: glTF binary) and a zip is opened with the audited extractor of assets-tools; up to three candidate files of a page (or archive) are tried, best first (`idle`/`front`/`hero` names first); files named preview, screenshot, sample, example, promo, banner or thumbnail are never candidates (also inside an archive). The hero (`origin: online`, `source` = the page, `author`) is added to `data/assets/online-heroes.json`; the readable `name` comes from `cleanOnlineTitle` (the words sprites, sprite sheet, free, pack, CC0, version numbers and separators are dropped), the page title stays reachable through `source` (credits).

**Search words and results.** The query typed by the child is translated word by word FR to EN (`toEnglishQuery`, from the FR-EN vocabulary of `packages/shared/src/asset-labels.ts`, also used by the library search) before it reaches OpenGameArt ("chat" searches "cat"); when the translated query returns nothing usable, the typed words are tried as is. The first 16 hits of a search are then inspected (their asset pages are fetched with 4 concurrent requests, cached 10 minutes, same host and timeout rules) and only pages that are strictly CC0, of the right art type and **that the download would really accept** stay, at most 12 results. The file selection is one function, `pickFiles` (2D: up to three PNG files and the first zip, GIF/JPEG/WebP never; 3D: `.glb` with a page preview, or a zip named glTF/glb), used by both the search and the download. For 2D the search goes further: it runs the download's own pipeline (`build2d`: fetch the candidate files or open the archive, cut the sprites) and keeps the resulting files in memory for 10 minutes, so a page is listed only if its download succeeds and the download then reuses that result without fetching again (archives over 12 MB are not opened while searching, so such pages are not listed; a first search can therefore take several seconds). 3D pages are only checked on their file selection. **3D has no online search in the studio**: OpenGameArt has almost no CC0 glTF (tests with robot, character, car, animal found nothing), so the `online` choice of the hero step is declared `dimensions: ['2d']` (hidden for a 3D project; the hero step shows the note `wizard:ui.hero.onlineOnly2d`, "for now online search only works for 2D games"); the API itself still accepts `dimension=3d`. An empty list is shown kindly by the UI (`wizard:ui.hero.onlineNone`: another word, the library or the companion).

**Sprite sheets (`apps/server/src/assets/sprite-sheet.ts`, pngjs).** A downloaded 2D PNG is analysed before it becomes a hero. Background: existing transparency, or an opaque colour shared by at least three corners (and half of the border), flood-filled from the border and made transparent; an opaque picture with neither (a photo, a scene) is refused. Sheets whose cells have their own background (grid lines of the border colour between coloured cells): once the border colour is gone, when at least three similar filled rectangles remain, the colour dominating the outer ring of each one is flood-filled from its border and removed too (undone for a cell that is nothing but that colour, i.e. a solid sprite). Shapes: connected blobs (8 neighbours); small blobs near a big one are attached to it (eyes, tails), two big blobs are never merged; when the picture is a regular grid of cells (8 to 128 px, at least 6 cells) that nothing but a few pixels crosses, touching sprites are cut at the cell lines. Text-like and tiny blobs (under half the height of the main shapes) are dropped. Then: a **single picture** (`hero.png`: the original bytes when untouched, otherwise cropped with a transparent background; pictures under 16 px are kept as is) is accepted only when its background was removed and one dominant subject remains; it is refused (`SpriteUnsupportedError`, the next candidate file is tried, finally `errors:online_unsupported`) when several different shapes are left (the main one under 60% of the mass, or three or more shapes), when a line of at least six big letters (each at least 12% of the subject height, together wider than half of it) is present, when the background colour is also found inside the subject (a scene, a banner), or when the subject is an opaque rectangle spanning the picture. Several similar blobs make a **sheet**: rows are built top to bottom; the walk is the longest run of consecutive poses of one row that all look like the first pose of the run and like their neighbour (bounding box within 25% in width and 20% in height, mask overlap at least 0.62 once bottom-centred, colour histogram match at least 0.88), at most 8 frames, earliest on a tie, written as `frame-<n>.png` on a common bottom-centred canvas with `frames = { idle: [frame-0], walk: [all frames] }`, `image` = the first frame, `pixelArt` when the frame is at most 64 px. When no two neighbours look alike (front, back, side views) only the first sprite is kept (`idle` only, `hero.png`). A sheet of 40 shapes or more without a run of five similar poses is a catalogue (tile atlas, pack preview) and is refused. The sheet itself is never stored. Known limits: sheets on a textured background and several poses touching without a regular grid cannot be cut (they are refused or kept whole); the walk is taken from one row only (no jump or hurt animations); a zip of separate frames yields the best single frame; a sheet of rectangular sprites that fill their whole cell may lose their outline. **Relevance filter (hero search and download).** OpenGameArt keyword search also returns fonts, interfaces, effects and tilesets, so `looksLikeCharacter` (`online-source.ts`) judges each page on its title and its tags (`ParsedAssetPage.tags`, read from the tag links; collections and descriptions are too noisy to use). Non-character kinds: font, ui (gui, hud, interface, menu, button), icon, item, effect (particles), tile (tileset), background, texture, terrain, plant (foliage, tree). No kind: kept. Two kinds or more (a mixed pack of icons, items, tiles): refused. Exactly one kind: kept only when a tag says character/creature/animal/hero/enemy/player/monster/npc/mob, or when the title holds a searched word (English or typed) and the kind appears only in the tags; a title such as "Dragon Regalia GUI" is not saved by "dragon". The search applies it before building the page (2D only); the download applies it without search words (`errors:online_unsupported`). In addition `cutSprites` refuses a hero under 12 px in width or height (an icon) and frames that all have one flat colour on 4 bits per channel (the letters or digits of a font cut as a "walk"), with `SpriteUnsupportedError`.

The daily download limit is `GB_ONLINE_DAILY_LIMIT` (default 20, 0 turns the source off), counted in `data/state/online-downloads.json`; searches are cached 10 minutes. Without Internet every online call answers `503 online_unavailable` (child-friendly message) and the library keeps working.

**Credits.** Every slot filled from the library or the web stores `credit { source, author? }` in `assets.json`; `GET /api/projects/:id/credits` lists them (shown on the game sheet). All are CC0, CC0 needs no attribution but the source is noted.

---

## D. Internationalisation conventions

- **Web**: i18next + react-i18next. Files `apps/web/src/locales/{fr,en}/<namespace>.json`, one file per namespace: `common`, `studio`, `wizard`, `projects`, `params`, `templates`, `quota`, `errors`, `glossary`, `facts`, `learn` (didactic layer, section F). `params.json` and `templates.json` are generated from the templates (see B.1). Default and fallback language: `fr`; the language selector (header) stores the choice in `localStorage` (`gb.lang`). Keys are written `namespace:path.to.key` (i18next `nsSeparator: ':'`, `keySeparator: '.'`), identical in `fr` and `en`. Interpolation uses `{{name}}`. No user-facing string in components: not even "OK" or tooltips.
- **Keys sent by the server** (`messageKey`, `labelKey`, `titleKey`...) are always full `namespace:path` keys resolved by the web app, never rendered text. The only server-produced text is AI output and `StepTitle.text`.
- **Server prompts**: `apps/server/src/prompts/{fr,en}/*.md`, same file names in both languages (`system.md` is the AgentRunner system prompt and includes `teacher.md` through `{{teacher}}`; builders may add `chat-turn.md`, `generate.md`, `repair.md`...). Placeholders use `{{name}}`. The server loads the language of the request (`ChatRequest.locale`, default `fr`) and falls back to `fr`. The AI answers in that language; code and code comments stay in English in both.
- **Games** (templates): in-game strings in `game/src/strings.js` (`fr` and `en` maps), language from `?lang=`.
- **Docs**: SPEC and CLAUDE.md are French; code-facing docs (this file, READMEs for developers) are English.
- Adding a language later means adding `locales/<lng>/` and `prompts/<lng>/` and extending `LocaleSchema`.

---

## F. Didactic layer (GB-006)

The app explains the concepts and the vocabulary of game making. Everything below is reviewed content in the repository, never generated on the fly; the AI may propose to explain a word, but the definition shown always comes from the glossary.

### F.1 Glossary

- Catalogue of ids and categories: `GLOSSARY_TERMS` in `packages/shared/src/glossary.ts` (categories `build | art | code | play | studio`).
- Texts: `apps/web/src/locales/{fr,en}/glossary.json`, `{ terms: { <id>: { term, match, short, example, more } } }`. `match` lists the words to underline, separated by `|` (whole words, any case, longest first). `example` may use `{{game}}` (name of the child's game). A test keeps ids, fields and both languages in sync.
- `<GlossaryText text nested? />` (`apps/web/src/learning`) is the ONLY way to render a user-facing string that may contain a glossary word: each word becomes a button that opens a tooltip (definition, example, "learn more", link to "My words") and marks the word as learned. `nested` is for text inside a button or link (choice cards, timeline entries): the word is then a clickable span. `renderMarkdown(text, linker)` takes `useGlossaryNodes()` as linker for AI answers. `apps/web/src/learning/coverage.test.tsx` renders the main screens in FR and EN and fails when a glossary word is visible outside a `.gloss` element.
- The server reads the same files (`apps/server/src/learning/glossary.ts`) to give the AI the vocabulary (`{{glossary}}` of `teacher.md`).

### F.2 Progress ("My words", "What I learned")

Stored in the browser, per install (`localStorage` key `gb.learning`, `apps/web/src/learning/store.ts`): words opened (word id -> date), counters (games, 3D games, AI changes, code edits, sheet views), the concepts explained by the companion (the paragraphs that start with 💡, last 30) and the badges earned (`BADGES`: first word, 10 words, all words, first game, first 3D game, first AI change, first sheet, first code edit, 5 concepts). No grade, no comparison. Pages: `/words` ("Mes mots") and `/learned` ("Ce que j'ai appris").

### F.3 Code explained

- `GET /api/projects/:id/code` -> `CodeViewResponse`: `step` = the newest step of kind `ai` (null before the first one); `files` = the files of game/ that step touched (code files only: `.js .mjs .json .html .css`; not `uploads/`, `assets/`, `assets.json`, `code-notes.json`; at most 8 files, 220 lines each), as a unified diff between the state before that step and the working tree (so the child's later value edits show). Lines are `add | del | context` with their number in the current file. Added lines carry `annotation` and, in `.js` / `.json` files, `literals` (the editable values: `number`, `boolean`, `color` as `'#rrggbb'` or `0xrrggbb`; strings and comments are never offered).
- Annotation = AI note when `game/code-notes.json` was changed by that step, else a rule-based note `{ key: 'learn:code.note.<kind>', params }` (`apps/server/src/code/annotate.ts`, texts in `locales/*/learn.json`). `code-notes.json`: `{ "schemaVersion": 1, "notes": [ { "file": "src/enemy.js", "line": 12, "fr": "...", "en": "..." } ] }`, `line` counted in the final version of the file.
- `POST /api/projects/:id/code/edit` `{ file, line, column, oldValue, newValue }`: the file must be an editable code file of game/ (no hidden path, no `..`), `oldValue` must still be at `line`/`column` and be a literal (else 409 `errors:code_stale`), `newValue` must fit the literal kind (number up to 1e9, `true|false`, `#rrggbb`; else 400 `errors:code_value_invalid`), the game must still pass the load check (else the file is put back, 400 `errors:code_invalid`). Success commits a step of kind `code`. Undo is the ordinary history restore of the step before it. The route refuses while an AI turn runs (409 `busy`).
- Prompts: `apps/server/src/prompts/{fr,en}/teacher.md` (one 💡 concept paragraph per change, glossary vocabulary, offer to say more, game design principles, `code-notes.json`).

### F.4 "Le sais-tu ?" facts (reused by GB-004)

Texts: `locales/{fr,en}/facts.json`, `activity.<reading|writing|thinking|validating>.<f1..fn>` and `wizard.<dimension|genre|style|hero|rules>.<f1..fn>` (a test requires at least 3 facts per activity and 2 per wizard step in both languages). API (`apps/web/src/learning`, no React needed for the first three):

- `listFacts(i18n, locale, context)` -> `Fact[]` (`{ id, key, text }`), `context` = `{ activity }` or `{ wizardStep }`;
- `pickFact(facts, { exclude?, random? })` -> one fact other than the excluded ones;
- `factActivityOf(chat.activity)` maps the chat activity (`phase` + current tool) to a fact activity;
- `useDidYouKnow(context, { rotateMs? })` and `<DidYouKnow context canSkip? rotateMs? />` display a fact with its glossary words linked. The wizard shows one on each step; GB-004 shows them while the companion works.

## E. Quota guard (`packages/quota`)

Config: `config/quota.json` (`QuotaConfigSchema`: `fiveHourMaxPercent`, `weeklyReservePercentPerRemainingDay`, `pollIntervalSeconds`, `failOpenWhenUnknown`). State: `data/state/quota.json` (last measurement, pause, forced pause). `createQuotaGuard({ rootDir })` wires everything for the server.

Policy (`evaluate`): pause when the 5-hour window is at or above `fiveHourMaxPercent`; pause when the weekly window is at or above `100 - reserve * daysLeft` (fractional days; 3 days left -> 70 %). A window whose reset time has passed is ignored. Resume time: end of the 5-hour window; for the weekly window the moment the limit rises above the current usage (never later than the weekly reset). The guard re-checks every `pollIntervalSeconds` or at the resume time, whichever comes first.

Providers (`UsageProvider.getUsage()`, merged per window by freshest observation, first provider wins ties):

1. `SdkRateLimitProvider`: fed by `guard.ingestSdkMessage(message)` with every message of the Agent SDK `query()` stream. The message type is `SDKRateLimitEvent` = `{ type: 'rate_limit_event', rate_limit_info }` (`@anthropic-ai/claude-agent-sdk` 0.3.x). `rate_limit_info`: `status` (`allowed|allowed_warning|rejected`), `resetsAt` (epoch SECONDS), `rateLimitType` (`five_hour|seven_day|seven_day_opus|seven_day_sonnet|seven_day_overage_included|overage`), `utilization` (fraction 0-1, converted to percent). Only `five_hour` and `seven_day` feed the policy. A type-level test (`packages/quota/test/sdk-types.ts`) fails `npm run typecheck` if the SDK type drifts.
2. `OAuthUsageEndpointProvider`: `GET https://api.anthropic.com/api/oauth/usage` with `Authorization: Bearer $CLAUDE_CODE_OAUTH_TOKEN` and `anthropic-beta: oauth-2025-04-20`; `five_hour` / `seven_day` = `{ utilization (percent), resets_at (ISO) }`. Requests are throttled (60 s) and the provider disables itself after 401/403 (a `setup-token` token may lack access; check `provider.disabledReason`). The token is never logged.
3. `parseResetFromError(error, now)`: extracts the reset time from an error (`...usage limit reached|<epoch>`, `retry-after`, `anthropic-ratelimit-unified-reset`, ISO date, "try again in 2 hours", "resets 4pm (Europe/Paris)"). `guard.reportRateLimitError(error)` uses it to force a pause until that time (one poll interval when nothing is found).

`QuotaGuard` API: `check()`, `waitUntilAvailable(signal)`, `on('paused'|'resumed', listener)`, `reportRateLimitError(err)`, `ingestSdkMessage(msg)`, `getStatus(): QuotaStatus`. If no source works, `failOpenWhenUnknown` decides (one warning in the logs). The Agent SDK also has an experimental `getUsage()` control request (plan utilization windows); it is not used because its API is flagged unstable.

The dev workflow keeps using `node tools/quota-guard.mjs check|wait [--max-seconds N]` (exit 0 = go, 75 = pause); it has its own dependency-free copy of the policy and writes `data/state/quota-guard.json`.

---

## H. Card previews and home thumbnails (GB-001)

**Cards.** Every wizard card is "illustration first": a 16:9 preview (at least 160 px tall, dark background while it loads) on top, then the title (bold) and the description at 16 px in `--ink-strong` (10:1 on every card background, WCAG AA needs 4.5:1; `apps/web/src/contrast.test.ts` checks it). `previewFor(stepId, choiceId, dimension)` in `packages/shared/src/previews.ts` maps a choice to a preview: dimension -> the first genre of the dimension, genre -> its template, style -> the same scene (platformer for 2D, island for 3D) in each style, rules -> the scene of the dimension with only that rule on, hero sources and "Autre idée" -> SVG illustrations. Custom rules written by the AI have no recording: their card shows the rule emoji on a coloured tile. While the wizard runs, the right panel shows the preview of the card under the pointer or focus (`Wizard.onPreview`), else of the last choice made, with the choices so far as labelled chips.

**Media.** A clip is `/previews/<id>.webm` (VP9, 640x360, 24 fps, 3 to 5 s, loop, muted), `/previews/<id>.gif` (288x162 fallback for browsers without WebM, i.e. old Safari) and `/previews/<id>.jpg` (poster, also shown alone when the child prefers reduced motion). `PreviewMedia` picks the right one. Illustrations are `/previews/<id>.svg`.

**Where the files come from.** `apps/web/public/previews/` is committed: they are our own renders of the procedural templates (no CC0 asset is involved), 30 to 90 KB per WebM, so a build or a deployment never needs a browser. `npm run previews:record` regenerates them (`--only id,id` for a few clips, `--gif-only` to rebuild the GIFs from the WebM files); `npm run previews:check` fails when a clip is missing or was recorded from an older version of its template (`manifest.json` keeps a hash of `templates/<id>/game` + `templates/_shared`). **Re-run the recorder whenever a template changes.** The recorder (`tools/previews/`) starts the studio in-process on a temporary data folder, builds each game through the real wizard API (dimension, genre, style, generate, then the scenario values through `PATCH /config`), opens it in headless Chromium with software WebGL on a fake `requestAnimationFrame`/`performance.now` clock (so it plays at true speed whatever the machine), presses scripted keys frame by frame, and encodes with the ffmpeg shipped with Playwright (WebM) and `gifenc` (GIF). It needs `~/.cache/ms-playwright` (Chromium) and no system ffmpeg; the scenarios are in `tools/previews/scenarios.mjs`, one per id of `PREVIEW_CLIP_IDS`. The texts drawn inside the clips (key hints, HUD) are in French.

**Home thumbnails.** Each game card of the gallery shows the picture of the game. The studio asks the running game for a screenshot (`screenshot:request`) 3 s after a fresh document is ready (generation, AI turn, restore, hero change...) and 1.5 s after a new step appears without a reload (sliders), then `PUT /api/projects/:id/thumbnail`. The gallery loads `GET /api/projects/:id/thumbnail?v=<updatedAt>` and falls back to the project emoji when there is none.

---

## I. Packs and themes (GB-022)

**Why.** A manifest entry knows its pack only through `library`. `data/assets/packs.json` describes each pack as a whole so that a game can be dressed coherently: one pack gives the theme, the compatible packs complete it, the rest is drawn in code in the same style.

### I.1 Pack index v2 (`packages/shared/src/themes.ts`, a leaf module: only `zod`, because assets-tools loads it with plain Node)

`PackIndex = { version: 2, generatedAt, packs: PackEntry[], themes: ThemeEntry[] }`, validated by `PackIndexSchema` when `assets-tools/src/index.mjs` writes it (a v1 file or an invalid one is ignored by the server: empty index).

- `PackEntry`: `id` (library folder = `sources.json` id), `name`, `author?`, `page`, `kind`, `entries` (manifest entries), `checksum` (SHA-256 of the sorted archive hashes of `_pack.json`: cache key of the vision pass, step B), `role`, `dimension`, `styles` (`STYLE_IDS`), `variants?` (`{ style, pathPrefix }` when one pack holds several styles, e.g. `PNG/Pixel` and `PNG/Vector`), `themes` (0 to 3 ids of `THEME_IDS`), `views` (`side | topdown | 3d | ui`), `tileSize?`, `resolution` (`tiny <= 16 px`, `small <= 32`, `medium <= 96`, `large`, from the median size of the sprites, without sheets, previews, double-size copies and backgrounds over 512 px), `preferredPrefix?` (the `Default` folder when a single one sits next to `Retina` / `Double`), `contents` (`characters enemies tiles items backgrounds effects vehicles props ui`), `formats?` (3D model extensions), `usable`, `classification { source: names | vision | override, confidence 0..1, uncertain, reasons[] }`, `compatible` (pack ids).
- `role`: `theme` (can make a theme alone), `support` (items, effects, backgrounds, characters without a theme: fits any theme of its style), `ui`, `audio`, `font` (the last three never appear in themes or compatibility: sounds are outside themes).
- `usable: false`: nothing a game can load. A 3D pack is usable only with glTF/GLB models (the games load glTF): the Quaternius packs of OpenGameArt are FBX only, so they are classified but unusable.
- **Compatibility** (`packsCompatible`, symmetric, `computeCompatibility` fills `compatible`): both packs `usable`, not `uncertain`, role `theme` or `support`, same dimension, one common style, one common view (a `support` pack without a view matches any view of its style; `ui` never counts), resolution buckets equal or adjacent (3D: none), and for 3D both loadable as glTF.
- **Themes** (`buildThemes`): one `ThemeEntry { id, dimension, style, views, mainPack, packs, compatiblePacks }` per (style, theme id) carried by at least one usable, certain `theme` pack. `mainPack` = the pack with the most characters/enemies/tiles content; `compatiblePacks` = packs compatible with the theme's packs but outside it, `support` first. A pack with several styles (variants) takes part in one theme per style. Theme ids are a closed list (`grassland forest dungeon castle town city farm space ocean pirates desert winter candy industrial scifi spooky food racing animals abstract`); the wizard-only id `invented` comes with step E.
- **Uncertain** (names pass): no style, no view for a 2D theme pack, no theme for a `theme` pack, contradictory style words without variant folders, or confidence under 0.5. Uncertain packs are listed by `GET /api/packs?uncertain=1`, are not offered as themes and have no compatibility until reviewed. A `classify` override in `assets-tools/sources.json` (`{ styles?, themes?, views?, usable?, role? }`, validated by the loader) corrects a pack after review (`classification.source: 'override'`, never uncertain).

### I.2 Name-based classification (`assets-tools/src/lib/pack-names.mjs`)

`classifyByNames(source, features)`: pure and offline. Inputs are the `sources.json` entry (id, name, kind, tags) and features gathered by `index.mjs` (`lib/pack-scan.mjs`: folders, model/audio/font counts, preview pictures, atlas files; the picture sizes come from the manifest walk). Style from explicit words (`pixel-art`, `1-bit`, `pico`, `tiny`, `hand-drawn`, `sketch`, `scribble`, `cartoon`, `vector`; 3D: `low-poly`/Quaternius else `cartoon-3d`), with the size as a weak fallback (at most 32 px: pixel art) and `Pixel` / `Vector` sibling folders as style variants; themes from a keyword table scored by source (id and name 3, tags 2, folders 1 and only as a fallback) plus weak words (`platformer` suggests `grassland` in 2D); view from tags (`platformer`, `topdown`, `rpg`, `shmup`, `arcade`), 3D always `3d`, UI always `ui`; contents from tags, folder names and recurring file words. A 3D pack is recognised from its files even when `sources.json` calls it sprites. The server's vision pass (step B) refines this index; `packs.json` on disk always holds the names pass.

### I.3 Endpoint and bootstrap

- `GET /api/packs?uncertain=1` -> `PackIndexResponse { generatedAt | null, packs, themes, download, vision }` (`vision`: see I.4). Without a valid `packs.json` the lists are empty. `download` is the content of `data/assets/_status.json` or `null`.
- `AssetsStatus { state: idle | downloading | indexing | done | error, profile, startedAt?, finishedAt?, error?, failed?: { id, error }[] }`, written by `deploy/start.mjs`.
- **Bootstrap** (`deploy/start.mjs`, the container `CMD`): starts the server at once and, in the background, runs `assets-tools` `download.mjs --profile $GB_ASSETS_PROFILE --concurrency 2` then `index.mjs`. `GB_ASSETS_PROFILE` is `off` (default when unset), `starter` or `full` (the deployment sets `full`). One run per container start; already installed packs are skipped without any network access, a pack that fails (missing zip link, non-CC0 badge, network) is reported in `failed` and the run goes on. The server reloads `manifest.json`, `heroes.json` and `packs.json` when their date changes, so packs appear without a restart.
- **Lock.** `assets-tools/checksums.lock.json` is the committed reference of archive SHA-256 values. When it cannot be written (read-only container) or with `GB_ASSETS_LOCK=data`, new hashes go to `data/assets/_downloads/checksums.local.json` instead; a hash contradicting the committed lock is still refused (`--update-lock` accepts it).
- **Manifest size.** The `full` manifest holds about 20 000 entries (7.5 MB). The indexer writes `manifest.json.gz` (about 250 KB) and `/assets/manifest.json` is served from it (`Content-Encoding: gzip`, `Vary: Accept-Encoding`) when the client accepts gzip and the `.gz` is not older than the JSON. The real fix for games reading the whole manifest is the theme slots of step E.

### I.4 Vision classification (step B, `apps/server/src/assets/pack-vision.ts`)

A background job **in the server** (the only place with the token, the `AgentRunner` and the quota guard; assets-tools stays offline) shows Claude one sample sheet per pack and merges the answer into the index in memory. `packs.json` on disk always stays the names pass.

- **Candidates**: packs with role `theme`, `support` or `ui`, `usable` or 2D, whose names classification is not a `classify` override. Audio / font packs and FBX-only 3D packs are never sent.
- **Sample sheet** (`pack-sample.ts`, pngjs): up to 24 pictures of the pack (round robin over its folders, core folders `characters / enemies / tiles` first, never `Double` / `Retina` copies, the `preferredPrefix` folder when there is one), from `_thumbs/<path>.png` or from the original when it is at most 128 px, scaled into 96 px cells of a 6x4 grid (576x384) over a grey checkerboard (nearest neighbour when enlarging, area average when shrinking). A 3D pack shows its own `Previews/*.png` / `preview*.png` (up to 6 cells of 192 px); without any picture the pack is recorded as `no-sample` (no model call, names only).
- **One model call** per pack: `AgentRunner.complete({ system, prompt, images, model? })` (`images: { mediaType: 'image/png', data: base64 }[]` is sent as one streaming `SDKUserMessage` with image blocks, no tools, `maxTurns: 1`). Prompt `prompts/<lng>/pack-vision.md` (the French one is used): allowed ids, the names guess, strict JSON `{ styles, themes, views, contents, resolution, confidence, notes }` parsed by `PackVisionResultSchema` (unknown ids dropped, confidence clamped).
- **Politeness**: the child's AI turn goes first (the job waits while `ChatService.hasAnyTurn()` or an idea call is open); `guard.check()` before every call (paused: waits until the resume time, at most 5 min per sleep; a `rate_limited` answer goes to `guard.reportRateLimitError` and does not count as an attempt); at least `GB_PACK_VISION_INTERVAL_S` (20) seconds between two calls; at most `GB_PACK_VISION_DAILY_MAX` (150) calls per UTC day; 5 failures in a row pause the job for 30 minutes.
- **Cache** `data/state/pack-vision.json`: `{ version: 1, calls: { day, count }, results: { [packId]: { checksum, promptVersion, model, at, status: 'ok' | 'no-sample' | 'failed', attempts, nextAttemptAt?, result? } } }`, written atomically after each pack. An entry is valid for the pack's `checksum` and the `promptVersion` (`<constant>:<hash of prompts/fr/pack-vision.md>`): a new archive or an edited prompt triggers a new look. A failed call (error or unusable JSON) is retried with a doubling delay (5, 10 min), 3 attempts per checksum, then the pack gets the reason `vision-failed` and keeps its names classification.
- **Merge** (`mergeVision` / `mergePackVision` in `themes.ts`, pure): a `classify` override wins over everything. With `confidence >= 0.6` vision replaces styles (not for packs with style variants, and only styles of the pack's dimension), themes (theme packs only, at most 3), views and contents; `resolution` stays the measured one. `classification.source` becomes `vision` and the pack is flagged `uncertain` when vision contradicts the names on the style (`style-mismatch`) or the view (`view-mismatch`), or leaves a theme pack without style / theme / view. Under 0.6 the pack keeps its names fields and is flagged (`vision-low-confidence`). `no-sample` and `vision-failed` only add a reason (a 3D pack without preview pictures is not removed from the themes for that). Compatibility and themes are recomputed on the merged list.
- **Endpoint**: `GET /api/packs` returns the merged index plus `vision: { state: 'off' | 'running' | 'paused' | 'done', done, total, pausedUntil?, reason? }`. `off` reasons: `disabled` (`GB_PACK_VISION=off`), `no-agent` (no credentials), `not-started`. `paused` reasons: `quota`, `child-turn`, `daily-cap`, `errors`. `?uncertain=1` lists the flagged packs for review (then add a `classify` override in `sources.json`).
- **CLI**: `npm run classify-packs -w @game-builder/server -- [--only id,id] [--force]` (tsx) or `node apps/server/dist/classify-packs.js` (built) runs the same job in the foreground once, with the same cache, guard, interval and daily cap.

### I.5 Animations (step C)

`data/assets/animations.json` (written by `assets-tools/src/index.mjs`, schema `AnimationIndexSchema` in `packages/shared/src/animations.ts`, a leaf module like `themes.ts`) lists the animations of **every** pack (enemies, items, effects, decor, characters alike), whatever their source. It is a separate file so that the games' manifest fetch does not grow; the manifest entries are unchanged. The hero index (`heroes.json`) keeps its own per-pack rules and is untouched. `packs.json` gets `animations: number` per pack.

```ts
AnimationEntry = {
  id: string;            // `${library}/anim/${subject}-${action}` (unique, first found wins)
  library: string; subject: string /* English words, e.g. slime-blue */;
  action: 'idle'|'walk'|'run'|'move'|'fly'|'swim'|'jump'|'hurt'|'dead'|'fall'|'duck'|'climb'|'attack'|'spin'|'shoot'|'explode'|'open'|'loop';
  kind: 'sprite'|'tileset'|'ui';
  origin: 'sequence'|'letters'|'pair'|'atlas'|'sheet';   // grouping rule (`source` is the pack page, as in the manifest)
  image: string;         // first frame picture; for atlas / sheet entries the atlas picture (preview = frames[0])
  frames: { path: string; x?; y?; w?; h?; ox?; oy? }[];  // 1..32, play order; a rectangle = part of the picture `path`
  width: number; height: number;   // biggest frame; frames are bottom-centred in it (ox/oy place a trimmed rectangle)
  fps: number;           // DEFAULT_FPS: walk 8, run 12, idle 4, fly 10, swim 6, spin 12, explode 15, loop 8, move 8...
  loop: boolean;         // false for dead, hurt, explode, open, fall and every 1-frame entry
  tags: string[]; license: 'CC0'; source: string; author?: string;
}
```

**Grouping** (`groupAnimations(files, atlases, options)`, pure and reusable: GB-013 can call it for a zip of separate frames found online). Conservative: when in doubt nothing is grouped and the pictures stay usable one by one.

1. **Numbered frames** `walk1`, `walk_01`, `Walk (1)`, `p1_walk01`: numbers consecutive from 0 or 1 (ordered numerically), 2 to 32 pictures in one folder, sizes within 40 % of each other, and **an action word in the name or the folder** (or a folder called `anim` / `frames` / `sequence`, action `loop`). This rejects variants (`cloud1..8`, `bush1..4`, `treeSmall_green1..3`, `emote_dots1..3`, `smoke_01..10`, tile numbering). Exception: an effect word (`fire`, `flame`, `smoke`, `spark`...) numbered from 0 with 8 frames or more (`fire00..fire19`) is a `loop`.
2. **Letter frames** `bee_a`, `bee_b` (`fish_blue_swim_a`): consecutive letters from `a`, 2 to 8 pictures, same size, at most 256 px, not about terrain / ramps / panels / buttons / keys; `move` unless the name ends with an action. Interface packs (role `ui`) skip this rule and the next one.
3. **Pairs** `x` + `x_move` (or `_fly`, `_walk`, `_swim`, `_run`): 2-frame animation. **Poses** `x_dead`, `_hit` (action `hurt`), `_hurt`, `_fall`, `_attack`, `_jump`, `_duck`, `_rest` / `_stand` / `_idle` (action `idle`) of a subject that has an animation become 1-frame entries.
4. **Atlases**: Kenney XML (`TextureAtlas` / `SubTexture`, also `frameX` trim offsets), Kenney TXT (`name = x y w h`; prose files such as `Tilesheet.txt` are ignored), TexturePacker JSON (hash or array, UTF-8 or UTF-16 with BOM; rotated frames refuse the whole atlas). The picture is the one named by the atlas (`imagePath`, `meta.image`) or the picture with the same base name. Sub-texture names go through rules 1 to 3; frames are rectangles. **Loose files win** over the same names in an atlas; `Double` / `Retina` atlases are skipped.
5. **Sheets without atlas**: a PNG whose name says `sheet` / `strip` / `anim`, or whose width is an exact multiple (2 to 16) of its height (at most 2048 px, not in a tileset or interface pack, no atlas for it), with a transparent background, is cut by `sheetFrameRects` (`apps/server/src/assets/sprite-sheet.ts`, the same detection as `cutSprites`, rectangles only): each run of similar poses of a row is a `loop` animation (`subject` = file name, plus `-1`, `-2` when several rows). Opaque-background sheets are skipped.
6. **Resolution variants**: pictures in a `Double` / `Retina` / `2x` folder are never frames; when the pack has a `preferredPrefix`, only that folder gives loose frames.

`gb-anim.js` plays an entry in the games (`/vendor/gb-anim.js`, `VENDOR_URLS.anim`): `animationUrl`, `frameIndexAt(anim, ms)` (a non-looping animation stays on its last frame), `frameLayout` (bottom-centre, trim offsets). **Phaser**: `loadAnimation(scene, anim, key)` in `preload()` (each picture loaded once, key from its path), then `this.add.sprite(x, y, textureOf(anim), firstFrame(anim)).setOrigin(0.5, 1).play(key)`; rectangles become frames of their texture and the Phaser animation gets `fps` and `loop`. **Canvas**: `await loadAnimationFrames(anim)` then `drawAnimationFrame(ctx, loaded, performance.now(), x, y, w, h)`.

`GET /api/animations?library=&subject=&action=&q=&limit=` -> `{ total, animations: AnimationEntry[] }` (`subject` matches whole words: `slime` finds `slime-blue`; `q` words must all be in the subject, the action or the tags; `limit` 1..200, default 50). Server side `AnimationIndex` (`apps/server/src/assets/animation-index.ts`: mtime reload, `get`, `forPath(picture) -> animations`, `search`) is what step D's `search_assets` / `get_animation` tools and step E's previews use.
