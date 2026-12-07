# GB-021 — Mots du glossaire : le mot disparaît pour les lecteurs d'écran

- **Type** : Accessibilité · **Priorité** : basse · **Statut** : fait
- **Origine** : tests réels du 2026-12-06 (Chrome, conteneur déployé)

## Constat

Le bouton d'un mot du glossaire a pour nom accessible « Clique pour comprendre ce mot », qui remplace le mot lui-même. Exemple, dans l'arbre d'accessibilité de l'étape Règles : « Un jeu amusant augmente la petit à petit » (le mot « difficulté » a disparu).

## Piste de correction

Garder le mot comme nom accessible et mettre l'aide dans `aria-description` ou `title`.

## Décisions (réponses de l'utilisateur, 2026-12-07)

- Pas de question ouverte : appliquer la piste de correction telle quelle.

## Résolution

Fait : le bouton (et le span imbriqué) garde le mot comme nom accessible ; l'aide passe dans `aria-description` en plus de `title`.
