# GB-123 — Texte dupliqué dans la bulle après un retry automatique d'un tour

- **Type** : Bug · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow 2026-12-09 (GB-116)

## Constat

Quand un essai d'un tour est relancé (`quota_exceeded` : la limite est franchie pendant le tour ; `rate_limited` : limite d'usage atteinte), `attempt()` remet `capture.text` (et le plan, les choix, le rapport) à zéro, mais le texte du premier essai a déjà été publié dans le `TurnFeed` (replay) et envoyé au client connecté. La bulle montre donc « Premier essai… Second essai… » en direct, et un client qui se rattache relit les deux essais, alors que le message enregistré dans la conversation n'a que le dernier. Même défaut pour un plan ou des boutons de réponse du premier essai.

## Piste de correction

Sur `quota_exceeded` ou `rate_limited`, `attempt()` remet `capture.text` à zéro, mais le texte de la première tentative a déjà été streamé au client et stocké dans le feed. La bulle (et la relecture au rattachement) montre donc les deux tentatives, alors que le message enregistré n'a que la dernière.

## Réalisation

Fait le 2026-12-09 (branche `wf/gb-turns`).

- Nouvel événement SSE `restart` (`RestartEventSchema`, `packages/shared`) émis par `attempt()` quand un essai relancé avait déjà produit du texte, un plan, des choix ou un rapport.
- `TurnFeed.publish('restart')` le transmet aux abonnés en direct mais ne le stocke pas, et retire du tampon les événements `text`, `plan` et `choices` déjà stockés : un client qui se rattache ne voit que le dernier essai, comme le message enregistré.
- `useChat` : sur `restart`, la bulle repart de zéro (texte, plan, choix, rapport) et `ctx.answer` aussi.
- Tests : `chat-reattach.test.ts` (TurnFeed `restart`, tour `rate_limited` puis réussi : événements en direct, replay tardif, message enregistré) et `useChat.test.tsx`. CONTRACTS.md à jour (tableau des événements, paragraphe « tours détachés »).
