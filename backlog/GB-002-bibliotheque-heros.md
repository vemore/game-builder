# GB-002 — Bibliothèque de héros : contenu, noms, recherche

- **Type** : UX / contenu · **Priorité** : haute · **Statut** : prêt
- **Zone** : `apps/web` (sélecteur de héros), `apps/server` (recherche d'assets), `assets-tools` (index et tags)

## Constat

Étape 4 « Qui est ton héros ? » → « Dans la bibliothèque » :

- **Les éléments proposés par défaut ne sont pas des personnages** : ce sont des icônes d'interface (des têtes rondes de type HUD, dans le jeu de Kenney). Une fois dans le jeu, elles ne s'animent pas comme un personnage.
- **Les noms sont illisibles** : tous apparaissent comme « Hud héros … », tronqués, donc identiques.
- **Les vignettes sont petites** (environ 55 px) et la zone de défilement est basse (2 rangées visibles).
- **La recherche ne tient pas ses promesses** :
  - « chat », proposé dans le texte indicatif « chevalier, robot, chat… », ne donne aucun résultat ;
  - « robot » renvoie des sprites de jeu de tir vus du dessus (un robot armé d'un pistolet), qui ne conviennent ni à un jeu de plateforme ni à une crêperie.
- **Le résultat n'est pas adapté au genre** : un héros de plateforme, de vue de dessus ou de 3D n'a pas les mêmes besoins (vue de profil avec animations de marche et de saut, vue de dessus, modèle glTF).
- **Aucun retour après le choix** : cliquer sur un héros passe directement à l'étape suivante, et le récapitulatif indique seulement « Dans la bibliothèque », sans l'image ni le nom.
- **Le héros est mal utilisé** : avec « Autre idée », le robot choisi a été placé dans l'emplacement « Raquette » du casse-briques (historique : « J'ai choisi : Raquette (image) : Robot1 stand »). Voir aussi GB-003.

## Attendu (proposition)

- Un index de **personnages jouables** : chaque entrée regroupe un personnage avec ses animations (marche, saut, repos…) plutôt qu'un fichier image par pose. L'index indique pour quels genres et quelles vues le personnage convient (profil, dessus, 3D).
- Un filtrage automatique selon le genre et la dimension du projet.
- Des noms lisibles en français et en anglais (« Robot orange », « Alien vert »), avec des tags traduits. Le texte indicatif ne propose que des mots qui donnent des résultats.
- De grandes vignettes (≥ 96 px), animées au survol.
- Une confirmation visuelle du héros choisi, avec son image dans le récapitulatif et un bouton pour changer.
- Si la bibliothèque ne contient pas ce que l'enfant cherche (« chat »), on lui propose de le dessiner, ou de demander au compagnon de le créer (lien avec GB-003 et GB-005).

## Décisions (2026-12-06)

Quand la bibliothèque n'a pas le héros cherché, on propose trois voies et on **explique la différence** à l'enfant (lien avec GB-006) :

1. **Enrichir les packs d'assets locaux** : ajouter des packs CC0 de personnages animés (animaux, chevaliers, robots de plateforme…), indexés par genre et par vue compatibles.
2. **Rechercher et télécharger** un asset libre (CC0) en ligne depuis des sources fiables : « quelqu'un l'a déjà dessiné, on le récupère et on note d'où il vient ». La licence est vérifiée et la source enregistrée dans les crédits du jeu.
3. **Générer** : le compagnon dessine le héros en code (formes, couleurs, animation simple), cohérent avec le style : « on le fabrique nous-mêmes ».

L'envoi d'une photo de dessin existe déjà : le garder visible comme 4ᵉ voie.

Point technique à instruire : quelles sources permettent une recherche CC0 sans clé d'API (OpenGameArt, Poly Pizza, Kenney…), le filtrage strict des licences, le quota de téléchargement et l'utilisation hors ligne. Le serveur fait le téléchargement, jamais l'IA directement (l'agent reste sans accès réseau).

## Critères d'acceptation

- [ ] Pour chacun des 4 gabarits, le sélecteur ne propose que des héros compatibles, et au moins 12.
- [ ] Aucun nom affiché n'est un nom de fichier brut.
- [ ] Chaque mot proposé dans le texte indicatif renvoie au moins un résultat.
- [ ] Le héros choisi est visible dans le récapitulatif et utilisé comme personnage dans le jeu.
