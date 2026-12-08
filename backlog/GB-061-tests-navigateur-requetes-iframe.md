# GB-061 — Les outils de lecture réseau/JS du navigateur ne voient pas les requêtes de l'iframe du jeu

- **Type** : Dette de test · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow workflow 4 (2026-12-07)

## Constat

read_network_requests ne liste pas les requêtes de l'iframe du jeu, et javascript_tool échoue quand l'onglet est endormi (0x0). Pour vérifier l'absence de /assets/manifest.json il faut passer par les logs du conteneur (docker compose logs).

## Piste de correction

Documenter dans le guide de test la vérification via les logs serveur (champ req.url), ou ajouter un petit endpoint/compteur de debug sous GB_TEST_HOOK.

## Décision (utilisateur, 2026-12-08)

Version complète : ajouter un petit endpoint ou compteur de debug des requêtes, actif seulement avec `GB_TEST_HOOK=1` (404 sinon), et le documenter avec la lecture des logs serveur (CONTRACTS.md section J).

## Réalisé (2026-12-08)

`GET/DELETE /api/_test/requests` ajoutés, actifs seulement avec `GB_TEST_HOOK=1` (404 sinon), tampon de 500 requêtes, filtres `?contains=` et `?since=`. Documenté en section J de CONTRACTS.md. Vérifié par tests serveur ; sur l'instance déployée l'URL répond 404 comme prévu.
