# DUB-204: Play in someone else's lobby says why it doesn't open

Jakub, 31 Dec: "when ur in lobby (not yours) and right click in list to play it doesnt do anything - it should just notify u that ur in lobby"

- Play in a project's menu, while you're in a party someone else hosts, shows a notification: "You're already in a lobby. Leave it to play your own project." Its button opens that lobby.
- You stay on Projects and in the party.
- Pressing Play again shows it again, as one notification in the bell, not two. When the party ends it leaves the screen.
- Your own lobby doesn't change: Play still picks the project there.

Tests: `tests/ui/party-messages.test.tsx`.
