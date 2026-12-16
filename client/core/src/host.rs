//! The host's side of a lobby, as a state machine without any I/O: the
//! runner feeds it events and carries out the `Effect`s it returns.

use letsdubit_protocol::{display_code, ClientFrame, ErrorCode, Payload, RelayFrame, Route, HOST};

use crate::game::{Character, GameMessage, Part, Person, Role};
use crate::ports::Codec;
use crate::profile::join_link;
use crate::session::{backoff, Effect, Session};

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

/// What the UI shows.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LobbyView {
    pub status: Status,
    /// As players see it: "KXR-428".
    pub code: Option<String>,
    pub join_link: Option<String>,
    pub players: Vec<Person>,
    /// The project's characters and who plays each (DUB-9).
    pub cast: Vec<Cast>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Cast {
    pub character: Character,
    pub part: Part,
}

pub struct HostSession<C: Codec> {
    install_id: String,
    relay_url: String,
    web_url: String,
    host_name: String,
    codec: C,
    status: Status,
    /// Code and host token once the relay made the lobby.
    lobby: Option<(String, String)>,
    players: Vec<Person>,
    cast: Vec<Cast>,
    attempt: usize,
}

impl<C: Codec> HostSession<C> {
    pub fn new(install_id: String, relay_url: String, host_name: String, codec: C) -> Self {
        Self { install_id, relay_url, web_url: String::new(), host_name, codec, status: Status::Idle, lobby: None, players: Vec::new(), cast: Vec::new(), attempt: 0 }
    }

    /// Where browser players open the join page (see profile::join_link).
    pub fn with_web_url(mut self, web_url: String) -> Self {
        self.web_url = web_url;
        self
    }

    /// The link base changed in Settings: an open party's link follows it.
    pub fn set_web_url(&mut self, web_url: String) {
        self.web_url = web_url;
    }

    pub fn view(&self) -> LobbyView {
        LobbyView {
            status: self.status,
            code: self.lobby.as_ref().map(|(c, _)| display_code(c)),
            join_link: self.lobby.as_ref().and_then(|(c, _)| join_link(&self.relay_url, &self.web_url, c)),
            players: self.players.clone(),
            cast: self.cast.clone(),
        }
    }

    /// A project was picked: its characters, each played by nobody yet. A
    /// character already in the cast keeps its part, so sending the same
    /// cast again changes nothing.
    pub fn set_cast(&mut self, characters: Vec<Character>) -> Vec<Effect> {
        let part = |id: &str| self.cast.iter().find(|c| c.character.id == id).map_or(Part::Nobody, |c| c.part.clone());
        self.cast = characters.into_iter().map(|character| Cast { part: part(&character.id), character }).collect();
        self.share()
    }

    /// Gives a character to someone. An unknown character changes nothing.
    pub fn assign(&mut self, character: &str, part: Part) -> Vec<Effect> {
        match self.cast.iter_mut().find(|c| c.character.id == character) {
            Some(c) => {
                c.part = part;
                self.share()
            }
            None => vec![],
        }
    }

    /// The lobby goes to the players only once there is one.
    fn share(&self) -> Vec<Effect> {
        if self.status == Status::Open { self.broadcast() } else { vec![] }
    }

    fn roles(&self) -> Vec<Role> {
        self.cast
            .iter()
            .map(|c| Role {
                name: c.character.name.clone(),
                colour: c.character.colour.clone(),
                lines: c.character.lines,
                played_by: match &c.part {
                    Part::Host => Some(self.host_name.clone()),
                    Part::Player(n) => Some(n.clone()),
                    Part::Nobody | Part::Original => None,
                },
            })
            .collect()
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

    /// Removes a player from the party (the relay tells them and frees the name).
    pub fn remove(&mut self, peer: u32) -> Vec<Effect> {
        if self.status == Status::Open && self.players.iter().any(|p| p.peer == peer) {
            vec![Effect::Send(ClientFrame::Kick { peer })]
        } else {
            vec![]
        }
    }

    /// Tells every player who is in the lobby.
    fn broadcast(&self) -> Vec<Effect> {
        let state = GameMessage::LobbyState { host_name: self.host_name.clone(), players: self.players.clone(), roles: self.roles() };
        let payload = Payload::Message(self.codec.encode(&state)).encode();
        vec![Effect::Send(ClientFrame::Send { to: Route::AllPlayers, payload })]
    }

    fn player_message(&mut self, from: u32, payload: &[u8]) -> Vec<Effect> {
        let Ok(Payload::Message(bytes)) = Payload::decode(payload) else { return vec![] };
        match self.codec.decode(&bytes) {
            Some(GameMessage::PlayerStatus { mic_ready }) => match self.players.iter_mut().find(|p| p.peer == from) {
                Some(p) => {
                    p.mic_ready = mic_ready;
                    self.broadcast()
                }
                None => vec![],
            },
            _ => vec![],
        }
    }
}

impl<C: Codec> Session for HostSession<C> {
    fn connected(&mut self) -> Vec<Effect> {
        match (self.status, &self.lobby) {
            (Status::Connecting, _) => vec![Effect::Send(ClientFrame::CreateLobby { install_id: self.install_id.clone(), host_name: self.host_name.clone() })],
            (Status::Reconnecting, Some((code, token))) => {
                vec![Effect::Send(ClientFrame::ResumeHost { code: code.clone(), host_token: token.clone() })]
            }
            _ => vec![],
        }
    }

    fn frame(&mut self, frame: RelayFrame) -> Vec<Effect> {
        match frame {
            RelayFrame::LobbyCreated { code, host_token } if self.status == Status::Connecting => {
                self.lobby = Some((code, host_token));
                self.status = Status::Open;
                vec![]
            }
            RelayFrame::HostResumed { players, .. } if self.status == Status::Reconnecting => {
                // Mic status comes again from each player when they hear HostBack.
                self.players = players
                    .into_iter()
                    .map(|p| Person { peer: p.peer, name: p.name, device: p.device, connected: p.connected, mic_ready: false })
                    .collect();
                self.status = Status::Open;
                self.attempt = 0;
                self.broadcast()
            }
            RelayFrame::PeerJoined { peer, name, device, .. } => {
                self.players.retain(|p| p.peer != peer);
                self.players.push(Person { peer, name, device, connected: true, mic_ready: false });
                self.players.sort_by_key(|p| p.peer);
                self.broadcast()
            }
            RelayFrame::PeerAway { peer } => {
                if let Some(p) = self.players.iter_mut().find(|p| p.peer == peer) {
                    p.connected = false;
                    p.mic_ready = false;
                }
                self.broadcast()
            }
            RelayFrame::PeerLeft { peer } => {
                // Someone who left (or was removed) frees their characters.
                if let Some(gone) = self.players.iter().find(|p| p.peer == peer).map(|p| p.name.clone()) {
                    for c in self.cast.iter_mut().filter(|c| c.part == Part::Player(gone.clone())) {
                        c.part = Part::Nobody;
                    }
                }
                self.players.retain(|p| p.peer != peer);
                self.broadcast()
            }
            RelayFrame::Deliver { from, payload } if from != HOST => self.player_message(from, &payload),
            RelayFrame::LobbyClosed | RelayFrame::Error(ErrorCode::NoSuchLobby | ErrorCode::BadToken) => {
                self.reset(Status::Closed);
                vec![Effect::Disconnect]
            }
            _ => vec![],
        }
    }

    fn connection_lost(&mut self) -> Vec<Effect> {
        match self.status {
            Status::Connecting => {
                self.status = Status::Unreachable;
                vec![]
            }
            Status::Open | Status::Reconnecting => {
                self.status = Status::Reconnecting;
                let wait = backoff(self.attempt);
                self.attempt += 1;
                vec![Effect::RetryAfter(wait)]
            }
            _ => vec![],
        }
    }

    fn retry_due(&mut self) -> Vec<Effect> {
        match self.status {
            Status::Reconnecting => vec![Effect::Connect(self.relay_url.clone())],
            _ => vec![],
        }
    }

    /// The host ends the party (the app is closing).
    fn leave(&mut self) -> Vec<Effect> {
        match self.status {
            Status::Connecting | Status::Open | Status::Reconnecting => {
                self.reset(Status::Idle);
                vec![Effect::Send(ClientFrame::Leave), Effect::Disconnect]
            }
            _ => vec![],
        }
    }
}
