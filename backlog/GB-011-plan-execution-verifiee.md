# GB-011 — Mode avancé : vérifier qu'un plan validé a été exécuté en entier

- **Type** : Fonctionnel · **Priorité** : basse · **Statut** : prêt
- **Origine** : constat remonté par un agent pendant le traitement de GB-001 à GB-007 (2026-12-06)

## Constat

Après la validation d'un plan (GB-005), rien ne vérifie que l'IA a réalisé chacun des points. L'enfant ne le voit qu'à travers l'explication de l'IA et la différence de l'étape.

## Piste de correction

Afficher les points du plan à côté de la différence de l'étape créée, ou demander à l'IA de cocher chaque point dans sa réponse.

## Décisions (réponses de l'utilisateur, 2026-12-07)

- L'IA renvoie l'état de chaque point du plan (fait, ou pas fait avec la raison), affiché en liste cochée sous sa réponse. Un point non fait propose un bouton « Continuer » qui relance l'IA sur les points restants.
