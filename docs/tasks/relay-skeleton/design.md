# Relay skeleton

Who: whoever runs the server (Jakub first), then hosts and players who connect to it.
Problem: hosts and players on different networks need one place to meet. The relay must run on any Linux server with Docker, on a port the owner chooses, store nothing, and be reachable over HTTPS from browsers.

## Flows

1. The server owner copies the repo, runs one Docker Compose command in the server folder, and the relay listens on port 7777 (or the port set in `.env`).
2. A desktop client connects with `ws://<server>:<port>` and gets an answer, so it knows the relay is alive.
3. For browser players, the owner sets a domain in the web client's `.env` and starts it with HTTPS. Browsers open `https://<domain>`; desktop and browser clients reach the relay at `wss://<domain>/relay`.
4. The owner changes the relay port in one place and restarts.
5. Docker restarts the relay if it crashes and reports it unhealthy if it stops answering.

Edge flows:
- Port taken: Compose fails with its own message; the setup guide says how to change it.
- Client sends something the relay does not understand: the relay ignores it and keeps the connection.
- Client disconnects: the relay forgets it. Nothing is stored.

## Screens and states

None. The relay has no UI.

## What it touches

- Project data: none.
- Network messages: a liveness check (ping, pong). Lobby messages come in DUB-3 and DUB-4.
- Adapters: the relay's listener and connection (WebSocket now, swappable).
- Providers: WebSocket server library, async runtime, HTTPS proxy with automatic certificates (Caddy). All behind the relay's own interfaces or in deploy files.
- Platform specifics: Linux server, Docker Engine with Compose.

## Non-goals

- Rooms, codes, names, forwarding: DUB-3 to DUB-5.
- Rate limits, auth: there are no accounts.

## Open questions

- None.
