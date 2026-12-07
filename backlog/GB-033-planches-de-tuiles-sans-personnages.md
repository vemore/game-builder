# GB-033 — Scènes et emplacements de thème vides pour les packs en simples planches de tuiles

- **Type** : Amélioration · **Priorité** : basse · **Statut** : fait
- **Origine** : workflow GB-022 (2026-12-07)

## Constat

Beaucoup de packs pixel-art (kenney-tiny-town, tiny-farm, pixel-shmup, platformer-art-pixel-redux...) sont de simples planches de tuiles sans personnages, ennemis ni pièces étiquetés dans le manifest. Leurs cartes de thème n'affichent que le sol (plus un héros emprunté à un pack compatible) et `pickThemeSlots` laisse enemy, coin et gem vides : ces jeux retombent sur le dessin du gabarit.

## Piste de correction

Classer les tuiles individuelles (personnage, ennemi, objet) par vision ou par plages de tuiles connues, ou étendre l'index des héros à plus de packs de tuiles ; s'en servir pour l'acteur de scène, les extras et les emplacements de thème.

## Décisions (réponses de l'utilisateur, 2026-12-07)

- Pas de décision utilisateur nécessaire : piste de correction technique à appliquer (vérifiée par l'orchestrateur, 2026-12-07).

## Avancement

- 2026-12-07, **fait** (revérifié : GB-048 avait déjà rangé ennemis, pièces, gemmes et décor de 13 packs dans `pack-roles.ts` ; il manquait les personnages : les thèmes Ferme, Ville, Château, Pirates empruntaient le renard de desert-shooter comme acteur). Relevé en regardant chaque planche (`Tilemap/tilemap_packed.png` numérotée) :
  - **Héros** (`assets-tools/src/lib/heroes.mjs`, 149 héros au lieu de 121) : Tiny Farm (fermière, fermier au chapeau), Tiny Battle (4 soldats gris / verts / bleus / orange, 2 poses = marche ; le rouge reste un ennemi), Monochrome Pirates (sirène, pirate, capitaine, matelot), RPG Urban Pack (6 personnages : bloc de 4 colonnes x 3 rangées, colonne de face, idle + 2 pas de marche). Ils alimentent l'acteur de scène des cartes de thème, les groupes de l'étape héros et le `hero` des jeux.
  - **Rôles** (`pack-roles.ts`) : RPG Urban Pack (piétons animés en ennemis, caisses de fruits en gemmes, arbres, boîte aux lettres, caisse en décor). Les piétons ne sont prêtés qu'au thème du pack (`ownTheme`) : un thème Désert qui liste le pack comme compatible ne reçoit pas de piéton.
  - Résultat sur `/api/themes` : Ferme, Ville, Château, Pirates montrent un acteur du pack lui-même.
  - Non fait (documenté) : tiny-town n'a aucun personnage (confirmé sur la planche), 1-bit-pack, roguelike-modern-city et platformer-art-pixel-redux sont des planches uniques sans tuiles séparées (les héros ne savent pas encore découper un rectangle), pixel-shmup a des vaisseaux orientés vers le haut (la direction `rotate` suppose un dessin tourné vers la droite), pico-8 a des tuiles de 8 px à fond opaque.
