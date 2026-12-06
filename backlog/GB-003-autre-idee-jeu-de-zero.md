# GB-003 — « Autre idée » : construire un jeu de zéro au lieu d'un gabarit par défaut

- **Type** : fonctionnel · **Priorité** : haute · **Statut** : fait
- **Zone** : `packages/shared/src/wizard.ts`, `apps/server` (génération, AgentRunner), `apps/web` (assistant)

## Constat

Parcours de test : 2D → « Autre idée » avec le texte « Un jeu de cuisine où je dois servir des crêpes aux clients avant qu'ils partent » → Cartoon → héros robot → « Créer mon jeu ».

- **Le résultat, immédiat, est un casse-briques** : le gabarit `arcade-canvas`, sans aucun lien avec l'idée.
- Cause : `CUSTOM_GENRE_FALLBACK` (`packages/shared/src/wizard.ts`) associe `custom` à `arcade-canvas` en 2D et à `explore-3d` en 3D. `POST /generate` ne fait que copier ce gabarit. L'IA n'est pas appelée : l'idée n'est transmise que dans le prompt système, au premier message de chat (`claude-agent-runner.ts`, `customIdea`).
- **Les étapes suivantes ignorent l'idée** :
  - « Style » propose les styles génériques ;
  - « Règles » propose ennemis, score, vies, chronomètre, sans rapport avec une crêperie ;
  - le héros est casé dans l'emplacement « Raquette » du casse-briques.
- **L'historique est incohérent** : « Étape 7 : J'ai choisi : – » (libellé vide) et « Étape 8 : J'ai fabriqué ton jeu : Arcade ».
- **Une fois relancée à la main dans le chat** (« transforme mon jeu en vraie crêperie comme dans mon idée »), l'IA a produit un bon jeu de crêperie en environ 3 minutes. La capacité existe donc, mais elle n'est pas déclenchée au bon moment.

## Attendu (proposition)

- Avec « Autre idée », **« Créer mon jeu » lance une génération par l'IA**. Celle-ci part d'un socle neutre (structure de projet, pont postMessage, contrôles tactiles, `game.config.json`), et non d'un gabarit de genre. Elle choisit la technologie adaptée (Canvas, Phaser, Three.js) et explique ce choix (lien avec GB-006).
- Les étapes de l'assistant s'adaptent à l'idée :
  - soit l'IA pose 2 ou 3 questions ciblées (« Qu'est-ce qui rend le jeu difficile ? », « Comment on gagne ? ») ;
  - soit l'IA propose des règles sur mesure, cochables comme les règles standard.
- Le héros et le style choisis sont réellement utilisés dans le jeu généré.
- La progression de la génération est affichée (GB-004).
- Les étapes de l'historique ont toujours un libellé non vide.

## Décisions (2026-12-06)

- **Questions, puis jeu de zéro** : après la saisie de l'idée, l'IA pose 2 ou 3 questions ciblées, avec des boutons et une réponse libre possible (« Comment on gagne ? », « Qu'est-ce qui est difficile ? »).
- L'IA propose ensuite des **règles sur mesure**, cochables, à la place des règles génériques.
- Elle génère tout le jeu sur un **socle neutre** (structure, pont postMessage, contrôles tactiles, `game.config.json`, emplacements d'assets) en **choisissant la technologie** (Canvas, Phaser ou Three.js), et explique ce choix (GB-006).
- La progression est affichée pendant la génération (GB-004).
- Le héros et le style choisis sont imposés à l'IA dans le prompt de génération.

## Critères d'acceptation

- [ ] Avec 3 idées libres variées (crêperie, chat volant, jeu de quiz), le jeu généré correspond à l'idée sans aucun message de chat supplémentaire.
- [x] Pas de casse-briques par défaut avec « Autre idée ».
- [x] Aucune étape de l'historique avec un libellé vide.

## Réalisation

- **Questions** : nouvelle étape `idea` de l'assistant (seulement avec « Autre idée ») ; un appel court à l'IA, sans outil (`POST /idea/questions`), écrit 2 ou 3 questions ciblées avec des réponses en boutons, et l'enfant peut écrire sa propre réponse. Questions et réponses sont gardées dans le projet.
- **Règles sur mesure** : à l'étape « Règles », l'IA propose 3 à 6 règles cochables faites pour l'idée (`POST /idea/rules`), à la place des règles génériques.
- **Socle neutre** `templates/_base` (structure, pont postMessage, contrôles tactiles, `game.config.json`, emplacement `hero`, `game-info.json`) : « Créer mon jeu » le copie, puis lance tout de suite une génération par l'IA (`ChatRequest.generate`) qui passe par le chat, donc avec la progression de GB-004, le bouton Arrêter et l'attente du quota. Prompt `generate.md` : idée, réponses, règles cochées, style et héros imposés ; le héros est le personnage du joueur, jamais un autre objet (clôt GB-007 point 3). L'IA choisit Canvas, Phaser ou Three.js et explique son choix (réponse 💡, `game-info.json`, fiche « Comment est fait ton jeu »).
- Plus de repli sur `arcade-canvas` ou `explore-3d` : le serveur refuse un résultat qui est encore le socle ; tant que le jeu n'est pas construit, le chat propose « Construire mon jeu ». Quand le compagnon se repose (quota), l'assistant l'explique gentiment, affiche l'heure de retour et réessaie tout seul.
- Historique : titres « Mon idée : … », « J'ai répondu aux questions sur mon idée », libellés des règles sur mesure, « J'ai préparé le chantier de ton jeu ».
- Tests : parcours serveur complet avec un faux agent (questions, règles, socle, génération, titres, pause de quota), analyse des réponses de l'IA, étape des questions et message de pause dans l'assistant, fiche du jeu sur mesure.

Reste : le premier critère (3 idées variées réellement générées) demande de vrais appels à Claude ; il est à vérifier à la main après le déploiement.

## Vérification en conditions réelles (2026-12-06)

Après déploiement, test avec le vrai modèle sur le projet « Test crêperie » : 3 questions et 6 règles propres à la crêperie, jeu généré en Canvas en 122 s (aucune trace de casse-briques), héros utilisé comme cuisinier, 10 étapes d'historique toutes titrées, un paragraphe 💡 dans chaque réponse (2 tours sur 2), `code-notes.json` présent. Restent à vérifier : 2 autres idées (GB-003) et 3 autres tours (GB-006).
