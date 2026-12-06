# GB-005 — Mode avancé : vrai dialogue avec Claude

- **Type** : fonctionnel · **Priorité** : moyenne · **Statut** : fait
- **Zone** : `apps/server` (ChatService, AgentRunner, prompts), `apps/web` (panneau de discussion)

## Constat

- Chaque message de l'enfant déclenche immédiatement **un tour d'IA qui modifie le jeu puis s'arrête**. Il n'y a pas d'échange : l'IA ne pose pas de question, ne propose pas de plan à valider et ne peut pas demander de précision.
- L'IA termine par une question (« On ajoute des crêpes plus compliquées ? »), mais toute réponse relance une modification complète du jeu.
- On ne peut pas simplement discuter (« Comment marche la gravité ? », « Pourquoi mon héros traverse le mur ? ») sans que l'IA touche au jeu.
- Cela limite la construction de jeux ambitieux, qui demandent plusieurs allers-retours de conception.

## Attendu (proposition)

Un **mode avancé**, activable par un interrupteur dans le panneau de discussion, en complément du mode guidé actuel :

- **Conversation libre** : l'IA peut répondre, expliquer et poser des questions sans modifier le jeu.
- **Plan avant action** : pour une demande importante, l'IA propose un plan en quelques points (« 1. Ajouter des clients 2. Une barre de patience… »). L'enfant le valide, le modifie ou le refuse avant toute modification.
- **Questions de clarification** posées par l'IA, avec des réponses sous forme de boutons ou en texte libre.
- Une distinction visible entre les messages qui ont modifié le jeu (avec un lien vers l'étape dans l'historique) et les simples échanges.
- L'historique de conversation conservé et réaffiché à la réouverture du projet (aujourd'hui la conversation n'est pas réaffichée).

## Décisions (2026-12-06)

- **Activation** : un interrupteur « Mode avancé » libre pour l'enfant, dans le panneau de discussion, mémorisé par projet. Le mode guidé reste le mode par défaut.
- Le mode avancé apporte :
  - la **discussion sans modifier le jeu** ;
  - un **plan à valider avant d'agir** pour toute demande importante ;
  - des **questions de clarification** de l'IA, avec boutons ou texte libre ;
  - les **fichiers et le code visibles**, avec les différences entre étapes de l'historique et un lien vers « Voir et modifier le code expliqué » (GB-006).
- La conversation est enregistrée par projet et réaffichée à la réouverture, dans les deux modes.

## Critères d'acceptation

- [x] En mode avancé, une question (« comment marche la gravité ? ») obtient une réponse sans créer d'étape dans l'historique.
- [x] Une demande importante donne d'abord un plan, et le jeu n'est modifié qu'après validation.
- [x] La conversation est réaffichée après rechargement de la page.

## Réalisation

Fait :

- **Interrupteur « Mode avancé »** dans le panneau de discussion, mémorisé par projet (`data/state/conversations/<id>.json`, `PUT /api/projects/:id/conversation/mode`). Le mode guidé reste le défaut et ne change pas.
- **Conversation enregistrée par projet et réaffichée à la réouverture, dans les deux modes** (`GET /api/projects/:id/conversation`). Elle est stockée hors du dépôt git du projet : revenir à une étape ne l'efface pas (le chat n'est plus vidé lors d'un retour en arrière). Clôt le point 6 de GB-007.
- **Discussion sans modifier le jeu** : le prompt avancé (`prompts/<lng>/advanced.md`) apprend à l'IA à répondre, poser une question, proposer un plan ou agir tout de suite pour une petite demande claire. Une question ne crée aucune étape.
- **Plan à valider** : outil `propose_plan`, carte de plan avec « Valider / Modifier / Refuser ». Garantie côté serveur : tant qu'un plan ou une question est en attente, ou quand l'enfant modifie ou refuse un plan, les écritures sont refusées par le hook et toute modification est annulée en fin de tour. Un plan dont l'exécution échoue redevient « en attente ».
- **Questions de clarification** : outil `offer_choices`, réponses en boutons (dernier message) ou texte libre.
- **Distinction visible** : « Le jeu a changé » avec liens « Étape N » (onglet Étapes) et « Voir les changements », ou « Simple discussion : ton jeu n'a pas changé ».
- **Fichiers et code visibles** : onglet « Fichiers » (mode avancé seulement) avec les différences entre deux étapes quelconques (`GET /api/projects/:id/diff`), les fichiers de code en lecture seule (`/files`, `/files/content`), et le lien « Voir et modifier le code expliqué » (GB-006). L'historique propose aussi « Voir les changements ».
- Contrats et spécification mis à jour (`docs/CONTRACTS.md` A.3, `docs/SPEC.md` section 10). Tests serveur (`conversation.test.ts`) et web (`useChat`, `ChatPanel`, `FilesPanel`, `Companion`, couverture du glossaire).

Reste : le choix « petite demande, on agit tout de suite » ou « demande importante, on propose un plan » repose sur le jugement de l'IA guidée par le prompt (le serveur ne peut pas mesurer l'importance d'une demande) ; à ajuster après des essais réels avec le vrai modèle.
