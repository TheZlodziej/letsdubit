# DUB-165: The last small slips the testers found

Jakub, 26 Dec: "give me next batch", then his answers to the list. No added buttons and no extra explanations.

- **40** In a small window the lobby's cast (host and player) drops #, then puts who plays a character under the name, so names keep their room.
- **41** "no dont do any flashing": back in the lobby nothing is said about projects until they are read, not even that they load.
- **52** Record is the main button and keeps its word on a phone. "keep the next line primary (or make it primary after recording so the colors guide you)": once the line has a take, or is left for later, Next line (or Finish) is. Never both.
- **90** "on timeline it should merge with character's next line, in table with the next row". The table asks first when the next row is another character's. Ticked lines merge as before.
- **170** Solo without voices says to regenerate them. The editor doesn't open without the models, so the old text was never right.
- **81** New project's To rounds a length as the picture does. Typing the end as shown keeps the whole video.
- **85** A new project is saved as ready only once its lines and voices are made. Closed before that, it's "Unfinished: try again". Voices stopped with Stop still leave it ready, with its voices out of date (DUB-153).
- **106** Settings search also knows other words for a setting (nickname, headset, night, color, disk).
- A pasted `wss://` address with an IP address and a port is shown and copied plain: the app joins the same server by it (DUB-164). One with a name stays whole.

Left as they are: **105** ("maybe the check is fine"), and **171**, which no longer happens (finding 93's columns).

- **110** Jakub's picks from the table of names (26 Dec): Kept is Saved, In and Out are Start and End (keys stay I and O), Take start is Move take start, Normalize loudness is Match original volume, and a wrong file says "Use a .dubit file." Clips keep every name they had: "I dont like video being used instead of clips. these are clips."

Tests: `tests/ui/last-small-slips.test.tsx`, `tests/contract/core_project.rs`, `tests/contract/core_speech.rs`.
