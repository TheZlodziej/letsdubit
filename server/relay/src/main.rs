//! Relay composition root: reads config from the environment and picks the WebSocket adapter.
//!
//! Subcommands for the container: `health` checks the local relay answers,
//! `whoami` prints the numeric user id (the image has no shell).

use dubparty_relay::adapters::{random::OsRandom, ws::WsListener};
use dubparty_relay::rooms::{Hub, HOST_AWAY_LIMIT};
use std::net::TcpStream;
use std::process::ExitCode;

const DEFAULT_LISTEN: &str = "0.0.0.0:7777";

fn listen_addr() -> String {
    std::env::var("DUBPARTY_RELAY_LISTEN").unwrap_or_else(|_| DEFAULT_LISTEN.into())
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
    let listener = match WsListener::bind(&addr).await {
        Ok(l) => l,
        Err(e) => {
            eprintln!("relay: cannot listen on {addr}: {e}");
            return ExitCode::FAILURE;
        }
    };
    println!("relay: listening on {}", listener.local_addr());
    tokio::select! {
        _ = dubparty_relay::serve(listener, Hub::new(OsRandom, HOST_AWAY_LIMIT)) => {}
        _ = tokio::signal::ctrl_c() => println!("relay: stopping"),
    }
    ExitCode::SUCCESS
}
