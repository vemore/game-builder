# GB-049 — Étape Style : le premier survol d'une carte ne change pas l'aperçu

- **Type** : Bug · **Priorité** : basse · **Statut** : fait
- **Origine** : test Chrome de GB-019+GB-017 (workflow GB-022, 2026-12-07)

## Constat

Si la souris est déjà sur la carte « Pixel art » en arrivant à l'étape Style, ce premier survol laisse le panneau de droite sur le clip du genre (« Plateforme ») au lieu du clip Pixel art. Même chose avec « Dessin à la main » sur un projet arcade. Les survols suivants marchent.

Par ailleurs, en anglais, le titre de la carte de suivi du plan (GB-011) est « What is done ». À aligner sur le français.

## Piste de correction

Mettre à jour l'aperçu sur `pointerenter` / `pointermove` (et sur le focus) au lieu du seul `mouseenter`, ou initialiser l'aperçu d'après la carte sous le pointeur. Revoir la clé i18n EN du titre de la carte GB-011.

## Suivi

Aperçu mis à jour sur pointerenter/pointermove (une fois par survol) ; titre EN du rapport de plan : « What is done so far ».
