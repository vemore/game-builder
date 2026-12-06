# GB-001 — Lisibilité des cartes de choix et des aperçus

- **Type** : UX · **Priorité** : haute · **Statut** : prêt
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

- [ ] Toutes les cartes de l'assistant affichent un aperçu d'au moins 160 px de haut, sans image blanche ni emoji en guise d'aperçu.
- [ ] Les descriptions passent le contraste WCAG AA (≥ 4,5:1).
- [ ] Vérification visuelle sur un écran de 1366 × 768 et sur une tablette en mode portrait.
