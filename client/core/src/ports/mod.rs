//! Interfaces the core needs. Each library sits behind one of these,
//! implemented in its own folder under `client/adapters/`.

use crate::game::GameMessage;
use crate::profile::Profile;
use dubparty_protocol::{ClientFrame, RelayFrame};
use std::future::Future;
use std::io;

/// Keeps the profile between launches.
pub trait ProfileStore {
    fn load(&self) -> io::Result<Option<Profile>>;
    fn save(&self, profile: &Profile) -> io::Result<()>;
}

/// Unpredictable bytes (computer IDs).
pub trait Random {
    fn fill(&mut self, buf: &mut [u8]);
}

/// Opens a connection to the relay.
pub trait RelayConnector: Send + Sync + 'static {
    type Sender: FrameSender;
    type Receiver: FrameReceiver;
    fn connect(&self, url: &str) -> impl Future<Output = io::Result<(Self::Sender, Self::Receiver)>> + Send;
}

pub trait FrameSender: Send + 'static {
    fn send(&mut self, frame: ClientFrame) -> impl Future<Output = io::Result<()>> + Send;
    fn close(&mut self) -> impl Future<Output = ()> + Send;
}

pub trait FrameReceiver: Send + 'static {
    /// The next frame, or `None` once the connection is gone.
    fn recv(&mut self) -> impl Future<Output = Option<RelayFrame>> + Send;
}

/// Turns game messages into bytes and back (JSON on every platform).
pub trait Codec {
    fn encode(&self, message: &GameMessage) -> Vec<u8>;
    /// `None` for bytes that are not a message this version knows.
    fn decode(&self, bytes: &[u8]) -> Option<GameMessage>;
}
