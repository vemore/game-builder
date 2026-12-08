# GB-073 — Large bande dentelée dans le ciel des plateformes pixel art

- **Type** : Bug · **Priorité** : Haute · **Statut** : fait
- **Origine** : workflow workflow 4 (2026-12-07)

## Constat

Dans /play/<id> et l'aperçu du studio de platformer-2d en pixel art (Désert, Prairie, Espace, sans thème), une bande horizontale au bord en escalier et de teinte différente traverse tout le ciel : sarcelle sur le ciel bleu par défaut, verte sur Désert, mauve sur Espace. Les skyPixels recalculés donnent un dégradé lisse, la bande n'est donc pas dans la texture du ciel. Absente en cartoon et hand-drawn.

## Piste de correction

Trouver quelle couche la dessine. Suspects : la couche lointaine bg_hills, le TileSprite des nuages qui boucle en vertical, ou l'affichage 2x du ciel 480x280 avec filtre nearest. Comparer avec le test « sky smooth » de assets-tools/test/platformer-backdrop.test.mjs.

## Décision (2026-12-08)

Aucune décision de l'utilisateur nécessaire : trouver la couche responsable est la première étape du travail. À coordonner avec GB-074 (filtre quantize), autre suspect possible.

## Réalisé (2026-12-08)

Cause : le ciel tramé sur 6 niveaux. Passage à 24 niveaux (`PIXEL_ART_LEVELS`), ciel tramé sur les mêmes niveaux, projets existants corrigés en place (`game-refresh.ts`). Vérifié par captures sur 8 palettes et 4 thèmes, et par Playwright sur le serveur déployé (plus de bande).
