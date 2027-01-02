# DUB-216: joining, party message and phone bugs

Batches 3 and 4 of the bug hunt of 1 January: B49 to B82, without B53 (DUB-212) and B60 (refused names stay remembered, Jakub, 25 Dec). Jakub, 2 Jan: "Phone = smaller browser so you can test it locally. Once you finish I can try in real game but you need to give me scenario". Nothing new on the screens, except the smaller Join button over a small phone's keyboard (B70).

## Joining and party messages

- **B49** Every join has a key that only that page or app knows, and a page keeps its last one for a reload (in the tab's own storage). Whoever brings the key of a place takes it over at once, also while the server still holds the old connection. So does an app that reconnects.
- **B64** With it the server tells the removed page, which reconnects by itself and is told, from one that was opened again, which gets in on the first press.
- **B50** Closing the lobby tells the server over a connection of its own when the old one is busy with a video or gone, and goes on trying for as long as the server keeps the party.
- **B51** A clip counts as sent once the player answered that all of it came.
- **B52** The dubbed video goes before what still waits of a project file.
- **B77** The player says from which piece on the dubbed video is missing, and the host sends only those. One that was cut off goes on where it stopped.
- **B54** A notification's Progress, Result and Watch go when that screen is no longer there.
- **B55** A page that is loaded again while the host is in the lobby stays in the lobby. The video is under the bell, with Watch.
- **B56** A project that is deleted is also taken out of the party.
- **B57** Whether a party's game is exported is kept with the game, as for one played alone.
- **B58** Host party is off while joining.
- **B59** No internet: "Check your connection and try again." A missing video: "the project's copy of the video is missing". Nothing recorded yet: closing doesn't say that takes are lost. "You, Kai and Sam have no character."
- **B61** A party link is read as a pasted one is: what follows the code doesn't matter.
- **B62** A tab remembers its own name.
- **B63** An error about a try to join goes once the code, the name or the address changes.
- **B65** A name left empty is the old one again.
- **B66** The 5 seconds of a pop-up run from when it happened, also while newer ones are over it.

## Phone and browser

- **B67** A touch that turns into a scroll puts the slider back.
- **B68** Back closes an open drawer.
- **B69, B70, B74** Next on the code's keyboard goes to Name. Go closes the keyboard, so the reason can be read. When a message appears, the field that is typed in stays in sight. On the lowest pages the Join button is smaller and has no caption (Jakub, 2 Jan, from a picture).
- **B71** Each line opens from its start.
- **B72** A result video goes on where it was after the screen changed from the phone's to the wide one.
- **B73** Move take start has a keyboard with a minus.
- **B75** A countdown whose video may not play is called off.
- **B76** Press and hold shows the phone's own menu in text fields. Jakub's "no browser menus" of 16 Dec stays for the rest.
- **B78** Without the browser's storage the app works and forgets.
- **B79** A page that opens the app by itself asks for the microphone once that question is closed.
- **B80** Browsers without `light-dark()` get the same colours, by the system's light or dark.
- **B81** In Firefox the microphone picked in its own question is the one shown.
- **B82** Space presses a button reached with Tab.

## The protocol

Version 3: `Join` has the two keys, and the player answers `Result` with `ResultFrom` instead of `HaveResult`. Apps, pages and servers of version 2 say that the versions differ, as always.
