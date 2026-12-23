# DUB-92: The microphone is off while the app isn't focused

Jakub, 23 Dec: "do not use microphone when not focused (app not focused or site not open/focused) [to hide mic usage icon when website/app running in the background)".

## What happens

- The microphone is let go as soon as the app or the page loses focus or is hidden: another app or window in front, another tab, minimised. The system's microphone icon goes away.
- It comes back on by itself on return: the same microphone, the level, and Hear myself if it was on.
- A screen that opens in the background (the host starts while you're in another window) turns the microphone on only once you're back.
- If it can't come back on (unplugged meanwhile), the screen says so, with Try again, as when it opens.

## A take is never lost

Not said by Jakub, easy to change: a take that has begun goes on when focus is lost, from its countdown on, and so does a Test mic recording. The microphone is let go as soon as it ends.

- Browsers stop drawing hidden pages, and Record ended the take from its drawing loop, so in a hidden page a take would go on until you're back. The video's own clock now moves it on too.
- If the video is stopped from outside the app (a browser may pause it in the background, or a media key), the take ends there and is kept; a countdown is called off.
- Record pressed right on return waits for the microphone, so the take starts with it. Test mic starts recording once it is on.

## Where

All in the browser microphone (`adapters/browser`), which the website and the desktop app both use, so every screen gets it. `MicPort` gains:

- `hold(on)`: a take is on its way, keep the microphone on until it ends. Says so at once if the microphone is on; else answers once it is, or with why it isn't.
- a third argument to `open`: told the state each time the microphone comes back on.

## Limits

A browser that asks for the microphone each time (Firefox without "Remember this decision") may ask again after a longer time away. The question itself takes the focus, so the microphone waits for the page's focus rather than ask again in a loop.
