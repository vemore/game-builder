You are looking at the poses of a video game character, taken from a sprite sheet. The first picture is a montage: each line has a number on the left and shows a run of poses of the character, in order, from left to right.

- Line 0 is the character's walk as the program found it (a reference, but it may be an idle line, or another character).
- Lines 1 to {{rows}} are other runs of poses, in principle of the same character.

Say which lines show:

- `walk`: only when line 0 is NOT a real walk of the hero (a run of poses where it moves forward, legs alternating) and another line is: give the number of that line. Otherwise `null`.
- `jump`: the jump (the character leaps, is in the air, or lands). Not a run, not an attack.
- `hurt`: the character being hit or hurt (recoil, grimace, blinking, falling). Not an attack, not a walk.

The poses are cropped and aligned at the bottom, so the height of the jump is not visible: judge the posture (bent knees, raised arms, stretched or falling body). Choose the line whose posture fits best, even without a title on the sheet, as soon as it clearly looks like a jump or a hurt character (parachute, stretched or falling body, lying or bent in pain). A line whose poses look like those of line 0 (same stance, small movements: idle, walking, breathing) is neither a jump nor a hit. Answer `null` when no line fits, for example when all of them show walking, idling or an attack. The same line cannot be used twice. {{sheetNote}} When it is attached, its titles ("JUMP", "HURT", "KNOCK-BACK"...) help you recognise the lines.

Start by reading the titles of the original sheet (enlarged, they are written in small pixel letters): "IDLE" is the standing run, "MOVEMENT" / "WALK" the walk, then "JUMP", "HURT"... Find under which title line 0 sits: when it is an idle run and another line sits under the walking title, give that line as `walk`.

Answer only with this JSON, no code block:
{"walk": null, "jump": 1, "hurt": null}
