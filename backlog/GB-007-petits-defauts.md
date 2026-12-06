# GB-007 — Petits défauts relevés pendant le parcours

- **Type** : bugs / finitions · **Priorité** : moyenne · **Statut** : prêt

Chaque point est indépendant et peut être corrigé séparément.

1. **Markdown non rendu dans le chat** : les réponses de l'IA s'affichent avec `**Comment on joue :**` et des tirets bruts. Il faut un rendu Markdown sûr (gras, listes, sans HTML) ou interdire le Markdown dans le prompt.
2. **Étape d'historique au libellé vide** : « Étape 7 : J'ai choisi : – » après le choix « Je choisirai plus tard » ou le passage par l'emplacement du héros.
3. **Emplacement d'asset mal associé** avec « Autre idée » : le héros choisi devient « Raquette (image) » (voir aussi GB-003).
4. **Groupe de curseurs mal étiqueté** après une modification par l'IA : « Temps de cuisson » se retrouve dans le groupe « Ton héros ». Il faut que l'IA puisse créer ses propres groupes ou qu'elle choisisse le bon.
5. **Historique peu lisible** : titres d'étapes petits et tronqués, dates gris clair.
6. **Conversation non réaffichée** à la réouverture d'un projet (le chat repart sur le message d'accueil). À traiter avec GB-005.
7. **Pas d'accès à la page « État du compagnon »** (`/status`) depuis l'interface : aucun lien dans l'en-tête.
8. **Quota inconnu au démarrage du conteneur** : le premier message passe sans contrôle tant qu'aucune requête IA n'a fourni les chiffres. Il faudrait faire une petite requête de mesure au démarrage, ou garder le dernier état connu dans `data/state/quota.json`.
9. **Texte indicatif trop pâle** dans les champs (nom du jeu, idée, recherche).
10. **L'IA dit ne pas avoir testé le jeu** (« Je n'ai pas pu lancer le jeu pour l'essayer ») : c'est honnête, mais un contrôle à l'exécution côté navigateur (le studio renvoie les erreurs `{type:'error'}` du jeu) pourrait relancer automatiquement une correction.
