# DUB-28: Title bar Back (Jakub, 17 Dec 01:19)

Branched from `feat/DUB-27-lobby-mode-names`.

- The title bar's Back is as big as the window buttons: full bar height, 44 px wide, square, like Minimise, Maximise and Close.
- Hovering Back shows where it goes in the title bar ("Back to Settings") and as its tooltip. `useBackNav` remembers each history entry's view to know the one before.
- Footer back buttons: the one added in DUB-26 (Record's "Host a party") goes; the title bar's Back does it (it asks first, like any way out of Record). The ones that were already there (Settings, the editor) stay.

## Settings footer back removed (Jakub, 21 Dec)

"What is this button? It shouldn't exist because we have the navigation buttons." Settings' footer back ("‹ Library", "‹ Projects" and so on) goes too: the title bar's Back already goes there and says where on hover. The footer keeps the status and Save.
