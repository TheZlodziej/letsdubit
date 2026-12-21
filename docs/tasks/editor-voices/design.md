# DUB-57: Hear and see the split voices in the editor

Jakub, 20 Dec 17:50: "Update my branch so i can see the split voices in the editor." DUB-56 (PR 22) splits every
line's original voice into its own take (`original/NNN.wav`, listed in `original/index.txt` as id, from, to,
character), but only Export uses them. He picked "Yes, as a separate task after" PR 22 (20 Dec 17:52): the editor
plays a line's own original voice and shows its wave from the saved take, with a way to hear one character alone.

Today the editor plays the video's own sound, and the timeline shows one wave for the whole sound, above the lanes.
Line blocks are plain coloured bars.

## What changes

1. **Each line shows its own voice.** A line's block on the timeline draws the wave of its original take, in the
   character's colour, where in the video the take was cut from. The row above the lanes keeps the whole sound, so the
   two can be compared. Where two lines were spoken at once, each block shows only its character's half.
2. **Hear one character alone.** Each character's lane label gets an icon button with the headphones icon, beside
   Actions (…): "Hear Anna alone" (title and accessible name), pressed while on. While it's on, the video's own sound
   is off and only that character's original takes play, in time with the picture: no music, nobody else. Pressing it
   again goes back to the whole sound (Esc stays as it is: it unticks, DUB-53). One character at a time: pressing another one moves it there. The
   character's row in the Characters table shows the same headphones icon while it's on.
3. **Play line and Loop** play as they do now; with a character heard alone, they play that line's take alone, so a
   line's own voice can be checked on its own. A line of another character plays silent then (the picture still
   moves), and the status bar says "Hearing Anna alone".
4. **Volume and Mute** in the player work on the takes too.
5. **The waves follow the edits.** Unsaved changes don't make new takes: a block that's been moved or made longer
   still shows the take where it was cut, clipped to the block, and a line added since Save has no wave. After Save,
   DUB-56 makes the takes again in the background; when they're done the editor loads the new waves and sounds by
   itself (no reload, the playhead stays).
6. **Without split voices** (the voice split files aren't downloaded, or an older project that couldn't be updated)
   the blocks have no waves and the headphones buttons are disabled, titled "Download the voice split files in
   Settings to hear a character alone". Everything else works as today.

Not in this task: muting characters in the editor (that is Export's Mute, saved with the project for the dubbed
video; reusing it here would change the export), and hearing the background alone.

## How (for core.md)

- `ProjectsPort.originals?(id) -> OriginalVoice[]`: each take's line id, character id, from, to, a URL to play it and
  its loudness (50 bytes a second, as `waveform`). Desktop: `project_originals`, from `original::takes` and
  `wav::peaks`, the `original/` folder allowed in the asset scope.
- `ProjectsPort.onOriginals?(id, listener)`: called when the background update after a Save or a cut has finished
  (desktop: a `voices` event from `export::queue_voices`).
- A `VoicePlayer` port the UI owns (`play(takes, fromMs)`, `stop()`, `volume(v)`), with a Web Audio adapter that
  decodes the character's takes once and starts each at its time from the video's clock. The editor keeps it in step
  on play, pause, seek and the cut parts it skips.
- Timeline: `Lane` blocks take an optional wave; `Wave` draws a slice. The headphones button sits in `.tl-label`.

The new buttons aren't on the design canvas: they use the lane label's existing `tb` icon button and the
`headphones` icon from the brand icon set (added to `Icon`).

Gameplay test: open a project made with the voice split files, where two characters talk over each other. Each block
shows a wave, and the two overlapping blocks show different waves. Press the headphones on one of them and play: only
their voice is heard, nothing else, and Play line on one of their lines plays it alone. Press it on the other one: only
theirs. Press it again: the whole sound is back. Move a line and Save: after a moment its block shows its voice at the new place.
On a project without the split files the headphones are disabled and say why.

## Feedback (Jakub, 20 Dec 21:13, on Saul Shows Mesa Verde)

- "cannot hear multiple characters at the same time": the headphones are Solo now ("Solo Anna"), and several
  characters can be soloed at once; only the soloed ones are heard ("Hearing only Anna and Ben").
- "merging characters doesnt work at all - their voices do not merge": a take is heard as the character its line has
  now, so merged or moved lines are heard with their new character straight away, before Save.
- "The UI is wrong in characters table (not sure why the icon is there anyway)": the headphones mark is gone from the
  Characters table; the lane's button shows it.

## Feedback round 2 (Jakub, 20 Dec 21:44: "I'd like the problems to be addressed in this task. I meant each person should be assigned a voice track")

Measured on Saul Shows Mesa Verde (on Jakub's PC):

- **One voice track per character.** Each character's lane shows their voice track: the wave of all their lines'
  original takes across the video, in their colour, under their (now see-through) line blocks. It goes by the
  character each line has now, so merged characters have one track at once. Solo plays the track.
- **Silent lines.** The voice split had put some speech in the background: the commercial's "Yee-haw! I'm Dan
  McGill" (voices -42 dB, background -27 dB) and both "Yep."s (-58, -61 dB). Over each line where the voices are
  about 10 dB quieter than the background (`original::RECLAIM`), the background is moved back into the voices
  (`original::reclaim`), so that line's take holds what was said, music and all. Voices and background still add up
  to the sound. Takes made before this are made again once.
- **Slivers.** "Yep." was found as 200 ms, so its take was a sliver of the word. A found span is taken as at least
  600 ms (`original::SPAN_MIN_MS`), inside the line.
- **One person found as two.** Saul's two TV ads were two people. When nobody gave the number of characters, voices
  whose prints (from the whole sound, up to 30 s of their longest turns) are at least 0.5 alike are joined
  (`detect::one_voice_per_person`). On the clip Saul's two ads were 0.80 alike; different people 0.34 at most.
  Prints from the voices without music weren't better (every value lower), so the whole sound is used.
- **Not fixed:** "Are you kidding me?", said in the room, is inside Saul's TV line: the voice finder put it in the
  same turn. It's split off in the editor.

## Progress while the voices are made (Jakub, 20 Dec 22:36: "Can we have some progress when the voices are being done like whole screen grayed out and then spinner in the middle with % progress and description of whats happening")

- While the voices are made again after a Save or a cut, the screen is covered (as "Updating project" does): a
  spinner, the percent, "Making the voices" and what it's doing ("Splitting voices from music…", "Saving each
  voice…", the projects list's words). Nothing under it takes clicks or keys. It goes when they're done, or failed.
- "Updating project" (an older project opened) is the same cover, with its line about being done once.
- Desktop: `queue_voices` sends `voices-progress` (id, step, percent) and then `voices` either way; `project_upgrade`
  sends the step with the percent.

## Feedback, the status bar says Save updates the voices (Jakub, 20 Dec 21:48)

When a project has voices and the lines' start, end or character changed since the last save, the status bar says "Not saved. Save to update the voices". When parts are marked to remove, it says "Not saved. Save to delete the marked parts and update the voices". Saving makes the voices again, under the progress cover.

## Feedback, Export (Jakub, 20 Dec 23:09 and 23:11)

- A recorded line takes its character's original voice out over the whole line, not only over the speech Whisper found. Before, what the character said just before or after the found words stayed in the dubbed video, about as loud as the speech itself on the Saul clip.
- No level sliders and no Mute per character (23:11, 21 Dec 00:04: "I asked you to remove this"). Once the voices are split Export has no Mix section at all; a recorded line always takes its character's voice out.
- Record (21 Dec 00:14): with Mute off the video plays as it is, turned down during your line as before. Once the voices are split, Mute plays the music and every other character without the line's character instead (`original::without`, the same whole-line cut as Export), at full level. Without split voices Mute silences the line as before.
- Record (21 Dec 00:17): a line with a take starts with Mute on (the cut-out), one without starts with it off.
- Export (21 Dec 00:19): where a line that keeps its original voice overlaps a recorded line and the two voices weren't told apart, its take is left out over that overlap (listed in original/unsure.txt), so it doesn't carry the recorded line's voice.
- The split model (21 Dec 00:23, Jakub picked "Better split model"): UVR-MDX-NET-Voc_FT (66,762,795 bytes, sherpa-onnx's source-separation-models) in place of UVR_MDXNET_9482. On the Saul clip the music under the speech holds 9 to 13 dB less voice (Saul's TV ad -34 to -43.5 dB, the bank woman -43 to -56 dB), the music with nobody speaking is unchanged, and the split takes 2.6 times as long (30 s for the 1-minute clip). A project records the model it was split by in `split-by.txt`; one split by another is split again and its takes made again.
- Reclaim (21 Dec 00:58): Voc FT splits a voice in a jingle in two (Dan: voices only 2.4 dB above the background), so a line's speech goes back into the voices when they are less than 6 dB above the background, not 10 dB below. Projects made with the old test get their takes made again.
- Record (21 Dec 01:08): no Mute switch. A slider on the Original track, halfway at first, turns the original voice down during your line: left plays it as it is, right mutes it. With split voices only the character's voice is turned down (the video at the voice's level, the sound without the character making up the rest). Same screen in the desktop app and the web client.
- Export (Breaking Bad, 21 Dec): a line that stays, said inside a dubbed one and not told apart from it, isn't left out when the overlap is most of it (it vanished from the dub).
- The faint voice (21 Dec 00:24 to 00:49): tried on Saul and Breaking Bad, a second split of the music under dubbed lines (A) didn't lower Dan or the second Yep; turning the music's voice range down under dubbed lines did. Export and Record's sound without the character turn 120 Hz to 10 kHz of the background down 30 dB under each dubbed line (linear-phase FIR, 50 ms fades); the music elsewhere is untouched.

### Feedback, 21 Dec 01:05

"We dont need the spinner if it has percentage. remove that and make it more consistent with the rest of the ui": the
voices cover and "Making the video without the cut parts" are now plain dialogs like Moving projects: title, what's
happening, then the percent beside a progress bar. No spinner.

### Feedback, 21 Dec 01:15

"the slider doesn't fit, The quality of that is very bad. Can you test it on an actual clip?" Tested on the Saul and
Breaking Bad projects: the two players stay within about 16 ms, and even 40 ms apart made no audible difference, so
playing the music twice wasn't the problem. The sound without the character was:

- Where another character talked over the line and the two weren't told apart, the other was dropped too (Saul's man
  answering at 38.7 s, Walter's "Think about it"). Record now keeps them whole; Export still drops them.
- The music under the line went down 30 dB, so the line was nearly a silent hole. Record ducks it 12 dB.
- The original voice now fades down and back over 50 ms at the line's edges instead of in one frame.
- The slider sits under "Original", as wide as the name column, instead of squeezed beside it.

### Feedback, 21 Dec 02:53

One Tree Hill: "it also totally recognized music as part of the voice". The reclaim step moved the whole background
into the voices on 6 lines, because the music's low notes made it look nearly as loud as the voice. Reclaim now
compares 300 Hz to 3.4 kHz only, and moves when the voices are less than 3.5 dB above (Dan -1.9, "Yep." 2.7, One
Tree Hill's lowest 4.7 dB). Projects split before this are split again, since moved music can't be taken back out.
