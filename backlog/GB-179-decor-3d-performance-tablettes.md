# GB-179 — Décors 3D : coût de rendu sur les appareils modestes

- **Type** : Performance · **Priorité** : Moyenne · **Statut** : à affiner
- **Origine** : workflow GB-177 (constat)

## Constat

Les îles comptent 60 à 130 k triangles (le double en style cartoon avec contours), les enclos ajoutent 50 à 70 k, le circuit environ 40 k plus 120 à 300 détails clonés (un appel de dessin chacun). La fréquence d'image n'a pas été mesurée sur un vrai appareil ; une capture de la forêt a dépassé le délai sous SwiftShader.

## Piste de correction

Mesurer sur une tablette ; instancier les détails clonés, réduire les segments des cylindres, ou une densité de décor qui dépend de l'appareil.
