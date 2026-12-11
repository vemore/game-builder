# GB-164 — Personnages composés immobiles : pas d'animation ni de variété de visages et de mains

- **Type** : Amélioration · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow 2026-12-09 (GB-136)

## Constat

Les monstres et formes assemblés par recette sont une image fixe (un visage et une pose de mains par modèle). Les packs fournissent 12 visages, 6 poses de mains, 16 yeux, 10 bouches, détails, de quoi varier beaucoup plus.

## Piste de correction

Ajouter des modèles et variantes (visage, poses de mains, yeux) aux recettes, et éventuellement produire une animation idle/marche (deux assemblages avec membres décalés) exposée comme animation de héros.

## Résolution

- **Variété** : Monster Builder passe à 6 modèles (ajout du monstre dôme, corps D, et du monstre poilu, corps F) et chaque modèle a un second « air » par couleur (fâché, surpris, souriant, farceur, étourdi, endormi : yeux, nez et bouche passés en jetons `{eye}`, `{nose}`, `{mouth}`, seuls des yeux à fond blanc et des bouches ouvertes pour rester lisibles sur toutes les couleurs). Shape Characters : second air par couleur (autre visage et autre pose de mains, jetons `{face}` et `{hp}` : furieux, joyeux, narquois, étourdi). 72 monstres et 48 formes au lieu de 24 et 24.
- **Animation** : `poses.walk` dans les recettes de personnages (2 à 4 poses, décalages de calques nommés). L'indexeur assemble la pose debout et chaque pas sur un même cadre (`assembleLayerFrames`), écrit `_composed/<id>-walk<N>.png` et le héros reçoit `frames.walk = [pas 1, debout, pas 2, debout]`. Monstres : le corps rebondit, jambes et bras se balancent en alternance ; formes : saut avec une main qui se lève à tour de rôle. Vérifié : les jeux chargent `art_hero_walk_0..3` de la même taille (`smoke:composites`), et le Chrome connecté affiche un pas servi par un serveur de test.
- Contrat : `docs/CONTRACTS.md` I.8.

Limites : l'animation « idle » reste l'image debout (le lecteur de héros ne boucle pas l'idle) ; pas de pose de saut ni de dégât ; le tri par défaut de la liste des héros place maintenant ces personnages parmi les animés (ils ont une marche).
