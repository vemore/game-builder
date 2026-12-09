# GB-093 — Hash des aperçus : tout `templates/_shared` les périme, et un hash désynchronisé est passé au commit

- **Type** : Dette · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow 2026-12-08

## Constat

Toute modification de `gb-style.js` ou d'un autre module partagé marque les 44 aperçus comme périmés, y compris les 3D et l'arcade qui n'utilisent pas le chemin modifié ; il faut lancer `record.mjs --rehash` à la main. Le commit dc14379 avait aussi enregistré un hash désynchronisé pour platformer-2d.

## Piste de correction

Un hash par gabarit couvrant seulement les fichiers réellement importés ; lancer `npm run previews:check` dans la vérification pré-commit des tickets touchant `templates/` ou `_shared/`.

## Réalisation

- `templateHash` couvre le gabarit et seulement les modules `_shared/gb-*.js` qu'il importe (transitivement, `gb-test.js` exclu). Le hook `pre-commit` lance aussi `previews:check` quand `templates/` est touché.
- Reste à voir dans le vrai Chrome : Relancer `npm run hooks:install` pour installer le hook mis à jour.
