# GB-085 — Jeu invalide : laisser le compagnon réparer avant d'annuler

- **Type** : Fonctionnel · **Priorité** : Haute · **Statut** : fait
- **Origine** : session du 2026-12-08, projet de test « Test » (3 tours de suite annulés)

## Constat

Quand la validation échoue, le serveur annule tout sans laisser au compagnon une chance de corriger une petite erreur.

## Piste de correction

Renvoyer les erreurs au compagnon dans le même tour (même session, fichiers intacts), 2 essais de réparation au maximum, puis annuler si le jeu reste invalide. Quota, annulation et mode avancé gardent leur comportement.
