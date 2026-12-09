# GB-140 — Lancer le vrai passage de vision des éléments composés et le comparer au fichier curé

- **Type** : Contenu · **Priorité** : Basse · **Statut** : fait
- **Origine** : intégration de GB-100, 2026-12-09

## Constat

`PackComposeJob` et la CLI `compose-packs` n'ont été testés qu'avec un faux exécuteur. La description de Roguelike Modern City a été écrite à la main à partir de la sortie du détecteur : l'agent n'a jamais décrit une vraie planche.

## Piste de correction

Lancer `compose-packs --only kenney-roguelike-modern-city-pack` sur la bibliothèque déployée (garde-fou de quota avant), comparer la description produite au fichier curé (éléments, orientations, noms FR/EN, rôles), corriger le prompt ou le détecteur selon les écarts.

## Réalisation

Fait (2026-12-09), vrai passage de l'agent de vision (garde-fou de quota consulté avant, bibliothèque déployée lue seulement : `compose-packs` a tourné sur un dossier de données temporaire contenant un lien vers le pack, rien n'a été écrit dans `~/docker/game-builder/data`) :

- Trois passages `--force` sur Roguelike Modern City (92 candidats, 3 images, environ 35 s et 0,15 USD chacun). Premier passage avec l'ancien prompt : les 30 éléments du fichier curé sont retrouvés avec les bonnes tuiles, les bons groupes et noms, mais la confiance donnée est de 0,5 à 0,65 pour les voitures et les jardinières (sous le seuil 0,7 de l'indexeur : elles seraient restées inutilisées), les deux profils d'une voiture (orange) sont inversés, `hero` est donné à des voitures tournées vers la gauche, et les voitures ne se distinguent pas par leurs ids (`green-car-2`).
- Corrections : prompts FR/EN (échelle de confiance : 0,9 et plus = objet entier, 0,7 à 0,9 = objet entier avec un doute sur nom / direction / rôle, sous 0,7 = coupé, mélangé ou incompréhensible ; mêmes direction et rôles pour les dessins répétés ; jardinières, massifs et statues dans la liste à garder ; `extra` d'au moins 2 tuiles et un seul objet par bloc), `parseComposeAnswer` retire `hero` des images qui regardent à gauche ou en arrière (`compositeHeroFacing`) et ajoute la direction aux ids des variantes (`green-car-left`), et refuse un `extra` d'une seule tuile (le modèle avait décrit des personnages d'une case).
- Passage final : 39 éléments, toutes les confiances sont de 0,7 à 0,93 (donc utilisables seules par l'indexeur), les 12 voitures dans les bons sens, les 9 jardinières, 6 arbres, banc, lampadaires ; des écarts qui restent : les jardinières notées `top` au lieu de `front`, `hero` donné aux vues de face des voitures (permis, un seul héros par groupe est retenu), les deux statues vues comme un seul candidat. Le fichier curé reste prioritaire pour ce pack ; ses éléments en plus (lampadaires, stand, panneaux) viennent de `--promote`.
- Le détail et la méthode sont dans CONTRACTS I.8 (« Prompt and answer »).
