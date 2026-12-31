# DUB-201: A party link opens the app

Jakub, 31 Dec: "when someone joins through link an has the app can we make him open the app?"

## What changes

- Someone opens a party link on a computer. The page asks the browser to open the app, once. With the app installed the
  browser asks "Open Let’s dub it!?"; without it nothing happens, and the page joins as before.
- **Open in the app** is also a button under Join party, for when the browser didn't ask or the question was closed. After
  a press the bar says that you can join on the page if the app doesn't open: a page can't know whether it did.
- The app comes to the front on Play, with Join a party filled in: the link's server and code, or a Local party's address.
  Join party is still pressed by hand. Any page can open such a link, so it never connects by itself, and the server shows.
- In a party, or while hosting one, the link doesn't take you out of it: a notification says to leave it first. A link to
  the party you're in only opens its lobby. Unsaved changes and a recording alone ask first, as always.
- In the first-launch wizard it waits until the wizard is done.

Links stay `https://…/j/KXR-428`: the host copies and sends the same as before.

## How

- The page opens `letsdubit://join/KXR-428?server=wss://…/relay`, or `letsdubit://join/local?server=wss://192.168.1.20:6767`,
  with the server the page itself uses. `features/join/partyLink.ts` writes and reads it; anything else is ignored.
- The installers register `letsdubit://` (`plugins.deep-link` in `tauri.conf.json`, which Tauri's bundler reads without the
  plugin): the Windows setup, the Mac app, the `.deb`. An update from inside the app registers it too.
- The app gets it as a `.dubit` file: an argument, handed to the copy that is open (DUB-124), or an event on a Mac.
  With links registered, Linux file managers pass a `.dubit` file as `file:///…`, so that is read too.
- By itself only in browsers that say nothing when there is no app: Chrome, Edge and Firefox. Safari shows an error, so
  there only the button. Not after a reload, and never on a phone or a tablet, which have no app.

## Not now

The AppImage: nothing installs it, so nothing registers the links.

## Gameplay test

With the new build installed, open a party link: the browser asks, the app opens with Join a party filled in, Join party
joins. Again with the app already open, and in a lobby. On a computer without the app: the page joins as before.
