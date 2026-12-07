# GB-040 — Clips .webm des genres et des règles : texte à l'écran

- **Type** : Bug · **Priorité** : basse · **Statut** : fait
- **Origine** : workflow GB-022 (2026-12-07)

## Constat

Les .webm du wizard (genre-platformer, rule-*-2d) montrent des indications de touches, « Pièces n/60 » et un toast « +10 », alors que leurs affiches .jpg n'ont pas de texte. Les clips n'ont sans doute pas été enregistrés avec `?preview=1`, ou le masquage ne s'y applique pas.

## Piste de correction

Vérifier que l'enregistreur ouvre tous les clips (genre-* et rule-* compris) avec ?preview=1, ré-enregistrer avec `npm run previews:record`, et étendre `previews:check` pour comparer les images du webm à l'affiche ou chercher du texte.

## Avancement

Le texte (mots, indications de touches, toasts) avait déjà disparu des clips au commit 6cb465c (`?preview=1` sur tous les clips) ; le constat était périmé sur ce point. Restait un défaut : le symbole du chronomètre (emoji ⏱) s'affichait comme une case vide dans Chromium sans police emoji (clips `rule-timer-*`, HUD 3D en émoji). Les compteurs utilisent maintenant des symboles simples (`◔`, `★`, `●`, `♥`) via `previewLabel`, y compris dans le HUD de `explore-3d`. Tous les clips ont été ré-enregistrés avec la bibliothèque déployée et leurs empreintes rafraîchies ; images relues à la main (aucun mot).
