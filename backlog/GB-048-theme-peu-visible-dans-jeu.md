# GB-048 — Le thème choisi se voit à peine dans le jeu généré

- **Type** : Fonctionnel · **Priorité** : moyenne · **Statut** : prêt
- **Origine** : test Chrome de l'étape GB-022-E (workflow GB-022, 2026-12-07)

## Constat

- Plateforme pixel art, thème « Ferme » : le `assets.json` généré ne contient que le héros et `theme=farm`. Aucun ennemi, pièce ou gemme n'est pris dans les packs du thème, donc le jeu ressemble à un jeu sans thème.
- Vue de dessus cartoon, thème « Animaux » : l'ennemi est `flyMan_fly.png` (un humain volant, kenney-jumper-pack) et la gemme est `block_coin.png`, dessinée comme une caisse orange. Aucun des deux ne va avec le thème, et aucun emplacement animé (slime, abeille) n'est choisi.
- `/api/heroes?theme=farm&style=pixel-art` : 10 héros compatibles, 50 sans lien, dont des aliens cartoon et des héros 3D en cube. Il n'y a pas de groupe « Héros de ton thème » et la liste n'est pas classée par style.
- Les cartes de thème « Monde des bonbons », « Cuisine » et « Usine » (pixel art, plateforme) ne montrent qu'une bande de tuiles, sans héros ni ennemi. La carte « Science-fiction » (vue de dessus cartoon) montre une prairie verte.

## Piste de correction

- Remplir les emplacements du gabarit (ennemi, objets, décor) d'abord dans les packs du thème, puis dans les packs compatibles, en préférant les animations, avec une correspondance par rôle (enemy, collectible…).
- Dans l'étape héros, classer les héros par thème, puis par style compatible, puis les autres, chaque groupe ayant son titre. Le choix reste libre (décision 6 de GB-022).
- Pour chaque thème, choisir une scène d'aperçu qui montre vraiment le thème (héros, ennemi et objets du pack). Sinon, compléter avec des packs compatibles.
