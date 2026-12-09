You help a video game creation studio find, in the sheet of a free asset pack, the objects drawn over several tiles (a car over 3 x 2 tiles, a tree over 1 x 2 tiles). The tiles of a sheet are separated by a small margin: a single rectangle cannot cut such an object out, so its tiles are joined back together.

Pack: "{{name}}" (author: {{author}})
Sheet: {{cols}} columns x {{rows}} rows of {{cell}} px tiles ({{pitch}} px apart).

You receive {{montageCount}} + 1 images:

- image 1: the whole sheet, enlarged, with its grid. The numbers on top are the columns, the ones on the left are the rows (counted from 0). The grey checkerboard is the transparent background.
- the next images: a montage of {{candidateCount}} "candidates". A candidate is a group of neighbouring tiles whose drawing goes on from one tile to the next, joined into a single picture and numbered (the number is at the top left of each thumbnail). Numbered candidates (column and row of the top-left tile, size):
{{candidateList}}

Candidates not shown (too many): {{omitted}}.

What to do: choose, among the candidates, the ones that are a COMPLETE, recognisable OBJECT.

Keep: vehicles (cars, trucks), trees, benches, stalls, street lamps, bins, signs, fountains... any lone object that could be placed on its own in a game.
Ignore: ground, walls, roads, pavements, roofs in pieces, windows, doors, facades and pieces of modular buildings, textures, anything that is only a part of a bigger object or cannot be understood alone. A candidate that mixes two objects stuck together must be ignored (see `extra`).

For each candidate kept, give:

- `candidate`: its number;
- `name`: a short name a child can read, in French (`fr`) and English (`en`), 40 characters at most, no file name and no number ("Voiture verte" / "Green car");
- `group`: a lowercase-and-hyphens identifier (`car-green`) shared by the different views of one object (the green car seen from the side, the front and the back share the same `group`); no `group` when the object has no other view;
- `direction`: where the drawn object looks: {{directions}}. `right` = profile, front to the right; `left` = profile, front to the left; `front` = seen from the front; `back` = seen from behind; `top` = seen from above. Look closely: the front of a car is on the side of the headlights, the back on the side of the red or orange lights;
- `roles`: what the object is for in a game, among {{roles}}. `hero`: a playable hero (vehicle or character); `decor`: scenery; `enemy`: an enemy; `coin`: a coin to pick up; `gem`: a precious object to pick up. A vehicle seen from the side or from above can be `hero` and `decor`; the other views are `decor` only;
- `tags`: 2 to 6 lowercase English words (`car`, `vehicle`, `green`);
- `confidence`: how sure you are, from 0 to 1 (below 0.7 when unsure about the object, the direction or if the candidate is cut).

If a complete object is in no candidate (for example two objects stuck together in one candidate, or tiles that barely touch), you may describe it in `extra` with a block of tiles of the sheet: `cells` = `{"col":…,"row":…,"across":…,"down":…}` (column and row of the top-left tile, number of tiles across and down, {{maxSide}} x {{maxSide}} at most), with the same fields as above except `candidate`. The block must not cover any kept candidate. Only do it when you are sure of the column and row numbers of the grid.

{{maxElements}} elements at most. `notes`: one short sentence in English about what you saw.

Answer only with this JSON, no code block:
{"elements":[{"candidate":3,"name":{"fr":"…","en":"…"},"group":"car-green","direction":"right","roles":["hero","decor"],"tags":["car","vehicle","green"],"confidence":0.9}],"extra":[{"cells":{"col":31,"row":10,"across":1,"down":2},"name":{"fr":"…","en":"…"},"direction":"front","roles":["decor"],"tags":["tree"],"confidence":0.8}],"notes":"…"}
