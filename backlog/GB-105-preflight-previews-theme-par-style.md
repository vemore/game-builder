# GB-105 — Le preflight de `previews:record` ne vérifie pas le thème par style

- **Type** : Dette · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow 2026-12-08

## Constat

`tools/previews/record.mjs` vérifie seulement que l'id de thème est dans `/api/themes`. Avec une bibliothèque réduite, un thème d'un autre style est présent mais indisponible pour le style du scénario : `POST /wizard` échoue avec `theme_unavailable` après des clips déjà tournés.

## Piste de correction

Tester (style, thème, vue) de chaque scénario contre les packs de l'index dans le preflight.

## Réalisation

- Le preflight de `previews:record` interroge `/api/themes?dimension&genre&style` par scénario (avec cache) et signale un thème indisponible avant tout enregistrement.
- Reste à voir dans le vrai Chrome : Le cas d'échec (bibliothèque réduite) n'a pas été exercé.
