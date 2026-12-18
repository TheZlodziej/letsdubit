#!/usr/bin/env bash
# Builds the Let's dub it! desktop app inside Docker and copies only the installers to dist/desktop/<os>/.
#   tools/build-desktop.sh             Linux and Windows
#   tools/build-desktop.sh --linux     AppImage + .deb
#   tools/build-desktop.sh --windows   NSIS setup .exe
#   tools/build-desktop.sh --web-url https://dub.example.net   where Copy browser link points
set -euo pipefail

usage() { echo "Usage: build-desktop.sh [--linux] [--windows] [--web-url URL]   (no OS flag builds both)"; }

linux=0 windows=0 web_url=""
while [ $# -gt 0 ]; do
  arg="$1"; shift
  case "$arg" in
    --web-url|-WebUrl) web_url="${1:-}"; shift || true ;;
    --linux|-Linux) linux=1 ;;
    --windows|-Windows) windows=1 ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown argument: $arg"; usage; exit 2 ;;
  esac
done
if [ "$linux" = 0 ] && [ "$windows" = 0 ]; then linux=1 windows=1; fi

root="$(cd "$(dirname "$0")/.." && pwd)"
targets=()
[ "$linux" = 1 ] && targets+=(linux)
[ "$windows" = 1 ] && targets+=(windows)

for os in "${targets[@]}"; do
  dest="$root/dist/desktop/$os"
  rm -rf "$dest"
  echo "Building $os installers..."
  if ! docker build -f "$root/deploy/desktop-build/Dockerfile" --target "$os" --build-arg "LETSDUBIT_WEB_URL=$web_url" --output "type=local,dest=$dest" "$root"; then
    rm -rf "$dest"
    echo "Build for $os failed."
    exit 1
  fi
  echo "Done: $dest"
  ls -1 "$dest" | sed 's/^/  /'
done
