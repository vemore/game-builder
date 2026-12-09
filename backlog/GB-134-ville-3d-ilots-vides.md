# GB-134 — Ville 3D (explore-3d) : îlots presque vides entre les rues

- **Type** : UX · **Priorité** : Moyenne · **Statut** : prêt
- **Origine** : relecture des captures `smoke:3d-themes` après GB-117, 2026-12-09

## Constat

En cartoon-3d, thème Grande ville, forme `streets` : les rues et les marquages sont bien là, mais les îlots sont de grandes dalles grises vides. Seules quelques maisons de banlieue et de petits arbres apparaissent au loin ; aucun immeuble ni objet de rue (feux, cônes, bennes) près du héros. Le monde se lit comme un parking plus que comme une ville.

## Piste de correction

Remplir chaque îlot : un ou plusieurs bâtiments du kit (commercial, gratte-ciel, modular-buildings) en bordure d'îlot, objets de rue (`prop`) le long des trottoirs, dont quelques-uns près du point de départ. Vérifier avec `npm run smoke:3d-themes -- --themes city,town,industrial` que les trois thèmes `streets` sont denses sans bloquer les rues.
