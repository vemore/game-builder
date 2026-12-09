# GB-123 — Texte dupliqué dans la bulle après un retry automatique d'un tour

- **Type** : Bug · **Priorité** : Basse · **Statut** : prêt
- **Origine** : workflow 2026-12-09 (GB-116)

## Constat

x

## Piste de correction

Sur `quota_exceeded` ou `rate_limited`, `attempt()` remet `capture.text` à zéro, mais le texte de la première tentative a déjà été streamé au client et stocké dans le feed. La bulle (et la relecture au rattachement) montre donc les deux tentatives, alors que le message enregistré n'a que la dernière.
