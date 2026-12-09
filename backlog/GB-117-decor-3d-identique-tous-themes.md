# GB-117 — Jeu 3D : toujours la même île avec des arbres, quel que soit le thème

- **Type** : Fonctionnel · **Priorité** : Haute · **Statut** : fait
- **Origine** : test rapide de l'utilisateur, 2026-12-09

## Constat

Un jeu 3D créé avec le thème Ville (ou un autre) génère systématiquement la carte par défaut d'`explore-3d` : une île avec des arbres. Le thème ne change que des détails (slot `tree`, ciel, couleurs) ; le monde reste le même.

## Piste de correction

- Donner à chaque thème 3D un **décor** propre : sol (bitume, sable, neige, herbe...), objets de décor tirés des kits 3D CC0 du thème (bâtiments et routes pour Ville, cactus et rochers pour Désert, etc.) et une forme de carte adaptée (rues en grille pour Ville plutôt qu'une île).
- Remplacer le slot unique `tree` par des slots de décor par rôle (props, grands éléments, sol) remplis par le thème, comme les thèmes 2D (GB-022).
- Vérifier chaque thème 3D sur capture (WebGL logiciel de GB-111) et l'aperçu du thème dans l'assistant.

## Réalisation

Fait :

- **Forme du monde par thème** (`packages/shared/src/theme-worlds.ts`) : `island` (défaut), `streets` (city, town, industrial), `plain` (space, scifi, winter, food, racing, abstract, desert, candy), `walled` (castle, dungeon, spooky). `generate` l'écrit dans le paramètre `worldLayout`, avec les couleurs de ciel et de sol de la palette du thème. Quatre dispositions de jeu dans `src/layouts/`, plus `decor.js` et `decor-slots.js`.
- **Slots de décor** `landmark{,2,3}`, `prop{,2,3}` et `border`, remplis avec des modèles glTF choisis à la main (`PACK_MODEL_ITEMS` dans `packages/shared/src/pack-models.ts`, une trentaine de packs, vérifié contre la bibliothèque déployée : 0 fichier manquant) ; sélecteur `pickThemeModelSlots` avec repli par recherche de noms. Champs de slot ajoutés : `modelHeight` et `water`. Un slot sans modèle reçoit une forme primitive.
- Le changement de thème repeint la forme du monde et les slots (`reapplyTheme`).
- Prompts système FR/EN, textes de l'assistant, SPEC et CONTRACTS (I.7, C, A) mis à jour. Nouvelle commande `npm run smoke:3d-themes -- --out <dossier>` (une capture par thème 3D et par gabarit), documentée dans `CLAUDE.md`.
- Tests : Vitest, `node --test`, smoke (espace en `plain` avec 45 modèles glTF et 0 primitive, changement de thème espace vers ville donne `streets`, panneau de thème), clips d'aperçu ré-enregistrés (`previews:check` : 48 à jour).

Écarts :

- Textures de deux méga-kits Quaternius (fantasy-props, modular-scifi) : les glTF nomment des textures situées dans `Textures/` ; `assets.js` demande le bon fichier (`fixTextureUrl`, testé). Constat de fond : GB-129.
- `structure.glb` retiré des repères de l'espace (son toit couvrait toute la vue).
- Le vieux slot `tree` des projets existants n'est pas restauré : GB-133. Les curseurs `islandSize` et `treeCount` sont conservés pour les anciens projets ; curseurs sans effet selon la forme du monde : GB-132.
- L'aperçu « genre » d'explore-3d n'utilise plus de véhicule ; les clips de course viennent du gabarit `race-3d`.

À voir dans le vrai Chrome : voir GB-115, sous-section GB-117 et GB-118.
