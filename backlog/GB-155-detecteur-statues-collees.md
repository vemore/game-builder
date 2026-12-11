# GB-155 — Deux statues collées restent un seul candidat du détecteur d'éléments composés

- **Type** : Dette · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow 2026-12-09 (GB-141)

## Constat

Le détecteur de candidats (`findCandidates`) sépare maintenant deux objets qui ne se touchent que par un contact mince, mais pas deux objets collés sur presque tout leur bord : les deux statues de Roguelike Modern City (colonnes 35-36, lignes 2-3) forment un seul candidat, et le dernier passage du modèle les a gardées en un seul élément « statues sur pelouse » (non promu dans le fichier curé).

## Piste de correction

Chercher une coupure par colonne ou ligne de tuiles quasi vide au centre (silhouette étranglée, pelouse commune exclue), ou décrire les deux statues à la main dans le fichier curé avec leurs tuiles (35,2-3) et (36,2-3).

## Résolution

Les deux statues sont décrites à la main dans `assets-tools/composites/kenney-roguelike-modern-city-pack.json` : `statue-king` (tuiles 35,2-3) et `statue-gorilla` (tuiles 36,2-3), décor, vue de face, tuiles vérifiées sur la planche agrandie. Pas de coupure dans le détecteur (le piège « pelouse commune » rend une coupure fragile). Les tests contre la vraie planche (`composite-real-sheet`, `composite-curated-real`) acceptent pour ces éléments des tuiles contenues dans un candidat du détecteur (au lieu d'un candidat identique). L'indexeur prendra les deux statues au prochain `--reindex` / redéploiement.
