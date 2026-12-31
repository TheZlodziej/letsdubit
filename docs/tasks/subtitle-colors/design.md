# DUB-200: Subtitles on the editor's video show whose line it is

Jakub, 31 Dec: "in lines editor color each person subtitle their corresponding color on the preview video (or add like a strip on both ends so we can see it's certain person color"

- Each subtitle on the video in the line editor has a strip of its character's colour on both ends. Of the two ideas, this one keeps the words white: a character can have any colour, also one too dark to read on the subtitle's black, and the picked line already stands out by the colour of its words.
- An unassigned line has grey strips, the grey of its tag.
- When lines of different characters overlap, each has its own strips.
- A new colour or character shows at once, also while the video is paused.
- Only the line editor: exported subtitles and the dubbed video don't change.
- While recording, the subtitle is plain. The strips showed there too by mistake, as both screens share the style. Jakub, 31 Dec: "The subtitles while recording dont need the color because the subtitles never overlap".

Tests: `tests/ui/line-editor.test.tsx`.
