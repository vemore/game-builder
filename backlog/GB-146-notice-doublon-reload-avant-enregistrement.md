# GB-146 — Notice enregistrée en double si le rechargement de la conversation arrive avant la fin de l'enregistrement

- **Type** : Bug · **Priorité** : Basse · **Statut** : prêt
- **Origine** : workflow 2026-12-09 (GB-125)

## Constat

`useChat.notice()` affiche la notice en local puis la poste. Si `reloadConversation` (resync d'un tour interrompu) se termine avant la réponse du POST, `mergeLocalNotices` garde la copie locale alors que la liste serveur contient déjà la notice enregistrée : doublon visible jusqu'au prochain rechargement de la page.

## Piste de correction

Dédoublonner dans `mergeLocalNotices` (même texte, même ancre, `notice: true` côté serveur), ou attendre la fin du POST avant d'accepter un resync, ou donner un identifiant client à la notice.
