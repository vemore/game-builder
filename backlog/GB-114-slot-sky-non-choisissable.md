# GB-114 — Le ciel 3D n'est pas choisissable par l'enfant dans le studio

- **Type** : Amélioration · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow 2026-12-08

## Constat

Les PNG de skybox ne sont pas des entrées du manifest, donc `POST slot` avec `assetId` ne peut pas les viser ; seul l'interrupteur `useSkyImage` est exposé.

## Piste de correction

Décision du 2026-12-09 : un choix simple dans les paramètres du gabarit 3D, une énumération `sky` (jour, coucher de soleil, nuit, espace) avec un aperçu par valeur, labelKey et explainKey FR/EN. Chaque valeur désigne une skybox CC0 de la bibliothèque ou, à défaut, un dégradé. Pas d'indexation des skyboxes comme entrées du manifest.

## Réalisation

- Paramètre `sky` d'explore-3d (auto, day, sunset, night, space), chaque valeur associée à un skybox CC0, repli en dégradé de canvas. Changement en direct (`Game.changeSky`), `swatch` optionnel dans `SelectOptionSchema` et pastille dans ParamsPanel. Textes FR/EN, tests, CONTRACTS.md à jour.
- Reste à voir dans le vrai Chrome : Vérifier les pastilles dans le panneau et le changement de ciel en direct (lumière et brouillard) sur un vrai GPU. Voir GB-122 pour les anciens projets.
