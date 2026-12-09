# GB-127 — Nouveaux genres par vue : course de côté, labyrinthe, tir en vue du dessus

- **Type** : Fonctionnel · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow 2026-12-09 (GB-110)

## Constat

La décision de GB-110 prévoyait, par vue : plateforme et course de côté (2D de côté), aventure, labyrinthe et tir (2D vue du dessus). Ces genres n'existent pas : il n'y a ni course de côté, ni labyrinthe, ni tir en vue du dessus. Chaque vue ne propose que son genre propre (plateforme, aventure, exploration 3D) plus l'arcade et « Autre idée ».

## Piste de correction

Pour chaque nouveau genre : un gabarit dans `templates/<id>/` (avec `locales/*.json`, `npm run i18n:templates`), des aperçus enregistrés (`npm run previews:record`), des héros indexés pour la vue concernée, les clés i18n de l'assistant et les mises à jour de SPEC.md et CONTRACTS.md. Les vues du genre se déclarent dans `packages/shared/src/views.ts`. À découper en un ticket par genre si le travail est trop gros.

## Réalisation

Trois genres, un gabarit autonome chacun (comme `race-3d`), proposés par l'assistant selon la vue (`GENRE_VIEWS`, `GENRE_IDS`, cartes FR/EN) :

- **Course de côté** (`side-race` → `templates/race-2d/`, vue de côté) : piste générée (`track.js` : longueur, collines, tremplins, obstacles, turbos, graine), physique de kart partagée par le joueur et les adversaires (`car.js`), compte à rebours, adversaires qui sautent les obstacles (gagner = finir premier), pièces au sol et en l'air, chrono ; règles pièces, ennemis (adversaires), score, vies, chronomètre (pas d'« arriver au bout »). Emplacements et couleurs de thème du jeu de plateforme.
- **Labyrinthe** (`maze` → `templates/maze-2d/`, vue du dessus) : labyrinthe généré (taille, largeur des couloirs, boucles, graine), sortie au plus loin, gemmes dans les culs-de-sac, monstres qui suivent les couloirs et poursuivent le héros, mode sombre avec halo. Les murs suivent la forme de carte du thème de GB-145 (haies, toits et routes, murs de station, eau, murs).
- **Tir vue du dessus** (`topdown-shooter` → `templates/shooter-2d/`, vue du dessus) : cartes de l'aventure (même `level.js`), vagues de monstres de plus en plus nombreuses guidées par le plus court chemin, tir à visée automatique, points de vie des monstres ; sans « ennemis », cibles immobiles ; avec « arriver au bout », le portail apparaît après la dernière vague.

Partage : `themeLayoutFor` range les nouveaux genres avec la plateforme ou l'aventure (`SIDE_GENRES`, `TOPDOWN_GENRES`), `viewsFor` lit `GENRE_VIEWS`, les emplacements de thème se remplissent sans code nouveau. Les modules recopiés restent identiques à l'octet (`assets-tools/test/templates-2d-genres.test.mjs`, qui teste aussi les générateurs : labyrinthe atteignable, vagues, piste et adversaires). Aperçus : 29 clips enregistrés (genre, 3 styles, règles). Test de fumée : trois parties jouées (`race2d`, `maze`, `shooter` ; `GB_SMOKE_GAMES=a,b` pour n'en lancer que certaines). `record.mjs` et `smoke.mjs` déduisent la vue du genre de `GENRE_VIEWS`. SPEC (étape 3, section 4), CONTRACTS (TEMPLATE_IDS, table des genres, paragraphe GB-127) et prompts système mis à jour.
