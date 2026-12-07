# GB-027 — Pack incertain kenney-desert-shooter-pack à revoir à l'œil

- **Type** : Donnée · **Priorité** : basse · **Statut** : fait
- **Origine** : workflow GB-022 (2026-12-07)

## Constat

Après la passe de vision, kenney-desert-shooter-pack (noms : pixel-art, desert, topdown) reste incertain (confiance 0,55, raison `style-from-size` : le style ne vient que de la taille des sprites). Personne n'a regardé la planche pour décider si c'est du pixel art.

## Piste de correction

Regarder la planche (`npm run classify-packs -w @game-builder/server -- --only kenney-desert-shooter-pack --force` ou les Previews du pack), puis ajouter une correction `classify` dans sources.json (style pixel-art ou cartoon, thème desert, vue topdown) ou marquer le pack inutilisable pour les thèmes.

## Avancement

Fait (2026-12-07) : Planche (Preview, Sample A) regardée : pixel art 16 px, vue de dessus, décor désertique (sable, cactus, tuiles violettes/turquoise), héros, armes, viseurs, police et UI. Correction `classify` ajoutée dans sources.json : styles pixel-art, themes desert, views topdown (confiance 1, plus incertain). Ré-indexé sur l'instance déployée.
