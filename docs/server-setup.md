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
