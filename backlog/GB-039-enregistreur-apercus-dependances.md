# GB-039 — L'enregistreur d'aperçus dépend de la bibliothèque complète déployée et de l'index par noms

- **Type** : Dette · **Priorité** : basse · **Statut** : fait
- **Origine** : workflow GB-022 (2026-12-07)

## Constat

`previews:record` exige `--assets ~/docker/game-builder/data/assets` pour trouver les packs de chaque style. Sans cela, ou avec l'ancien data/assets de départ du dépôt, les thèmes sont absents et les clips de style ne peuvent pas être ré-enregistrés. L'enregistreur ne voit que l'index par noms (pas le cache de vision) : un thème du vrai assistant (ex. château dessiné à la main) peut être refusé.

## Piste de correction

Documenter la commande dans le README ou CLAUDE.md, et/ou charger data/state/pack-vision.json à côté des assets (ou afficher une erreur claire quand le thème manque dans l'index).

## Avancement

Fait : l'enregistreur copie `<assets>/../state/pack-vision.json` (ou `--vision <fichier>`) dans son dossier d'état temporaire, donc les thèmes sont ceux du serveur déployé (index fusionné avec la vision). Un contrôle préalable (`preflight` dans `tools/previews/record.mjs`) liste, avant tout enregistrement, les scénarios dont le thème, le héros (`heroes.json`) ou le fichier de héros manque dans la bibliothèque, avec la commande à utiliser (`npm run previews:record -- --assets ~/docker/game-builder/data/assets`). Documenté dans CONTRACTS.md (section H).
