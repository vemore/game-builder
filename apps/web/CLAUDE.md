# apps/web

React 19 + Vite + i18next SPA (gallery, studio with wizard/chat/sliders/history, player mode).

- Dev: `npm run dev -w apps/web` (proxies `/api`, `/games`, `/vendor`, `/assets`, `/templates` to `GB_SERVER_URL`, default `http://localhost:8098`). Test: `npm test -w apps/web`.
- All UI strings live in `src/locales/{fr,en}/*.json` (a test keeps both languages in sync). Never hard-code text in components.
- API access only through `src/api/client.ts` (typed with `@game-builder/shared` zod schemas). Chat is SSE over `fetch` (`streamChat`).
- The game iframe is `sandbox="allow-scripts allow-pointer-lock"`: never add `allow-same-origin`. Messages are authenticated by `event.source`, see `src/components/GameFrame.tsx`.
- Template parameter texts (`params:<templateId>.<key>.label|explain`) are generated into `locales/*/{params,templates}.json` from `templates/<id>/locales` by `npm run i18n:templates` (do not edit by hand). Missing keys fall back to the param literal `label`/`explain` (AI-added params), then to a humanised key.
- Build output goes to `dist/static/` (`/assets/*` is the CC0 library on the server).
- Didactic layer (`src/learning`, GB-006): any user-facing string that can contain a glossary word (`locales/*/glossary.json`) is rendered with `<GlossaryText>` (`nested` inside buttons/links), AI Markdown through `renderMarkdown(text, useGlossaryNodes())`. `src/learning/coverage.test.tsx` fails when a glossary word shows up unlinked on the main screens: add a new screen there. "Le sais-tu ?" facts live in `locales/*/facts.json` (API in `src/learning/facts.ts`).
