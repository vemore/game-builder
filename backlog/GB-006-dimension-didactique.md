# GB-006 — Dimension didactique : expliquer les concepts et le vocabulaire

- **Type** : fonctionnel / pédagogie · **Priorité** : haute · **Statut** : prêt
- **Zone** : transverse — `apps/web` (glossaire, info-bulles, cartes « Le sais-tu ? »), `apps/server/src/prompts` (consignes pédagogiques de l'IA), gabarits (commentaires, explications des paramètres)

## Constat

Demande initiale : l'application doit être **didactique**, c'est-à-dire expliquer à l'enfant les concepts du jeu vidéo et de la programmation, et les mots qu'il ne peut pas comprendre seul.
Aujourd'hui, cette partie est **quasiment absente** :

- Des mots techniques apparaissent sans explication : « bibliothèque », « asset », « pixel art », « low-poly », « gravité », « game.config.json » (dans « Je regarde game.config.json »)…
- L'enfant n'apprend nulle part que son jeu est une page web (HTML), écrite en JavaScript, dessinée par une bibliothèque de rendu (Phaser en 2D, Three.js en 3D, ou le Canvas brut), ni ce que ces mots veulent dire.
- Les explications des curseurs (« ? ») existent mais restent ponctuelles.
- L'IA explique ce qu'elle a changé, mais pas comment ni pourquoi en termes de programmation (une variable, une boucle de jeu, une collision…).
- La stratégie de jeu (équilibre de la difficulté, rythme, récompense) n'est jamais abordée.

## Attendu (proposition)

1. **Glossaire intégré** : les mots techniques sont soulignés partout (interface, réponses de l'IA, historique). Un clic ouvre une info-bulle avec une définition simple, un exemple tiré de son jeu et « En savoir plus ». Une page « Mes mots » liste les mots découverts.
   - Premiers mots : asset, sprite, bibliothèque (logiciel), moteur de jeu, rendu, HTML, JavaScript, Canvas, Phaser, Three.js, 2D/3D, pixel art, low-poly, gravité, collision, boucle de jeu, variable, paramètre, fichier de configuration, IA, prompt, historique / version, bug.
2. **Fiche « Comment est fait ton jeu »**, propre à chaque projet : la technologie utilisée et pourquoi (« Ton jeu est en 3D, il utilise Three.js, une bibliothèque JavaScript qui dessine des objets 3D dans ton navigateur »), sous forme d'un schéma simple (page web → JavaScript → bibliothèque → écran).
3. **L'IA comme professeur** : le prompt système demande, à chaque changement, d'expliquer un concept de programmation lié à la modification, avec des mots simples, et de proposer d'en dire plus (« Tu veux savoir ce qu'est une collision ? »). Aucun terme technique sans explication la première fois.
4. **« Le sais-tu ? » contextuels** pendant les attentes (GB-004) et à chaque étape de l'assistant.
5. **Voir le code, expliqué** (pour aller plus loin) : afficher le morceau de code modifié par l'IA, avec des annotations en français ligne par ligne, et proposer à l'enfant de changer lui-même une valeur dans le code.
6. **Stratégie et conception de jeu** : à certaines étapes, une courte explication des principes (difficulté progressive, récompense, risque) et pourquoi ils rendent un jeu amusant.

## Décisions (2026-12-06)

Les 4 volets sont retenus :

1. **Glossaire et info-bulles** partout, avec une page « Mes mots ».
2. **Fiche « Comment est fait ton jeu »** par projet.
3. **L'IA explique un concept de programmation par changement** et propose d'approfondir.
4. **Voir et modifier le code expliqué** : annotations en français, et l'enfant peut changer lui-même une valeur. La modification passe par l'historique et peut être annulée.

**Suivi léger des progrès** : pages « Mes mots » et « Ce que j'ai appris », quelques badges (premier jeu 3D, première modification de code, 10 mots appris…), sans note ni comparaison.

Les « Le sais-tu ? » alimentent l'attente de GB-004. Le glossaire est un contenu relu et versionné (`locales/{fr,en}/glossary.json`), pas généré à la volée. L'IA peut proposer d'expliquer un mot, mais la définition affichée vient du glossaire.

## Critères d'acceptation

- [ ] Aucun terme du glossaire n'apparaît à l'écran sans être cliquable vers sa définition (FR et EN).
- [ ] Chaque projet a une fiche « Comment est fait ton jeu » correcte selon son moteur.
- [ ] Les réponses de l'IA incluent au moins une explication de concept par modification, vérifiée sur 5 tours de test.
