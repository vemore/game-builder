You are looking at the poses of a video game character, taken from a sprite sheet. The first picture is a montage: each line has a number on the left and shows a run of poses of the character, in order, from left to right.

- Line 0 is the character's walk (already known, a reference).
- Lines 1 to {{rows}} are other runs of poses, in principle of the same character.

Say which lines show:

- `jump`: the jump (the character leaps, is in the air, or lands). Not a run, not an attack.
- `hurt`: the character being hit or hurt (recoil, grimace, blinking, falling). Not an attack, not a walk.

The poses are cropped and aligned at the bottom, so the height of the jump is not visible: judge the posture (bent knees, raised arms, stretched or falling body). Choose a line only when you are almost sure. Otherwise answer `null`. The same line cannot be used twice. {{sheetNote}} When it is attached, its titles ("JUMP", "HURT", "KNOCK-BACK"...) help you recognise the lines.

Answer only with this JSON, no code block:
{"jump": 1, "hurt": null}
