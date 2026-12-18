# Gameplay tests: Pi deploy over Cloudflare Tunnel (DUB-33)

GP1 Run Publish by hand (Actions → Publish → Run workflow): both images appear under Packages; set them Public.
GP2 On the Pi, `docker compose up -d` in `deploy/pi`: `docker compose ps` shows relay and web healthy; `https://<domain>` opens the player page from a phone on mobile data.
GP3 Desktop app with relay `wss://<domain>/relay`: host a party; a friend joins with the link from a browser and records a line.
GP4 With the secrets and variables set, push a small change to dev: after CI, Publish deploys only the dev server (dev.<domain>); then merge to main and play.<domain> updates.
GP5 From the Pi's own network, `curl http://<pi-lan-address>:8080/` does not connect (only localhost and the tunnel reach the web client).
