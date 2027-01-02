# Plan: Bugs in finding characters and lines (DUB-215)

| Module | Change |
| --- | --- |
| client/core detect | `said` between speech recognition and who speaks: what is really said and where sentences start. `by_voice`, `script` and `pad` go by it. `stuck`, `no_spaces` for the adapter |
| client/core speech | Hears past the picked part; Regenerate keeps the lines when it finds none |
| client/core ports | `Media::speech_between`; an adapter without it hears the part alone |
| client/adapters/ffmpeg | `speech_between` |
| client/adapters/whisper | A word for each letter of a language without spaces; a second pass over a stretch where it got stuck |

The word and voice models stay, and so do the values in the Advanced settings. The second pass takes time only in a video where Whisper got
stuck: about as long as that stretch took the first time.
