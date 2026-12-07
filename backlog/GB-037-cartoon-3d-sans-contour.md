# GB-037 — Le style cartoon-3d n'a ni contour ni effet toon en 3D

- **Type** : Amélioration · **Priorité** : basse · **Statut** : fait
- **Origine** : workflow GB-022 (2026-12-07)

## Constat

Low-poly et cartoon-3d ne diffèrent que par leurs matériaux (facettes plates ou ombrage toon lisse). Les clips cartoon-3d ressemblent au low-poly ; GB-019 demandait des contours épais et un rendu marqué, qui n'existent qu'en 2D.

## Piste de correction

Contour par coque inversée (maillage en faces arrière légèrement agrandi) ou passe d'arêtes pour cartoon-3d dans templates/explore-3d (materials.js), éventuellement bandes de couleur pour low-poly ; puis ré-enregistrer les clips style-*-3d.

## Décisions (réponses de l'utilisateur, 2026-12-07)

- Contour par coque inversée et rendu par bandes de couleur (toon) pour cartoon-3d dans explore-3d (et les autres gabarits 3D), puis réenregistrer les clips 3D. À faire avec GB-029.

## Avancement (2026-12-07)

- `templates/explore-3d` (le seul gabarit 3D) : pour `visualStyle = cartoon-3d`, matériaux toon à bandes de lumière nettes (`TOON_BANDS` dans `materials.js`, soleil plus bas et moins de lumière ambiante pour que les bandes se voient sur les collines) et **contour par coque inversée** (`toon.js` : copie du maillage en faces arrière, poussée le long de normales lissées par `outline-normals.js`, une seule matière partagée ; largeur constante à l'écran, 0,8 % de la hauteur de la vue entre 2,5 et 6 px). Héros (primitives et modèles glTF, y compris animés), arbres, rochers, pièces et mât du drapeau sont contourés ; le terrain, le drapeau qui ondule, les maillages transparents ou à double face ne le sont pas. Les modèles glTF « unlit » (personnages Kenney) passent en toon pour s'accorder au décor.
- Low-poly ne change pas (facettes plates, sans contour). Le style est lu à la construction du niveau : changer de style reconstruit le niveau, comme avant.
- Performance : une passe de dessin en plus par maillage contouré (environ 70 avec les 30 arbres par défaut), aucune passe d'image ni cible de rendu. Mesure en rendu logiciel (SwiftShader, 960x540) : 58 ms par image en cartoon-3d contre 77 en low-poly avec 30 arbres, 74 contre 82 avec 80 arbres, donc pas de régression. Pas mesuré sur GPU réel.
- Tests : `assets-tools/test/explore3d-cartoon.test.mjs` (normales lissées, matériaux toon, contours, exclusions, maillage animé, modèles unlit).
- Clips `style-cartoon-3d-explore-3d` et `style-cartoon-3d-race-3d` ré-enregistrés ; les autres clips 3D (low-poly, genres, règles) n'ont pas changé de rendu : empreintes rafraîchies (`--rehash`).

## Correctif (2026-12-07, retour du test navigateur)

- Constat : le héros vu de dos (caméra derrière, soleil devant lui) restait toujours dans la bande d'ombre, donc très sombre (Aventurier brun-rouge) et les bandes peu lisibles.
- Correction : le héros (primitives, modèles glTF, conducteur) utilise des bandes plus douces (`HERO_BANDS` / `getHeroGradient` dans `materials.js` : plancher d'ombre 0,68 au lieu de 0,45, toujours cinq paliers nets). `applyCartoonLook` et `toonMaterialOf` acceptent une option `gradient` (copies toon mises en cache par gradient). Le décor garde les bandes d'origine. Tests ajoutés ; clips cartoon-3d ré-enregistrés.
