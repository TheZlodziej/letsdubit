# DUB-108: The microphone test plays on both speakers

Jakub, 23 Dec: "the test microphone output plays only on one side of the speaker. it should use both left and right channel by default".

## Why

Some microphones (an audio interface with the microphone in its first input) come as left and right with the voice on one side only. The microphone test played the recording as it came, and Hear myself passed the microphone on as it came, so both stayed on that side. A real take is mixed into one channel before it is saved, so it always plays on both.

## What happens

- The microphone test's recording is mixed into one channel, as a take is, and plays on both speakers.
- Hear myself is mixed the same way.
- Both sound as loud as the take will be.

## Where

`adapters/browser`: `stopRecording` reads the sound with the same code as `stopTake`, and plays it as a one-channel WAV. The WAV writer moves from the party's takes to `client/ui/src/wav.ts`, for both. If the sound can't be read, the recording plays as it came. Hear myself goes through a one-channel node on its way to the speakers.
