# GB-064 — Packs en planche unique (1-bit, roguelike-modern-city, platformer-art-pixel-redux) sans héros, ennemis ni rôles

- **Type** : Contenu · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow workflow 4 (2026-12-07)

## Constat

kenney-1-bit-pack, kenney-roguelike-modern-city-pack et kenney-platformer-art-pixel-redux n'ont que des planches uniques (2 à 13 entrées, pas de tuiles séparées). Les héros et PACK_ROLE_ITEMS ne savent désigner que des images entières (frames = chemins) : leurs personnages ne peuvent être ni héros ni ennemis. Le thème grassland pixel-art de platformer-art-pixel-redux emprunte toujours le renard de desert-shooter et n'a aucun ennemi.

## Piste de correction

Étendre HeroEntry et PackRoleItem à des rectangles de planche (comme AnimationFrame avec x/y/w/h) ou découper ces planches en tuiles à l'indexation ; relever les personnages à l'œil.

## Décision (utilisateur, 2026-12-08)

À faire, avec des rectangles de planche (x/y/w/h, comme `AnimationFrame`) dans `HeroEntry` et `PackRoleItem`, sans découpe à l'indexation. Personnages relevés à l'œil.

## Réalisé (2026-12-08)

Héros et rôles de packs désignent des rectangles de planche (`imageRect`, `frameRects`, `keyColor`, `rects`) ; 13 héros et rôles indexés pour les 3 planches ; images chargées en CORS pour que le découpage ne casse pas le canvas. Vérifié par tests, `npm run smoke` (jeu arcade avec héros Pixel Redux, contrôle des erreurs getImageData) et Playwright sur l'instance déployée.
