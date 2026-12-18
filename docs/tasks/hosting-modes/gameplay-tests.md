# Gameplay tests: Where to host (DUB-22)

GP1 Host a party opens on Alone: Dub alone works with no server anywhere.
GP2 Local server tab: Start on 7777 (allow the firewall prompt). Host a party, Local network, Generate a code. On a second computer in the same network, Join with one of the listed addresses and the code: you see them in the lobby and in the Local server tab.
GP3 Disconnect them in the Local server tab: they're told they were removed and leave the lobby.
GP4 Show logs: the connection, the lobby, the join and the disconnect are there with times. Copy logs pastes them.
GP5 Online: Use default fills the deployment's relay (from defaults.json beside the app); Generate a code works against it.
GP6 Compare H4 (all three modes) and H7 Local server with the canvas, light and dark, smallest window.
GP7 The sidebar has no connection status anywhere; the lobby panel shows it while hosting, and a player's lobby shows it after joining.
