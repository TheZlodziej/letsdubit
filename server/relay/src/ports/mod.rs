//! Interfaces the relay needs from the outside world. Standard library only.

use std::future::Future;
use std::io;
use std::net::{IpAddr, SocketAddr};

/// One message from a client.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Incoming {
    Text(String),
    Binary(Vec<u8>),
}

impl Incoming {
    /// In bytes.
    pub fn size(&self) -> usize {
        match self {
            Self::Text(t) => t.len(),
            Self::Binary(b) => b.len(),
        }
    }
}

/// One message to a client.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Outgoing {
    Text(String),
    Binary(Vec<u8>),
}

/// A connected client.
pub trait Connection: Send {
    /// Gets as far as knowing whose connection it is, where a proxy says so.
    fn open(&mut self) -> impl Future<Output = ()> + Send {
        async {}
    }
    /// Whose connection it is, for what one address may take (DUB-196): not a proxy's address. None while, or when,
    /// nobody knows.
    fn origin(&self) -> Option<IpAddr> {
        None
    }
    /// The next message, or `None` once the client is gone.
    fn recv(&mut self) -> impl Future<Output = Option<Incoming>> + Send;
    fn send(&mut self, msg: Outgoing) -> impl Future<Output = io::Result<()>> + Send;
    /// Says that nothing more comes, and waits until the client has read everything and hangs up too.
    fn close(&mut self) -> impl Future<Output = ()> + Send {
        async {}
    }
    /// Where the client connects from, when known.
    fn peer_addr(&self) -> Option<SocketAddr> {
        None
    }
}

/// Accepts new clients.
pub trait Listener: Send {
    type Conn: Connection + 'static;
    fn accept(&mut self) -> impl Future<Output = io::Result<Self::Conn>> + Send;
}

/// Unpredictable bytes for lobby codes and host tokens.
pub trait Random: Send {
    fn fill(&mut self, buf: &mut [u8]);
}
