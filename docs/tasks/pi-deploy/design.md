# Design: Pi deploy over Cloudflare Tunnel (DUB-33)

Who: whoever runs the server (Jakub, on a Raspberry Pi at home).
Problem: "I want the website and relay on my Raspberry Pi behind a Cloudflare Tunnel, and every merge to main should land on it without me logging in."

## Flows

1. First setup: the owner clones the repo on a 64-bit Raspberry Pi OS, puts the tunnel route `play.<domain> → http://localhost:8080` in Cloudflare, and runs `docker compose up -d` in `deploy/pi`. The web client answers on port 8080 of the Pi only (127.0.0.1); the relay has no port and is reached through the web client's `/relay`.
2. Players: browsers open `https://play.<domain>`; the desktop app's relay is `wss://play.<domain>/relay`. One tunnel route carries both, since tunnels pass WebSockets.
3. Update: a push to `main` or `dev` runs CI. When CI passes, the Publish workflow builds ARM64 images of the relay and web client, tagged with the branch, on GitHub's ARM runners and pushes them to ghcr.io. It then connects to the Pi over SSH through the same Cloudflare Tunnel (`ssh.<domain>`, key login only) and runs `deploy/pi/update.sh <branch>`, which pulls that branch's clone and the new images and restarts what changed.

Edge flows:
- The deploy secrets are not set (forks, or before setup): images are still published, the deploy job is skipped.
- A pull request from a fork whose branch is called `main`: CI runs, but Publish does not (it only follows CI runs of pushes in this repository), so fork code never gets the secrets.
- `ssh.<domain>` is open to anyone (Jakub, 18 Dec: no Access app): the Pi accepts keys only, password login off. An Access service token can be added later; the workflow uses it when its secrets are set.
- The SSH key leaks: it can only run `update.sh` (forced command in authorized_keys).
- A lobby is running during an update: the relay restarts and the lobby ends, as in "Update" in the server guide.

## Screens and states

None.

## What it touches

- deploy/pi: compose file (ghcr.io images, web on 127.0.0.1:8080 (other apps on the Pi get their own tunnel hostnames), relay internal), update script.
- .github/workflows: Publish workflow (images + deploy).
- docs/server-setup.md: a Raspberry Pi with Cloudflare Tunnel section.
- No app code: the web client already builds its relay address from the page (`wss://<host>/relay`) and the relay falls back to IPv4.

## Open questions

- Deploy from `main` or `dev`? Both: two servers side by side, main on 8080 (`play.<domain>`), dev on 8081 (`dev.<domain>`), one clone each. Answered.
