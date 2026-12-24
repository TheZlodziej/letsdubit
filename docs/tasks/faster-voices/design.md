# DUB-111: Splitting voices is faster

Jakub, 24 Dec: "Voices splitting takes long time. Is there a way to speed it up? Maybe multithreading or something?" He said yes to all three parts below, in this order (24 Dec 11:23).

## Where the time went

Timed on Jakub's MacBook Pro (M2 Pro, 6 fast and 4 efficient cores), 24 Dec, on noise:

| | Before | Other settings |
| --- | --- | --- |
| Voices from music, 5.8 s of sound | 2.35 s | GPU 0.19 s, Neural Engine 1.03 s with a wrong answer, 2 at once 2.07 s |
| Two people at once, 2 s of sound | 5.57 s | 2 at once with 3 threads each 3.35 s, 4 at once 3.91 s, GPU 34.4 s |

Both models already used every core. An overlap is split with a second more on each side, so even a short one is two pieces.

## What changes

1. **Voices from music on the Mac's GPU.** Apple Silicon only. The ONNX Runtime inside the app is built without Core ML, so the Mac app ships a second one that has it (`libonnxruntime.dylib`, 29 MB, same version 1.28.2, runs from macOS 11). It is opened while the app runs, never linked. If it's missing, can't start or gives a broken answer, the processor does the work. The model file stays the same.
   sherpa-onnx's own source separation can't use that library, so the app now makes the spectrograms itself (`music.rs`, with `rustfft`). The first two windows came out the same as sherpa-onnx's (their difference is under -100 dB). After that the windows start at other places, as sherpa-onnx also cut the sound into 15 s chunks that overlapped by 2 s; this saves about a tenth of the work everywhere.
2. **Two pieces of overlaps at once**, each with half of the cores, on every system. All overlaps are handed over together, so a project with many short ones keeps both busy. On a Mac only the fast cores are used. Needs about 1.5 GB more memory while it runs.
3. **A cut keeps the voices.** The split sound, the overlaps already split and where each line is spoken are cut along with the video. Regenerate voices after a cut then only saves each line's voice and splits overlaps that are new. When cut-out video is brought back, the sound is split again as before.
   A cut also used to forget where each line is spoken, so its takes were made from the whole, longer line. Now it doesn't.

## Good to know

- The new playback copy is joined from parts that each end on a whole picture, so its sound runs later with every join: 165 ms after four joins in a test on the Saul clip. The kept voices are placed by finding each part's sound in the new copy. If one isn't found, the voices are split again. The lines themselves still use the plain times, as before.
- The voices stay marked as out of date after a cut (DUB-102): nothing is made without asking.
- Making voices: the bar gives the two steps half each.

## Tests

- `client/adapters/sherpa`: the spectrogram and back, left and right apart, two windows at once, a failing window.
- `tests/contract/core_kept.rs`: voices, overlaps and speech after a cut, with a part that plays late; dropped when video comes back or the sound isn't the same.
- `tests/contract/core_original.rs`: every new overlap is split in one go.
- `tests/deploy/desktop-release.test.ts`: the Mac app ships the library, of the version inside the app.

Gameplay test, on the Mac: Regenerate, Voices on a project with overlaps is several times faster and sounds as before. Cut a part out, Save, Regenerate voices: done in seconds, and each line's voice is still in time with the picture.
