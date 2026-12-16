# Let's dub it! relay. Build context: repository root.
FROM rust:1-bookworm AS build
WORKDIR /repo
COPY . .
RUN --mount=type=cache,id=dubparty-relay-registry,target=/usr/local/cargo/registry \
    --mount=type=cache,id=dubparty-relay-target,target=/repo/target \
    cargo build --release --locked -p dubparty-relay \
    && cp target/release/dubparty-relay /dubparty-relay

# No shell, no package manager, runs as an unprivileged user.
FROM gcr.io/distroless/cc-debian12:nonroot
COPY --from=build /dubparty-relay /dubparty-relay
EXPOSE 7777
HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=3 CMD ["/dubparty-relay", "health"]
ENTRYPOINT ["/dubparty-relay"]
