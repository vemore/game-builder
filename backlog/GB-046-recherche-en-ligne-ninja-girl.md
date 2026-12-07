# GB-046 — La recherche en ligne multi-mots « ninja girl » rate le pack Ninja Girl

- **Type** : Bug · **Priorité** : basse · **Statut** : fait
- **Origine** : workflow GB-022 (2026-12-07)

## Constat

GET /api/online-assets/search?q=ninja%20girl renvoie 2 résultats (Ninja Adventure, Alien ninja) mais pas « Ninja Girl - Free Sprite », qui apparaît pour q=ninja. Aussi, une recherche « hero » a pris 9 s et « robot » environ 10 s dans l'interface.

## Piste de correction

Vérifier comment la requête est envoyée à OpenGameArt et filtrée pour plusieurs mots (repli sur le premier mot, ou requêtes par mot fusionnées) et envisager un cache des recherches.

## Décisions (réponses de l'utilisateur, 2026-12-07)

- Pas de décision utilisateur nécessaire : piste de correction technique à appliquer (vérifiée par l'orchestrateur, 2026-12-07).

## Avancement (2026-12-07)

- Le constat ne se reproduit plus tel quel : en vraie recherche, « ninja girl » renvoie Ninja Girl en premier (la requête complète le liste), « ninja fille » aussi. Cause probable de l'échec observé : une page illisible (délai réseau) était mise en cache comme « inutilisable » pendant 10 minutes, ou OpenGameArt classait mal la page.
- Corrections (`apps/server/src/assets/online-source.ts`) : (1) une page ou un fichier qui échoue à cause du réseau n'est plus mémorisé, et une recherche incomplète n'est pas mise en cache ; (2) pour une requête de plusieurs mots, classement par nombre de mots présents dans le titre, les étiquettes ou l'adresse de la page (un seul mot : l'ordre d'OpenGameArt est gardé) ; (3) si aucune page ne contient tous les mots, chaque mot est cherché seul et fusionné (pages ayant au moins un mot) ; (4) la même recherche lancée deux fois en même temps n'est faite qu'une fois ; (5) 6 pages inspectées en parallèle au lieu de 4.
- Vérifié sur des recherches réelles : « ninja girl » 6,9 s à froid (3 résultats, Ninja Girl premier), « ninja fille » 7,4 s, « robot » 6,0 s (au lieu de 7,7 s), « hero » 5,3 s. Le temps est dominé par les téléchargements d'archives (jusqu'à 18 Mo pour « robot ») ; la deuxième recherche identique répond depuis le cache. Pas de cache disque.
