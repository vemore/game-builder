# GB-008 — Titres d'étapes de l'IA coupés à 100 caractères

- **Type** : Amélioration · **Priorité** : basse · **Statut** : fait
- **Origine** : constat remonté par un agent pendant le traitement de GB-001 à GB-007 (2026-12-06)

## Constat

`summaryTitle` (serveur) coupe à 100 caractères, avec des points de suspension, les titres d'étapes écrits par l'IA. Cela contribue aux titres tronqués de l'historique (GB-007, point 5).

## Piste de correction

Relever la limite, ou afficher le titre complet dans la vue détaillée de l'étape sélectionnée.

## Décisions (réponses de l'utilisateur, 2026-12-07)

- Garder les titres courts dans la liste de l'historique ; afficher le titre complet (non tronqué) dans la vue détaillée de l'étape sélectionnée. Le serveur doit donc conserver le titre complet en plus du titre court.

## Réalisation

`StepTitle.full` (trailer `GB-Title-Full`) garde la phrase complète de l'IA ; la liste garde le titre court, la vue détaillée de l'étape sélectionnée affiche le titre complet.
