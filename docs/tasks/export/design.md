# DUB-13: Export with ducking, export folder, subtitles

The host exports the dubbed video once the lines are recorded (canvas: Export, H6).

## What the host sees

- Result in the sidebar opens Export while hosting a party that is recording, and after dubbing alone. End recording on Progress opens it too.
- **Include**: Dubbed video, Subtitles, Voice lines, Original video, each with its size. Only Dubbed video is on at first (DUB-184).
- **Mix, Original voices**: a slider, 0 to 30 dB down, default 15. The original sound is turned down by that much wherever a kept take plays, and stays as it is elsewhere.
- **Destination**: the export folder, default `Videos/Let's dub it!`, remembered; Change picks another.
- **Files**: the total size and the folder that will be made:

```
<Project> <yyyy-mm-dd>/
  <Project> (dubbed).mp4
  original/<Project>.mp4
  subtitles/dubbed.srt, dubbed.vtt
  voices/<Character>, <Player>/<nnn>.wav
  letsdubit.json
```

- Footer: "N lines use the original voice" (lines without a kept take), Export. While exporting the button reads "Exporting n%"; when done the footer says "Saved to <folder>" with Show folder.

## How

- Core (`export.rs`, std only): from the script, the takes and who plays each character, a plan: the takes to lay down (file, where), the stretches to turn down, the subtitle files (SRT and VTT from the lines), the folder name and the voices' file names. Names are cleaned of characters a file name can't hold.
- `Media::mix(video, takes, ducks, gain_db, out)`: ffmpeg puts each take at its place over the playback copy's sound, turned down in the ducked stretches, and copies the picture.
- The dubbed video is made from the playback copy (720p, already cut). The original is copied as it is.
- Desktop: `export_info(project)` (sizes, default folder, original-voice lines), `export_run(project, options)` on its own thread with `export` progress events, `export_folder_set`.
- UI: `ExportPort` and the Export screen.

## Not now

Burned-in subtitles, other formats, a "New game in this lobby" button (DUB-14 brings the players' Result).
