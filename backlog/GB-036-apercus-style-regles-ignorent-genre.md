# GB-036 — Aperçus de style, de thème et de règles : scènes de plateforme quel que soit le genre

- **Type** : Bug · **Priorité** : basse · **Statut** : prêt
- **Origine** : workflow GB-022 (2026-12-07)

## Constat

Avec un projet cartoon vue du dessus, l'aperçu de style (étape 3) et les aperçus de règles (étape 6, rule-*-2d.jpg) montrent des scènes de plateforme ; les cartes de style aussi. De même en 2D puis Arcade, les cartes de thème (Prairie, Espace, Désert...) et les clips de règles (Ennemis, Score, Vies, Chronomètre) montrent des scènes de plateforme (aliens sur une plateforme pour Espace), pas de casse-briques.

## Piste de correction

Choisir cartes et clips de style, de thème et de règles selon le genre comme `previewFor('style', ...)` le fait maintenant, ou générer des variantes top-down et arcade-canvas ; à défaut masquer le contenu propre au genre. Question : budget de clips à enregistrer ?

## Complément (workflow tickets prêts, 2026-12-07)

Dans l'étape Règles (6), les cartes Ramasser des pièces, Atteindre l'arrivée, Ennemis, Score et Vies utilisent une illustration de plateforme vue de côté même pour une Aventure vue du dessus.

## Décisions (réponses de l'utilisateur, 2026-12-07)

- Enregistrer des clips par genre : variantes vue du dessus et arcade pour les styles et les règles, et des scènes de thème qui suivent le genre. L'enregistreur choisit le clip selon le genre.
