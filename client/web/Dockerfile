# Browser player: build the WebAssembly player core, then the static files,
# then serve them with Caddy. Build context: repository root.
FROM rust:1-bookworm AS wasm
WORKDIR /repo
RUN rustup target add wasm32-unknown-unknown
# Must match the wasm-bindgen version in client/wasm/Cargo.toml.
RUN --mount=type=cache,id=letsdubit-web-registry,target=/usr/local/cargo/registry \
    cargo install wasm-bindgen-cli --version 0.2.130 --locked
COPY . .
RUN --mount=type=cache,id=letsdubit-web-registry,target=/usr/local/cargo/registry \
    --mount=type=cache,id=letsdubit-web-target,target=/repo/target \
    cargo build -p letsdubit-wasm --release --locked --target wasm32-unknown-unknown \
    && wasm-bindgen --target web --out-dir /wasm target/wasm32-unknown-unknown/release/letsdubit_wasm.wasm

FROM node:22-alpine AS build
WORKDIR /repo
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY client/ui/package.json client/ui/
COPY client/web/package.json client/web/
COPY client/desktop/package.json client/desktop/
RUN --mount=type=cache,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile --filter @letsdubit/web...
COPY client/ui client/ui
COPY client/web client/web
COPY --from=wasm /wasm client/web/src/wasm
RUN pnpm --filter @letsdubit/web build

FROM caddy:2-alpine
COPY client/web/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /repo/client/web/dist /srv
EXPOSE 80
HEALTHCHECK --interval=10s --timeout=3s --retries=3 CMD wget -qO- http://127.0.0.1/ >/dev/null || exit 1
