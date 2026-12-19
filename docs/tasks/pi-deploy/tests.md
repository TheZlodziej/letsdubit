# Tests: Pi deploy over Cloudflare Tunnel (DUB-33)

| AC | Test | Where |
| --- | --- | --- |
| AC1 | web on `127.0.0.1:${LETSDUBIT_WEB_PORT:-8080}`; relay has no ports; `LETSDUBIT_RELAY_UPSTREAM=relay:7777`; ghcr.io images, no build; update.sh executable, pulls before `up -d` | tests/deploy/pi-deploy.test.ts |
| AC1 | Compose run with stand-in images (the real relay binary, Caddy with the web client's Caddyfile) on port 18090: page served, `ws://127.0.0.1:18090/relay` answers ping with pong | manual, during the build (no ARM images yet in CI) |
| AC2 | Publish follows CI on main; ARM runner; `linux/arm64`; image names match the compose file | tests/deploy/pi-deploy.test.ts |
| AC3 | deploy needs images, uses `cloudflared access ssh` with the service token variables; skipped without `PI_SSH_HOST` | tests/deploy/pi-deploy.test.ts |
| AC4 | images job only runs for successful CI runs of pushes in this repository | tests/deploy/pi-deploy.test.ts |
| AC5 | Raspberry Pi section mentions the route, `wss://<domain>/relay`, password secret, password login on, variables | tests/docs/server-setup.test.ts |

The workflow is also checked with actionlint 1.7.7.

Two stacks: both compose projects (`LETSDUBIT_BRANCH=main` on 8080, `dev` on 8081) ran at once with stand-in images; `/relay` on each answered pong; `update.sh foo` exits 2 with its usage line.
