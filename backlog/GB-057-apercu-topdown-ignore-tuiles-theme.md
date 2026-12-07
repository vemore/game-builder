# GB-057 — Jeu en vue du dessus : les tuiles du thème choisi ne sont pas utilisées (Désert montre de l'herbe)

- **Type** : Bug · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow tickets prêts (2026-12-07)

## Constat

Avec 2D + Aventure vue du dessus + Pixel art + Désert + héros de bibliothèque Renarde au nœud, le jeu créé affiche un monde d'herbe et d'arbres verts alors que la carte Désert de l'étape 4 montre un sol de sable. Les tuiles et le fond du jeu n'utilisent pas les groundTiles du pack du thème.

## Piste de correction

Vérifier si le gabarit topdown lit les groundTiles du thème (desert-shooter tile_0064 et tile_0065) avec repli sur l'herbe par défaut ; brancher le sol du pack dans le gabarit.

## Questions ouvertes

- Cause exacte à confirmer (gabarit ou génération des assets) ; lien avec GB-048 à vérifier.

## Décisions (réponses de l'utilisateur, 2026-12-07)

- Pas de décision utilisateur nécessaire : piste de correction technique à appliquer (vérifiée par l'orchestrateur, 2026-12-07).

## Avancement (2026-12-07)

Fait. Cause confirmée : le gabarit topdown ne lisait aucun sol de thème. Le sol venait uniquement de la texture dessinée `grass` (couleur `grassColor`, vert par défaut) et `assets.json` n'avait pas d'emplacement de sol ; seuls l'ennemi, les gemmes et les décors venaient du thème (lien avec GB-048 : même mécanisme, ce sol n'y avait pas été branché). Correctif : emplacement `ground` dans `topdown-2d` rempli à la génération par `pickGroundSlot` (`apps/server/src/assets/ground-tiles.ts`, extrait de la logique des aperçus de thème : `groundTiles` du pack choisies à l'œil, sinon noms de sol, sans eau, lave, mur ni glace, packs du thème montrant la vue du dessus) ; le jeu pave la carte avec cette tuile (une image = une case) quand `useLibraryArt` est actif. Repli : la couleur de sol du thème (`grassColor` = palette du thème, sable pour Désert) puis l'herbe par défaut sans thème. Désert pixel art : tuile `kenney-desert-shooter-pack/.../tile_0065.png`. Tests : `theme-data.test.ts` (pickGroundSlot), `themes.test.ts` (génération topdown).

## Correctif après test navigateur (2026-12-07)

Constat du testeur : en Désert, les bandes à gauche et à droite de la carte et les buissons du bord restaient verts. Cause : les bandes sont le fond de la page (`#5cc15a` en CSS, jamais changé), les buissons le feuillage vert de la texture `tree`. Correctif : le fond de la page prend `grassColor` dès le démarrage et à chaque réglage ; le feuillage (`leafColor`, `game/src/palette.js`) reste vert sur un sol vert et devient un ton plus sombre du sol sinon (buissons secs sur le sable). Test : `topdown-leaf.test.mjs`.
