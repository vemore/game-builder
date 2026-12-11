# GB-175 — L'animation de repos du héros n'est jamais jouée

- **Type** : Limite · **Priorité** : Basse · **Statut** : prêt
- **Origine** : workflow du 2026-12-11 (constat hors sujet)

## Constat

pickHeroFrame renvoie toujours l'index 0 pour idle (templates/_shared/gb-hero.js) : une animation de repos (respiration, clignement) ne peut pas être montrée, même si les recettes pourraient produire plusieurs poses idle.

## Piste de correction

Faire boucler les images idle à une cadence lente, puis ajouter poses.idle aux recettes.
