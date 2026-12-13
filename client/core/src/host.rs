//! The host's side of a lobby, as a state machine without any I/O: the
//! desktop app feeds it events and carries out the `Effect`s it returns.

use dubparty_protocol::{display_code, ClientFrame, ErrorCode, PlayerInfo, RelayFrame};
use std::time::Duration;

use crate::profile::join_link;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Status {
    Idle,
    Connecting,
    Open,
    Reconnecting,
    /// The first connection failed.
    Unreachable,
    /// The relay forgot the lobby.
    Closed,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Effect {
    Connect(String),
    Send(ClientFrame),
    /// Call `retry_due` after this long.
    RetryAfter(Duration),
    Disconnect,
}

/// What the UI shows.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LobbyView {
    pub status: Status,
    /// As players see it: "KXR-428".
    pub code: Option<String>,
    pub join_link: Option<String>,
    pub players: Vec<PlayerInfo>,
}

/// Waits between reconnect attempts.
const BACKOFF_SECS: [u64; 5] = [1, 2, 4, 8, 15];

pub struct HostSession {
    install_id: String,
    relay_url: String,
    status: Status,
    /// Code and host token once the relay made the lobby.
    lobby: Option<(String, String)>,
    players: Vec<PlayerInfo>,
    attempt: usize,
}

impl HostSession {
    pub fn new(install_id: String, relay_url: String) -> Self {
        Self { install_id, relay_url, status: Status::Idle, lobby: None, players: Vec::new(), attempt: 0 }
    }

    pub fn view(&self) -> LobbyView {
        LobbyView {
            status: self.status,
            code: self.lobby.as_ref().map(|(c, _)| display_code(c)),
            join_link: self.lobby.as_ref().map(|(c, _)| join_link(&self.relay_url, c)),
            players: self.players.clone(),
        }
    }

    fn reset(&mut self, status: Status) {
        self.status = status;
        self.lobby = None;
        self.players.clear();
        self.attempt = 0;
    }

    /// Host a party (also Try again and Host a new party).
    pub fn host(&mut self) -> Vec<Effect> {
        match self.status {
            Status::Idle | Status::Unreachable | Status::Closed => {
                self.reset(Status::Connecting);
                vec![Effect::Connect(self.relay_url.clone())]
            }
            _ => vec![],
        }
    }

    pub fn connected(&mut self) -> Vec<Effect> {
        match (self.status, &self.lobby) {
            (Status::Connecting, _) => vec![Effect::Send(ClientFrame::CreateLobby { install_id: self.install_id.clone() })],
            (Status::Reconnecting, Some((code, token))) => {
                vec![Effect::Send(ClientFrame::ResumeHost { code: code.clone(), host_token: token.clone() })]
            }
            _ => vec![],
        }
    }

    pub fn frame(&mut self, frame: RelayFrame) -> Vec<Effect> {
        match frame {
            RelayFrame::LobbyCreated { code, host_token } if self.status == Status::Connecting => {
                self.lobby = Some((code, host_token));
                self.status = Status::Open;
            }
            RelayFrame::HostResumed { players, .. } if self.status == Status::Reconnecting => {
                self.players = players;
                self.status = Status::Open;
                self.attempt = 0;
            }
            RelayFrame::PeerJoined { peer, name, device, .. } => {
                self.players.retain(|p| p.peer != peer);
                self.players.push(PlayerInfo { peer, name, device, connected: true });
                self.players.sort_by_key(|p| p.peer);
            }
            RelayFrame::PeerAway { peer } => {
                if let Some(p) = self.players.iter_mut().find(|p| p.peer == peer) {
                    p.connected = false;
                }
            }
            RelayFrame::PeerLeft { peer } => self.players.retain(|p| p.peer != peer),
            RelayFrame::LobbyClosed | RelayFrame::Error(ErrorCode::NoSuchLobby | ErrorCode::BadToken) => {
                self.reset(Status::Closed);
                return vec![Effect::Disconnect];
            }
            _ => {}
        }
        vec![]
    }

    pub fn connection_lost(&mut self) -> Vec<Effect> {
        match self.status {
            Status::Connecting => {
                self.status = Status::Unreachable;
                vec![]
            }
            Status::Open | Status::Reconnecting => {
                self.status = Status::Reconnecting;
                let wait = BACKOFF_SECS[self.attempt.min(BACKOFF_SECS.len() - 1)];
                self.attempt += 1;
                vec![Effect::RetryAfter(Duration::from_secs(wait))]
            }
            _ => vec![],
        }
    }

    pub fn retry_due(&mut self) -> Vec<Effect> {
        match self.status {
            Status::Reconnecting => vec![Effect::Connect(self.relay_url.clone())],
            _ => vec![],
        }
    }

    /// The host ends the party (the app is closing).
    pub fn leave(&mut self) -> Vec<Effect> {
        match self.status {
            Status::Connecting | Status::Open | Status::Reconnecting => {
                self.reset(Status::Idle);
                vec![Effect::Send(ClientFrame::Leave), Effect::Disconnect]
            }
            _ => vec![],
        }
    }
}
