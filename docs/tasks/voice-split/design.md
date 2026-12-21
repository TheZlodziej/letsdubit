# DUB-56: Mute single voices in the original

Jakub, 20 Dec 14:34: "When you have overlapping lines with the NPC (or the voice that is being used as original) one of
them cuts another - they cannot be muted... It requires extracting only one character's voice but maybe thats good (you
should be able to mute only certain voices)". He picked "Split voices, then split speakers" (20 Dec 14:56).

Jakub, 20 Dec 15:37: "when you keep original voice on a character that overlaps another one that you are dubbing (they
share "speaking time") the original voice gets cut off. thats why i wanted to split the original lines into voices and
background sound and allow muting certain voices lines when exporting and assigining voice to a person (so lines,
character and voice is tied together and you treat use original as if someone actually revorded that)".

Today Export turns the whole original sound down around each take (`export::plan`, `export::under_takes`). Every voice,
the music and the effects are in that one track, so a character on Original voice who speaks under a take goes down
with it (15 dB at most, silent at Muted), and the music drops out under every take.

## What changes

Jakub, 20 Dec 16:15: "i'd rather all the voices are stored separately and It would be better if it was stored in the
project". So the original voice is a take like any other, kept in the project: every line has its character's own
voice from the original as a file, and each line is heard either as a player's recording or as that file.

Jakub, 20 Dec 17:36: "Can we not split them on project creation so you can edit/combine them too? ... when you merge
voices, etc. it also merges their voice waves". So the split is part of making the project, and the takes follow the
lines. (Characters already have an id apart from their name, and lines, takes and Mute point at the id, so that
stays.)

1. **Voices and background.** The original sound is split once into Voices (speech) and Background (music, effects)
   when the project is made, right after its lines are found ("Splitting voices from music" in the project's row),
   and kept in the project folder. They're made again after the video is cut (`project_recut`).
2. **Where each character really speaks.** Found lines are a second longer each side since DUB-29. Finding lines now
   also saves each line's speech span (before that second is added). Lines without one (older projects, lines made by
   hand) count as speech from start to end.
3. **One original take per line, in the project.** After the split, every line's original voice is saved as its own
   file in the project's `original/` folder ("Saving each voice"), over the line's speech span, with a list of which
   file is which line and character.
   **The takes follow the edits.** Each time the lines are saved (merging characters, merging, cutting, moving or
   reassigning lines) the takes are made again in the background, so a merged character has both characters' voices
   and a merged line one take. Overlaps split before aren't split again. Export checks once more and waits for it.
   A project from before this, or one made without the voice split files, gets its split and takes when it's next
   opened (editor, lobby or recording), or at Export. Meanwhile a box over the screen says "Updating the project
   files to the latest version" with the progress, and nothing under it takes clicks or keys (Jakub, 20 Dec 17:49).
   The projects list words its progress the same way each time: "Copying files…", "Detecting voice lines…",
   "Detecting characters…", "Assigning lines to characters…", "Splitting voices from music…", "Saving each voice…".
4. **A take holds one character.** Where two lines are spoken at once (200 ms or more), that stretch is split into
   two speakers and each line's take gets the voice that matches its character's voice print (taken from where that
   character speaks alone). When the two can't be told apart (prints too alike, or neither character ever speaks
   alone), both takes get the stretch at half level, so together they sound as the original did. The split of each
   overlap is kept too, so it's done once.
5. **Export lays down takes, not ducks.** The dubbed sound is the background at full level, the recorded takes, and
   the original take of every line nobody recorded. A dubbed line's original take is left out, so nothing is turned
   down around it and the voice it overlapped is heard whole. Speech that is in no line (a crowd, a voice nobody
   found) stays as it is.
6. **Mute single voices.** Export lists the characters, each with the editor's Mute / Unmute icon button. A muted
   character's takes, recorded or original, are left out of the dubbed video. The choice is saved with the project.
   The Original voices slider goes: there's nothing left for it to turn down.
7. **In the exported folder** the original takes are with the other voice lines: `voices/<Name>, Original voice/`.
8. **One set of models, required to make a project** (Jakub, 20 Dec 17:55: the voice split "should also be
   required ... as well as lines recognition"; 18:12: "we should allow only the largest model ... we just press
   download and it should download all of them from our repo"). Whisper Small, Base and Add a model file are gone:
   lines recognition is Whisper Large v3 Turbo. Settings and the first-start wizard have one Models page that says
   "Required to create your own projects. You don't need them to join a game.", then all five models by name
   under Lines recognition and Voice split, each with its size, what it does and a pill (Ready, Downloading, Not
   downloaded: Jakub, 20 Dec 18:35 and 18:36), and one Download (one progress bar, Stop) or Remove for all of them. Nothing is forced there (18:01: "a
   player might just want to create join a game"); New project with Find lines waits for them and has the same
   Download.
   Every file is fetched from this repo's `models` release and nowhere else (Jakub, 20 Dec 18:38: "I want all the
   models in our repo so it's self contained"). The Publish models workflow (run by hand) copies the four files
   others publish onto the release; licences: Whisper for whisper.cpp MIT, pyannote segmentation 3.0 MIT, CAM++
   (3D-Speaker) Apache-2.0, UVR MDX-Net MIT with credit, MossFormer2 Apache-2.0.
9. **A project opened without it** (removed since) still exports as before DUB-56, slider included, with two
   changes: the original is turned down over the lines' speech spans, not the padded lines, and a muted character
   is silent where they speak (the music with them). Export says where to get the model.

## Models (tried 20 Dec, 4 cores, no GPU)

- Voices and background: sherpa-onnx's UVR MDX-Net, `UVR_MDXNET_9482.onnx` (28 MB). 57 s of speech over music took 16 s;
  speech came out 18 dB cleaner than in the mix (SI-SDR -7.7 to 10.3 dB). Spleeter 2-stems took 2.4 s but was 4 dB
  worse, so UVR it is. https://k2-fsa.github.io/sherpa/onnx/source-separation/models.html
- Two speakers: MossFormer2_SS_16K (ClearerVoice-Studio, Apache-2.0,
  https://huggingface.co/alibabasglab/MossFormer2_SS_16K), exported to ONNX by `tools/export-mossformer2.py` (232 MB,
  fixed 2 s windows; longer spans go window by window, each matched to the one before). Two men talking over each
  other for 6.5 s came apart at 21 dB and 16 dB with almost nothing of the other left (-39 dB), and the voice prints
  picked the right one (0.69 against 0.15; after the music split 0.62 against 0.33). It took 27 s: four times the
  length of the overlap. The file goes on a release of this repo (`models`), since nobody publishes it as ONNX.

## Libraries

- sherpa-onnx's C library has source separation, but the Rust crate (2.0.4) doesn't wrap it. The sherpa adapter declares
  those few C functions itself; the library it links already has them (tried: it works).
- MossFormer2 runs on the ONNX Runtime that sherpa-onnx already links statically (1.28.2), through its C API
  (`OrtGetApiBase`), in the same adapter crate. No second copy of ONNX Runtime, so nothing to clash.

## Limits

- Separation leaves artefacts on film sound. The kept voice in an overlap is 16 kHz and may sound thinner than around it.
- Three or more voices at once: only the two loudest are split; the rest stays in whichever speaker it lands in.
- Splitting adds time to making a project: about a third of the video's length, plus four times the length of each
  overlap (once per overlap). Stop doesn't interrupt it: the lines are found by then and the project is ready after.

Gameplay test: a project where a character on Original voice talks over a dubbed one. Export: the Original voice
character is heard whole over the take, the dubbed character's original isn't heard at all, the music carries on under
every take, and the project folder holds one file per line in `original/`. Mute the Original voice character on
Export: their lines are silent and the music stays. Mute a dubbed character: their recorded takes are left out.

### Fix, 21 Dec 15:35

Riverdale: "If we weren't here…" — "you can hear the other guy's voice too". The line ran 4 s past its words into the
next line, so the two overlapped while they took turns. The speaker split found one voice there, both characters
sounded like it (above SAME_VOICE), and each line got half. Now a lone voice goes whole to the character it sounds
more like (by PICK_MARGIN), and the other line gets nothing there; only a close call still shares it. Takes made
before this are made again (the reclaimed marker says "one voice to one line"); the split isn't redone.
