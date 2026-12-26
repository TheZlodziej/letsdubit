# DUB-191: The sound of a long video is worked on in parts

Found on the Mac while testing DUB-178: Record and export of a 2-hour video took the app to 7.3 GB of memory. `bed`, `ducked_background` and `without` (`original.rs`) read the video's whole sound as samples, several times over.

They now read, change and write about 6 seconds at a time (`WavReader` and `WavWriter` in `wav.rs`). A take that goes on into the next part does so without a seam, and the filter that turns the voice range down hears what is around each part.

Compared with the old code on 6 minutes of made-up sound with 93 lines: the voices are the same to the last bit. In the background and Record's sound, 3 samples in 10,000 differ by the smallest step 16 bits can hold, from rounding. The old code took 353 MB there and the new one 11 MB, also for 2 hours. It isn't slower.

Finding the voices the first time, making the takes, and cutting a video still read the whole sound.

Tests: `tests/contract/core_long_sound.rs`, `wav.rs`, and those of `original.rs` as before.
