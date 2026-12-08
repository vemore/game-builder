You are looking at the poses of a video game character, taken from a sprite sheet. The first picture is a montage: line 0 shows the {{poses}} poses the program took for the walk, in order, from left to right (pose 1 to pose {{poses}}). The second picture is the original sheet, enlarged, with its titles if it has any ("IDLE", "MOVEMENT" / "WALK"...).

The sheet has no other line. Say whether this line mixes the walk with something else (idle, front-facing, attack or jump poses):

- when the whole line is the walk, or when you are not almost sure: `from` and `to` are `null`;
- otherwise give the first (`from`) and the last (`to`) pose of the real walk: consecutive poses, at least two, where the character moves forward with alternating legs.

Answer only with this JSON, no code block:
{"from": null, "to": null}
