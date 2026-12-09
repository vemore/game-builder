# GB-102 — 404 dans la console avant la génération (config et miniatures)

- **Type** : Bug · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow 2026-12-08

## Constat

Avant la génération, le studio appelle `GET /api/projects/<id>/config` (404, répété à chaque sondage) ; l'accueil et le studio demandent aussi `/thumbnail` pour des projets sans vignette (404). Sans conséquence, mais cela pollue les contrôles de console des testeurs.

## Piste de correction

Ne pas demander la config tant que le projet n'a pas de jeu, ne demander la vignette que si elle existe, ou répondre 204 / config vide.

## Réalisation

- Le studio n'appelle plus `GET /config` tant que le projet n'a pas de jeu ; la miniature n'est demandée qu'une fois les règles choisies.
- Reste à voir dans le vrai Chrome : Ouvrir un nouveau projet (studio et accueil) et regarder la console.
