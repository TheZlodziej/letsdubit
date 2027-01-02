# Core: Bugs in finding characters and lines (DUB-215)

Core sentence: The lines found in a video are what is said, by who says it, while they say it.

## Acceptance criteria

AC1 Given text nobody says (a sentence over and over, text or dots over silence), then it's not a line, and what is said there is (V1, V2, V15).
AC2 Given a short reply, a missed full stop, a subtitle's dash or "Mr.", then each person's words are in their own line (V3, V4, V7, V8, V14).
AC3 Given a language without spaces, then its lines end where sentences do and have no spaces (V5). "'cause" keeps its space (V24).
AC4 Given a number of characters, then nobody is two people while two who differ are one (V6).
AC5 Given somebody else talking right before or after a line, then the line has at most 0.3 s of it, and never less than where its own voice is heard (V9, V18).
AC6 Given a pause inside or after a word, then a line starts and ends where the voice does, and two lines of one person part in the pause between them (V10, V17).
AC7 Given an unfinished sentence, then a short pause doesn't end its line unless somebody else spoke (V13).
AC8 Given any settings, then no line has more letters than the editor saves (V19).
AC9 Given Regenerate finds nothing, then the project is as it was (V11).
AC10 Given a part that ends inside a word, when the video goes on after it, then the whole word is written down and nothing said later is (V25).
AC11 Given a Polish tag or one stuck to a word, then it's a sound (V26).
AC12 Given the videos of the bug hunt, then none has fewer words with the right person than before by more than 0.1 points, with the default settings.

## Rules

- The turns (who speaks when) decide nothing alone: they're off by a word or two, so a change of voice only counts at a pause
  and with at least three words on both sides.
- Nothing is left out because of its length alone: the voices miss a short shout now and then.
- Only speech recognition hears past the picked part. Who speaks, and Export, use the part itself.
