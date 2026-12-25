# DUB-154: letters that Whisper writes in two pieces

Found while testing batch25 with Chinese speech: some characters of the found lines were `�`.

## Cause

Whisper writes in pieces of words, and a piece can end in the middle of a letter: a letter outside English takes two to four bytes. The app made text of each piece on its own, so each half became `�`.

The model's list of pieces says who is hit:

- The small Polish letters and Ó are pieces of their own, so they were right.
- **Ą, Ć, Ę, Ń and Ź** always come in two halves: "Źle" was "��le", "Ćwiczę" was "��wiczę".
- **Ł, Ś and Ż** have a piece only for the start of a word ("Łukasz", "Świetnie"). After a quote or a dash, or inside a word in capitals, they come in two halves too.
- Many Chinese, Japanese and Korean characters, and emoji.

## Now

The pieces of a word are joined first, and only then read as text. When a word starts and ends stays as it was.

Lines found before keep their `�`: find them again, or type the letter.

## Tests

Inline in `client/adapters/whisper`. Tried with the real model: Polish (a computer voice) and Chinese speech, with `�` before and none after.
