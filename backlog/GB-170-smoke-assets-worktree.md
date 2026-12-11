# GB-170 — Captures smoke : bibliothèque déployée à passer par --assets dans un worktree

- **Type** : Outillage · **Priorité** : Basse · **Statut** : prêt
- **Origine** : workflow du 2026-12-11 (constat hors sujet)

## Constat

smoke:composites, smoke:topdown-themes et smoke:3d-themes lisent data/assets du dépôt par défaut. Dans un worktree ce dossier n'existe pas : il faut --assets ~/docker/game-builder/data/assets.

## Piste de correction

Documenter --assets pour les worktrees dans CLAUDE.md, ou résoudre la bibliothèque depuis le dépôt principal quand le worktree n'a pas de data/.
