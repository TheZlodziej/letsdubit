# DUB-190: Record doesn't freeze when the separated sound is shorter than the video

Found on the Mac while testing DUB-178: in a line that goes on after `without-<character>.wav` ends, the page sometimes froze during the take. It was only seen in a hidden test window.

Record keeps that sound in step with the video on every frame: it moves it when it's over 80 ms off, and plays it when it's paused. After the sound's end both were true on every frame. From 80 ms before its end the sound is now left alone, so it ends by itself. Going back before that plays it again.

The other places that play a sound with a video start it once: the take in Preview, and a soloed character in the editor.

Test: `tests/ui/record-without.test.tsx`.
