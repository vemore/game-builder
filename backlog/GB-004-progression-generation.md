# GB-004 — Montrer la progression quand Claude construit le jeu

- **Type** : UX · **Priorité** : haute · **Statut** : fait
- **Zone** : `apps/web` (panneau de discussion, panneau du jeu), `apps/server` (événements SSE, journaux)

## Constat

Pendant la transformation en crêperie (environ 3 minutes) :

- Seule une petite bulle animée dans le chat indique l'activité : « Je regarde game.config.json », puis « Le compagnon réfléchit… », puis « Le compagnon écrit le jeu… ». Elle reste plus de 2 minutes sur le même texte.
- Rien n'indique le temps écoulé, l'avancement ou le nombre d'étapes restantes.
- Le panneau du jeu affiche toujours l'ancien jeu, jouable, sans indication qu'il va changer.
- Le serveur reçoit des événements détaillés (`tool start/end` avec le chemin du fichier, phases `thinking`, `writing`, `validating`, `committing`), mais l'interface en montre très peu.
- Les journaux du serveur ne tracent ni le déroulement ni la durée d'un tour d'IA (seulement « incoming request »).

## Attendu (proposition)

- Une **barre de progression par phases** : Comprendre → Imaginer → Écrire le code → Vérifier → Enregistrer. La phase en cours est animée et le temps écoulé affiché. Comme on ne connaît pas la durée totale à l'avance, on évite un faux pourcentage.
- Un **journal d'activité en langage d'enfant**, dépliable : « Je lis le fichier qui dessine les clients », « J'ajoute la barre de patience »… Il est construit à partir des événements d'outils et des pensées résumées de l'IA.
- Pendant l'attente, des **« Le sais-tu ? »** pédagogiques en lien avec ce que fait l'IA (lien avec GB-006).
- Un bouton « Arrêter » clair (il existe déjà, à rendre plus visible), avec la garantie que rien n'est cassé si on arrête.
- Côté serveur, journaux structurés de chaque tour : durée, outils utilisés, issue, tokens si disponibles.

## Décisions (2026-12-06)

Retenu :

- **Barre par phases et chronomètre** (Comprendre → Imaginer → Écrire → Vérifier → Enregistrer, sans faux pourcentage).
- **Journal d'activité en clair**, dépliable.
- **« Le sais-tu ? »** pendant l'attente, en lien avec ce que fait l'IA (fournis par GB-006).

Non retenu : le voile « en travaux » sur le panneau du jeu. Le jeu reste visible et jouable normalement, et la progression s'affiche dans le panneau de gauche.

Toujours prévu : des journaux serveur structurés pour chaque tour d'IA.

## Critères d'acceptation

- [x] Pendant un tour d'IA, la phase, le temps écoulé et la dernière action en clair sont visibles en permanence.
- [x] Le jeu reste jouable pendant le tour d'IA et se recharge automatiquement à la fin.
- [x] Chaque tour d'IA produit une ligne de journal serveur avec sa durée et son issue.

## Réalisation

Fait (2026-12-06) :

- **Barre par phases** Comprendre → Imaginer → Écrire → Vérifier → Enregistrer, qui ne recule jamais pendant un tour, avec chronomètre `m:ss` et sans pourcentage (`apps/web/src/hooks/chatActivity.ts`, `components/GenerationProgress.tsx`). Elle remplace la petite bulle d'activité et reste affichée au-dessus de la zone de saisie pendant tout le tour.
- **Journal d'activité en clair**, dépliable : les chemins de fichiers sont traduits en noms d'enfant (« Je lis le fichier des clients », « Je modifie les réglages de ton jeu »), les doublons consécutifs sont fusionnés ; la dernière action est toujours visible sous la barre. Textes FR/EN dans `studio:progress.*`.
- **« Le sais-tu ? »** (GB-006) affiché dans la carte, selon l'activité (lecture, écriture, vérification, réflexion), changeant toutes les 20 s.
- **Bouton « Arrêter »** rouge dans la carte, avec la promesse « ton jeu reste exactement comme avant » (le serveur restaure l'arbre de travail à l'annulation) ; le bouton « Envoyer » est désactivé pendant le tour.
- **Jeu jouable** pendant le tour (le panneau du jeu n'est pas modifié) et rechargé automatiquement à `done.reloadGame` (comportement existant, conservé).
- **Journal serveur** : une ligne `ai_turn` par tour (issue, durée, durée dans l'agent, tentatives, outils et leur nombre, étape créée, tokens et coût quand le SDK les fournit). Contrat dans CONTRACTS.md (A.1 et A.1.1) ; tests dans `apps/server/test/chat-quota.test.ts` et `usage.test.ts`.

Reste à faire :

- Les « pensées résumées » de l'IA ne sont pas ajoutées au journal : le runner ne reçoit pas de résumé de réflexion du SDK, le journal ne repose que sur les événements d'outils et de statut.
- Vérification visuelle sur un vrai tour de 3 minutes avec Claude (l'API réelle n'est pas utilisée dans les tests).
