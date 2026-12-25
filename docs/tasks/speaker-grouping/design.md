# DUB-61: The number of characters you give groups the lines right

Jakub, 21 Dec 02:47: "The voices recognition still works kind of bad. I gave it https://www.youtube.com/shorts/8FA8GcIaRBc video ... and even number of people in it and it recognized it bad."

And 03:04: "currently it's recognizing people wrong and although it has correct text it doesnt assign them to correct person when they are having a conversation without pauses".

## What went wrong

- **The number given.** The clip has Haley, Nathan and his friend, and he gave 3. Nathan's "Hey, I'm sorry about that" became Person 3, and the rest of Nathan's lines were put with his friend's as Person 2. The voice prints mostly do tell them apart; sherpa-onnx's own grouping, told the number, goes wrong on short turns, whose prints are shaky.
- **No pauses.** Two people talking without a pause are often heard as one turn, and every sentence in it went to whoever the turn was given to.

## Fix

- The diarization always finds as many voices as there seem to be (too many rather than too few). Voices that clearly sound alike are joined, as without a number (`one_voice_per_person`, DUB-57).
- With a number, `detect::group_voices` joins the rest into that many: each time the two that lose the least by joining (Ward's method), a voice that speaks longer counting more (square root of its time). With fewer voices than the number, it joins the single turns instead. Turns with no words or laughs in them (music, a door) are left out, so they don't take up a person.
- Then each turn of a second or more goes to the person it is most like, everyone's voice being all their turns together, each counting by its length. One of Jesse's turns in a voice of Walter's made Walter sound like Jesse, so Jesse's "Yeah, man" went to Walter (Jakub, 21 Dec).
- `detect::by_sentence` then makes a print of each sentence and gives it to the person it's most like, with or without a number. Sentences under 0.4 s stay with their turn.
- A word that two turns cover goes to the shorter one (someone talking over somebody else).

`Speakers::turns` no longer takes the number; `Speakers::prints` makes one print per turn, reading the sound and the model once.

DUB-133 replaced this grouping: the sentences themselves are joined into people ([polish-voices](../polish-voices/design.md)).

## Measured

Sentences on the right person, on the five projects on Jakub's PC, with the real models. Who says what was noted from the dialogue (Riverdale from the lines Jakub had corrected); unclear sentences are left out.

| Clip | People | Sentences | Number given, before | after | No number, before | after |
|---|---|---|---|---|---|---|
| Not a Date (One Tree Hill) | 3 | 17 | 76% | 100% | 53% | 59% |
| Saul Shows Mesa Verde | 6 | 26 | 81% | 88% | 92% | 85% |
| Jesse's Comedy Gold | 2 | 45 | 78% | 84% | 78% | 82% |
| You Are a Blowfish | 2 | 86 | 87% | 93% | 83% | 86% |
| Riverdale | 6 | 34 | 79% | 91% | 88% | 91% |

Tried and left out:

- Joining turns by average likeness: One Tree Hill right, but nearly all of Jesse's lines went to Walter.
- Joining single turns instead of voices: One Tree Hill all right, but Riverdale down to 65%.
- Going over the sentences a second time, with each person's print remade from their own sentences: One Tree Hill the same 94%, Riverdale 94% to 91%, Blowfish 92% to 91%.
- The voices with the music taken out first: no better.
- Parakeet TDT 0.6b v3 in place of Whisper: much faster and times words better, but it left out whole lines ("Are you really that embarrassed to be seen with me?") and got others wrong ("Hey Anna. Sorry."). Whisper's text with Parakeet's times: 88% of sentences against 87%, for a second large model.
- Other voice print models (tested in the editor voices thread, Ward grouping, average per person): CAM++ 0.75, ERes2Net 0.69, TitaNet 0.71, WeSpeaker ResNet34 0.70, ResNet293 0.71 and 9 times slower. CAM++ stays.
- Reverb v1 in place of pyannote for who speaks when: 0.80 in the same test, but its licence doesn't allow production use.

Still wrong at times: sentences of under a second, and people who shout in one place and talk in another.
