# GB-007 — Petits défauts relevés pendant le parcours

- **Type** : bugs / finitions · **Priorité** : moyenne · **Statut** : fait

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

## Réalisation

Faits : 1 (rendu Markdown sûr dans le chat : gras, italique, listes, code, titres en gras ; le HTML reste du texte, les liens sont affichés sans lien), 2 (titre « J'ai fait mes choix » quand une étape n'a aucun choix, y compris pour les anciennes étapes « - »), 4 (champ `groupLabel` : l'IA peut créer ses groupes de curseurs ; le prompt lui demande de choisir le bon groupe), 5 (titres d'étapes plus grands, dates plus foncées), 7 (lien « Le compagnon » vers `/status` dans l'en-tête), 8 (au démarrage, si aucune mesure n'est connue, une mini-requête de mesure récupère les chiffres d'usage ; l'état précédent reste lu depuis `data/state/quota.json`), 9 (texte indicatif plus foncé), 10 (si le jeu signale une erreur dans les 20 s suivant un tour de l'IA, une seule correction automatique est demandée, par la route de chat donc soumise au garde-fou de quota, et l'enfant en est informé honnêtement ; pas de nouvelle tentative si la correction échoue).

6 (conversation enregistrée par projet et réaffichée à la réouverture, dans les deux modes : traité avec GB-005).

Point 3 : fait avec GB-003 (le héros va dans l’emplacement `hero` du socle neutre et le prompt de génération impose qu’il soit le personnage du joueur).
