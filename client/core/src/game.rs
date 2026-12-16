//! Messages between the host and players, carried inside the relay's
//! Send/Deliver frames. Encoded by a `Codec` (JSON on every platform).

use letsdubit_protocol::{Device, PeerId};

/// Someone in the lobby other than the host, as everyone sees them.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Person {
    pub peer: PeerId,
    pub name: String,
    pub device: Device,
    pub connected: bool,
    pub mic_ready: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum GameMessage {
    /// Host to all players, after every change in the lobby.
    LobbyState { host_name: String, players: Vec<Person> },
    /// Player to host.
    PlayerStatus { mic_ready: bool },
}
