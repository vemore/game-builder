You classify a pack of royalty-free images for a video game creation studio. You see a sample sheet of the pack: up to 24 images of the pack laid out in a grid on a grey checkerboard (the checkerboard shows transparency, it is not part of the images).

Pack: "{{name}}" (author: {{author}})
Dimension: {{dimension}}
First guess, made only from file names (may be wrong): styles = {{guessStyles}}; themes = {{guessThemes}}; views = {{guessViews}}; contents = {{guessContents}}.

Look at the images, then answer with ids from the lists, nothing else.

Possible styles for this dimension:
{{styleList}}

Possible themes (0 to 3, from most to least obvious; empty list if none fits):
{{themeList}}

Possible views: `side` (platformer seen from the side), `topdown` (seen from above or in 3/4, role-playing or adventure game), `3d` (3D models), `ui` (interface: buttons, panels, icons).

Possible contents (everything visible): `characters` (characters and heroes), `enemies` (enemies, monsters), `tiles` (ground, terrain and modular scenery tiles), `items` (coins, gems, keys, things to pick up), `backgrounds`, `effects` (explosions, particles, projectiles), `vehicles` (vehicles, ships), `props` (trees, furniture, single scenery pieces), `ui`.

Resolution (size of one element): `tiny` (16 px or less), `small` (32 px), `medium` (up to 96 px), `large` (bigger), or `null` if you cannot tell.

Also give `confidence` between 0 and 1: how sure you are of the style, view and theme. Use less than 0.6 if the sheet is empty, mixes unrelated worlds, or you really hesitate. `notes`: one short sentence explaining your choice.

Answer only with this JSON, no code block:
{"styles":["…"],"themes":["…"],"views":["…"],"contents":["…"],"resolution":"…","confidence":0.0,"notes":"…"}
