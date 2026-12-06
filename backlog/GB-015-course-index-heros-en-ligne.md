# GB-015 — Accès concurrent non protégé à l'index des héros téléchargés

- **Type** : Dette · **Priorité** : basse · **Statut** : à affiner
- **Origine** : constat remonté par un agent pendant le traitement de GB-001 à GB-007 (2026-12-06)

## Constat

`HeroIndex.addOnline` lit puis réécrit `online-heroes.json` sans verrou : deux téléchargements simultanés peuvent perdre une entrée.

## Piste de correction

Sérialiser les écritures (file d'attente en mémoire ou verrou), avec écriture atomique (fichier temporaire puis renommage).
