# DUB-182: Polish fits the smallest window

Found in the Mac test of DUB-181 at 960x600.

- **Record** The microphone's field gives way to the buttons and never goes under them. "Nagraj ponownie" is now "Powtórz".
- **Local server** The right card gets as narrow as 320 px instead of leaving the window; English had it too. The log's switch is "Autoprzewijanie", so its search field has room.
- **Advanced** The sliders are wider, so the words at their ends stay apart. "55% podobieństwa" is now "55% zgodności", "Pauza, która zaczyna nową kwestię" is "Pauza przed nową kwestią".
- **A video's bar** Beside a narrow picture the volume slider goes and Mute stays, as on a phone, so Seek's handle stays off the times. The phone's rule found the slider by its English name; it now finds it in every language.
- **Sizes** One `size()` for all screens, with the language's comma.
- **Library** "Original voice" in the Cast column, and in its search, is in the app's language. Folders of an export keep it in English.
- **Wording** Removing a player no longer guesses their gender: "{name} musi dołączyć ponownie".
- **Names with their own mark** "Let's dub it!", "Mr." or "Who?" at the end of a sentence gets no period after it, in every message and language.
