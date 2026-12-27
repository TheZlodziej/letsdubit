//! Relay composition root: reads config from the environment and picks the WebSocket adapter.
//!
//! Subcommands for the container: `health` checks the local relay answers,
//! `whoami` prints the numeric user id (the image has no shell).

use letsdubit_relay::adapters::{random::OsRandom, ws::WsListener};
use letsdubit_relay::limits::Limits;
use letsdubit_relay::rooms::{Hub, HOST_AWAY_LIMIT};
use std::net::TcpStream;
use std::process::ExitCode;

/// IPv6 and IPv4 together (falls back to IPv4 alone without IPv6).
const DEFAULT_LISTEN: &str = "[::]:7777";

fn listen_addr() -> String {
    std::env::var("LETSDUBIT_RELAY_LISTEN").unwrap_or_else(|_| DEFAULT_LISTEN.into())
}

fn health() -> ExitCode {
    let port = listen_addr().rsplit(':').next().unwrap_or("7777").to_string();
    match TcpStream::connect(("127.0.0.1", port.parse().unwrap_or(7777))) {
        Ok(_) => ExitCode::SUCCESS,
        Err(_) => ExitCode::FAILURE,
    }
}

#[cfg(unix)]
fn whoami() -> ExitCode {
    unsafe extern "C" {
        fn getuid() -> u32;
    }
    // SAFETY: getuid has no preconditions and cannot fail.
    println!("{}", unsafe { getuid() });
    ExitCode::SUCCESS
}

#[cfg(not(unix))]
fn whoami() -> ExitCode {
    ExitCode::FAILURE
}

#[tokio::main]
async fn main() -> ExitCode {
    match std::env::args().nth(1).as_deref() {
        Some("health") => return health(),
        Some("whoami") => return whoami(),
        _ => {}
    }
    let addr = listen_addr();
    let ip_header = std::env::var("LETSDUBIT_RELAY_IP_HEADER").ok().filter(|h| !h.trim().is_empty());
    let listener = match WsListener::bind(&addr).await {
        Ok(l) => match &ip_header {
            Some(name) => l.with_ip_header(name.trim()),
            None => l,
        },
        Err(e) => {
            eprintln!("relay: cannot listen on {addr}: {e}");
            return ExitCode::FAILURE;
        }
    };
    println!("relay: listening on {}", listener.local_addr());
    match &ip_header {
        Some(name) => println!("relay: behind a proxy, a player's address is in {}", name.trim()),
        None => println!("relay: LETSDUBIT_RELAY_IP_HEADER isn't set, so players behind a proxy have no limit of their own"),
    }
    if listener.ipv6_off() {
        println!("relay: IPv6 is off on this computer, listening on IPv4 only");
    }
    tokio::select! {
        _ = letsdubit_relay::serve_limited(listener, Hub::new(OsRandom, HOST_AWAY_LIMIT), Limits::ONLINE) => {}
        _ = tokio::signal::ctrl_c() => println!("relay: stopping"),
    }
    ExitCode::SUCCESS
}
