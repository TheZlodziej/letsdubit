# DUB-221: phone and browser screens

The screen changes U34 to U54 that Jakub accepted on 2 January 2027, and how messages look on a phone. Each has a picture on [Screen changes to accept](https://claude.ai/artifact/6CHdr4qain8yRaRPuXdgDm). Rejected: U37, U41, U46, U49, U50, U53. U48 waits for a try on a real iPhone.

## Messages on a phone

Jakub: "I think notification on phone should appear on top of the video", and "The status on phone cannot be closed so they take part of the screen too". This replaces "no notifications in the corner" of DUB-197.

- They lie on top of the video. On a screen without one they are under the top bar.
- Both kinds are there: what the screen has to say (`PhoneScreen messages`) and what just happened (`notes`). Problems come first, at most two show at once.
- Every one has a close button. A closed one is under the bell.
- Plain information goes by itself after 5 seconds. Problems stay until they're closed or solved. One that was solved and happens again shows again.
- During a countdown, take or Preview only problems show, without the buttons that lead away.
- A screen that says a connection problem itself (Progress, Result) gives its notification's key in `told`, so it isn't said twice.
- A button of a message is its `action`: the same message works in a computer's status bar.

## The changes

- **U34** A take without sound says so on Record, right after it.
- **U35** A blocked microphone says how to allow it, in the words of the browser. Record asks for it again, so a closed message comes back. On a computer How to allow it opens a small window with Try again.
- **U36** While the browser asks for the microphone, the app says so and Record waits. Refusing another microphone goes back to the one before.
- **U38** The video gives way to a long line, which scrolls and fades where there is more. Sideways it takes a third of the height.
- **U39** Sideways an error lies on top of the video, so it can be read.
- **U40** A browser without a microphone for pages says to open the link in Safari or Chrome, with Copy link.
- **U42, U52** Cast on Result: the player's name under the character's, in a list that scrolls.
- **U43** The open microphone list has rows of 44 px and opens upwards when there is no room below.
- **U44** A picked microphone that isn't connected says that the default one is used.
- **U45** The page says Loading… until the app is there, and offers Reload when it can't be loaded.
- **U47** More room between the buttons at 320 px, a longer seek bar sideways, the waveform follows the finger, subtitles in full screen sit on the picture, Enter closes the keyboard.
- **U51** At 150% zoom the video gets smaller and its controls stay on the screen.
- **U54** The microphone's place on Join a party is kept while the browser asks.
