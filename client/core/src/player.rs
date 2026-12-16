//! A player's side of a lobby, as a state machine without any I/O. Runs on
//! desktop and, compiled to WebAssembly, in the browser.

use letsdubit_protocol::{display_code, normalize_code, ClientFrame, Device, ErrorCode, PeerId, Payload, RelayFrame, Route, HOST};

use crate::game::{GameMessage, Person, Role};
use crate::ports::Codec;
use crate::session::{backoff, Effect, Session};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum JoinError {
    NameTaken,
    NameInvalid,
    NoSuchLobby,
    LobbyFull,
    /// The relay speaks another protocol version.
    Outdated,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EndReason {
    LobbyClosed,
    Kicked,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PlayerStatus {
    Idle,
    Connecting,
    Joined,
    Reconnecting,
    Unreachable,
    Refused(JoinError),
    Ended(EndReason),
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PlayerView {
    pub status: PlayerStatus,
    /// "KXR-428", as typed if it is not a valid code.
    pub code: String,
    pub name: String,
    pub me: Option<PeerId>,
    pub host_away: bool,
    pub host_name: Option<String>,
    pub people: Vec<Person>,
    /// Every character and who plays it (DUB-9).
    pub roles: Vec<Role>,
}

pub struct PlayerSession<C: Codec + Clone> {
    relay_url: String,
    code: Option<String>,
    typed_code: String,
    name: String,
    device: Device,
    codec: C,
    status: PlayerStatus,
    me: Option<PeerId>,
    host_away: bool,
    host_name: Option<String>,
    people: Vec<Person>,
    roles: Vec<Role>,
    mic_ready: bool,
    attempt: usize,
}

impl<C: Codec + Clone> PlayerSession<C> {
    pub fn new(relay_url: String, code: String, name: String, device: Device, codec: C) -> Self {
        Self {
            relay_url,
            code: normalize_code(&code),
            typed_code: code.trim().to_string(),
            name: name.trim().to_string(),
            device,
            codec,
            status: PlayerStatus::Idle,
            me: None,
            host_away: false,
            host_name: None,
            people: Vec::new(),
            roles: Vec::new(),
            mic_ready: false,
            attempt: 0,
        }
    }

    pub fn view(&self) -> PlayerView {
        PlayerView {
            status: self.status,
            code: self.code.as_deref().map(display_code).unwrap_or_else(|| self.typed_code.clone()),
            name: self.name.clone(),
            me: self.me,
            host_away: self.host_away,
            host_name: self.host_name.clone(),
            people: self.people.clone(),
            roles: self.roles.clone(),
        }
    }

    pub fn join(&mut self) -> Vec<Effect> {
        match self.status {
            PlayerStatus::Idle | PlayerStatus::Unreachable | PlayerStatus::Refused(_) | PlayerStatus::Ended(_) => {
                self.me = None;
                self.host_away = false;
                self.host_name = None;
                self.people.clear();
                self.roles.clear();
                self.attempt = 0;
                if self.code.is_none() {
                    self.status = PlayerStatus::Refused(JoinError::NoSuchLobby);
                    return vec![];
                }
                self.status = PlayerStatus::Connecting;
                vec![Effect::Connect(self.relay_url.clone())]
            }
            _ => vec![],
        }
    }

    /// Joins another party with this session (keeping the mic status), unless
    /// it is in one already.
    pub fn start(&mut self, relay_url: String, code: String, name: String) -> Vec<Effect> {
        if matches!(self.status, PlayerStatus::Connecting | PlayerStatus::Joined | PlayerStatus::Reconnecting) {
            return vec![];
        }
        let mic = self.mic_ready;
        *self = Self::new(relay_url, code, name, self.device, self.codec.clone());
        self.mic_ready = mic;
        self.join()
    }

    pub fn mic_ready(&self) -> bool {
        self.mic_ready
    }

    /// The mic works (or stopped working). Sent to the host once joined.
    pub fn set_mic_ready(&mut self, ready: bool) -> Vec<Effect> {
        self.mic_ready = ready;
        if self.status == PlayerStatus::Joined { self.status_to_host() } else { vec![] }
    }

    fn status_to_host(&self) -> Vec<Effect> {
        let msg = GameMessage::PlayerStatus { mic_ready: self.mic_ready };
        let payload = Payload::Message(self.codec.encode(&msg)).encode();
        vec![Effect::Send(ClientFrame::Send { to: Route::Host, payload })]
    }

    fn end(&mut self, why: EndReason) -> Vec<Effect> {
        self.status = PlayerStatus::Ended(why);
        self.me = None;
        vec![Effect::Disconnect]
    }

    fn refused(&mut self, code: ErrorCode) -> Vec<Effect> {
        let why = match code {
            ErrorCode::NameTaken => JoinError::NameTaken,
            ErrorCode::NameInvalid => JoinError::NameInvalid,
            ErrorCode::LobbyFull => JoinError::LobbyFull,
            ErrorCode::VersionMismatch => JoinError::Outdated,
            _ => JoinError::NoSuchLobby,
        };
        self.status = PlayerStatus::Refused(why);
        vec![Effect::Disconnect]
    }
}

impl<C: Codec + Clone> Session for PlayerSession<C> {
    fn connected(&mut self) -> Vec<Effect> {
        match (self.status, &self.code) {
            (PlayerStatus::Connecting | PlayerStatus::Reconnecting, Some(code)) => {
                vec![Effect::Send(ClientFrame::Join { code: code.clone(), name: self.name.clone(), device: self.device })]
            }
            _ => vec![],
        }
    }

    fn frame(&mut self, frame: RelayFrame) -> Vec<Effect> {
        match (self.status, frame) {
            (PlayerStatus::Connecting | PlayerStatus::Reconnecting, RelayFrame::Joined { peer, .. }) => {
                self.status = PlayerStatus::Joined;
                self.me = Some(peer);
                self.attempt = 0;
                if self.mic_ready { self.status_to_host() } else { vec![] }
            }
            (PlayerStatus::Connecting, RelayFrame::Error(code)) => self.refused(code),
            // The relay still holds our old connection: wait for it to notice, then try again.
            (PlayerStatus::Reconnecting, RelayFrame::Error(ErrorCode::NameTaken)) => {
                let mut fx = vec![Effect::Disconnect];
                fx.extend(self.connection_lost());
                fx
            }
            (PlayerStatus::Reconnecting, RelayFrame::Error(ErrorCode::NoSuchLobby)) => self.end(EndReason::LobbyClosed),
            (PlayerStatus::Reconnecting, RelayFrame::Error(code)) => self.refused(code),
            (_, RelayFrame::HostAway) => {
                self.host_away = true;
                vec![]
            }
            (PlayerStatus::Joined, RelayFrame::HostBack) => {
                self.host_away = false;
                if self.mic_ready { self.status_to_host() } else { vec![] }
            }
            (PlayerStatus::Joined | PlayerStatus::Reconnecting, RelayFrame::LobbyClosed) => self.end(EndReason::LobbyClosed),
            (PlayerStatus::Joined | PlayerStatus::Reconnecting, RelayFrame::Kicked) => self.end(EndReason::Kicked),
            (PlayerStatus::Joined, RelayFrame::Deliver { from: HOST, payload }) => {
                let Ok(Payload::Message(bytes)) = Payload::decode(&payload) else { return vec![] };
                if let Some(GameMessage::LobbyState { host_name, players, roles }) = self.codec.decode(&bytes) {
                    self.host_name = Some(host_name);
                    self.people = players;
                    self.roles = roles;
                }
                vec![]
            }
            _ => vec![],
        }
    }

    fn connection_lost(&mut self) -> Vec<Effect> {
        match self.status {
            PlayerStatus::Connecting => {
                self.status = PlayerStatus::Unreachable;
                vec![]
            }
            PlayerStatus::Joined | PlayerStatus::Reconnecting => {
                self.status = PlayerStatus::Reconnecting;
                let wait = backoff(self.attempt);
                self.attempt += 1;
                vec![Effect::RetryAfter(wait)]
            }
            _ => vec![],
        }
    }

    fn retry_due(&mut self) -> Vec<Effect> {
        match self.status {
            PlayerStatus::Reconnecting => vec![Effect::Connect(self.relay_url.clone())],
            _ => vec![],
        }
    }

    fn leave(&mut self) -> Vec<Effect> {
        match self.status {
            PlayerStatus::Connecting | PlayerStatus::Joined | PlayerStatus::Reconnecting => {
                self.status = PlayerStatus::Idle;
                self.me = None;
                vec![Effect::Send(ClientFrame::Leave), Effect::Disconnect]
            }
            _ => vec![],
        }
    }
}
