# GB-092 — Top-down pixel art, thème Espace : sol jaune orangé rayé

- **Type** : Bug · **Priorité** : Moyenne · **Statut** : fait
- **Origine** : workflow 2026-12-08

## Constat

Vu pendant les essais (top-down pixel art, thème Espace) : le sol est jaune orangé avec des rayures, ce qui ne ressemble pas à l'espace. Probablement la tuile de sol du pack retenu (voir GB-069).

## Piste de correction

Vérifier la tuile de sol retenue pour ce thème ; sinon la remplacer par une couleur sombre (`groundTiles: []` et couleur du thème).

## Réalisation

- Sol de l'Espace (pixel art, vue du dessus) : `groundTiles: []` dans `assets-tools/sources.json` pour kenney-pixel-shmup (tile_0000 était une balle). Le jeu et la carte prennent la couleur sombre du thème.
- Reste à voir dans le vrai Chrome : Vérifier dans le vrai Chrome après déploiement ; `packs.json` doit être régénéré (l'indexation du démarrage du conteneur le fait).
