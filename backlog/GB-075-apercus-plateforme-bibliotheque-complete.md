# GB-075 — Clips d'aperçu du platformer : dépendance à une bibliothèque avec les thèmes Prairie et Espace

- **Type** : Dette · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow workflow 4 (2026-12-07)

## Constat

tools/previews/record.mjs exige la bibliothèque complète déployée (le data/assets du dépôt n'a ni thème désert ni prairie dessinée à la main). Un essai avec la bibliothèque du dépôt échoue au contrôle préalable pour le thème desert. Le message d'erreur l'explique mais le piège est facile.

## Piste de correction

Documenter dans tools/previews ou le README la bibliothèque requise par previews:record, ou faire inclure à la bibliothèque de démarrage les thèmes utilisés par les scénarios.

## Décision (utilisateur, 2026-12-08)

Version complète : inclure dans la bibliothèque de démarrage les thèmes utilisés par les scénarios d'aperçu, et documenter la bibliothèque requise. À faire après GB-069, qui change ces thèmes.

## Réalisé (2026-12-08)

Le profil `starter` contient tous les packs des scénarios d'aperçu ; `previews:record` a tourné sur une bibliothèque starter (44 clips) ; test sur les packs de héros ; message du preflight corrigé. Vérifié par tests et `previews:check` (44 à jour).
