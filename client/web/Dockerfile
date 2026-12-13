# Browser player: build the static files, then serve them with Caddy.
# Build context: repository root.
FROM node:22-alpine AS build
WORKDIR /repo
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY client/ui/package.json client/ui/
COPY client/web/package.json client/web/
COPY client/desktop/package.json client/desktop/
RUN --mount=type=cache,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile --filter @dubparty/web...
COPY client/ui client/ui
COPY client/web client/web
RUN pnpm --filter @dubparty/web build

FROM caddy:2-alpine
COPY client/web/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /repo/client/web/dist /srv
EXPOSE 80
HEALTHCHECK --interval=10s --timeout=3s --retries=3 CMD wget -qO- http://127.0.0.1/ >/dev/null || exit 1
