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

The original voice becomes a take like any other: one per line, holding only that character's voice.

1. **Voices and background.** The original sound is split once into Voices (speech) and Background (music, effects).
   It's a new step after Telling voices apart when lines are found: "Splitting voices from music". Projects that were
   found before this split on their first Export, as the first step of its progress. The files sit in the project
   folder and are made again when the video is cut (`project_recut`).
2. **Original takes.** Each line gets an original take: the voices track over the time the character really speaks in
   that line, not the padded line (found lines are 1 s longer each side since DUB-29). Lines keep that speech span
   when they're found; older projects get it from where the voices track is loud inside the line. Where the line overlaps
   another line, that span is split into two speakers and the one matching the line's character (by voice print: the
   print of that character's lines that overlap nothing) is kept. Original takes are made with the split and again
   when a line's times or character change in the editor.
3. **Original voice is a player.** A character assigned to Original voice in the lobby has all its original takes kept,
   as if someone had recorded them. Progress already shows it as Original voice.
4. **Export lays down takes, not ducks.** The dubbed sound is the background at full level plus every line's kept take:
   a player's recording, or the original take for Original voice characters. The dubbed character's original voice is
   never in it, so nothing is turned down and nothing is cut off. Speech that is in no line (a crowd, a voice nobody
   found) stays as it is in the voices track.
5. **Mute single voices.** Export lists every character with the editor's Mute / Unmute icon button. A muted character's
   takes are left out, whoever recorded them. The choice is saved with the project. The Original voices slider goes:
   with the dubbed voices taken out there's nothing left for it to turn down.
6. **Fallbacks.** When two speakers in an overlap can't be told apart (prints too alike, or the character has no line on
   their own), that span of the original take keeps both voices and the other character's take is laid over it at
   full level. Without the new models (not downloaded yet) Export works as today, slider included, except
   that it ducks only where a take is loud (its own sound, trimmed of silence at both ends), not the whole padded take,
   so the cut no longer reaches a second into the other character's voice.
7. **Settings > Models** lists the two new models with their sizes, like the others. They download with the line models.

## Models

- Voices and background: sherpa-onnx's UVR MDX-Net (`UVR_MDXNET_9482`, 28 MB; about 0.6x real time on one thread) or
  Spleeter 2-stems (fp16, 2 x 19 MB, about 0.08x). Spleeter is the default for speed; UVR if Spleeter leaves too much
  music in the voices. Sources: https://k2-fsa.github.io/sherpa/onnx/source-separation/models.html
- Two speakers: MossFormer2_SS_16K (ClearerVoice-Studio, Apache-2.0,
  https://huggingface.co/alibabasglab/MossFormer2_SS_16K). There's no ONNX file of it, so `tools/` gets a script that
  exports it once, and the file is put on a release of this repo. It runs only on the overlap spans, at 16 kHz.

## Libraries

- sherpa-onnx's C library already has source separation, but the Rust crate (2.0.4) doesn't wrap it. The sherpa adapter
  declares those few C functions itself; the library it links already has them.
- MossFormer2 needs ONNX Runtime directly (`ort`), in a new adapter crate. It must load the same onnxruntime that
  sherpa-onnx ships, or the two clash when linked statically. This is checked first, before anything else is built.

## Limits

- Separation leaves artefacts on film sound. The kept voice in an overlap is 16 kHz and may sound thinner than around it.
- Three or more voices at once: only the two loudest are split; the rest stays in whichever speaker it lands in.
- Splitting adds time: about a tenth of the video's length for Spleeter, plus a few seconds per overlap.

Gameplay test: a project where a character on Original voice talks over a dubbed one. Export: the Original voice
character is heard whole over the take, the dubbed character's original isn't heard at all, the music carries on under
every take. Mute the Original voice character on Export: their lines are silent and the music stays. Mute a dubbed
character: their recorded takes are left out.
