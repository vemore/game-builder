# GB-151 — Smoke : erreurs 500 aléatoires quand /tmp (tmpfs) est presque plein

- **Type** : Dette · **Priorité** : Basse · **Statut** : prêt
- **Origine** : workflow 2026-12-09 (GB-134)

## Constat

`npm run smoke` et `smoke:3d-themes` créent leurs dossiers de données dans `os.tmpdir()`. Ici /tmp est un tmpfs partagé entre sessions et presque plein ; la copie des gabarits échouait en EDQUOT (-122), vue comme un HTTP 500 « internal » à un endroit différent à chaque essai. Les captures laissent aussi des dossiers gb-smoke-_, gb-shots-_ en cas d'échec.

## Piste de correction

Documenter `TMPDIR=<dossier sur disque>` pour les outils de smoke, nettoyer le dossier temporaire dans un `finally`, et afficher l'erreur réelle quand le serveur répond 500 (le journal Fastify est coupé par LOG_LEVEL=silent).
