# GB-065 — Vaisseaux de kenney-pixel-shmup inutilisables comme héros (orientés vers le haut)

- **Type** : Donnée · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow workflow 4 (2026-12-07)

## Constat

Les 8 vaisseaux de Ships/ pointent vers le haut, alors que facing « rotate » (vue de dessus) suppose un dessin tourné vers la droite : aucun héros ajouté, le thème Espace (pixel-shmup) emprunte un héros d'un autre pack.

## Piste de correction

Ajouter une valeur de facing « rotate-up » (ou un décalage d'angle) dans HeroFacingSchema et dans les gabarits topdown-2d et arcade-canvas, puis indexer les vaisseaux comme héros.

## Décision (utilisateur, 2026-12-08)

À faire, avec une nouvelle valeur de facing « rotate-up » dans `HeroFacingSchema` et les gabarits, puis les 8 vaisseaux indexés comme héros.

## Réalisé (2026-12-08)

Nouvelle orientation `rotate-up` pour les vaisseaux (topdown-2d, arcade-canvas), 8 vaisseaux Pixel Shmup indexés, anciens projets rafraîchis. Vérifié par tests, smoke (texture, angle, quart de tour) et Playwright (nez dans le sens de la marche).
