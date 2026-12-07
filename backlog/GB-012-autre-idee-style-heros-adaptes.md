# GB-012 — « Autre idée » : style et recherche de héros adaptés à l'idée

- **Type** : UX · **Priorité** : basse · **Statut** : fait
- **Origine** : constat remonté par un agent pendant le traitement de GB-001 à GB-007 (2026-12-06)

## Constat

Avec « Autre idée », l'étape Style propose les styles génériques (le style choisi est bien imposé à la génération), et le sélecteur de héros cherche toujours le tag `player` au lieu des mots de l'idée (par exemple « cuisinier » pour une crêperie).

## Piste de correction

Faire suggérer à l'IA 1 ou 2 styles adaptés à l'idée lors de l'appel des règles, et préremplir la recherche de héros avec des mots-clés tirés de l'idée.

## Décisions (réponses de l'utilisateur, 2026-12-07)

- Fusion partielle avec GB-022 : la partie style/thème adapté à l'idée passe dans GB-022 (l'IA propose le thème adapté à l'idée « Autre idée »).
- GB-012 ne garde que la recherche de héros préremplie avec des mots-clés tirés de l'idée (par exemple « cuisinier » pour une crêperie), au lieu de `player`.

## Avancement

- 2026-12-07 : la partie thème adapté à l'idée est faite dans GB-022 étape E (`POST /api/projects/:id/idea/theme`, carte proposée et présélectionnée dans l'étape « Thème »). Reste ici seulement la recherche de héros préremplie avec des mots tirés de l'idée.
- 2026-12-07 : fait. L'appel `idea/theme` renvoie aussi `heroWords` (1 ou 2 mots simples du personnage, ex. « cuisinier »), gardés dans `idea.theme`. Le Wizard préremplit la recherche de héros avec le premier mot quand elle est vide (Autre idée seulement). Les mots passent par la table FR/EN de la recherche.
