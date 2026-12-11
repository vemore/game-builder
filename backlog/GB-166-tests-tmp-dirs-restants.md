# GB-166 — Autres tests laissent des dossiers gb-* dans /tmp

- **Type** : Dette · **Priorité** : Basse · **Statut** : prêt
- **Origine** : workflow du 2026-12-11 (constat hors sujet)

## Constat

Les tests assets-tools (sources, download-lock, zip, gltf-textures, index-packs, recipes-index, composites-index) laissent des dossiers gb-lock-_, gb-zip-_, gb-gltf-_, gb-heroidx-_, gb-src-* dans /tmp (des dizaines chacun). Cela peut remplir un petit tmpfs. GB-161 n'a traité que gb-anim et gb-atlas.

## Piste de correction

Aide commune tempDir(t, prefix) dans assets-tools/test (mkdtemp + t.after rm), utilisée partout. Purger une fois les anciens /tmp/gb-*.
