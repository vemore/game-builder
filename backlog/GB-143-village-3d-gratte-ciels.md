# GB-143 — Thème Village en 3D : gratte-ciels de verre et routes de ville

- **Type** : Contenu · **Priorité** : Basse · **Statut** : à affiner
- **Origine** : test Chrome de GB-115, 2026-12-09

## Constat

Dans le studio, sur un jeu Exploration 3D Cartoon créé avec le thème Forêt, « Régler > L'ambiance > Changer de thème > Village » repeint et recharge le jeu (toast affiché, panneau fonctionnel), mais le monde obtenu est une ville : grandes tours de verre bleu, routes asphaltées avec marquage, sol marron. Seuls le chariot et les caisses (Quaternius Medieval Village) rappellent un village. La carte annonce « De petites maisons, des marchands et des habitants ». La disposition `streets` est voulue pour `town` (`packages/shared/src/theme-worlds.ts`), mais les bâtiments sont les primitives par défaut (boîtes vitrées), pas des maisons.

Deuxième passe (2026-12-09) : non reproduit en **cartoon-3d** (nouveau projet Village, puis Forêt → Village par l'API : maisons de `kenney-fantasy-town-kit` / `city-kit-suburban`, moulin). Les éléments Quaternius Medieval Village cités plus haut sont ceux du thème **low-poly** : le défaut concerne probablement Village en low-poly (pack modulaire sans bâtiment entier, d'où les primitives vitrées).

## Piste de correction

Choisir des maisons basses pour la disposition `streets` du thème `town` (packs `kenney-fantasy-town-kit`, `kenney-city-kit-suburban`, `kenney-mini-shop`, déjà listés dans le thème), ou une disposition de village (îlots de maisons, chemins de terre) ; sinon retirer le thème Village des jeux 3D tant qu'il n'a pas de bâtiments adaptés. À rapprocher de GB-131 et GB-134.
