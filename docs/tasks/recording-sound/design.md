# DUB-207: Sliders for what you hear in Record

Jakub, 1 Jan: "I think there should be a little cog that opens the menu of what we hear and we should have sliders for everything instead of the slider for volume: background sound (100% by default), characters voice (30% by default), other voices (50% by default). We also drop the menu in preview." It came after two mockups he found overcomplicated: a menu on Record beside the one on Preview, and one slider under Preview's modes.

## What you hear

A cog on the Original track opens three sliders, each with a speaker that mutes it:

| Slider | At first | What it is |
|---|---|---|
| Background sound | 100% | Music and effects |
| {Character}'s original voice | 50% | The character of the line you're on |
| Other voices | 75% | Everyone else |

- Their defaults were 100%, 30% and 50% until Jakub tried them: "im thinking do 100-50-75%".
- Each has a Use default button (Jakub, 1 Jan: "i think revert buttons are missing").
- They hold everywhere in Record: the countdown, recording and Preview, with or without a take. Your take always plays in full.
- They're remembered on this computer. In a party each player has their own. On a phone they're in More.
- The five modes and Volume of DUB-202 are gone.
- A line whose voices aren't split has one slider, Original sound (100%). Under your take, and while you record, it's still 15 dB down, as Export does.
- An iPhone doesn't let a page set how loud a sound is, only mute it. There the character starts at 0%, as 50% would play in full.

## How

- `original::line_sounds` makes the three for the few seconds around a line: the character's original takes, everyone else's (as Record had them before), and the background, 12 dB down in the voice range under the character's lines as before. The host's Record asks for them line by line and nothing is kept, so there is no sound as long as the video for each character any more.
- A player's clip has the same three, in the `uuid` boxes of DUB-202. The two boxes it had are replaced: an app from before this reads the clip as one without separate voices, and so does this one with a clip from an older host.
