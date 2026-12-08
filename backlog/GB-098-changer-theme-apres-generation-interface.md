# GB-098 — Aucune interface pour changer le thème d'un jeu déjà généré

- **Type** : Fonctionnel · **Priorité** : Basse · **Statut** : à affiner
- **Origine** : workflow 2026-12-08

## Constat

GB-070 réapplique le thème côté serveur (`POST /api/projects/:id/wizard`), mais `StudioPage.tsx` n'affiche le Wizard que sans config et l'onglet Régler n'a que le style visuel : un enfant ne peut pas y accéder. Si une interface est ajoutée, elle devra appeler `reloadGame()` (`Wizard.onProjectChange` ne recharge pas l'iframe).

## Piste de correction

Question : où placer le choix (étape Thème dans « L'ambiance » du panneau Régler, ou via le compagnon) ?
