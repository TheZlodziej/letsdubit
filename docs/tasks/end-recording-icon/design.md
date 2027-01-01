# DUB-210: an icon on End recording

Jakub, 1 Jan: "add icon to end recording from progress screen (x when not everyone is finished, arrow when everyone is)"

- On Progress, End recording has an X while any line has no take, which is when it is red and asks first (DUB-195).
- Once every line is recorded it has the arrow to the end that Finish has in Record.
- The words, the colours and the question "End recording?" stay as they are.

Test: `tests/ui/playtest-18dec.test.tsx`.
