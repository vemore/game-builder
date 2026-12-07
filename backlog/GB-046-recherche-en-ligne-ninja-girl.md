# GB-046 — La recherche en ligne multi-mots « ninja girl » rate le pack Ninja Girl

- **Type** : Bug · **Priorité** : basse · **Statut** : à affiner
- **Origine** : workflow GB-022 (2026-12-07)

## Constat

GET /api/online-assets/search?q=ninja%20girl renvoie 2 résultats (Ninja Adventure, Alien ninja) mais pas « Ninja Girl - Free Sprite », qui apparaît pour q=ninja. Aussi, une recherche « hero » a pris 9 s et « robot » environ 10 s dans l'interface.

## Piste de correction

Vérifier comment la requête est envoyée à OpenGameArt et filtrée pour plusieurs mots (repli sur le premier mot, ou requêtes par mot fusionnées) et envisager un cache des recherches.
