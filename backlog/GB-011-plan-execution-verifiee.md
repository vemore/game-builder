# GB-011 — Mode avancé : vérifier qu'un plan validé a été exécuté en entier

- **Type** : Fonctionnel · **Priorité** : basse · **Statut** : fait
- **Origine** : constat remonté par un agent pendant le traitement de GB-001 à GB-007 (2026-12-06)

## Constat

Après la validation d'un plan (GB-005), rien ne vérifie que l'IA a réalisé chacun des points. L'enfant ne le voit qu'à travers l'explication de l'IA et la différence de l'étape.

## Piste de correction

Afficher les points du plan à côté de la différence de l'étape créée, ou demander à l'IA de cocher chaque point dans sa réponse.

## Décisions (réponses de l'utilisateur, 2026-12-07)

- L'IA renvoie l'état de chaque point du plan (fait, ou pas fait avec la raison), affiché en liste cochée sous sa réponse. Un point non fait propose un bouton « Continuer » qui relance l'IA sur les points restants.

## Réalisation

- Outil `report_plan_status` (serveur MCP `dialog`, enregistré seulement quand un tour réalise des points de plan) : l'IA donne, une fois après sa dernière modification, l'état de chaque point (fait, ou pas fait avec une courte raison). Un point non mentionné compte comme pas fait ; un tour qui n'a créé aucune étape ne peut rien marquer fait.
- Le rapport est envoyé en SSE (`plan_report`, juste avant `done`) et enregistré sur le message de l'IA (`ConversationMessage.planReport`) : il est réaffiché à la réouverture du projet.
- Web : liste cochée sous la réponse (✅ / ⬜ avec la raison) et bouton « Continuer » (dernier message seulement) qui envoie `ChatRequest.continuePlan` ; le serveur relance l'IA (`chat-turn-plan-continue.md`) sur les points restants, qui produit à son tour un rapport.
- Contrats (`docs/CONTRACTS.md` A.3) et spécification (section 10) à jour ; tests serveur (`conversation.test.ts`) et web (`useChat`, `ChatPanel`).
- Limite : l'état « fait » est déclaré par l'IA (pas de vérification automatique dans le code du jeu), seule la cohérence « aucune étape créée, donc rien de fait » est imposée par le serveur.
