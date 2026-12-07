# GB-039 — L'enregistreur d'aperçus dépend de la bibliothèque complète déployée et de l'index par noms

- **Type** : Dette · **Priorité** : basse · **Statut** : prêt
- **Origine** : workflow GB-022 (2026-12-07)

## Constat

`previews:record` exige `--assets ~/docker/game-builder/data/assets` pour trouver les packs de chaque style. Sans cela, ou avec l'ancien data/assets de départ du dépôt, les thèmes sont absents et les clips de style ne peuvent pas être ré-enregistrés. L'enregistreur ne voit que l'index par noms (pas le cache de vision) : un thème du vrai assistant (ex. château dessiné à la main) peut être refusé.

## Piste de correction

Documenter la commande dans le README ou CLAUDE.md, et/ou charger data/state/pack-vision.json à côté des assets (ou afficher une erreur claire quand le thème manque dans l'index).
