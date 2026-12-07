# GB-058 — Titres de l'onglet Étapes en français quand l'interface est en EN

- **Type** : i18n · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow tickets prêts (2026-12-07)

## Constat

Interface en EN, les titres des étapes (« J'ai ajouté le compteur de victoires... ») restent en français ; les libellés (« Step 18 », « Choice ») sont traduits. Le compagnon a répondu en français à un prompt français, donc c'est peut-être la langue attendue du texte de l'IA.

## Piste de correction

Si les titres doivent suivre la langue de l'interface, passer la langue au prompt de résumé ; sinon rien à faire.

## Questions ouvertes

- Les titres écrits par l'IA doivent-ils suivre la langue de l'interface ou celle de la conversation ?

## Décisions (réponses de l'utilisateur, 2026-12-07)

- Les titres d'étapes écrits par l'IA suivent la langue de l'interface : passer la langue au prompt de résumé.

## Avancement

Fait. La langue de l'interface atteignait déjà le prompt système, mais une conversation reprise en français faisait répondre l'IA en français. Les prompts de tour (chat-turn, plan-approve, plan-continue, generate) rappellent maintenant la langue de l'interface, titre compris. Les anciens titres déjà écrits restent tels quels.
