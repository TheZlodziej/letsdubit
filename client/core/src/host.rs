//! The host's side of a lobby, as a state machine without any I/O: the
//! runner feeds it events and carries out the `Effect`s it returns.

use letsdubit_protocol::{display_code, ClientFrame, ErrorCode, Payload, RelayFrame, Route, HOST};

use crate::game::{Character, GameMessage, LineInfo, Part, Person, Role};
use letsdubit_protocol::chunk::split;
use std::collections::{BTreeMap, BTreeSet};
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
    /// Clips of this character's lines sent to its player (DUB-10).
    pub clips: ClipCount,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct ClipCount {
    pub sent: u32,
    pub failed: u32,
    pub total: u32,
}

/// A clip to make and send: this line, to this player (DUB-10).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Wanted {
    pub player: String,
    pub line: LineInfo,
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
    lines: Vec<LineInfo>,
    /// Line ids sent, per player name.
    sent: BTreeMap<String, BTreeSet<String>>,
    failed: BTreeSet<String>,
    next_file: u64,
    attempt: usize,
}

impl<C: Codec> HostSession<C> {
    pub fn new(install_id: String, relay_url: String, host_name: String, codec: C) -> Self {
        Self { install_id, relay_url, web_url: String::new(), host_name, codec, status: Status::Idle, lobby: None, players: Vec::new(), cast: Vec::new(), lines: Vec::new(), sent: BTreeMap::new(), failed: BTreeSet::new(), next_file: 1, attempt: 0 }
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
            cast: self.cast.iter().map(|c| Cast { clips: self.count(c), ..c.clone() }).collect(),
        }
    }

    fn count(&self, c: &Cast) -> ClipCount {
        let ids: Vec<&String> = self.lines.iter().filter(|l| l.character == c.character.id).map(|l| &l.id).collect();
        let sent = match &c.part {
            Part::Player(n) => self.sent.get(n).map_or(0, |s| ids.iter().filter(|i| s.contains(**i)).count()),
            _ => 0,
        };
        let failed = match &c.part {
            Part::Player(_) => ids.iter().filter(|i| self.failed.contains(**i)).count(),
            _ => 0,
        };
        ClipCount { sent: sent as u32, failed: failed as u32, total: ids.len() as u32 }
    }

    /// The picked project's lines (DUB-10).
    pub fn set_lines(&mut self, lines: Vec<LineInfo>) {
        self.lines = lines;
    }

    pub fn lines(&self) -> &[LineInfo] {
        &self.lines
    }

    fn connected_peer(&self, name: &str) -> Option<u32> {
        self.players.iter().find(|p| p.name == name && p.connected).map(|p| p.peer)
    }

    /// Clips not sent yet to a connected player, in line order.
    pub fn wanted(&self) -> Vec<Wanted> {
        if self.status != Status::Open {
            return vec![];
        }
        let mut out = Vec::new();
        for l in &self.lines {
            let Some(Part::Player(name)) = self.cast.iter().find(|c| c.character.id == l.character).map(|c| &c.part) else { continue };
            if self.connected_peer(name).is_none() || self.failed.contains(&l.id) || self.sent.get(name).is_some_and(|s| s.contains(&l.id)) {
                continue;
            }
            out.push(Wanted { player: name.clone(), line: l.clone() });
        }
        out
    }

    /// Sends a line's clip to the player who plays it: the announcement, then
    /// the pieces, to that player only. Nothing if they are away or do not
    /// play that line.
    pub fn send_clip(&mut self, player: &str, line: &str, lead_ms: u64, bytes: Vec<u8>) -> Vec<Effect> {
        let Some(peer) = (if self.status == Status::Open { self.connected_peer(player) } else { None }) else { return vec![] };
        let Some(l) = self.lines.iter().find(|l| l.id == line).cloned() else { return vec![] };
        let Some(c) = self.cast.iter().find(|c| c.character.id == l.character && c.part == Part::Player(player.to_string())) else { return vec![] };
        let character = c.character.name.clone();
        let file_id = self.next_file;
        self.next_file += 1;
        let to = Route::Peer(peer);
        let msg = GameMessage::Clip { line: l.clone(), character, lead_ms, file_id };
        let mut fx = vec![Effect::Send(ClientFrame::Send { to, payload: Payload::Message(self.codec.encode(&msg)).encode() })];
        fx.extend(split(file_id, &bytes).into_iter().map(|c| Effect::Send(ClientFrame::Send { to, payload: Payload::Chunk(c).encode() })));
        self.sent.entry(player.to_string()).or_default().insert(l.id);
        fx
    }

    /// The clip of this line could not be made; it is not wanted again until
    /// its character's part changes.
    pub fn clip_failed(&mut self, line: &str) {
        self.failed.insert(line.to_string());
    }

    /// A project was picked: its characters, each played by nobody yet. A
    /// character already in the cast keeps its part, so sending the same
    /// cast again changes nothing.
    pub fn set_cast(&mut self, characters: Vec<Character>) -> Vec<Effect> {
        let part = |id: &str| self.cast.iter().find(|c| c.character.id == id).map_or(Part::Nobody, |c| c.part.clone());
        self.cast = characters.into_iter().map(|character| Cast { part: part(&character.id), character, clips: ClipCount::default() }).collect();
        self.share()
    }

    /// Gives a character to someone. An unknown character changes nothing.
    pub fn assign(&mut self, character: &str, part: Part) -> Vec<Effect> {
        match self.cast.iter_mut().find(|c| c.character.id == character) {
            Some(c) => {
                c.part = part;
                let id = c.character.id.clone();
                let lines: Vec<String> = self.lines.iter().filter(|l| l.character == id).map(|l| l.id.clone()).collect();
                self.failed.retain(|f| !lines.contains(f));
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
                // Someone who comes back is sent their clips again (DUB-10).
                self.sent.remove(&name);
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
