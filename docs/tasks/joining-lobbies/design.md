# DUB-192: Joining Online and Local lobbies

Jakub, 26 Dec: "Online lobby and local lobbies dont work on local network, mac didnt ask me if it could go through firewall and online i dont know why it doesnt work, it says lobby with this code does not exist". And: "the website works when i open it on my mac but not when i try to open it on another device".

## Why

Read on his Mac (macOS 26.6.2, the installed 0.1.182):

- **Local:** the Mac's firewall is on and has the app as "Block incoming connections", so other devices are refused and macOS doesn't ask again. The server runs and answers on 127.0.0.1. How the app came to be blocked isn't known.
- **Online:** the profile had `wss://dev.letsdubit.pl/relay` while the build's own server is `wss://play.letsdubit.pl/relay`. Host party saved the server it used, also the build's default, so after an update from a test build to the release the app went on hosting on dev. Its browser link and everyone else used play, where that code doesn't exist.

## What happens

- A server or link base that builds come with (play or dev) is never kept: the app uses its own build's. One already saved is dropped when the profile is read. Hosting on the other of the two still works, but has to be typed again after a restart. A server of your own is kept as before.
- Join a party doesn't keep the build's server either. What it remembered so far is forgotten once.
- Browser link base goes with the server typed in Host a party (`wss://host/relay` gives `https://host`), unless another base was typed.
- A wrong code says "There is no party with this code on this server."
- While a Local party runs on a Mac, the app asks the firewall every 5 seconds whether it blocks the app or everything (`socketfilterfw`, only its questions, no password). If so, the lobby and Local server say so, and where to allow it. The warning goes once it's allowed. The app can't allow itself: that needs an administrator.
- `Info.plist` has the reason macOS shows when it asks about the local network. By Apple's TN3179 that question is for joining from a Mac, not for hosting.

The builds are signed ad hoc, without an Apple certificate. Apple says that macOS may not recognise such an app reliably after an update, so it can ask again or lose the answer.

Tests: `tests/ui/joining-lobbies.test.tsx`, `tests/deploy/macos-microphone.test.ts`, and inline in `firewall.rs`, `branch_server.rs` and `main.rs`.

Gameplay test: on the Mac, with the app blocked in System Settings > Network > Firewall > Options, host a Local party: the warning shows. Allow it: the warning goes, and another device opens the party. Then host Online and join by the code and by the browser link.
