# GB-095 — `set_hero` ne vérifie pas que le code du jeu lit `slots.hero`

- **Type** : Fonctionnel · **Priorité** : Moyenne · **Statut** : fait
- **Origine** : workflow 2026-12-08

## Constat

`set_hero` ne fait que modifier `assets.json`. Un jeu « Autre idée » dont le code dessine son héros lui-même ne change donc pas à l'écran ; seul le prompt demande à l'IA de vérifier. De plus, `heroSlotValue` remplace tout l'emplacement `hero` et fait perdre un champ `animation` posé par un thème (même comportement que l'étape héros du studio).

## Piste de correction

Renvoyer une note depuis `set_hero` quand `src/` ne mentionne ni `readHero` ni `slots.hero`, ou contrôle dans `validate-game`. Tout nouveau champ de `HeroEntry` doit passer par `heroSlotValue`.

## Réalisation

- `set_hero` ajoute une note WARNING quand ni `index.html` ni `src/` ne lit le slot héros (`gameReadsHeroSlot`). Test ajouté.
- Reste à voir dans le vrai Chrome : rien de particulier.
