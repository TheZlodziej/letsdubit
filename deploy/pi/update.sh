#!/bin/sh
# Pulls this repository and the newest images, then restarts what changed.
# The Publish workflow runs it over SSH after each passing push to main
# (forced command in ~/.ssh/authorized_keys); it can also be run by hand.
set -eu
cd "$(dirname "$0")"
git pull --ff-only --quiet
docker compose pull --quiet
docker compose up -d --remove-orphans
docker image prune -f >/dev/null
docker compose ps
