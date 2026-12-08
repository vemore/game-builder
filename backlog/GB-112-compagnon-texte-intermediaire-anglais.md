# GB-112 — Texte intermédiaire du compagnon affiché en anglais à l'enfant

- **Type** : Bug · **Priorité** : Moyenne · **Statut** : prêt
- **Origine** : workflow 2026-12-08

## Constat

Le texte du modèle entre deux appels d'outils est affiché tel quel. Exemple vu (tour `set_hero`, projet pixel art) : « The code already uses the hero slot. I'll pick the Martian, who has idle, walk, jump and hurt frames. ».

## Piste de correction

Forcer la langue de l'interface dans le prompt système (consigne sur le texte entre appels d'outils) ou masquer ce texte intermédiaire.
