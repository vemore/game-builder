# GB-121 — Pièces et gemmes : la zone de ramassage ne suit pas l'image visible

- **Type** : Amélioration · **Priorité** : Basse · **Statut** : prêt
- **Origine** : workflow 2026-12-09 (GB-104)

## Constat

Les gabarits plateforme et vue du dessus dimensionnent le corps arcade d'après le cadre entier fois l'échelle, pas d'après les pixels visibles. Une pièce dessinée au milieu d'une grande tuile a une zone de ramassage plus grande que ce qui est dessiné. GB-104 rend cela un peu plus visible, puisque l'échelle suit maintenant l'objet dessiné.

## Piste de correction

Dans `fitPickup` ou juste après, régler `body.setSize` et `body.setOffset` d'après `contentBounds`, avec une taille minimale pour rester indulgent.
