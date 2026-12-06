# game-builder

Studio de création de jeux vidéo guidé par l'IA pour les jeunes créateurs (12 ans et plus). La spécification de référence est [docs/SPEC.md](docs/SPEC.md) : la lire avant tout travail.

Cadre machine (Android, émulateur, Flutter, Godot) : [../DEV-TOOLS.md](../DEV-TOOLS.md).

## Règles

- **Code, identifiants, commentaires et messages de commit en anglais.** Interface, textes destinés à l'enfant et prompts de l'IA en **français** par défaut, via i18n (FR/EN) : aucune chaîne d'interface codée en dur.
- **Dépôt public (MIT) : ne jamais commiter de secret.** Le jeton Claude se trouve uniquement dans `~/docker/game-builder/.env`. `data/` (projets, assets téléchargés, état) est ignoré par git.
- Assets : **CC0 uniquement**, téléchargés par script dans `data/assets/` et jamais commités.
- Garde-fou de quota : `config/quota.json` et `node tools/quota-guard.mjs check|wait`. Les agents de dev le consultent avant les tâches lourdes.
- Déploiement : `~/docker/game-builder`, port 8098, réseau local uniquement.

## Commandes

- `npm install` : installe tous les workspaces (apps/web, apps/server, packages/shared, packages/quota).
- `npm run dev | build | test | typecheck | lint` depuis la racine (Vitest, TypeScript 6, ESLint, Prettier).
- Contrats entre les parties (API REST/SSE, gabarits de jeux, assistant, i18n, quota) : [docs/CONTRACTS.md](docs/CONTRACTS.md).
- À compléter au fil de l'implémentation : docker.
