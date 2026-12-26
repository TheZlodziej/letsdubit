# Builds the desktop app in Docker and exports only the installers.
# Used by tools/build-desktop.ps1 and tools/build-desktop.sh:
#   docker build -f deploy/desktop-build/Dockerfile --target linux   --output type=local,dest=dist/desktop/linux .
#   docker build -f deploy/desktop-build/Dockerfile --target windows --output type=local,dest=dist/desktop/windows .
# --output writes files only: no image or container is created.

# Linux build on Debian 12, so the AppImage runs on older distributions too.
FROM rust:1-bookworm AS toolchain-linux
RUN apt-get update && apt-get install -y --no-install-recommends \
      libwebkit2gtk-4.1-dev libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev \
      gstreamer1.0-plugins-base gstreamer1.0-plugins-good gstreamer1.0-libav patchelf \
      build-essential file xdg-utils \
    && rm -rf /var/lib/apt/lists/*
# The web app bundled as Local server's web app (tauri.web.json, DUB-44); wasm-bindgen as in Cargo.lock.
RUN rustup target add wasm32-unknown-unknown \
    && cargo install --locked wasm-bindgen-cli --version 0.2.130

# Windows cross-build on Debian 13: Tauri's installer script needs NSIS 3.09 or newer.
FROM rust:1-trixie AS toolchain-windows
RUN apt-get update && apt-get install -y --no-install-recommends nsis lld llvm clang \
    && rm -rf /var/lib/apt/lists/*
RUN rustup target add x86_64-pc-windows-msvc wasm32-unknown-unknown \
    && cargo install --locked cargo-xwin \
    && cargo install --locked wasm-bindgen-cli --version 0.2.130

FROM node:22-bookworm-slim AS node

FROM toolchain-linux AS source-linux
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /usr/local/lib/node_modules /usr/local/lib/node_modules
RUN ln -s ../lib/node_modules/corepack/dist/corepack.js /usr/local/bin/corepack && corepack enable
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY client/ui/package.json client/ui/
COPY client/web/package.json client/web/
COPY client/desktop/package.json client/desktop/
RUN --mount=type=cache,id=letsdubit-pnpm,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile --filter @letsdubit/desktop... --filter @letsdubit/web...
COPY Cargo.toml Cargo.lock ./
COPY client client
COPY shared shared
COPY server server
COPY tests/architecture tests/architecture
COPY tests/bot tests/bot

FROM toolchain-windows AS source-windows
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /usr/local/lib/node_modules /usr/local/lib/node_modules
RUN ln -s ../lib/node_modules/corepack/dist/corepack.js /usr/local/bin/corepack && corepack enable
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY client/ui/package.json client/ui/
COPY client/web/package.json client/web/
COPY client/desktop/package.json client/desktop/
RUN --mount=type=cache,id=letsdubit-pnpm,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile --filter @letsdubit/desktop... --filter @letsdubit/web...
COPY Cargo.toml Cargo.lock ./
COPY client client
COPY shared shared
COPY server server
COPY tests/architecture tests/architecture
COPY tests/bot tests/bot

FROM source-linux AS build-linux
# How whisper.cpp is built: without it the app closes while finding lines (DUB-117).
COPY .cargo .cargo
ENV APPIMAGE_EXTRACT_AND_RUN=1
# Where Copy browser link points (the web client); empty = the relay's server.
ARG LETSDUBIT_WEB_URL=""
ENV LETSDUBIT_WEB_URL=${LETSDUBIT_WEB_URL}
RUN --mount=type=cache,id=letsdubit-cargo-registry,target=/usr/local/cargo/registry \
    --mount=type=cache,id=letsdubit-target-linux,target=/repo/target \
    pnpm --filter @letsdubit/desktop exec tauri build --bundles appimage,deb --config src-tauri/tauri.web.json \
    && mkdir /out \
    && cp target/release/bundle/appimage/*.AppImage target/release/bundle/deb/*.deb /out/

FROM source-windows AS build-windows
ARG LETSDUBIT_WEB_URL=""
ENV LETSDUBIT_WEB_URL=${LETSDUBIT_WEB_URL}
RUN --mount=type=cache,id=letsdubit-cargo-registry-windows,target=/usr/local/cargo/registry \
    --mount=type=cache,id=letsdubit-xwin,target=/root/.cache/cargo-xwin \
    --mount=type=cache,id=letsdubit-target-windows,target=/repo/target \
    pnpm --filter @letsdubit/desktop exec tauri build --runner cargo-xwin \
      --target x86_64-pc-windows-msvc --bundles nsis --config src-tauri/tauri.web.json \
    && mkdir /out \
    && cp target/x86_64-pc-windows-msvc/release/bundle/nsis/*-setup.exe /out/

FROM scratch AS linux
COPY --from=build-linux /out/ /

FROM scratch AS windows
COPY --from=build-windows /out/ /
