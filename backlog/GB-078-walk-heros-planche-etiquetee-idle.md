# GB-078 — Marche du héros d'une planche étiquetée : la ligne idle peut l'emporter sur la vraie marche

- **Type** : Amélioration · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow workflow 4 (2026-12-07)

## Constat

Sur les planches à sections étiquetées (classic-hero-and-baddies-pack : IDLE, MOVEMENT, JUMP...), la règle géométrique choisit la plus longue suite de poses semblables du héros (la ligne idle de 4 poses, face et profil) et non la ligne MOVEMENT de 3 poses. Seul l'appel optionnel au modèle au téléchargement (champ « walk » de GB-045) peut corriger, et seulement s'il est disponible (quota, aucun tour d'enfant en cours).

## Piste de correction

Lire les titres de section d'une planche (petit OCR des titres en police pixel 5x7, ou demander au modèle avec la planche d'origine au téléchargement même sans autres suites) ou préférer les suites où les jambes alternent. Ajouter la vraie ligne de marche comme seconde attente de la fixture.

## Décision (utilisateur, 2026-12-08)

À faire avec le modèle : au téléchargement, lui montrer la planche d'origine même sans autres suites. Pas d'OCR ; la règle géométrique reste le repli. Ajouter la vraie marche à la fixture.

## Résolution (2026-12-08)

La planche d'origine est montrée au modèle même sans autres suites, et la vraie marche est dans la fixture (`real-sheets.test.ts`). Test sur l'instance déployée : le modèle par défaut du conteneur (Sonnet) répondait `walk: null`, alors qu'Opus répondait 7. Cause : la planche (224 x 320) était envoyée à sa taille d'origine, ses titres en police pixel 5x7 étaient illisibles une fois réduite par la vision. Correctif : `enlargeSheet` agrandit la planche (au plus 4x, côté max 1000 px) avant de l'envoyer, et le prompt demande de lire les titres d'abord. Sonnet répond 7 sur 6 essais sur 6. Le texte de la réponse est maintenant consigné dans le journal (`answer`).

## Réalisé (2026-12-08)

La planche d'origine est montrée au modèle (agrandie pour lire les titres), même sans autres suites ; le prompt demande de lire d'abord les titres. Vérifié par tests de fixture avec faux modèle, puis sur l'instance déployée : Sonnet répond walk 7 et la marche à 3 poses est obtenue (Playwright, 2e passe).
