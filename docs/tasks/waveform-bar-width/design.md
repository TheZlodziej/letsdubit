# DUB-95: Waveform bars keep one width

Jakub, 23 Dec: "each little waveform pistil should be the same width no matter the screen width. Instead of squishing the waveform decrease it's accuracy (less pistils but the same width)."

## What happens

- On the dub screen, the bars of Original and Your take (saved, and live while recording) are always 3px wide with 1px between them, as the line editor's timeline already draws them.
- The room decides how many bars there are: fewer in a narrow window, more in a wide one. Each bar stands for more or less time, and shows the loudest moment in it.
- Resizing the window or the line list redraws them at once.
- Only whole bars are drawn, so the last one is never cut narrower.
- Bars stay at their true time, under the playhead and the line's start.

Before, there were always 160 bars, stretched or squeezed to fit.

## Where

`features/record/WaveBars.tsx` draws the bars for both tracks. The line editor takes the bar's width and step from it, so the two can't drift apart.

In a wide window a bar can be shorter than one loudness value (1/50 s). A value then fills every bar it covers, so no gaps appear between them.
