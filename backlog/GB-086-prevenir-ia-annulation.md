# GB-086 — Le compagnon ne sait pas que ses modifications ont été annulées

- **Type** : Bug · **Priorité** : Haute · **Statut** : prêt
- **Origine** : session du 2026-12-08, projet de test « Test » (3 tours de suite annulés)

## Constat

Après une annulation (jeu invalide, erreur, arrêt, pause de quota), la session du compagnon reprend comme si ses fichiers existaient. Il croit à un bug de sauvegarde, refait tout et répète la même erreur.

## Piste de correction

Mémoriser par projet l'annulation et sa raison, et l'ajouter au prochain message envoyé au compagnon (FR/EN), y compris quand le tour est relancé automatiquement après une pause de quota.
