//! DubParty relay: forwards messages between a lobby's host and players and stores nothing.
//!
//! `ports` and `rooms` are standard-library only; `adapters` wrap libraries.

pub mod adapters;
pub mod ports;
pub mod rooms;

use ports::Listener;

/// Accepts clients forever, serving each on its own task.
pub async fn serve<L: Listener>(mut listener: L) {
    loop {
        match listener.accept().await {
            Ok(mut conn) => {
                tokio::spawn(async move { rooms::serve_connection(&mut conn).await });
            }
            Err(e) => eprintln!("relay: client failed to connect: {e}"),
        }
    }
}
