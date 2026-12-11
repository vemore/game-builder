# GB-153 — Smoke : race3d instable, le véhicule n'avance pas assez en 10 s

- **Type** : Bug (outillage de test) · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow 2026-12-09 (GB-127)

## Constat

Dans le test de fumée complet, race3d a échoué une fois sur « the held keys moved the hero (0 -> 0.7) » et sur la page studio (0 -> 1). Relancé seul avec GB_SMOKE_GAMES=race3d, il a d'abord échoué (0 -> 0), puis réussi (0 -> 2.3). Le compte à rebours plus le rendu WebGL logiciel consomment presque tout MOVE_TIMEOUT_MS. Le gabarit race-3d n'est pas en cause.

## Piste de correction

Attendre la fin du compte à rebours (status playing) avant de mesurer, ou allonger le délai pour les jeux 3D.

## Résolution

Même correction que GB-148 : mesure après `status === 'playing'` et délai de 25 s pour la 3D. Vérifié sur un smoke complet (race3d : 0 -> 2.3, page directe et iframe). Instabilité non mesurée en série.
