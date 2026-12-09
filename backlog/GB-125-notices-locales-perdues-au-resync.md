# GB-125 — Notices locales perdues quand la conversation est relue

- **Type** : UX · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow 2026-12-09 (GB-116)

## Constat

Les notices locales du compagnon (« Je corrige… » du correctif automatique, « restauré » quand l'étape n'est pas enregistrée) n'étaient que dans l'état React (`local: true`). `mergeLocalNotices` les remet après un resync tant que la page reste ouverte, mais un rechargement les perdait, puisque le serveur ne les avait jamais reçues (seul le message « Changement annulé » d'une étape de code était enregistré côté serveur).

## Piste de correction

Les notices locales (auto-fix, « restauré » quand non enregistré) ne sont pas stockées côté serveur. Le resync après un tour interrompu les remet après le message précédent (`mergeLocalNotices`) tant que la page est ouverte, mais elles disparaissent au rechargement de la page.

## Réalisation

Fait le 2026-12-09 (branche `wf/gb-turns`).

- Nouvelle route `POST /api/projects/:id/conversation/notice` (`{ text }`, 1 à 500 caractères) qui enregistre un message assistant avec le nouveau champ `notice: true` (`ConversationMessageSchema`) ; le message « Changement annulé » de la route de restauration porte aussi `notice: true`.
- `useChat.notice(text, { recorded? })` affiche la notice tout de suite puis l'envoie au serveur ; une fois enregistrée elle devient un message ordinaire (`serverId`, plus `local`) donc le resync et le rechargement la montrent. Si l'envoi échoue elle reste locale (comportement précédent). `StudioPage` passe `recorded: true` pour le message d'annulation déjà enregistré par le serveur (plus de doublon).
- Tests : `app.test.ts` (route, relecture, texte vide refusé), `useChat.test.tsx` (enregistrement, échec, `recorded`). CONTRACTS.md à jour.
- Limite connue : si un rechargement de la conversation arrive avant la fin de l'enregistrement, la notice peut apparaître en double jusqu'au prochain rechargement.
