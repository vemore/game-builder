# GB-151 — Smoke : erreurs 500 aléatoires quand /tmp (tmpfs) est presque plein

- **Type** : Dette · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow 2026-12-09 (GB-134)

## Constat

`npm run smoke` et `smoke:3d-themes` créent leurs dossiers de données dans `os.tmpdir()`. Ici /tmp est un tmpfs partagé entre sessions et presque plein ; la copie des gabarits échouait en EDQUOT (-122), vue comme un HTTP 500 « internal » à un endroit différent à chaque essai. Les captures laissent aussi des dossiers gb-smoke-_, gb-shots-_ en cas d'échec.

## Piste de correction

Documenter `TMPDIR=<dossier sur disque>` pour les outils de smoke, nettoyer le dossier temporaire dans un `finally`, et afficher l'erreur réelle quand le serveur répond 500 (le journal Fastify est coupé par LOG_LEVEL=silent).

## Résolution

`tools/smoke/server.mjs` : `makeTempDir(prefix)` crée le dossier temporaire dans `os.tmpdir()` (donc `TMPDIR=<dossier sur disque>` le déplace) et le supprime aussi sur SIGINT / SIGTERM ; `smoke`, `smoke:3d-themes`, `smoke:topdown-themes` et `smoke:composites` l'utilisent (leurs `finally` retirent le dossier à la fin normale ou en erreur). `startStudio` ajoute un crochet `onError` qui affiche sur stderr la vraie erreur des réponses 5xx avec leur route (le journal Fastify est coupé par `LOG_LEVEL=silent`). `TMPDIR` et ce comportement sont documentés dans `CLAUDE.md`. Vérifié : après un smoke complet, le `TMPDIR` de test est vide ; le crochet a bien affiché une erreur 400 lors d'un essai avant d'être restreint aux 5xx (pas de 500 réel provoqué).
