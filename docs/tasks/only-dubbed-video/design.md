# DUB-184: Export only the dubbed video by default

Jakub, 26 Dec: "When exporting video make only the dubbed video default and the rest optional (the user has to check it)."

In Result, **Include** starts with only Dubbed video ticked. Subtitles, Voice lines and Original video start unticked, for every game. This replaces "All on" from DUB-13.

- The app never remembered these ticks, so there is no earlier choice to carry over.
- The layout and the texts stay as they are. Files and the total size follow the ticks, as before.
- Players in a party get what the host exported, so their download is only the dubbed video too, unless the host ticks more. They still watch it with subtitles: those are sent along either way.

Tests: `tests/ui/export.test.tsx`.
