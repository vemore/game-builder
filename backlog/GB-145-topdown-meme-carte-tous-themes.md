# GB-145 — Vue du dessus 2D : la même carte (arbres, rochers, étang) pour tous les thèmes

- **Type** : Fonctionnel · **Priorité** : Haute · **Statut** : fait
- **Origine** : deuxième passe Chrome, 2026-12-09

## Constat

En pixel art vue du dessus (`topdown-2d`), Espace, Pirates, Grande ville et Désert donnent exactement la même carte : bordure d'arbres, bosquets d'arbres, rochers gris et un étang en bas. Seuls le sol, la teinte des arbres et quelques objets du thème (cactus, coffres, panneaux) changent. Résultat : un étang et des arbres teintés en gris en pleine ville, une forêt sombre pour l'Espace, un étang dans le désert. C'est le pendant 2D de l'île 3D corrigée par GB-117. L'aperçu de l'assistant montre aussi la même prairie quel que soit le thème choisi. Le curseur reste nommé « Couleur de l'herbe » pour un sol de sable ou de bitume.

## Piste de correction

Comme GB-117 : une forme de carte par thème en vue du dessus (rues et pâtés de maisons pour Ville, dunes et oasis pour Désert, plaine étoilée avec astéroïdes et stations pour Espace, îles et pontons pour Pirates, salles et couloirs pour Donjon), des éléments de décor tirés des packs du thème (arbres seulement pour les thèmes naturels, pas d'étang hors nature), et des libellés de curseurs qui suivent le thème (« Couleur du sol »). Vérifier chaque thème sur capture et dans l'aperçu de l'assistant ; ré-enregistrer les clips concernés.

## Réalisation

Fait :

- **Forme de carte par thème** (`packages/shared/src/theme-worlds.ts`, `THEME_MAPS_2D`, `themeMap2d`) : `meadow` (prairie, forêt, ferme, animaux, hiver), `streets` (ville, village, industrie), `dunes` (désert), `space` (espace, science-fiction), `islands` (pirates, océan), `rooms` (donjon, château, maison hantée), `open` (bonbons, cuisine, course, abstrait). `template.json` déclare `themeWorld.map: "mapLayout"` : `generate` écrit la forme dans le nouveau paramètre `mapLayout` (liste « Forme de la carte », groupe Monde) et un changement de thème la repeint comme les couleurs (un choix de l'enfant est gardé).
- **Générateur** (`templates/topdown-2d/game/src/level.js`, pur) : une fonction par forme. Rues en grille de deux cases, pâtés d'immeubles entourés d'un trottoir (lampadaires et objets dessus) ; dunes avec crêtes de sable, rochers, cactus et une ou deux oasis entourées de palmiers ; plaine étoilée bordée d'astéroïdes avec stations spatiales ; îles dans la mer reliées par des pontons dont le tracé reste libre ; salles reliées par des couloirs taillés dans des murs pleins ; terrain dégagé bordé de blocs. La prairie est générée exactement comme avant (vérifié octet par octet sur 27 cartes) : les anciens jeux gardent leur carte. Des arbres et des mares seulement en prairie (les oasis du désert mises à part).
- **Décor tiré des packs du thème** : hors prairie, une partie des obstacles montre les images de décor du thème (`decor`, `decor2`, `decor3` : cactus et rochers du désert, tonneaux, ancres et canons des pirates, coffres du donjon...), avec repli sur un dessin procédural (`map-textures.js` : route, toits et façades, murs et briques, pontons, panneaux de station, lampadaire, caisse, pilier, palmier, cactus, rocher, astéroïde, bloc) dans les trois styles.
- **Libellés** : « Couleur de l'herbe » devient « Couleur du sol », « Arbres et rochers » devient « Obstacles » (explication par forme de carte), `pondCount` dit qu'il n'agit qu'en prairie et dans le désert (FR/EN, locales régénérées).
- **Aperçu de l'assistant** : la carte de thème vue du dessus (`ThemeScene`, `drawTopdownMap`) dessine la forme du thème sur son sol (route et toits, murs, mer et ponton, étoiles et astéroïdes, crêtes de dunes, arbres seulement pour la prairie).
- Crochet de test : `map: { layout, border, terrain, props, blocks, ponds }`. Prompts système FR/EN, SPEC, CONTRACTS (I.7) et `CLAUDE.md` à jour.

Vérifié :

- Tests : `assets-tools/test/topdown-level.test.mjs` (chaque forme, 5 graines et 3 tailles : sortie, gemmes et ennemis atteignables ; pas d'arbre ni de mare hors prairie ; zones solides exactes), tests partagés (`THEME_MAPS_2D`, `computeThemeValues`), test serveur (forme écrite à la génération, suivie au changement de thème, choix de l'enfant gardé), test web de la carte de thème.
- Captures : nouvelle commande `npm run smoke:topdown-themes -- --out <dossier> [--layouts]`, passée sur la bibliothèque déployée pour les 14 thèmes vue du dessus des trois styles, les 7 formes sans thème dans les trois styles et l'étape « thème » de l'assistant : Ville en rues et immeubles, Désert en dunes et oasis, Espace en plaine étoilée, Pirates en îles et pontons, Donjon et Château en salles, Ferme et Animaux en prairie, sans erreur console.
- Clips d'aperçu `topdown` ré-enregistrés (10 clips), `previews:check` à jour.

Écarts :

- Les libellés ne changent pas selon le thème : ils sont devenus neutres (« Couleur du sol », « Obstacles »), l'explication détaille chaque forme. Un libellé par forme demanderait un mécanisme de libellés conditionnels dans le panneau Régler (même besoin que GB-132).
- Les emplacements de décor de Grande ville et de Village restent des arbres (choix des packs `kenney-rpg-urban-pack` et `kenney-tiny-town`) : ils apparaissent sur les trottoirs comme des arbres de rue.
