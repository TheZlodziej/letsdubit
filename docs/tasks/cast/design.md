# DUB-9: Assign characters to players

Canvas: H4 Lobby (Cast table, "Played by", footer checks) and P2 Lobby ("You play").

## Host (H4 Lobby, Local network or Online)

- Picking a project fills the Cast table, as now. Each character's **Played by** is a list: "Choose a player", the host ("Jakub (you)"), each player in the lobby, and "Keep original voice".
- A new project starts every character on "Keep original voice" (Jakub, 19 Dec 20:12; was "Choose a player").
- Players are kept by name: someone who drops out and rejoins with the same name keeps their characters. Someone the host removes, or who leaves, frees theirs ("Choose a player" again).
- The footer lists what is missing, as on the canvas: "✕ 2 characters without a player" (red after Start is pressed, grey before). "✓ Everyone has a part" when none is missing.
- Alone: Played by says "You", no list, no checks (unchanged).

## Players (P2 Lobby)

- "You play" lists the player's characters with their colour and number of lines, or "The host hasn't given you a part yet."
- The host's assignments reach every player in the lobby message, so a rejoining player sees them at once.

## Core

- `HostSession` keeps the cast: `set_cast(characters)` (id, name, colour, lines) and `assign(character, Part)` where `Part` is `Nobody | Host | Player(name) | Original`. Both broadcast the lobby.
- `GameMessage::LobbyState` gains `roles: Vec<Role { name, colour, lines, played_by: Option<String> }>` (the player's or host's name; None for nobody or original voice). Older players ignore the field.
- `PlayerView` gains `roles`; the player screen filters by its own name.

## Tests

- Core: set_cast then assign broadcasts roles; removing a player frees their roles; a rejoin by name keeps them; codec round-trip with roles and without (old message).
- UI: Played by options and picking; the footer count; the player's You play list; alone shows You.
