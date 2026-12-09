# GB-126 — Tour détaché en file d'attente quota, sans client, jamais annulé

- **Type** : Décision · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow 2026-12-09 (GB-116)

## Constat

Décision demandée : un tour détaché qui attend le quota sans abonné repart indéfiniment (SPEC §6 : « les demandes en attente repartent automatiquement »), sans plafond. Le projet n'est pas verrouillé pendant l'attente : après des heures, l'enfant a pu changer le jeu, et la demande exécutée tardivement le surprendrait. Une pause normale du quota (session de 5 h) doit en revanche continuer à se régler toute seule.

**Décision** : un tour en pause quota **sans abonné** est abandonné après **6 h** d'absence continue (plus qu'une session de 5 h, donc une pause ordinaire n'est jamais coupée ; une attente plus longue vient de la réserve hebdomadaire et la demande est alors périmée). L'horloge démarre quand le dernier client part, s'arrête quand un client se rattache ou que le garde-fou libère le tour ; seul l'attente est bornée, jamais un tour en cours d'exécution. Configurable par `GB_ORPHAN_TURN_MAX_WAIT_MIN` (0 = sans limite).

## Piste de correction

Conforme à la SPEC (le tour continue sans client) mais sans plafond : un tour en pause quota sans abonné repart indéfiniment.

## Réalisation

Fait le 2026-12-09 (branche `wf/gb-turns`).

- `ChatService` : minuteur `orphanTimer` par tour (`syncOrphanTimer`), armé tant que `quotaWaiting && watchers === 0`, effacé au retour d'un client, à la libération du quota et à la fin du tour. À l'échéance : `TurnAbort('expired')`, le tour finit par `error errors:turn_expired` (enregistré dans la conversation avec `errorKey`, plan remis à `pending`, journal `abortReason: expired`). Option `orphanQuotaWaitMs` (défaut `ORPHAN_QUOTA_WAIT_MS` = 6 h), env `GB_ORPHAN_TURN_MAX_WAIT_MIN` dans `config.ts`.
- Web : clé `errors:turn_expired` FR/EN, bouton « Réessayer » possible.
- Docs : SPEC (§ tour continue + progression de la génération), CONTRACTS (paragraphe « Orphan quota wait »), CLAUDE.md (variable d'environnement).
- Tests : `chat-reattach.test.ts` (abandon après délai, pas d'abandon d'un tour regardé, horloge relancée au départ du dernier client, limite 0 = jamais).
