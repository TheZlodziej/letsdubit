# DUB-98: Default microphone can be picked again

Jakub, 23 Dec: "there is no option to change back to default microphone (not on macos, idk on windows)".

## Why

"Default microphone" was only the text shown before anything was picked. The list held the microphones themselves, on every platform, so after one pick there was no way back.

## What happens

- Default microphone is the first option wherever a microphone is picked: Settings, setup, Join a party, the lobbies and Record. It is ticked until another one is picked.
- Picking it opens the system's default microphone and forgets the saved pick, so a later change of the system's default is followed the next time the microphone opens.

## Where

`micOptions` makes the list for both pickers (`MicPicker` and Record's). No pick is `null`, as `MicPort.open` already has it: `MicChoice.save(null)` forgets the saved one.
