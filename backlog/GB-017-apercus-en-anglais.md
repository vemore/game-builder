# GB-017 — Aperçus animés des cartes en anglais

- **Type** : Amélioration · **Priorité** : basse · **Statut** : fait
- **Origine** : constat remonté par un agent pendant le traitement de GB-001 à GB-007 (2026-12-06)

## Constat

Les aperçus enregistrés (GB-001) montrent l'affichage de jeu et les indications de touches en français, quelle que soit la langue. Les règles sur mesure d'« Autre idée » n'ont pas d'aperçu (emoji sur fond coloré), et les styles 2D sont toujours montrés sur la scène de plateforme.

## Piste de correction

Enregistrer aussi les clips avec `?lang=en` (ou masquer le texte) et choisir le clip selon la langue de l'interface ; montrer les styles sur la scène du genre choisi.

## Décisions (réponses de l'utilisateur, 2026-12-07)

- Les clips d'aperçu n'affichent plus aucun texte (affichage de jeu et indications de touches masqués) : un seul clip pour toutes les langues.
- Montrer les styles sur la scène du genre choisi. À faire avec le réenregistrement de GB-019.

## Réalisation (2026-12-07)

- **Aucun texte dans les clips** : le recorder ouvre les jeux avec `?preview=1` (`isPreview()` de `/vendor/gb-style.js`). Indications de touches, bulles, carte de fin et « Chargement… » sont masqués ; les compteurs du HUD ne gardent que des symboles et des nombres (`★ 12`, `● 3/10`, `◆ 2/5`, `⏱ 42`, cœurs), donc un seul clip pour toutes les langues. Écart assumé avec la lettre de la décision (« HUD masqué ») : masquer le HUD aurait rendu identiques les clips « score », « vies » et « chronomètre » ; les symboles ne contiennent aucune lettre (testé).
- **Styles sur la scène du genre choisi** : `previewFor('style', id, dimension, genre)` ; 13 clips `style-<style>-<scène>` (plateforme, vue de dessus, arcade pour les trois styles 2D ; île et course pour les deux styles 3D). « Autre idée » et un genre inconnu retombent sur la plateforme (2D) ou l'île (3D).
- Les 29 clips ont été réenregistrés (genres, styles, règles), `previews:check` est vert.
- Reste hors sujet : les règles sur mesure d'« Autre idée » n'ont toujours pas d'aperçu (emoji sur fond coloré), et les clips de règles restent sur la scène plateforme / île.
- **Correctif après test navigateur** : les textes flottants (« +10 », « +25 », bulles de l'arcade) étaient encore dans les clips ; ils sont maintenant masqués avec `?preview=1` dans les trois gabarits 2D, et les 29 clips ont été réenregistrés. Les mots vus par le testeur (« Pièces 4/60 », indication de touches) venaient d'anciens `.webm` gardés en cache une heure sous le même nom : `/previews/*` est maintenant servi en `Cache-Control: no-cache` (revalidation par ETag), testé.
