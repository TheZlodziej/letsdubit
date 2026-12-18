# Core: Relay skeleton

Core sentence: A server owner can start the relay with one Docker Compose command on a port they choose, so that clients anywhere can connect to it over WebSocket, and over HTTPS from browsers.

## Acceptance criteria

AC1 Given a connected client, when it sends "ping", then the relay answers "pong".
AC2 Given a connected client, when it sends anything else, then the relay ignores it and keeps the connection open.
AC3 Given only Docker, when the owner runs the server compose with LETSDUBIT_RELAY_PORT set, then a WebSocket client on that port gets "pong" for "ping".
AC4 Given the relay container, when it runs, then Docker reports it healthy, and it runs as a non-root user.
AC5 Given the web compose started with HTTPS and a domain, when a client opens `https://<domain>/` and `wss://<domain>/relay`, then it gets the web page and "pong" for "ping".
AC6 Given the relay's room logic and interfaces, when the tests run, then they fail if those files use a third-party library.
AC7 Given docs/server-setup.md, when an owner reads it, then it lists requirements, ports, how to start, how to change the port and how to update.

## In scope

Relay crate (room logic, Listener and Connection interfaces, WebSocket adapter, composition root), relay Dockerfile, deploy/server compose, HTTPS profile in deploy/web, server setup guide.

## Deferred to backlog

Everything about rooms (DUB-3 to DUB-5).

## Modules touched (rough)

server/relay, deploy/server, deploy/web, tests/architecture, tests/integration, tests/e2e, docs.
