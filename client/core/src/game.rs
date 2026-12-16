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

/// A character of the project being dubbed, as the host's lobby lists it (DUB-9).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Character {
    pub id: String,
    pub name: String,
    pub colour: String,
    pub lines: u32,
}

/// Who voices a character. Players are kept by name, so a rejoin keeps them.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Part {
    Nobody,
    Host,
    Player(String),
    /// The original voice stays.
    Original,
}

/// A character as every player sees it: `played_by` is a name, or None for
/// nobody yet or the original voice.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Role {
    pub name: String,
    pub colour: String,
    pub lines: u32,
    pub played_by: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum GameMessage {
    /// Host to all players, after every change in the lobby or the cast.
    LobbyState { host_name: String, players: Vec<Person>, roles: Vec<Role> },
    /// Player to host.
    PlayerStatus { mic_ready: bool },
}
