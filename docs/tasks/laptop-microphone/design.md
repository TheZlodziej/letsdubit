# DUB-132: A laptop's own microphone with headphones plugged in

Jakub, 25 Dec: "when I joined on laptop and connected jack headphones (without mic) I couldn't use default's laptop microphone (different device)".

He added: Windows, in the browser, and "After i plugged in headphones i couldnt see anything in the green voice indicator (voice level). When I unplugged it, it went back to normal".

## Why

Tried in Chromium with a laptop microphone and a jack that has none. Many computers show the jack as a microphone of its own and make it the default one.

- With Default microphone picked, the sound then comes from the jack: nothing. The level stands still and nothing says why.
- The list was read only when a microphone opened. A microphone plugged in later wasn't in it, and one unplugged stayed, until a reload.

DUB-123 (PR 110) replaces a microphone that goes away. Here none does, so it neither causes nor helps this.

## What happens

- The list follows what is plugged in, at once: Join a party, the lobbies, setup, Settings and Record. On a system that doesn't tell the browser, it's read again when the microphone goes silent, not in Record.
- A microphone that gives nothing for 3 seconds, not even a room's noise, says so under its level: "No sound from this microphone. Pick another one, or check that it isn't muted." With no other one: "No sound from this microphone. Is it muted?" It goes away with the first sound.
- Picking the laptop's microphone uses it, and it stays picked with the headphones in or out, as before.

The app doesn't switch by itself: a headset's own microphone, muted for a moment, would be swapped for the laptop's without a word.

## Where

`MicPort` gains `onDevices`, and `onLevel` a third argument, `silent`. Both in the browser microphone, which the website and the desktop app share. Sound that the browser holds back until the page is used doesn't count as silence.

## Limits

Some laptops have one microphone for the jack and the laptop, and Windows turns the laptop's off while something is plugged in. Then there is no other one in the list, and no app can use it.
