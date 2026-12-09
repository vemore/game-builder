# GB-098 — Aucune interface pour changer le thème d'un jeu déjà généré

- **Type** : Fonctionnel · **Priorité** : Basse · **Statut** : prêt
- **Origine** : workflow 2026-12-08

## Constat

GB-070 réapplique le thème côté serveur (`POST /api/projects/:id/wizard`), mais `StudioPage.tsx` n'affiche le Wizard que sans config et l'onglet Régler n'a que le style visuel : un enfant ne peut pas y accéder. Si une interface est ajoutée, elle devra appeler `reloadGame()` (`Wizard.onProjectChange` ne recharge pas l'iframe).

## Piste de correction

Décision du 2026-12-09 :

- ajouter le choix du thème dans « L'ambiance » du panneau Régler (mêmes cartes et mêmes aperçus que l'étape Thème de l'assistant, filtrés par style et par vue), qui appelle la réapplication de GB-070 puis `reloadGame()` ;
- le compagnon peut aussi changer le thème quand l'enfant le lui demande (outil appelant le même service).
