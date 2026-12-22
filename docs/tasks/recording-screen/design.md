# DUB-87: Recording problems

Jakub, 22 Dec, five things from his list:

1. "retake button is not working - it only updates it when I change the screen and go back". The screen read the take again only when its start, state or Normalize loudness changed. A retake can start at the very same time (always, for a line at the video's start), so the old take kept showing and playing. It's now read again after every recording.
2. "original voice mute slider does not work before first take". Preview turned the original voice down only once the line had a take. The slider now works in every Preview.
3. "normalization seems like its not working or waveform is not displaying correctly (its almost flat) - especially when live recording!". Two causes:
   - Bars were as tall as the sample values, so ordinary speech into a microphone (0.02 to 0.1) was 1 to 3 px of 30. Record's bars, Original and Your take alike, are now in decibels, from -48 dB up, so live and saved takes still match.
   - A player in a party always saw and heard the recording as it was made: only the host's copy was turned to the original's loudness, after it was kept. The player's Record now does the same to what it shows and plays (`record/loudness.ts`, the rules of `client/core/src/level.rs`). The voice's loudness comes from the line's clip. The host is still sent the recording as it was made.
4. "record again button different because its kind of missleading right now". This is Test mic's button: a round arrow alone, beside Play back, read as playing it again. It's now the microphone with the words "Record again". This replaces the icon-only button of 18 Dec.
5. "when changing microphone source hear myself is not working anymore". Changing the microphone closed the old one, which turned Hear myself off while its switch stayed on. The new microphone now takes the old one's place and Hear myself goes on. A microphone that answers late, after another was picked or the page was left, is turned off.

Tests: `tests/ui/recording-screen.test.tsx`.
