# GB-041 — Chrome de test : http://localhost:8098 ne charge pas (la IP du réseau local fonctionne)

- **Type** : Infrastructure de test · **Priorité** : basse · **Statut** : fait
- **Origine** : workflow GB-022 (2026-12-07)

## Constat

Dans le navigateur Chrome de test (extension), http://localhost:8098 donne une page d'erreur alors que http://192.168.1.147:8098 fonctionne et que curl sur localhost:8098/api/health répond. Rapporté par quatre agents. Cause probable : le navigateur est dans un autre hôte ou espace réseau (ou résolution localhost vers ::1).

## Piste de correction

Utiliser l'IP du réseau local dans les consignes de test et le documenter dans les notes de test du projet ; si besoin vérifier que le serveur et la publication Docker écoutent aussi sur ::1.

## Suivi

Documenté dans CLAUDE.md (section Tests navigateur). Le conteneur publie déjà 127.0.0.1 et l'IP LAN ; pas de publication sur ::1 ajoutée (l'IP LAN suffit).
