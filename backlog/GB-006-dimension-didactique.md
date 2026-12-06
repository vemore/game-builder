# GB-006 — Dimension didactique : expliquer les concepts et le vocabulaire

- **Type** : fonctionnel / pédagogie · **Priorité** : haute · **Statut** : fait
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

- [x] Aucun terme du glossaire n'apparaît à l'écran sans être cliquable vers sa définition (FR et EN). Vérifié par `apps/web/src/learning/coverage.test.tsx` sur l'assistant (toutes les étapes), le chat, les curseurs, l'historique et les cartes de projet.
- [x] Chaque projet a une fiche « Comment est fait ton jeu » correcte selon son moteur (Phaser, Three.js, Canvas), testée pour les trois moteurs.
- [ ] Les réponses de l'IA incluent au moins une explication de concept par modification, vérifiée sur 5 tours de test. Consigne écrite et testée (`prompts/{fr,en}/teacher.md`, paragraphe 💡) ; la vérification sur 5 vrais tours reste à faire avec l'API Claude (interdite dans les tests).

## Réalisation

Fait (2026-12-06) :

- **Glossaire** : 26 mots relus FR/EN dans `locales/{fr,en}/glossary.json` (catalogue d'ids dans `packages/shared/src/glossary.ts`). Composant `<GlossaryText>` (dans `apps/web/src/learning`) qui souligne les mots partout : assistant (titres, explications, cartes), curseurs, chat (Markdown de l'IA compris), historique, cartes de projet, fiches. Info-bulle : définition, exemple tiré du jeu (`{{game}}`), « En savoir plus », lien vers « Mes mots ».
- **Suivi léger** : pages « Mes mots » (`/words`) et « Ce que j'ai appris » (`/learned`), neuf badges, stockage `localStorage` par installation, sans note ni comparaison.
- **Fiche « Comment est fait ton jeu »** : onglet « Comprendre » du studio, schéma page web → JavaScript → bibliothèque → écran selon le moteur du projet.
- **L'IA professeur** : `prompts/{fr,en}/teacher.md` inclus dans le prompt système (un paragraphe 💡 par modification, vocabulaire du glossaire injecté, proposition d'approfondir, principes de conception de jeu de temps en temps). Les paragraphes 💡 sont mis en valeur dans le chat et gardés dans « Ce que j'ai appris ».
- **Le code expliqué** : `GET /api/projects/:id/code` (code de la dernière étape de l'IA, annotations de l'IA via `game/code-notes.json` sinon règles simples) et `POST /api/projects/:id/code/edit` (changer un nombre, une couleur ou un vrai/faux ; étape de type `code` ; annulable par « Annuler ce changement » ou depuis « Étapes »).
- **« Le sais-tu ? »** : 31 faits FR/EN par activité (lecture, écriture, réflexion, vérification) et par étape de l'assistant, avec l'API `listFacts` / `pickFact` / `factActivityOf` / `useDidYouKnow` / `<DidYouKnow>` pour GB-004 ; affichés à chaque étape de l'assistant.
- Contrats mis à jour : `docs/CONTRACTS.md` (section F, routes, type d'étape `code`), `docs/SPEC.md` (section 9).

Reste à faire :

- Vérifier sur 5 tours réels avec Claude que chaque réponse contient bien un paragraphe 💡 (et que `code-notes.json` est écrit avec des numéros de ligne justes) ; ajuster `teacher.md` si besoin.
- Brancher les « Le sais-tu ? » sur l'attente du chat (GB-004), l'API est prête.
- Dans les cartes de choix de l'assistant, un mot du glossaire est cliquable à la souris et au doigt mais pas au clavier (un bouton ne peut pas en contenir un autre) ; les mêmes mots sont atteignables au clavier dans les explications de l'étape et dans « Mes mots ».

## Vérification en conditions réelles (2026-12-06)

Après déploiement, test avec le vrai modèle sur le projet « Test crêperie » : 3 questions et 6 règles propres à la crêperie, jeu généré en Canvas en 122 s (aucune trace de casse-briques), héros utilisé comme cuisinier, 10 étapes d'historique toutes titrées, un paragraphe 💡 dans chaque réponse (2 tours sur 2), `code-notes.json` présent. Restent à vérifier : 2 autres idées (GB-003) et 3 autres tours (GB-006).
