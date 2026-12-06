# GB-005 — Mode avancé : vrai dialogue avec Claude

- **Type** : fonctionnel · **Priorité** : moyenne · **Statut** : prêt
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

- [ ] En mode avancé, une question (« comment marche la gravité ? ») obtient une réponse sans créer d'étape dans l'historique.
- [ ] Une demande importante donne d'abord un plan, et le jeu n'est modifié qu'après validation.
- [ ] La conversation est réaffichée après rechargement de la page.
