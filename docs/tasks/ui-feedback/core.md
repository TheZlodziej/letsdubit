# Core: UI feedback after DUB-5

Core sentence: The lobby, Join a party, Host a party and Settings follow Jakub's notes: lobby information on the right, no status words, the host can remove players, a mic picker with a live meter in Settings and the browser.

AC1 Given a lobby (host or player), then the cast is on the left and code and people are in a right side panel; people show no status words; no URL is printed.
AC2 Given the host's lobby with players, when the host presses Remove on a player, then that player is removed and sees "The host removed you from the party."
AC3 Given Host a party in the sidebar, when opened, then a page offers Host a party; Projects no longer has the button.
AC4 Given Join a party (desktop or browser), then it uses the app layout: panel header, code, name, microphone, footer with Join party.
AC5 Given Settings, then a Microphone group shows the device picker and a moving level; the choice is used when joining.
AC6 Given the browser, then the level meter moves while the player speaks.
AC7 Given an empty list, then its text is centred and greyed out.
