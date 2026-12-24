# DUB-120: Files on Result can be seen, and browser downloads can be repeated

Jakub, 24 Dec, after trying the export fixes (DUB-119):

- "cannot see files when exporintg (cannot scroll there neither)": in a party the panel was taller than the window, and what didn't fit was cut off. Now Cast gets shorter first (its list scrolls), and Files always has room for about four lines and scrolls. In a window too short for even that, the whole panel scrolls.
- "I dont like this Most takes: .. stat": it's gone, for the host and the players. The takes beside each character stay.
- "If there is space because you are playing singleplayer [...] file structure should be also full height": Files takes all the height that's left, as it already did without Players and Cast.
- "allow redownloading the project if user canceled acceptance of downloading files": in a browser, Download stays on for the project and for the zip. A browser doesn't tell the page that a download was refused or cancelled, so "Downloaded" (DUB-89) could be wrong, and so could "Saved to". Downloading again takes the file the page already has, not the host's.
- "add placeholder for download button (and project button - like a not allowed one) instead of appearing randomly [...] Like waiting for host to export or something": on a joined player's Result both rows are there from the start, turned off. The video's says "Waiting for the host", then counts what came. The project's says "Not allowed by the host" until the host ticks "Players can save the project", and "The party ended" once it can't be sent any more. Each turns on in its place.

The desktop app has no such prompt: it saves by itself and knows whether that worked. There Download still works once, and again if saving failed.

Tests: `tests/ui/playtest-18dec.test.tsx`, `tests/ui/take-stats.test.tsx`, `tests/ui/download-once.test.tsx`, `tests/ui/download-placeholders.test.tsx`.
