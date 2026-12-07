# GB-040 — Clips .webm des genres et des règles : texte à l'écran

- **Type** : Bug · **Priorité** : basse · **Statut** : prêt
- **Origine** : workflow GB-022 (2026-12-07)

## Constat

Les .webm du wizard (genre-platformer, rule-*-2d) montrent des indications de touches, « Pièces n/60 » et un toast « +10 », alors que leurs affiches .jpg n'ont pas de texte. Les clips n'ont sans doute pas été enregistrés avec `?preview=1`, ou le masquage ne s'y applique pas.

## Piste de correction

Vérifier que l'enregistreur ouvre tous les clips (genre-* et rule-* compris) avec ?preview=1, ré-enregistrer avec `npm run previews:record`, et étendre `previews:check` pour comparer les images du webm à l'affiche ou chercher du texte.
