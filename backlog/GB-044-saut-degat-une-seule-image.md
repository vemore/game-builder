# GB-044 — Les jeux n'affichent que l'image 0 des animations de saut et de dégât

- **Type** : Amélioration · **Priorité** : basse · **Statut** : fait
- **Origine** : workflow GB-022 (2026-12-07)

## Constat

`pickHeroFrame` dans templates/_shared/gb-hero.js renvoie l'indice 0 pour `jump` et `hurt` : GB-013 ne stocke qu'une pose chacune, même quand le zip a un saut de 10 images. Une animation de saut complète (élan, sommet, chute) n'est jamais jouée.

## Piste de correction

Choisir l'image de saut selon la vitesse verticale ou le temps en l'air, jouer les images de dégât pendant les 0,3 s du coup ; modifier gb-hero.js et le gabarit plateforme, `previews:record --rehash` ; puis `hero-frames.ts` / `cutHeroPictures` pourront garder les animations entières.

## Décisions (réponses de l'utilisateur, 2026-12-07)

- Pas de décision utilisateur nécessaire : piste de correction technique à appliquer (vérifiée par l'orchestrateur, 2026-12-07).

## Avancement

- `pickHeroFrame` (gb-hero.js) : image de saut selon la vitesse verticale (`vy`, `jumpSpeed`) ou le temps en l'air (`airTime`, 0,1 s par image) ; image de dégât selon `hurtProgress` (0..1 pendant le coup).
- Gabarit plateforme : passe ces valeurs (le dégât de 0,3 s joue maintenant les images). Top-down et arcade n'ont ni saut ni dégât joué : inchangés.
- `findHeroFrames` et `cutHeroPictures` gardent les animations entières de saut et de dégât (12 images au plus). `applyPoses` (poses nommées par l'IA dans une feuille) garde une pose unique.
- Tests : assets-tools/test/gb-hero.test.mjs, hero-frames, sprite-sheet, heroes. Les prévisualisations ont été re-hashées (rendu inchangé). Les héros déjà téléchargés (une seule image) fonctionnent comme avant.
