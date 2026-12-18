# Plan: Pi deploy over Cloudflare Tunnel (DUB-33)

| Module | Change |
| --- | --- |
| deploy/pi | `compose.yaml`: relay and web from ghcr.io, web on 127.0.0.1:8080, relay on the project network only. `.env.example`: `LETSDUBIT_WEB_PORT`. `update.sh`: git pull, compose pull, up -d, prune |
| .github/workflows/publish.yml | After CI succeeds on a push to main or dev (this repository only): build relay and web for linux/arm64 on `ubuntu-24.04-arm`, push `:<branch>` and `:<sha>` to ghcr.io; then, if `PI_SSH_HOST` is set, SSH through the tunnel with `cloudflared access ssh`, log in with the password (sshpass) and run `update.sh <branch>` |
| docs/server-setup.md | Raspberry Pi with Cloudflare Tunnel section |
| package.json | `yaml` dev dependency, for the tests to read the compose file and workflow |

Deviations:
- None in code. The Docker image builds don't run inside this build container (their download steps fail here), so the compose run used stand-in images built from the same relay binary and Caddyfile.
