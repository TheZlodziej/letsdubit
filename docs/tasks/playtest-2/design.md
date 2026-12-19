# DUB-37: Play-test feedback, 18 Dec

Jakub, 18 Dec 03:56, eleven points:

1. One link style for local and online. The local web app link becomes `https://<ip>:<port>/j/local` (was `/?server=local`). `/j/local` means "the party on the server that served this page". Old `?server=` links still work.
2. Copy link ignored the browser link base. The app saved the new base and started hosting at once, so the host read the old one. Hosting now starts after the save finishes.
3. Relay server and browser link base are locked while a lobby is open, not only once someone has joined. Close the lobby to change them.
4. Test mic: Record again is a refresh icon button (its name stays Record again).
5. End recording before every line is kept asks first ("End recording?").
6. Party Record has no Finish early. Back (the title bar arrow) goes to the lobby or Progress. Leaving keeps takes that were recorded but not kept, as Finish early did.
7. Next line becomes Finish (Enter) once no other line still needs a take (the rest are kept, recorded, or left for later). It keeps the takes and goes back. "Finish your takes" is now just "Finish".
8. Stats: a character played by someone with no takes shows "0 takes"; Original voice and Nobody show nothing.
9. Export: ticking what to include doesn't change the panel's height. The Files list keeps room for all of it.
10. Export: one slider, 0 to 40 dB, with Muted at the far right. No Mute checkbox. At 0 it says "0 dB", no minus.
11. Mute original: where a character nobody dubbed speaks under a take, the original is turned down 15 dB at most, never muted, so that character stays audible.
