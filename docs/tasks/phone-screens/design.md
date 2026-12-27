# DUB-197: The web app on a phone

Jakub, 27 Dec:

- "I'd like a redesign on mobile version of the app (web). We have to get rid of most of the buttons and put them in extended menu or a drawer, we have to simplify UI. ... We want to have te same features just easily accessible, mostly icons"
- "the buttons need to stay above search bar on mobile so it's very easy to click and it should not have a lot of scrolling"
- "all the notifications should appear under bell icon. no notifications in the corner"

Canvas: the Phone page of the design canvas (Record, Lobby, Join a party, Progress, Result, Notifications), in dark and light, 390x844, 375x667 and 844x390.

After trying it on a phone, 27 Dec:

- "Drawer is not draggable (the page refreshe when i try to)"
- "When i close drawer by pressing background and then open it again it moves it too much to the top"
- "The microphone is in use all time instead of only when im recording. This makes preview go to the small speaker"
- "Previous takes should be visible as soon as i press retake", and "I should nt see previous lines anywhere else other than in the drawer"
- "Not recorded label should be on the right" of Your take

## What you see

Only in the browser, on a screen up to 640 px wide or a touch screen up to 500 px high. The desktop app and a wide browser window stay as they are.

- **Every screen**: a top bar with Back, the title and the bell; the main buttons at the bottom, right above the browser's address bar. The rest is in drawers that come up from the bottom. A drawer that doesn't fit scrolls as a whole and fades where there is more; pulled down, it closes. Nothing outside a list scrolls, so a pull never refreshes the page. Sideways the content is on the left and the top bar and buttons on the right.
- **Notifications**: nothing pops up in the corner. The bell has a dot, red with an unread error, and opens the list. It's off while the countdown, a take or a Preview runs.
- **Record**: the title is the line's number, "3 / 6". Video, the line with Leave for later, and Original and Your take over the whole width. At the bottom: Your lines, Preview, the big Record (Retake, Stop), Next line (Finish) in the character's colour, and More. **Your lines** has the list and the characters. **More** has Previous takes with the current one, Move take start, Match original volume, Original voice during your line, Show everyone's sound and Microphone. A take that Retake cleared is in More at once, and only there. Not recorded is at the right of Your take, and a line is between Original and Your take. Back goes to Progress.
- **Join a party**: Online or Local, the lobby code or the server address, the name and Join party. The server address is one field, as in the desktop app. No microphone here: a blocked one doesn't stop anyone from joining ("remove this from this screen, you can set up mic in next screen anyway"), and the browser asks for it in the lobby, once.
- **Lobby**: who is waited for, my clips, the lobby timer and the cast. Settings, a grey button, has the code or address, the people with my name to change, and the microphone with Test mic and Hear myself. Once recording is on there is Record your lines instead. Back leaves the party, and asks first while it is recording.
- **Progress**: what is next, the lines saved, everyone's characters, Record your lines. Back goes to the lobby.
- **Result**: the video with its controls always under it, the cast, Download and Project. Back goes to the lobby.

## Rules

- The same logic runs both layouts: `useRecord`, `useJoin` and `useResult` have it, and a wide and a phone view show it.
- `usePhone` says which one is on screen. Where there is no `matchMedia` it's the wide one.
- Test mic on a phone is one button: it records, and Stop plays it back at once.
- The microphone is on only while it's used: from Record until the take is read, and for Test mic and Hear myself (`MicPort.onlyInUse`). Otherwise a phone plays everything as in a call, through its small speaker. So More has no level.
- Buttons are at least 44 px high and wide.
- The screen is as high as what is visible (`100dvh`), so the browser's bar never covers the buttons.

Tests: [tests.md](tests.md).
