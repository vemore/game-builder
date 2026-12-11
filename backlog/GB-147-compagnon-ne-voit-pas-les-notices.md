# GB-147 — Le compagnon (IA) ne voit pas les notices de la conversation

- **Type** : Dette · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow 2026-12-09 (GB-125)

## Constat

Les notices (correctif automatique, étape restaurée) sont maintenant enregistrées avec `notice: true`, mais l'IA n'est informée d'un changement que par la note de GB-086 (changements rejetés). Le message `server:conversation.undone` n'est pas transmis à la session de l'IA (la session est remise à zéro à la restauration).

## Piste de correction

Vérifier si une notice utile (étape annulée) doit être injectée dans le prochain prompt ; sinon documenter que les notices sont purement visuelles.

## Résolution

Décision : les notices restent purement visuelles. À la restauration d'une étape la session de l'IA est remise à zéro et le tour suivant lit les fichiers du projet tels qu'ils sont : l'état annulé est déjà ce que l'IA voit, et GB-086 couvre les changements rejetés. Documenté dans `docs/CONTRACTS.md` (section Notices).
