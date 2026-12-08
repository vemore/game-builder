# GB-076 — explore-3d : avertissements de dépréciation THREE.Clock et PCFSoftShadowMap

- **Type** : Dette · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow workflow 4 (2026-12-07)

## Constat

À chaque chargement, explore-3d journalise « THREE.Clock: This module has been deprecated. Please use THREE.Timer instead. » et « THREE.WebGLShadowMap: PCFSoftShadowMap has been removed. Using PCFShadowMap instead. » (three 0.187). Le type d'ombre retombe déjà sur PCFShadowMap : les ombres ne sont pas douces comme le code le prévoit. Ces appels casseront à la prochaine version majeure de three et polluent la console des tests navigateur.

## Piste de correction

Dans templates/explore-3d/game/src/game.js, remplacer THREE.Clock par THREE.Timer (ou des deltas performance.now) et utiliser THREE.PCFShadowMap ou VSMShadowMap explicitement. Vérifier les autres gabarits qui utilisent three, puis réenregistrer les aperçus 3D (ou rehash si le rendu est inchangé).

## Réalisé

`THREE.Clock` remplacé par `THREE.Timer` (branché sur le document, delta borné à 0,05 s, alimenté par le timestamp de requestAnimationFrame) et ombres en `PCFShadowMap`, dans `templates/explore-3d/game/src/game.js`. Vérifié : explore-3d et race-3d en cartoon-3d sur la page autonome, console vide ; clip `rule-timer-3d` identique visuellement. Non vérifié : la pause d'onglet masqué.
