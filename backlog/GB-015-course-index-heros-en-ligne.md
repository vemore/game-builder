# GB-015 — Accès concurrent non protégé à l'index des héros téléchargés

- **Type** : Dette · **Priorité** : basse · **Statut** : fait
- **Origine** : constat remonté par un agent pendant le traitement de GB-001 à GB-007 (2026-12-06)

## Constat

`HeroIndex.addOnline` lit puis réécrit `online-heroes.json` sans verrou : deux téléchargements simultanés peuvent perdre une entrée.

## Piste de correction

Sérialiser les écritures (file d'attente en mémoire ou verrou), avec écriture atomique (fichier temporaire puis renommage).

## Décisions (réponses de l'utilisateur, 2026-12-07)

- Pas de question ouverte : sérialiser les écritures (file d'attente en mémoire) et écrire de façon atomique (fichier temporaire puis renommage).

## Avancement

`HeroIndex.addOnline` est sérialisé (KeyedMutex) ; `writeJson` utilise un nom temporaire unique par appel (compteur), ce qui corrige aussi des écritures concurrentes dans le même processus ; même sérialisation pour le compteur de quota en ligne (`countDownload`) et le cache de `pack-vision.json`. Test de concurrence ajouté dans `heroes.test.ts` (20 ajouts simultanés).
