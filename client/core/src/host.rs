//! The host's side of a lobby, as a state machine without any I/O: the
//! runner feeds it events and carries out the `Effect`s it returns.

use letsdubit_protocol::{ClientFrame, ErrorCode, HOST, Payload, RelayFrame, Route, display_code};

use crate::game::{Character, GameMessage, LineInfo, Part, Person, Role};
use crate::ports::{Codec, TakeSink};
use crate::profile::join_link;
use crate::session::{Effect, Session, backoff};
use letsdubit_protocol::chunk::Assembler;
use letsdubit_protocol::chunk::split;
use std::collections::{BTreeMap, BTreeSet};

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
    /// The server holds one party and has one already (DUB-31).
    Taken,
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
    /// Recording has started (DUB-12).
    pub recording: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Cast {
    pub character: Character,
    pub part: Part,
    /// Clips of this character's lines sent to its player (DUB-10).
    pub clips: ClipCount,
    /// Lines of this character with a kept take (DUB-12).
    pub kept: u32,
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
    recording: bool,
    /// Lines with a kept take.
    kept: BTreeSet<String>,
    take_sink: Option<Box<dyn TakeSink + Send>>,
    /// Takes on their way, by sender and file id: the line, its start, the pieces.
    takes_in: BTreeMap<(u32, u64), (String, u64, Option<Assembler>)>,
    attempt: usize,
    /// The dubbed video and its subtitles (SRT, VTT), once exported (DUB-14).
    result: Option<std::sync::Arc<(Vec<u8>, String, String)>>,
}

impl<C: Codec> HostSession<C> {
    pub fn new(install_id: String, relay_url: String, host_name: String, codec: C) -> Self {
        Self {
            install_id,
            relay_url,
            web_url: String::new(),
            host_name,
            codec,
            status: Status::Idle,
            lobby: None,
            players: Vec::new(),
            cast: Vec::new(),
            lines: Vec::new(),
            sent: BTreeMap::new(),
            failed: BTreeSet::new(),
            next_file: 1,
            recording: false,
            kept: BTreeSet::new(),
            take_sink: None,
            takes_in: BTreeMap::new(),
            attempt: 0,
            result: None,
        }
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
            join_link: self
                .lobby
                .as_ref()
                .and_then(|(c, _)| join_link(&self.relay_url, &self.web_url, c)),
            players: self.players.clone(),
            cast: self
                .cast
                .iter()
                .map(|c| Cast {
                    clips: self.count(c),
                    kept: self.kept_of(&c.character.id),
                    ..c.clone()
                })
                .collect(),
            recording: self.recording,
        }
    }

    /// Where takes from players are kept (DUB-12); without it they are dropped.
    pub fn with_takes(mut self, sink: Box<dyn TakeSink + Send>) -> Self {
        self.take_sink = Some(sink);
        self
    }

    pub fn set_takes(&mut self, sink: Box<dyn TakeSink + Send>) {
        self.take_sink = Some(sink);
    }

    fn kept_of(&self, character: &str) -> u32 {
        self.lines
            .iter()
            .filter(|l| l.character == character && self.kept.contains(&l.id))
            .count() as u32
    }

    /// Recording starts for everyone (DUB-12).
    /// A new game forgets the last one's video (Jakub, 17 Dec 21:26).
    pub fn start_recording(&mut self) -> Vec<Effect> {
        self.recording = true;
        self.result = None;
        self.share()
    }

    /// Recording ends for everyone: the host left Record (DUB-26).
    pub fn stop_recording(&mut self) -> Vec<Effect> {
        self.recording = false;
        self.share()
    }

    /// The lines that already have a kept take (the host's own, from the project).
    pub fn set_kept(&mut self, lines: Vec<String>) -> Vec<Effect> {
        self.kept = lines.into_iter().collect();
        self.share()
    }

    /// The host kept (or dropped) a take of their own.
    pub fn kept(&mut self, line: &str, on: bool) -> Vec<Effect> {
        if on {
            self.kept.insert(line.to_string());
        } else {
            self.kept.remove(line);
        }
        self.share()
    }

    /// A piece of a take from a player; once it is whole, it is saved if that
    /// player plays the line.
    fn take_piece(&mut self, from: u32, c: letsdubit_protocol::chunk::Chunk) -> Vec<Effect> {
        let key = (from, c.file_id);
        let Some((_, _, pieces)) = self.takes_in.get_mut(&key) else {
            return vec![];
        };
        let a = pieces.get_or_insert_with(|| Assembler::new(&c));
        if a.add(c).is_err() || !a.missing().is_empty() {
            return vec![];
        }
        let (line, start_ms, pieces) = self.takes_in.remove(&key).expect("just found");
        let Ok(wav) = pieces.expect("just made").finish() else {
            return vec![];
        };
        let Some(name) = self
            .players
            .iter()
            .find(|p| p.peer == from)
            .map(|p| p.name.clone())
        else {
            return vec![];
        };
        let plays = self
            .lines
            .iter()
            .find(|l| l.id == line)
            .and_then(|l| self.cast.iter().find(|c| c.character.id == l.character))
            .is_some_and(|c| c.part == Part::Player(name));
        if !plays {
            return vec![];
        }
        match &self.take_sink {
            Some(sink) if sink.take(&line, start_ms, &wav).is_ok() => {
                self.kept.insert(line);
                self.share()
            }
            _ => vec![],
        }
    }

    fn count(&self, c: &Cast) -> ClipCount {
        let ids: Vec<&String> = self
            .lines
            .iter()
            .filter(|l| l.character == c.character.id)
            .map(|l| &l.id)
            .collect();
        let sent = match &c.part {
            Part::Player(n) => self
                .sent
                .get(n)
                .map_or(0, |s| ids.iter().filter(|i| s.contains(**i)).count()),
            _ => 0,
        };
        let failed = match &c.part {
            Part::Player(_) => ids.iter().filter(|i| self.failed.contains(**i)).count(),
            _ => 0,
        };
        ClipCount {
            sent: sent as u32,
            failed: failed as u32,
            total: ids.len() as u32,
        }
    }

    /// The picked project's lines (DUB-10).
    pub fn set_lines(&mut self, lines: Vec<LineInfo>) {
        self.lines = lines;
    }

    pub fn lines(&self) -> &[LineInfo] {
        &self.lines
    }

    fn connected_peer(&self, name: &str) -> Option<u32> {
        self.players
            .iter()
            .find(|p| p.name == name && p.connected)
            .map(|p| p.peer)
    }

    /// Clips not sent yet to a connected player, in line order.
    pub fn wanted(&self) -> Vec<Wanted> {
        if self.status != Status::Open {
            return vec![];
        }
        let mut out = Vec::new();
        for l in &self.lines {
            let Some(Part::Player(name)) = self
                .cast
                .iter()
                .find(|c| c.character.id == l.character)
                .map(|c| &c.part)
            else {
                continue;
            };
            if self.connected_peer(name).is_none()
                || self.failed.contains(&l.id)
                || self.sent.get(name).is_some_and(|s| s.contains(&l.id))
            {
                continue;
            }
            out.push(Wanted {
                player: name.clone(),
                line: l.clone(),
            });
        }
        out
    }

    /// Sends a line's clip to the player who plays it: the announcement, then
    /// the pieces, to that player only. Nothing if they are away or do not
    /// play that line.
    /// The dubbed video goes to everyone there, and to whoever joins later (DUB-14).
    pub fn share_result(&mut self, video: Vec<u8>, srt: String, vtt: String) -> Vec<Effect> {
        self.result = Some(std::sync::Arc::new((video, srt, vtt)));
        if self.status != Status::Open {
            return vec![];
        }
        let peers: Vec<_> = self
            .players
            .iter()
            .filter(|p| p.connected)
            .map(|p| p.peer)
            .collect();
        peers.into_iter().flat_map(|p| self.result_to(p)).collect()
    }

    fn result_to(&mut self, peer: u32) -> Vec<Effect> {
        let Some(r) = self.result.clone() else {
            return vec![];
        };
        let file_id = self.next_file;
        self.next_file += 1;
        let to = Route::Peer(peer);
        let pieces = split(file_id, &r.0);
        let msg = GameMessage::Result {
            file_id,
            pieces: pieces.len() as u32,
            srt: r.1.clone(),
            vtt: r.2.clone(),
        };
        let mut fx = vec![Effect::Send(ClientFrame::Send {
            to,
            payload: Payload::Message(self.codec.encode(&msg)).encode(),
        })];
        fx.extend(pieces.into_iter().map(|c| {
            Effect::Send(ClientFrame::Send {
                to,
                payload: Payload::Chunk(c).encode(),
            })
        }));
        fx
    }

    pub fn send_clip(
        &mut self,
        player: &str,
        line: &str,
        lead_ms: u64,
        bytes: Vec<u8>,
    ) -> Vec<Effect> {
        let Some(peer) = (if self.status == Status::Open {
            self.connected_peer(player)
        } else {
            None
        }) else {
            return vec![];
        };
        let Some(l) = self.lines.iter().find(|l| l.id == line).cloned() else {
            return vec![];
        };
        let Some(c) = self
            .cast
            .iter()
            .find(|c| c.character.id == l.character && c.part == Part::Player(player.to_string()))
        else {
            return vec![];
        };
        let character = c.character.name.clone();
        let file_id = self.next_file;
        self.next_file += 1;
        let to = Route::Peer(peer);
        let msg = GameMessage::Clip {
            line: l.clone(),
            character,
            lead_ms,
            file_id,
        };
        let mut fx = vec![Effect::Send(ClientFrame::Send {
            to,
            payload: Payload::Message(self.codec.encode(&msg)).encode(),
        })];
        fx.extend(split(file_id, &bytes).into_iter().map(|c| {
            Effect::Send(ClientFrame::Send {
                to,
                payload: Payload::Chunk(c).encode(),
            })
        }));
        self.sent
            .entry(player.to_string())
            .or_default()
            .insert(l.id);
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
        let part = |id: &str| {
            self.cast
                .iter()
                .find(|c| c.character.id == id)
                .map_or(Part::Nobody, |c| c.part.clone())
        };
        self.cast = characters
            .into_iter()
            .map(|character| Cast {
                part: part(&character.id),
                character,
                clips: ClipCount::default(),
                kept: 0,
            })
            .collect();
        self.share()
    }

    /// Gives a character to someone. An unknown character changes nothing.
    pub fn assign(&mut self, character: &str, part: Part) -> Vec<Effect> {
        match self.cast.iter_mut().find(|c| c.character.id == character) {
            Some(c) => {
                c.part = part;
                let id = c.character.id.clone();
                let lines: Vec<String> = self
                    .lines
                    .iter()
                    .filter(|l| l.character == id)
                    .map(|l| l.id.clone())
                    .collect();
                self.failed.retain(|f| !lines.contains(f));
                self.share()
            }
            None => vec![],
        }
    }

    /// The lobby goes to the players only once there is one.
    fn share(&self) -> Vec<Effect> {
        if self.status == Status::Open {
            self.broadcast()
        } else {
            vec![]
        }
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
                kept: self.kept_of(&c.character.id),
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
            Status::Idle | Status::Unreachable | Status::Closed | Status::Taken => {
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
        let state = GameMessage::LobbyState {
            host_name: self.host_name.clone(),
            players: self.players.clone(),
            roles: self.roles(),
            recording: self.recording,
        };
        let payload = Payload::Message(self.codec.encode(&state)).encode();
        vec![Effect::Send(ClientFrame::Send {
            to: Route::AllPlayers,
            payload,
        })]
    }

    fn player_message(&mut self, from: u32, payload: &[u8]) -> Vec<Effect> {
        let bytes = match Payload::decode(payload) {
            Ok(Payload::Message(b)) => b,
            Ok(Payload::Chunk(c)) => return self.take_piece(from, c),
            Err(_) => return vec![],
        };
        match self.codec.decode(&bytes) {
            Some(GameMessage::Take {
                line,
                start_ms,
                file_id,
            }) => {
                self.takes_in
                    .insert((from, file_id), (line, start_ms, None));
                vec![]
            }
            Some(GameMessage::PlayerStatus { mic_ready }) => {
                match self.players.iter_mut().find(|p| p.peer == from) {
                    Some(p) => {
                        p.mic_ready = mic_ready;
                        self.broadcast()
                    }
                    None => vec![],
                }
            }
            _ => vec![],
        }
    }
}

impl<C: Codec> Session for HostSession<C> {
    fn connected(&mut self) -> Vec<Effect> {
        match (self.status, &self.lobby) {
            (Status::Connecting, _) => vec![Effect::Send(ClientFrame::CreateLobby {
                install_id: self.install_id.clone(),
                host_name: self.host_name.clone(),
            })],
            (Status::Reconnecting, Some((code, token))) => {
                vec![Effect::Send(ClientFrame::ResumeHost {
                    code: code.clone(),
                    host_token: token.clone(),
                })]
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
                    .map(|p| Person {
                        peer: p.peer,
                        name: p.name,
                        device: p.device,
                        connected: p.connected,
                        mic_ready: false,
                    })
                    .collect();
                self.status = Status::Open;
                self.attempt = 0;
                self.broadcast()
            }
            RelayFrame::PeerJoined {
                peer, name, device, ..
            } => {
                // Someone who comes back is sent their clips again (DUB-10).
                self.sent.remove(&name);
                self.players.retain(|p| p.peer != peer);
                self.players.push(Person {
                    peer,
                    name,
                    device,
                    connected: true,
                    mic_ready: false,
                });
                self.players.sort_by_key(|p| p.peer);
                let mut fx = self.broadcast();
                fx.extend(self.result_to(peer));
                fx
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
                if let Some(gone) = self
                    .players
                    .iter()
                    .find(|p| p.peer == peer)
                    .map(|p| p.name.clone())
                {
                    for c in self
                        .cast
                        .iter_mut()
                        .filter(|c| c.part == Part::Player(gone.clone()))
                    {
                        c.part = Part::Nobody;
                    }
                }
                self.players.retain(|p| p.peer != peer);
                self.broadcast()
            }
            RelayFrame::Deliver { from, payload } if from != HOST => {
                self.player_message(from, &payload)
            }
            RelayFrame::Error(ErrorCode::LobbyExists) => {
                self.reset(Status::Taken);
                vec![Effect::Disconnect]
            }
            RelayFrame::LobbyClosed
            | RelayFrame::Error(ErrorCode::NoSuchLobby | ErrorCode::BadToken) => {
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
