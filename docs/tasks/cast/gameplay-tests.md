# Gameplay test: DUB-9

1. Host a party on Local network with a project that has characters. Join from a second app (or a browser) as Ola.
2. Played by on each character lists "Choose a player", "<you> (you)", "Ola", "Keep original voice". The footer says how many have no player.
3. Give Vela to Ola. Ola's lobby shows Vela under You play with its line count, and the cast table says who plays each character.
4. Close Ola's app and open it again, joining with the same name. Vela is still Ola's.
5. Remove Ola from the party. Vela goes back to "Choose a player".

## Run on 16 Dec (my copy, two desktop apps, local server on 7791)

- Join a party prefilled the party server from the profile; typing ws://127.0.0.1:7791 and the code joined. Pass.
- Played by listed "Choose a player / Jakub (you) / Sam / Keep original voice"; footer went from 3 to 2 without a player after giving Voice 1 to Sam. Pass.
- Sam's lobby showed Voice 1 (3 lines) under You play and the whole cast. Pass.
- Removing Sam freed Voice 1; Sam rejoined with the party server remembered. Pass.
- Not tried: a dropout and rejoin keeping the part (covered by the core test).

![Host](host-lobby.png) ![Player](player-lobby.png)
