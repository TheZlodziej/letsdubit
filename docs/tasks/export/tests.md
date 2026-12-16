# Tests: DUB-13

- Core (`client/core/src/export.rs`): takes laid down where moved; ducks around each take, close ones merged; takes of removed lines left out; voices numbered per folder in time order; file names cleaned; folder named after the day; SRT and VTT in time order.
- FFmpeg (`the_mix_lays_takes_down_and_turns_the_original_down_around_them`): a take plays only where it was laid down; the original is turned down in the duck and not outside it.
- UI (`tests/ui/export.test.tsx`): sizes; everything included at first with the folder tree; leaving parts out updates the tree and total; nothing included can't export; export with the chosen mix and folder, progress, Saved to and Show folder; errors shown; End recording opens Export; Finish dubbing alone opens Export.
