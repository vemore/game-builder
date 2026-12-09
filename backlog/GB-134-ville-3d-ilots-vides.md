# GB-134 — Ville 3D (explore-3d) : îlots presque vides entre les rues

- **Type** : UX · **Priorité** : Moyenne · **Statut** : fait
- **Origine** : relecture des captures `smoke:3d-themes` après GB-117, 2026-12-09

## Constat

En cartoon-3d, thème Grande ville, forme `streets` : les rues et les marquages sont bien là, mais les îlots sont de grandes dalles grises vides. Seules quelques maisons de banlieue et de petits arbres apparaissent au loin ; aucun immeuble ni objet de rue (feux, cônes, bennes) près du héros. Le monde se lit comme un parking plus que comme une ville.

## Piste de correction

Remplir chaque îlot : un ou plusieurs bâtiments du kit (commercial, gratte-ciel, modular-buildings) en bordure d'îlot, objets de rue (`prop`) le long des trottoirs, dont quelques-uns près du point de départ. Vérifier avec `npm run smoke:3d-themes -- --themes city,town,industrial` que les trois thèmes `streets` sont denses sans bloquer les rues.

## Réalisation

`templates/explore-3d/game/src/layouts/streets.js` : chaque îlot reçoit un bâtiment (`decorCount` 30 ou plus remplit tous les îlots, en commençant par ceux autour du départ), collé contre un côté de l'îlot (`lotPosition`, 0,6 m de la rue, largeur réduite à `BLOCK - 3`), et les objets de rue (`1,2 x decorCount`) sont posés sur les trottoirs, dans leur îlot et hors des bâtiments (`sidewalkSpot`, `clearOfBuildings`), dont quatre aux coins du carrefour de départ et le reste pondéré vers le départ ; les pièces restent sur les rues. Tests unitaires ajoutés dans `assets-tools/test/explore3d-decor.test.mjs` (bâtiment dans son îlot et collé à un côté, accessoires sur le trottoir sans toucher un bâtiment). Vérifié par `npm run smoke:3d-themes -- --themes city,town,industrial --templates explore-3d` et lecture des captures : ville, bourg et zone industrielle en cartoon-3d et bourg en low-poly montrent des îlots remplis, des objets de rue (parasols, conteneurs, cônes, arbres) près du héros et des rues dégagées. `npm run build && npm run smoke` : tous les contrôles 3D passent (explore-3d, race-3d, changements de thème), le seul échec est un scénario arcade-canvas sans lien (voir le ticket créé par l'orchestrateur). Les clips d'aperçu n'ont pas changé de rendu (forme `island` par défaut) : `npm run previews:record -- --rehash`. Docs : CONTRACTS (paragraphe GB-117, « Streets »).
