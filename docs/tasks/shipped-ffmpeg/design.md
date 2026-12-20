# DUB-48: Videos work with the FFmpeg the app ships

Found 19 Dec while checking large YouTube videos. The installed Windows app ships FFmpeg's LGPL build. It refuses two things the app asks for, so an installed app can't make a playback copy, a clip or an export of any video:

- `-c:v libx264`: "Unknown encoder 'libx264'". x264 is GPL, so it isn't in that build.
- `-filter_complex_script`: "Unrecognized option". New FFmpeg reads a filter from a file with `-/filter_complex`.

`pnpm dev:desktop` uses the FFmpeg on PATH (a GPL build, 7.1), which takes both, so it was never seen.

The FFmpeg adapter asks the FFmpeg it has once, then uses what it knows: x264 when it's there, else OpenH264 (2500 kbit/s for the 720p playback copy, 1000 for the 480p clips: the same likeness to the original as x264 gives, in a file about twice as large); `-filter_complex_script` when it's listed, else `-/filter_complex`. The shipped build and its licence stay as they are.

The adapter's FFmpeg tests run with the shipped copy too when `pnpm sidecars` has fetched it.
