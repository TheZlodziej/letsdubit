# Server setup

> The app was renamed on 16 Dec 2026 (DUB-23). If your `.env` files came from before that, change the start of each variable's name from the old app name to `LETSDUBIT_` (for example `LETSDUBIT_DOMAIN`), then move to the renamed containers by running `docker compose down` with the old files and `up -d` with the new ones.

The relay connects hosts and players. It keeps lobbies in memory, forwards messages and stores no files. The web client lets players join from a browser. Both run in Docker on one Linux server.

## Requirements

- 64-bit Linux, for example Ubuntu 24.04 or Debian 12.
- 1 vCPU, 512 MB RAM and 1 GB disk.
- Docker Engine with the Compose plugin ([install guide](https://docs.docker.com/engine/install/)).
- A public IP address, or a port forward on your router.
- For browser players: a domain name (a free dynamic-DNS name works) pointing at the server. Browsers only allow the microphone over HTTPS.
- Bandwidth: every clip and take passes through the relay once. A 3-second line is about 290 KB.

## Ports

| Setup | Open to the internet | Clients connect to |
| --- | --- | --- |
| Desktop players only | 7777/tcp (`LETSDUBIT_RELAY_PORT`) | `ws://<server-ip>:7777` |
| With browser players | 80/tcp and 443/tcp; keep 7777 and 8080 closed | browser: `https://<domain>`, desktop: `wss://<domain>/relay` |

Port 80 is needed for the HTTPS certificate and redirects to 443.

## Start

1. Install Docker Engine and the Compose plugin.
2. Copy the repository to the server: `git clone <repo> lets-dub-it && cd lets-dub-it`.
3. Start the relay:

   ```
   cd deploy/server
   cp .env.example .env
   docker compose up -d --build
   ```

4. Check it: `docker compose ps` shows the relay as `healthy`, and `docker compose logs relay` shows `relay: listening on 0.0.0.0:7777`.
5. Open the port: `sudo ufw allow 7777/tcp` (or your cloud provider's firewall).

## HTTPS for browser players

1. Point your domain at the server.
2. Set the domain:

   ```
   cd deploy/web
   cp .env.example .env
   ```

   In `.env`, set `LETSDUBIT_DOMAIN=<your domain>`. Leave `LETSDUBIT_RELAY_UPSTREAM=host.docker.internal:7777` if the relay runs on the same server; change the port if you changed `LETSDUBIT_RELAY_PORT`.
3. Start the web client with HTTPS: `docker compose --profile https up -d --build`.
4. Open the ports: `sudo ufw allow 80/tcp && sudo ufw allow 443/tcp`. Close 7777 if only browsers and `wss://` clients connect: `sudo ufw delete allow 7777/tcp`.
5. Check it: `https://<domain>` opens the player page. The certificate is issued on first visit and renewed automatically.
6. In the desktop app, set the relay server to `wss://<domain>/relay`. The app's Copy link then gives players `https://<domain>/j/<code>`.

## Browser players on one computer

The web client passes /relay on to the relay, so browsers find it on the web client's own address. To try it without a domain: start both compose files, set the desktop app's relay server to `ws://localhost:8080/relay`, then Copy link gives `http://localhost:8080/j/<code>`. If the relay is not on this computer, set `LETSDUBIT_RELAY_UPSTREAM` in `deploy/web/.env` to its address, for example `relay.example.net:7777`.

On a home network without a domain, set `LETSDUBIT_DOMAIN` in `deploy/web/.env` to this computer's IP address (for example `192.168.1.134`) and start the `https` profile. Caddy makes its own certificate, so browsers warn once before they open the page. In the desktop app keep the relay server at `ws://localhost:8080/relay` and set the browser link base to `https://<that IP>`.

## Raspberry Pi with Cloudflare Tunnel

For a server at home with no ports opened on the router. Cloudflare serves HTTPS for your domain and sends traffic down a tunnel to the Pi. GitHub builds the images, so the Pi compiles nothing. The Pi runs two servers side by side: one for `main` and one for `dev`. Every push to either branch that passes CI is deployed to that branch's server through the same tunnel.

Players use `https://<domain>` in a browser and `wss://<domain>/relay` as the desktop app's relay (`<domain>` is the main or dev hostname). One tunnel route carries both, because the web client passes `/relay` on to the relay and tunnels carry WebSockets.

### The Pi

1. Use Raspberry Pi OS Lite (64-bit), or any 64-bit Linux on ARM. The images are ARM64 only.
2. Install Docker: `curl -fsSL https://get.docker.com | sudo sh`, then `sudo usermod -aG docker $USER`, and log in again.
3. Install cloudflared as a service with the command the Cloudflare dashboard shows when you create the tunnel (Zero Trust → Networks → Tunnels → Create a tunnel → Cloudflared → Debian, 64-bit ARM).
4. Get one clone per branch, each with its own `.env`, and start them (the images must exist first, see step 5):

   ```
   git clone -b main https://github.com/thezlodziej/letsdubit.git ~/letsdubit-main
   git clone -b dev https://github.com/thezlodziej/letsdubit.git ~/letsdubit-dev
   printf 'LETSDUBIT_BRANCH=main\nLETSDUBIT_WEB_PORT=8080\n' > ~/letsdubit-main/deploy/pi/.env
   printf 'LETSDUBIT_BRANCH=dev\nLETSDUBIT_WEB_PORT=8081\n' > ~/letsdubit-dev/deploy/pi/.env
   ~/letsdubit-main/deploy/pi/update.sh main
   ~/letsdubit-dev/deploy/pi/update.sh dev
   ```

   `LETSDUBIT_BRANCH` picks the images (`:main` or `:dev`) and names the compose project (`letsdubit-main`, `letsdubit-dev`). Each web client listens on its `LETSDUBIT_WEB_PORT` on `127.0.0.1` only, so the tunnel is the only way in, and ports 80 and 443 stay free for other apps (each gets its own hostname on the same tunnel). The relays have no port of their own.
5. The first time, the images need to exist: run the Publish workflow once (Actions → Publish → Run workflow). Then, on GitHub, open each package (`letsdubit-relay`, `letsdubit-web`) under your profile's Packages and set its visibility to Public in Package settings, so the Pi can pull them without logging in.

### The tunnel routes

In the tunnel's Public Hostname list (Published application routes in newer dashboards):

| Hostname | Service |
| --- | --- |
| `play.<domain>` | HTTP, `http://localhost:8080` (main) |
| `dev.<domain>` | HTTP, `http://localhost:8081` (dev) |
| `ssh.<domain>` | SSH, `ssh://localhost:22` (for deploys) |

In the domain's SSL/TLS → Edge Certificates, turn on Always Use HTTPS. Browsers only allow the microphone over HTTPS.

### Deploys from GitHub

The Publish workflow builds images tagged with the branch, logs in to `ssh.<domain>` with your Pi user's password through `cloudflared access ssh`, and runs `~/letsdubit-main/deploy/pi/update.sh <branch>`. That script pulls the branch's clone and images and restarts what changed. GitHub only runs Publish after CI if `publish.yml` is on `main`, so merge it to `main` once before relying on it.

Anyone with `cloudflared` can reach `ssh.<domain>`, so give the Pi user a long password nobody could guess. Logins through the tunnel all come from localhost, so tools like fail2ban can't tell attackers apart.

1. On the Pi, make sure password login is on (Raspberry Pi Imager turns it off when you pick key-only SSH): `sudo sshd -T | grep -i passwordauthentication` should print `passwordauthentication yes`. If not, `echo 'PasswordAuthentication yes' | sudo tee /etc/ssh/sshd_config.d/10-password.conf && sudo systemctl reload ssh`.
2. In the repository, open Settings → Secrets and variables → Actions:

   | Kind | Name | Value |
   | --- | --- | --- |
   | Secret | `PI_SSH_PASSWORD` | your Pi user's password |
   | Variable | `PI_SSH_HOST` | `ssh.<domain>` |
   | Variable | `PI_SSH_USER` | your user on the Pi |

3. Run the Publish workflow once by hand. Its deploy job ends with the list of running containers.

Until `PI_SSH_HOST` is set, the workflow publishes the images and skips the deploy. To update by hand, run `~/letsdubit-main/deploy/pi/update.sh main` (or `dev`) on the Pi. To SSH into the Pi yourself through the tunnel, use `cloudflared access ssh --hostname ssh.<domain>` as the ProxyCommand.

Optional, to keep `ssh.<domain>` closed to everyone but GitHub (and you): in Cloudflare Zero Trust, create a service token (Access → Service credentials → Service Tokens) and a self-hosted Access application for `ssh.<domain>` with a **Service Auth** policy that includes the token (plus an Allow policy with your email for your own logins). Then add the secrets `CF_ACCESS_CLIENT_ID` and `CF_ACCESS_CLIENT_SECRET` with the token's Client ID and Client Secret; the workflow uses them when they are set.

## Limits

The relay itself protects an online server, whatever is in front of it. One network (an IPv4 address or an IPv6 /64) can have 4 lobbies and 32 connections, open 60 connections at once and then 1 a second, and send 64 MB at once and then 4 MB a second. The server holds 200 lobbies and 1000 connections in all, and its container 1 GB of memory. A lobby closes after 15 minutes without a game. The numbers are in `server/relay/src/limits.rs`.

Behind a proxy, all players come from the proxy's address, so the relay reads theirs from a header. `LETSDUBIT_RELAY_IP_HEADER` names it: `CF-Connecting-IP` on the Pi behind the tunnel, `X-Forwarded-For` behind `deploy/web`. **If you move the Pi off Cloudflare, change it** in `deploy/pi/compose.yaml`: otherwise anyone can write that header and pretend to be another network. If the header is missing, only the limits for the whole server count.

Raspberry Pi OS may start with memory limits off (`docker info` then says "No memory limit support"). To turn them on, add `cgroup_enable=memory` to the line in `/boot/firmware/cmdline.txt` and restart the Pi.

An attack that fills the internet connection itself can only be stopped before it reaches the server, by the provider or a service such as Cloudflare.

## Connection drops

Clients send a small keepalive every 10 seconds. The relay drops a client it has not heard from for 30 seconds, so a player whose network died shows as disconnected. A host who drops keeps the lobby for 5 minutes and the app takes it back on its own.

## Change the port

The relay always listens on 7777 inside its container. `LETSDUBIT_RELAY_PORT` in `deploy/server/.env` decides the port on the server.

1. Set `LETSDUBIT_RELAY_PORT=9000` in `deploy/server/.env`.
2. `docker compose up -d` in `deploy/server` (recreates the container on the new port).
3. `sudo ufw allow 9000/tcp && sudo ufw delete allow 7777/tcp`.
4. Players use `ws://<server-ip>:9000`. With HTTPS, also set `LETSDUBIT_RELAY_UPSTREAM=host.docker.internal:9000` in `deploy/web/.env` and run `docker compose --profile https up -d` there.

The web client's ports work the same way: `LETSDUBIT_WEB_PORT`, `LETSDUBIT_HTTP_PORT` and `LETSDUBIT_HTTPS_PORT` in `deploy/web/.env`.

## Update

```
git pull
cd deploy/server && docker compose up -d --build
cd ../web && docker compose --profile https up -d --build
```

Lobbies live only in the relay's memory, so lobbies running at that moment end. The host's app says "This lobby closed"; the host hosts a new party and shares the new code.

## Stop

`docker compose down --rmi local` in each folder removes the containers and the images it built.
