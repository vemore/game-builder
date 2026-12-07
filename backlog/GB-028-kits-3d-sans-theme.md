# GB-028 — Kits 3D sans thème naturel (coaster, mini-arena, minigolf, light-masks)

- **Type** : Donnée · **Priorité** : basse · **Statut** : prêt
- **Origine** : workflow GB-022 (2026-12-07)

## Constat

kenney-coaster-kit, kenney-mini-arena, kenney-minigolf-kit et kenney-light-masks n'ont pas de thème dans la liste fermée THEME_IDS (la vision ne donne pas de thème ou une faible confiance). Ils n'apparaissent jamais dans les thèmes ni la compatibilité.

## Piste de correction

Question ouverte : ajouter des thèmes à THEME_IDS (sports, arcade...) avec clés i18n et mots-clés, leur donner le thème `abstract` par correction, ou les laisser en packs de support pour la recherche de l'IA seulement ?

## Décisions (réponses de l'utilisateur, 2026-12-07)

- Ces kits restent des packs de support : jamais proposés comme thème, mais l'IA peut y prendre des objets via `search_assets`.
