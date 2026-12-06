# GB-001 — Lisibilité des cartes de choix et des aperçus

- **Type** : UX · **Priorité** : haute · **Statut** : fait
- **Zone** : `apps/web` — assistant (`Wizard.tsx`), cartes de choix, page d'accueil

## Constat

Sur toutes les étapes de l'assistant (2D/3D, genre, style, héros, règles) :

- **Les aperçus sont minuscules** : une vignette d'environ 45 × 45 px dans le coin d'une carte de 290 px de large. On ne voit pas à quoi ressemble le choix, alors que c'est le principe même des « exemples concrets » (SPEC §3).
- **Les descriptions sont peu visibles** : petit corps de texte, gris clair sur fond crème, faible contraste. Un enfant de 12 ans ne les lira pas.
- **Aperçus de style cassés ou absents** : « Pixel art » montre une vignette presque blanche (image mal choisie ou mal cadrée). « Dessin à la main » montre un emoji ✏️ et non un exemple de rendu.
- Les cartes n'occupent que le haut du panneau : environ 60 % de la hauteur reste vide alors que la place manque pour les aperçus.
- Pendant l'assistant, le panneau de droite n'affiche que des pastilles d'icônes (🟦 💡 🎨), sans aperçu de ce qui se construit.
- Le texte indicatif des champs (« Mon super jeu », « Par exemple : un chat… ») est très pâle.
- Accueil : les cartes de jeux n'ont pas de vignette du jeu, seulement l'emoji.

## Attendu (proposition)

- Des cartes « illustration d'abord » : une grande image ou une animation en haut de la carte (environ 16:9, la largeur de la carte), le titre en gras et la description en corps ≥ 15 px avec un contraste conforme WCAG AA.
- De vrais aperçus pour chaque choix :
  - pour la **dimension** et le **genre** : une courte boucle animée (GIF/WebM) ou une capture du gabarit qui tourne ;
  - pour le **style** : la même scène rendue dans chaque style, pour comparer.
- Le panneau de droite affiche pendant l'assistant un aperçu de l'option survolée ou choisie, par exemple le gabarit en mode démo.
- Accueil : une vignette de chaque jeu, capturée automatiquement à chaque étape validée.

## Décisions (2026-12-06)

- Aperçus sous forme d'**animations courtes** (boucle de 3 à 5 s, WebM avec GIF en secours), enregistrées une fois depuis les vrais gabarits et affichées en grand en haut de chaque carte. Pour le style, la même scène est rendue dans chaque style.
- Prévoir un script d'enregistrement reproductible (navigateur sans affichage avec WebGL, ou capture manuelle documentée), relancé quand un gabarit change.
- L'aperçu dans le panneau de droite pendant l'assistant est conservé comme amélioration secondaire.

## Critères d'acceptation

- [x] Toutes les cartes de l'assistant affichent un aperçu d'au moins 160 px de haut, sans image blanche ni emoji en guise d'aperçu.
- [x] Les descriptions passent le contraste WCAG AA (≥ 4,5:1).
- [x] Vérification visuelle sur un écran de 1366 × 768 et sur une tablette en mode portrait.

## Réalisation

Fait :

- Cartes « illustration d'abord » (`ChoiceCard`) : aperçu 16:9 pleine largeur (160 px de haut au minimum, fond sombre pendant le chargement, jamais de boîte blanche), titre en gras, description à 16 px en encre foncée (`--ink-strong`, environ 10:1 sur tous les fonds de carte ; test `contrast.test.ts`). Texte indicatif des champs assombri. Bug de CSS corrigé au passage : la classe `.choices` de l'assistant était écrasée par celle du chat avancé (devenue `.wizard-choices`).
- Aperçus = boucles de 4 s (5 s pour « atteindre l'arrivée ») enregistrées depuis les vrais gabarits : 21 clips WebM (VP9, 640 × 360, 30 à 90 Ko) avec GIF de secours (288 × 162) et affiche JPEG (seule affichée si `prefers-reduced-motion`). Dimension et genre : le gabarit qui tourne ; style : la même scène rendue dans chaque style (plateforme en zoom léger pour 2D, île pour 3D) ; règles : la scène de la dimension avec seulement cette règle active. Cinq illustrations SVG dessinées pour « Autre idée » et les quatre voies du héros.
- Script reproductible `npm run previews:record` (`tools/previews/`) : serveur du studio dans le processus, projet créé par l'API de l'assistant, Chromium sans affichage avec WebGL logiciel, horloge `requestAnimationFrame` simulée (rendu à vitesse réelle quelle que soit la machine), touches jouées image par image, ffmpeg de Playwright pour le WebM et `gifenc` pour le GIF. `npm run previews:check` détecte un clip manquant ou enregistré avec une version plus ancienne d'un gabarit. Les fichiers sont **commités** dans `apps/web/public/previews/` (5,5 Mo au total, ce sont nos propres rendus de gabarits procéduraux, sans asset tiers) : le build n'a pas besoin de navigateur. Documenté dans `CONTRACTS.md` (section H).
- Panneau de droite pendant l'assistant : aperçu agrandi de la carte survolée ou ayant le focus (sinon du dernier choix), légende et pastilles de texte des choix déjà faits (plus de pastilles d'icônes). Sur tablette en portrait, il devient un bandeau compact au-dessus des cartes.
- Accueil : vignette de chaque jeu. Le jeu en cours envoie une capture de son canvas (`screenshot:request` / `screenshot` dans le protocole postMessage ; `gb-bridge.js` garde le tampon des contextes WebGL) 3 s après un chargement et 1,5 s après un nouveau pas validé ; `PUT/GET /api/projects/:id/thumbnail` (JPEG stocké hors du dépôt du jeu, aucun pas créé). Repli sur l'emoji tant qu'il n'y en a pas.
- Vérification visuelle avec Playwright à 1366 × 768 et sur tablette portrait 768 × 1024 (cartes sur deux colonnes, aperçu de droite, accueil).
- Tests ajoutés : serveur (miniature), partagé (`previewFor`), web (cartes, `PreviewMedia`, panneau de droite, vignette, capture dans `GameFrame`, fichiers enregistrés, contraste).

Reste à faire :

- Les règles écrites par l'IA pour « Autre idée » n'ont pas d'enregistrement : leur carte montre l'emoji de la règle sur une tuile colorée.
- Les textes dessinés dans les clips (aide des touches, score) sont en français.
- La miniature d'un jeu 3D ne contient pas l'affichage tête haute (DOM), seulement le canvas.
- Les styles 2D sont montrés sur le gabarit de plateforme quel que soit le genre choisi.
