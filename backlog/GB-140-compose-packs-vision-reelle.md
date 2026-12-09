# GB-140 — Lancer le vrai passage de vision des éléments composés et le comparer au fichier curé

- **Type** : Contenu · **Priorité** : Basse · **Statut** : prêt
- **Origine** : intégration de GB-100, 2026-12-09

## Constat

`PackComposeJob` et la CLI `compose-packs` n'ont été testés qu'avec un faux exécuteur. La description de Roguelike Modern City a été écrite à la main à partir de la sortie du détecteur : l'agent n'a jamais décrit une vraie planche.

## Piste de correction

Lancer `compose-packs --only kenney-roguelike-modern-city-pack` sur la bibliothèque déployée (garde-fou de quota avant), comparer la description produite au fichier curé (éléments, orientations, noms FR/EN, rôles), corriger le prompt ou le détecteur selon les écarts.
