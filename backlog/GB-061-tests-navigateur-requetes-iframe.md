# GB-061 — Les outils de lecture réseau/JS du navigateur ne voient pas les requêtes de l'iframe du jeu

- **Type** : Dette de test · **Priorité** : Basse · **Statut** : à affiner
- **Origine** : workflow workflow 4 (2026-12-07)

## Constat

read_network_requests ne liste pas les requêtes de l'iframe du jeu, et javascript_tool échoue quand l'onglet est endormi (0x0). Pour vérifier l'absence de /assets/manifest.json il faut passer par les logs du conteneur (docker compose logs).

## Piste de correction

Documenter dans le guide de test la vérification via les logs serveur (champ req.url), ou ajouter un petit endpoint/compteur de debug sous GB_TEST_HOOK.

## Questions ouvertes

- Documentation seule ou endpoint de debug ?
