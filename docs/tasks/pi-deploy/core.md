# Core: Pi deploy over Cloudflare Tunnel (DUB-33)

Core sentence: The owner runs the web client and relay on a Raspberry Pi behind a Cloudflare Tunnel, and every push to main or dev that passes CI is deployed to that branch's server there without logging in.

## Acceptance criteria

AC1 Given `deploy/pi`, when the owner runs `docker compose up -d`, then the web client answers on 127.0.0.1:8080 (port changeable with `LETSDUBIT_WEB_PORT`), `/relay` reaches the relay, and the relay publishes no port.
AC2 Given a push to main or dev whose CI passed, when Publish runs, then it builds linux/arm64 images of relay and web client and pushes them, tagged with the branch, to the image names the Pi compose file uses; `LETSDUBIT_BRANCH` picks the tag and the compose project name, so main (8080) and dev (8081) run side by side.
AC3 Given the deploy secrets are set, when the images are pushed, then the workflow runs `update.sh` on the Pi over SSH through the Cloudflare Tunnel (with a Cloudflare Access service token if one is set); without them, the deploy job is skipped.
AC4 Given a CI run that was not a push in this repository (e.g. a fork pull request), when it completes, then Publish does nothing.
AC5 Given the server guide, then it has a Raspberry Pi with Cloudflare Tunnel section: route, port 8080, `wss://<domain>/relay`, secrets, forced-command key, password login turned off, the optional Access service token.

## In scope

Pi compose file, update script, Publish workflow, guide section.

## Deferred to backlog

amd64 images for an x86 VPS (add the platform); rollback to a given commit (images are also tagged with the commit).

## Modules touched (rough)

deploy/pi, .github/workflows, docs/server-setup.md, tests/deploy.
