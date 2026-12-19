# DUB-47: Every error is red

Jakub, 19 Dec 22:22: "this error should be in red (as well as all the other errors - if they aren't make a separate task that will fix all of the errors)". The rule is from 19 Dec 22:08: on a screen with a status bar errors show there, red, without "Error:", split by `|`.

Every place in `client/ui/src` that shows an error was read:

| Where | Was | Now |
|---|---|---|
| Update available, when the update fails | the dialog's grey text | red, in the dialog |
| Lines recognition model, in Settings and the setup wizard | red, under the models | red, in the status bar |
| Everything else (Play, Join, lobbies, Record, Export, Result, Projects, the line editor, Local server, Settings, the wizard's folder and name) | red | no change |

In New project the model's error stays in the dialog, next to the dialog's other errors: the dialog covers the status bar. "Connection lost. Reconnecting…" stays amber like its dot: the app is fixing it.

Built on `fix/DUB-36-play-cards`, which has the status bar errors.
