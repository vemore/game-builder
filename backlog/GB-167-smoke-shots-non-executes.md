# GB-167 — Outils theme-shots et topdown-shots non exécutés après le changement makeTempDir

- **Type** : Test · **Priorité** : Basse · **Statut** : prêt
- **Origine** : workflow du 2026-12-11 (constat hors sujet)

## Constat

Après GB-151, seuls smoke et smoke:composites ont été lancés. smoke:3d-themes et smoke:topdown-themes ont reçu le même remplacement mécanique, lint vert, mais n'ont pas été exécutés.

## Piste de correction

Lancer une fois npm run smoke:3d-themes et smoke:topdown-themes avec --out.
