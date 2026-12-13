//! Interfaces the relay needs from the outside world. Standard library only.

use std::future::Future;
use std::io;

/// A message a client sent.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Incoming {
    Text(String),
    Binary(Vec<u8>),
}

/// A message for a client.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Outgoing {
    Text(String),
    Binary(Vec<u8>),
}

/// One connected client.
pub trait Connection: Send {
    /// Next message, or `None` once the client is gone.
    fn recv(&mut self) -> impl Future<Output = Option<Incoming>> + Send;
    /// Sends a message; an error means the client is gone.
    fn send(&mut self, msg: Outgoing) -> impl Future<Output = io::Result<()>> + Send;
}

/// Accepts new clients.
pub trait Listener: Send {
    type Conn: Connection + 'static;
    /// Waits for the next client. Errors are per-client and do not stop the relay.
    fn accept(&mut self) -> impl Future<Output = io::Result<Self::Conn>> + Send;
}
