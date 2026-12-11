# GB-172 — Vue de dessus : une maison de 3 cases peut empiéter sur les voisines

- **Type** : Placement · **Priorité** : Basse · **Statut** : prêt
- **Origine** : workflow du 2026-12-11 (constat hors sujet)

## Constat

Avec l'échelle de GB-162, une maison de Tiny Town déborde sur les cases voisines et chevauche parfois une autre maison. Le placement des accessoires dans level.js suppose des objets d'une case.

## Piste de correction

Faire passer à level.js l'empreinte en cases des accessoires art:true pour espacer les grands décors.
