#!/bin/sh
# Updates one branch's server: pulls its clone (~/letsdubit-<branch>) and newest images,
# then restarts what changed. Usage: update.sh main|dev
# The Publish workflow runs it over SSH after each passing push to main or dev
# (forced command in ~/.ssh/authorized_keys; the branch arrives as the SSH command).
set -eu
branch="${1:-${SSH_ORIGINAL_COMMAND:-}}"
case "$branch" in
  main|dev) ;;
  *) echo "usage: update.sh main|dev" >&2; exit 2 ;;
esac
cd "$HOME/letsdubit-$branch"
git pull --ff-only --quiet
cd deploy/pi
docker compose pull --quiet
docker compose up -d --remove-orphans
docker image prune -f >/dev/null
docker compose ps
