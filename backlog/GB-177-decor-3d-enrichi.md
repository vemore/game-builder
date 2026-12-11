# GB-177 — Décors 3D enrichis et cohérents pour tous les thèmes

- **Type** : Contenu · **Priorité** : Haute · **Statut** : fait
- **Origine** : demande utilisateur du 2026-12-11 (capture de la ville 3D : moulins réduits à leurs ailes)

## Constat

Le `windmill.glb` du Fantasy Town Kit ne contient que les ailes, et le `watermill.glb` que la roue : ils étaient posés comme des bâtiments. Les mondes 3D étaient pauvres (3 modèles de chaque sorte, rues nues), avec des modèles répétés (catapultes, charrettes par paires) ou partiels.

## Réalisé

- Rôle `detail` (emplacements `detail`..`detail4`), emplacements `landmark4` et `prop4`, poids de tirage.
- Modèles assemblés (`parts`) : moulin à vent complet (tour, toit, ailes qui tournent), moulin à eau, tours de château, mausolées.
- Liste de modèles à écarter (`PACK_MODEL_REJECTS`), listes choisies à la main revues par thème, packs empruntés (`THEME_EXTRA_MODEL_PACKS`).
- Habillage procédural par forme de monde : rues (trottoirs, passages piétons, jardins, voitures garées), enclos (dalles, torches, cimetières), îles et plaines (bosquets, chemins, cratères...), circuit (vibreurs, tribunes, portique de départ).
- Le jeu reçoit l'identifiant du thème (`values.theme`) pour choisir l'habillage.
