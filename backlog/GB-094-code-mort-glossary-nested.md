# GB-094 — Code mort après GB-050 : option `nested` de GlossaryText

- **Type** : Dette · **Priorité** : Basse · **Statut** : fait
- **Origine** : workflow 2026-12-08

## Constat

Plus aucun appelant ne passe `nested` à `GlossaryText` ou `useGlossaryNodes` (`apps/web/src/learning/GlossaryText.tsx`), donc la branche `gloss--nested` est inutilisée. La règle CSS `.hero-picker__note` (`apps/web/src/styles/app.css`) l'est probablement aussi depuis le retrait de la note 3D (à vérifier).

## Piste de correction

Supprimer l'option et les classes CSS inutilisées ; tests web, typecheck, lint et format:check doivent rester verts.

## Réalisation

- Option `nested` de GlossaryText et règle CSS `.hero-picker__note` supprimées, test mis à jour.
- Reste à voir dans le vrai Chrome : rien de particulier.
