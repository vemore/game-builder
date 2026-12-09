# GB-101 — Aperçus pixel art top-down à ré-enregistrer sur la bibliothèque déployée

- **Type** : Dette · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow 2026-12-08

## Constat

Les empreintes ont été remises à niveau avec `--rehash`, mais le thème donjon prend maintenant un invader animé du 1-Bit Pack avant les monstres figés de Tiny Dungeon : `style-pixel-art-topdown` pourrait changer à un nouvel enregistrement.

## Piste de correction

`npm run previews:record -- --assets ~/docker/game-builder/data/assets --only style-pixel-art-topdown,style-pixel-art-platformer`, puis commit des clips.

## Réalisation

- Les 44 clips d'aperçu ont été ré-enregistrés sur la bibliothèque déployée après régénération de `packs.json` (sols GB-092, GB-106, GB-107, tailles GB-104, ciel GB-114). `previews:check` passe.
- Reste à voir dans le vrai Chrome : Regarder les cartes d'aperçu dans le vrai Chrome.
