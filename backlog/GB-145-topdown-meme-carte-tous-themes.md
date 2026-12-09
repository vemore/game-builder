# GB-145 — Vue du dessus 2D : la même carte (arbres, rochers, étang) pour tous les thèmes

- **Type** : Fonctionnel · **Priorité** : Haute · **Statut** : prêt
- **Origine** : deuxième passe Chrome, 2026-12-09

## Constat

En pixel art vue du dessus (`topdown-2d`), Espace, Pirates, Grande ville et Désert donnent exactement la même carte : bordure d'arbres, bosquets d'arbres, rochers gris et un étang en bas. Seuls le sol, la teinte des arbres et quelques objets du thème (cactus, coffres, panneaux) changent. Résultat : un étang et des arbres teintés en gris en pleine ville, une forêt sombre pour l'Espace, un étang dans le désert. C'est le pendant 2D de l'île 3D corrigée par GB-117. L'aperçu de l'assistant montre aussi la même prairie quel que soit le thème choisi. Le curseur reste nommé « Couleur de l'herbe » pour un sol de sable ou de bitume.

## Piste de correction

Comme GB-117 : une forme de carte par thème en vue du dessus (rues et pâtés de maisons pour Ville, dunes et oasis pour Désert, plaine étoilée avec astéroïdes et stations pour Espace, îles et pontons pour Pirates, salles et couloirs pour Donjon), des éléments de décor tirés des packs du thème (arbres seulement pour les thèmes naturels, pas d'étang hors nature), et des libellés de curseurs qui suivent le thème (« Couleur du sol »). Vérifier chaque thème sur capture et dans l'aperçu de l'assistant ; ré-enregistrer les clips concernés.
