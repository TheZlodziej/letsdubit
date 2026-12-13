# Gameplay tests: Relay skeleton

### GP1 Relay on a real Linux server
Covers: AC3, AC4, AC7. Run by: manual, once a server is available.
Steps: follow docs/server-setup.md on a fresh Ubuntu 24.04 VM; connect from the desktop app's dev tools with `new WebSocket("ws://<server>:7777")`, send "ping".
Pass if: "pong" within 1 s; setup took under 15 minutes following only the guide.
