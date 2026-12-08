# GB-083 — Cartoon + Désert refusé en vue du dessus

- **Type** : Contenu · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow 5 (2026-12-08)

## Constat

L'API de l'assistant refuse Cartoon + Désert pour un jeu en vue du dessus (`theme_unavailable`) : ce thème n'a que la vue de côté. GB-071 citait pourtant cette combinaison. Proche de GB-072.

## Piste de correction

Chercher un pack CC0 cartoon de désert en vue du dessus, ou confirmer que l'assistant ne propose pas cette combinaison et clore.

## Décision (vérifié dans le code et sur l'instance déployée, 2026-12-08)

Clos sans changement : `GET /api/themes` ne propose pas Désert en Cartoon pour la vue du dessus, l'enfant ne voit donc jamais cette combinaison.
