# GB-116 — Tour du compagnon perdu quand la connexion du navigateur coupe, message d'erreur générique

- **Type** : Bug / UX · **Priorité** : Haute · **Statut** : fait
- **Origine** : test rapide de l'utilisateur, 2026-12-08 (projet `teff-c081`)

## Constat

Une demande de modification d'un jeu au compagnon se termine par une erreur, sans aucun détail dans l'interface.

Logs du conteneur (2026-12-08 23:12 UTC) :

- `POST /api/projects/teff-c081/chat` depuis 192.168.1.136, jamais suivi de « request completed » ;
- 64 s plus tard : `ai_turn outcome=aborted`, 17 appels d'outils (`Glob` 1, `theme_info` 1, `Read` 14, `search_assets` 1), **aucune écriture** : le compagnon lisait encore le code ;
- aucun `POST /chat/cancel` : ce n'est pas le bouton Arrêter. 8 s après, `/api/quota/stream` se reconnecte depuis le même appareil.

Cause : la connexion SSE du chat s'est fermée côté navigateur (veille de l'appareil, onglet mis en arrière-plan, Wi-Fi, ou rechargement de la page). `routes/api.ts` fait alors `sse.onClientClose(() => controller.abort(...))` : le tour est annulé et son travail jeté. Côté client, `useChat.ts` reçoit une erreur réseau qui n'est pas une `ApiError` et affiche `errors:internal` (« Oups, quelque chose s'est mal passé »). Le log serveur ne dit pas non plus pourquoi le tour a été annulé (`client closed`, `cancelled`, `shutdown`).

## Piste de correction

Décision du 2026-12-09 :

1. **Le tour continue quand le client part** : `sse.onClientClose` n'annule plus le tour (seuls le bouton Arrêter, la suppression du projet et l'arrêt du serveur l'annulent). Le serveur garde les événements du tour en cours ; au retour, le client se rattache au flux (ou relit l'historique de conversation et l'état du tour) et recharge le jeu si une étape a été commitée.
2. **Message clair** : coupure réseau côté client → clé i18n dédiée (« La connexion avec le compagnon a été coupée, il continue ton jeu… ») au lieu de `errors:internal`, avec le bouton « Réessayer » quand le tour a vraiment échoué.
3. **Logs** : la raison de l'annulation (`signal.reason` : cancelled, shutdown, quota) et le détail des erreurs vont dans l'événement `ai_turn` ; pas de détail technique dans l'interface.
