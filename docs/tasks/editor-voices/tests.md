# DUB-57 tests

Written failing first:

- `client/core/src/original.rs` (inline): a stereo take's wave is 50 bytes a second, its loudest moment 255-ish and
  silence 0.
- `tests/ui/editor-voices.test.tsx`:
  - a line with an original take draws its voice in its block, at the take's time; a line without one draws none;
  - each character's lane has "Hear <Name> alone" (headphones); pressing it mutes the video, says "Hearing <Name>
    alone" and, on Play, plays only that character's takes from the playhead at the player's volume; pressing it
    again un-mutes the video and stops them;
  - pressing it on another character moves it there; the Characters table marks the one heard;
  - seeking or pausing while one is heard plays from the new place, or stops;
  - without original takes the buttons are disabled and say to download the voice split files;
  - when the takes are made again after Save, the editor loads the new ones by itself.
