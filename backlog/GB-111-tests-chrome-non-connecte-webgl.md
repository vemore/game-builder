# GB-111 — Tests navigateur : extension Chrome non connectée et pas de WebGL en headless

- **Type** : Outillage · **Priorité** : Moyenne · **Statut** : à affiner
- **Origine** : workflow 2026-12-08

## Constat

Pendant le workflow, `tabs_context_mcp` répond « Browser extension is not connected » et `list_connected_browsers` renvoie `[]` : tous les tests ont dû passer par Playwright headless, sans WebGL (les jeux 3D, ciel et brouillard, ne se vérifient pas) ni police emoji.

## Piste de correction

Question : relancer Chrome avec l'extension avant chaque workflow (skill lancer-session), et/ou ajouter au smoke un rendu WebGL logiciel (SwiftShader) ?
