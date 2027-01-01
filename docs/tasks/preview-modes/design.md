# DUB-202: What you hear in Record's Preview

> The modes, the volume slider and the two sounds in a clip were replaced by [DUB-207](../recording-sound/design.md).

Jakub, 31 Dec: "Remove the button of hearing other voices", "if i place playhead and then press play i wanna start from that spot not the beginning", "i wanna have different playback options like hear only myself, hear only my character". Agreed on mockups the same evening.

## What you hear

Preview has a second part that opens five modes, each with an icon, a name and one line about it:

| Mode | During your line |
|---|---|
| Dubbed video | The scene with your take in place of the original voice |
| Original video | The video as it is |
| My voice only | Your take |
| Original character only | The original voice of the line |
| Both voices | The original voice and your take |

- "if you dont have a line recorded you preview original", "if you have a line recorded it should automatically switch to dubbed video", "if you press retake it clears your take so it should do original again". A mode you pick stays until the line changes, or its take is recorded or cleared.
- Modes with your take are off without one. Original character only and Both voices are off when the line has no voice of its own.
- "when you are doing the first take it should automatically switch to a mode without your character voice": recording always plays the scene without it, whatever Preview's mode is.
- A line without a separate voice can't lose it: the whole sound is turned down during the line by 15 dB, as Export does at first.
- Playing a take from Takes always lets you hear it: in Original video and Original character only it plays as Dubbed video.

## The rest

- The slider is the volume of everything you hear, at first all of it. It stays under Original, with a speaker that follows it (muted, quiet, loud); pressing the speaker mutes, and pressing it again brings the volume back. On a phone it's under the modes.
- "Show everyone's sound" is gone. Original shows the character you record, or everyone when the line has no voice of its own.
- With the playhead placed on the tracks, the next Preview starts there, and the one after from the beginning. Record always counts down from before the line.
- Leave for later is beside Next line.
- The closed list shows only the mode's icon, or only its name in a window of 1800 px or more.
- Jakub: "you should be able to enter dub start manually too". Move take start can be typed: to 0.01 s, up to 2 s either way.
- A phone's drawer is at most 75% high, with a scrollbar that shows at once. An iPhone hides its own, so the app draws one. Sideways it keeps the whole height: 75% of it would show two rows.

## Players in a party

They have one mixed sound per line. The host now adds two more to each clip: the clip's sound without the character, and the line's own voice. They're in the clip's MP4 file, each in a `uuid` box at its end. Players skip boxes they don't know, so the messages stay as they are, and older apps and players work with new ones: without the boxes, Record is as for a line without a separate voice.

They're made for the clip's few seconds only, not for the whole video, and not kept: the voices may be made again.
