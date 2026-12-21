# DUB-61: The number of characters you give groups the lines right

Jakub, 21 Dec 02:47: "The voices recognition still works kind of bad. I gave it https://www.youtube.com/shorts/8FA8GcIaRBc video ... and even number of people in it and it recognized it bad."

## What went wrong

The clip has Haley, Nathan and his friend, and he gave 3. Nathan's "Hey, I'm sorry about that" became Person 3, and the rest of Nathan's lines were put with his friend's as Person 2. The voice prints do tell them apart: Nathan's longer turns are 0.25 to 0.46 alike, Nathan and his friend 0.18 at most. sherpa-onnx's grouping, told the number, goes wrong on short turns, whose prints are shaky.

## Fix

- The diarization always finds as many voices as there seem to be (too many rather than too few), as it did without a number.
- `detect::group_voices` then makes one print per turn and joins the turns into the number given: each time the two groups that lose the least by joining (Ward's method), a longer turn counting more (square root of its length).
- Turns with no words or laughs in them (music, a door) are left out, so they don't take up a person.
- Without a number nothing changes (`one_voice_per_person`, DUB-57).

`Speakers::turns` no longer takes the number; `Speakers::prints` makes one print per turn, reading the sound and the model once.

## Measured

How much of each person's talking lands on them, averaged over the people, on the five projects on Jakub's PC (real models, true number given). Who speaks when was noted from the dialogue; Riverdale from the lines Jakub had corrected.

| Clip | People | Before | After |
|---|---|---|---|
| Not a Date (One Tree Hill) | 3 | 0.80 | 0.99 |
| Saul Shows Mesa Verde | 6 | 0.81 | 1.00 |
| Jesse's Comedy Gold | 2 | 0.45 | 0.57 |
| You Are a Blowfish | 2 | 0.73 | 0.75 |
| Riverdale | 6 | 0.40 | 0.39 |

Tried and left out: joining by average likeness (One Tree Hill right, but nearly all of Jesse's lines went to Walter), and grouping the voices with the music taken out first (no better).

Still wrong at times: words of under a second ("What's this?", "I..."), and people who shout in one place and talk in another.
