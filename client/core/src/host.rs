//! The host's side of a lobby, as a state machine without any I/O: the
//! runner feeds it events and carries out the `Effect`s it returns.

use letsdubit_protocol::{display_code, ClientFrame, Device, ErrorCode, Payload, RelayFrame, Route, HOST};

use crate::id::Id;
use crate::game::{Character, GameMessage, LineInfo, NameError, Part, Person, Role};
use std::sync::Arc;
use std::collections::{BTreeMap, BTreeSet};
use std::time::Duration;
use crate::ports::{Codec, TakeSink};
use letsdubit_protocol::chunk::{Assembler, File};
use crate::player::NotKept;
use crate::profile::join_link;
use crate::session::{backoff, Effect, Session};
use crate::take::sent_bytes_max;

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
    /// The server runs another version of the app (DUB-74).
    Outdated,
    /// Too many lobbies or people from this network are on the server (DUB-196).
    TooMany,
    /// The server has no room for another lobby (DUB-196).
    ServerFull,
}

/// What the UI shows.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LobbyView {
    pub status: Status,
    /// As players see it: "KXR-428".
    pub code: Option<String>,
    pub join_link: Option<String>,
    pub players: Vec<Person>,
    /// Everyone the host has removed from this party (DUB-193).
    pub removed: Vec<u32>,
    /// The project's characters and who plays each (DUB-9).
    pub cast: Vec<Cast>,
    /// Recording has started (DUB-12).
    pub recording: bool,
    /// The host's name in the party (DUB-36).
    pub name: String,
    /// The last new name the relay refused (DUB-36).
    pub rename_error: Option<NameError>,
    /// Players can save the project (DUB-55).
    pub project_offered: bool,
    /// Who played each character in the game that is recorded, or was last: also who left since (DUB-127).
    pub played: Vec<(Id, Role)>,
    /// There was no room for the last take on this computer (DUB-148).
    pub disk_full: bool,
    /// Whether every player there has the dubbed video; None while there is none, or nobody to get it (DUB-157).
    pub result_sent: Option<bool>,
    /// Players who don't have all of the dubbed video yet, and how many percent of it they have (DUB-219).
    pub getting: Vec<(u32, u32)>,
    /// Players with kept takes on their way, and how many (DUB-219).
    pub sending: Vec<(u32, u32)>,
    /// Players who are recording a line right now (DUB-219).
    pub taking: Vec<u32>,
    /// The last export couldn't be sent to them (DUB-220).
    pub result_failed: bool,
    /// The server closes the lobby after this many seconds unless a game starts; 0: it closed it for that (DUB-196).
    pub closes_in: Option<u32>,
}

/// What another run of the app needs to go on with a party: a crash leaves it open on the server for a few minutes
/// (DUB-148).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct OpenParty {
    pub relay_url: String,
    pub code: String,
    pub host_token: String,
    pub host_name: String,
    /// Who was there, by the number and name the server has them under.
    pub people: Vec<(u32, String)>,
    pub cast: Vec<(Id, Part)>,
    /// The game being recorded, or whose Result is open.
    pub game: Option<OpenGame>,
    /// The players go back to the lobby: their game is lost.
    pub cancelled: bool,
}

/// What the host session knows of a game besides its takes, which are on disk.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct OpenGame {
    /// The number the players know it by: with the same one, they go on with it.
    pub number: u32,
    pub recording: bool,
    pub dubbed: Vec<Id>,
    /// Takes recorded for each line.
    pub tries: Vec<(Id, u32)>,
    /// Who recorded each kept take.
    pub takers: Vec<(Id, String)>,
    /// Who had each character when recording ended.
    pub played: Vec<(Id, Option<String>)>,
}

impl OpenParty {
    /// The game's takes are gone: only the party goes on.
    pub fn lose_game(&mut self) {
        self.cancelled = self.game.take().is_some_and(|g| g.recording) || self.cancelled;
    }
}

/// A character in a game: who played it, and with which lines (DUB-127).
#[derive(Debug, Clone, PartialEq, Eq)]
struct Played {
    character: Character,
    part: Option<String>,
    lines: Vec<Id>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Cast {
    pub character: Character,
    pub part: Part,
    /// Who had it in this recording and left; it keeps the original voice since, but for the takes they made (DUB-220).
    pub left: Option<String>,
    /// Clips of this character's lines sent to its player (DUB-10).
    pub clips: ClipCount,
    /// Lines of this character with a kept take (DUB-12).
    pub kept: u32,
    /// Takes recorded for this character's lines (DUB-36).
    pub takes: u32,
    /// In a game: lines of it that would keep the original voice if it ended now. None for a character that keeps it
    /// anyway (DUB-148).
    pub missing: u32,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct ClipCount {
    pub sent: u32,
    pub failed: u32,
    pub total: u32,
    /// Some failed because the player's disk is full (DUB-219).
    pub disk_full: bool,
}

/// A clip to make and send: this line, to this player (DUB-10).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Wanted {
    pub player: String,
    pub line: LineInfo,
    /// Goes up each time the player comes back, so a clip made before is made and sent again.
    pub round: u32,
}

pub struct HostSession<C: Codec> {
    install_id: String,
    relay_url: String,
    web_url: String,
    host_name: String,
    /// The picked project's name, for the players' lobby (DUB-36).
    project: String,
    /// The id it goes by in every copy of it (DUB-219).
    origin: String,
    rename_error: Option<NameError>,
    codec: C,
    status: Status,
    /// Code and host token once the relay made the lobby.
    lobby: Option<(String, String)>,
    players: Vec<Person>,
    cast: Vec<Cast>,
    lines: Vec<LineInfo>,
    /// Line ids sent, per player name.
    sent: BTreeMap<String, BTreeSet<Id>>,
    /// Lines whose clip can't be made, or couldn't be kept by its player, and why.
    failed: BTreeMap<Id, Option<NotKept>>,
    next_file: u64,
    recording: bool,
    /// Which game this is, so takes that come late don't land in the next one (DUB-121).
    game: u32,
    /// The host cancelled the last game (DUB-62).
    cancelled: bool,
    /// On the lobby, not on Progress, Record or Result (DUB-138).
    in_lobby: bool,
    /// The game's video is being made (DUB-196).
    exporting: bool,
    /// What the server last heard about the lobby waiting for a game (DUB-196).
    told_idle: Option<bool>,
    closes_in: Option<u32>,
    /// Lines with a kept take.
    kept: BTreeSet<Id>,
    /// The characters dubbed in this game, also those whose player left since (DUB-148).
    dubbed: BTreeSet<Id>,
    /// Who left this recording, by the character they had: theirs again if they come back and it's still free (DUB-169).
    left: BTreeMap<Id, String>,
    /// The players the host removed: they didn't leave, and don't get theirs back. Nobody gets their number again.
    removed: BTreeSet<u32>,
    /// There was no room for the last take (DUB-148).
    disk_full: bool,
    take_sink: Option<Box<dyn TakeSink + Send>>,
    /// Takes on their way, by sender and file id: the line, its start, the pieces.
    takes_in: BTreeMap<(u32, u64), (Id, u64, bool, Option<Assembler>)>,
    /// The players whose last takes may still be on their way since recording ended (DUB-119).
    finishing: BTreeSet<u32>,
    attempt: usize,
    /// The dubbed video and its subtitles (SRT, VTT), once exported (DUB-14).
    /// The last export, zipped, with its name and subtitles (DUB-14, Jakub 17 Dec 22:14), and its file id: the same
    /// each time it goes out, so a player who has it knows it (DUB-121).
    result: Option<(Arc<File>, String, String, String, u64)>,
    /// It couldn't be sent, and wasn't again since (DUB-220).
    result_failed: bool,
    /// What still waits to go to each player, in order, by file id. Pieces go a window at a time,
    /// one more as each arrives, so the relay never drops a player for a full queue (Jakub, 17 Dec 23:54).
    outgoing: BTreeMap<u32, std::collections::VecDeque<(u64, Waiting)>>,
    /// Pieces sent to each player that haven't arrived yet, by file id. They arrive in this order.
    in_flight: BTreeMap<u32, std::collections::VecDeque<u64>>,
    /// Frames that waited to be sent when the runner last said (DUB-157).
    waiting: usize,
    /// Pieces were held back because too many did.
    held: bool,
    /// The lobby changed while too many did, or too often: the players hear how it is once there is room.
    share_due: std::cell::Cell<bool>,
    /// How often they heard it since the last pause.
    shares: std::cell::Cell<u32>,
    /// The line each clip sent is of, by file id, to take back what hasn't gone yet (DUB-38).
    clip_files: BTreeMap<u64, Id>,
    /// Takes recorded for each line this game, for the stats at the end (DUB-36).
    tries: BTreeMap<Id, u32>,
    /// Who recorded the kept take of each line this game (DUB-127).
    takers: BTreeMap<Id, String>,
    /// The last game's cast, as it was when recording ended (DUB-127).
    played: Vec<Played>,
    /// The round each player's clips are made in, by name. A new one is one more than any before, so a name that comes
    /// back never gets a round whose clips were made and dropped (DUB-148).
    rounds: BTreeMap<String, u32>,
    /// The project file players may save, with its name, once the host allows it (DUB-55).
    project_file: Option<(Arc<File>, String)>,
    /// The file ids the project file went out under, to take back what hasn't gone yet.
    project_files: BTreeSet<u64>,
    /// Who the result was announced to. They may have some of it, so after a lost connection it waits for their answer (DUB-216).
    announced: BTreeSet<u32>,
    /// How many percent of the result whoever is away had when they went (DUB-219).
    lacking: BTreeMap<u32, u32>,
    /// What each player last said of their takes: how many are on their way, and whether they record one right now.
    their_takes: BTreeMap<u32, (u32, bool)>,
}

/// What waits to go to a player. A piece is cut out of its file only when it goes, so a file sent to everyone is in
/// memory once.
enum Waiting {
    Message(Vec<u8>),
    Piece(Arc<File>, u32),
    /// Nothing goes until the player says which piece of the result they need first (DUB-216).
    Answer,
}

/// Whether a write failed because the disk is full, or the user's share of it is.
pub fn no_room(e: &std::io::Error) -> bool {
    matches!(e.kind(), std::io::ErrorKind::StorageFull | std::io::ErrorKind::QuotaExceeded)
}

/// Pieces on their way to one player at most: 8 MB, well under the relay's 64-frame queue.
const WINDOW: usize = 32;

/// With this many frames waiting to be sent, 64 MB of pieces, nothing more is added until some went (DUB-157): a player
/// who says pieces arrived that didn't would have a whole file read into memory. A full party's windows are 224.
pub const OPEN_FRAMES: usize = 256;

/// With this many, players' requests aren't answered any more.
const FLOODED: usize = 4 * OPEN_FRAMES;

/// How often in a row the players hear how the lobby is, before a pause of `SHARE_PAUSE`: a player who announces takes
/// without end would have the relay drop the others, whose queues hold 64 frames (DUB-157).
const SHARES: u32 = 20;
const SHARE_PAUSE: Duration = Duration::from_millis(500);

/// More takes of one line than anyone records.
const TRIES_MAX: u32 = 9_999;

impl<C: Codec> HostSession<C> {
    pub fn new(install_id: String, relay_url: String, host_name: String, codec: C) -> Self {
        Self { install_id, relay_url, web_url: String::new(), host_name, project: String::new(), origin: String::new(), rename_error: None, codec, status: Status::Idle, lobby: None, players: Vec::new(), cast: Vec::new(), lines: Vec::new(), sent: BTreeMap::new(), failed: BTreeMap::new(), next_file: 1, recording: false, game: 0, cancelled: false, in_lobby: true, exporting: false, told_idle: None, closes_in: None, kept: BTreeSet::new(), dubbed: BTreeSet::new(), left: BTreeMap::new(), removed: BTreeSet::new(), disk_full: false, take_sink: None, takes_in: BTreeMap::new(), finishing: BTreeSet::new(), attempt: 0, result: None, result_failed: false, outgoing: BTreeMap::new(), in_flight: BTreeMap::new(), waiting: 0, held: false, share_due: Default::default(), shares: Default::default(), clip_files: BTreeMap::new(), tries: BTreeMap::new(), takers: BTreeMap::new(), played: Vec::new(), rounds: BTreeMap::new(), project_file: None, project_files: BTreeSet::new(), announced: BTreeSet::new(), lacking: BTreeMap::new(), their_takes: BTreeMap::new() }
    }

    /// Where browser players open the join page (see profile::join_link).
    pub fn with_web_url(mut self, web_url: String) -> Self {
        self.web_url = web_url;
        self
    }

    /// The number games are counted from: a random one, so a player's app never takes a game of another party for this
    /// one (DUB-123).
    pub fn counting_from(mut self, game: u32) -> Self {
        self.game = game;
        self
    }

    /// The next party after `last` (DUB-118): the picked project stays (DUB-9), and every character starts with its original
    /// voice, as the last party's players aren't here. Its rounds go on from the last one's, so clips made for a friend
    /// then are made again when they join this one.
    pub fn following(mut self, last: &Self) -> Self {
        self.lines = last.lines.clone();
        self.project = last.project.clone();
        self.origin = last.origin.clone();
        self.rounds = last.rounds.clone();
        self.exporting = last.exporting;
        self.cast = last.cast.iter().map(|c| Cast { part: Part::Original, ..c.clone() }).collect();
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
            removed: self.removed.iter().copied().collect(),
            cast: self.cast.iter().map(|c| Cast { left: self.left.get(&c.character.id).cloned(), clips: self.count(c), kept: self.kept_of(&c.character.id), takes: self.takes_of(&c.character.id), missing: self.missing_of(&c.character.id), ..c.clone() }).collect(),
            recording: self.recording,
            name: self.host_name.clone(),
            rename_error: self.rename_error,
            project_offered: self.project_file.is_some(),
            played: self.played(),
            disk_full: self.disk_full,
            result_sent: self.result_sent(),
            getting: self.getting(),
            sending: self.their_takes.iter().filter(|(_, t)| self.recording && t.0 > 0).map(|(p, t)| (*p, t.0)).collect(),
            taking: self.their_takes.iter().filter(|(_, t)| self.recording && t.1).map(|(p, _)| *p).collect(),
            result_failed: self.result_failed,
            closes_in: self.closes_in,
        }
    }

    /// The server closes a lobby that waits too long for a game (DUB-196), so it hears when this one starts and stops
    /// waiting. It doesn't wait while the players' video is being made or is on its way to them.
    fn tell_idle(&mut self) -> Option<Effect> {
        let on = self.in_lobby && !self.recording && !self.exporting && self.result_sent() != Some(false);
        if self.status != Status::Open || self.told_idle.replace(on) == Some(on) {
            return None;
        }
        Some(Effect::Send(ClientFrame::Idle { on }))
    }

    /// The game's video is being made, or no longer (DUB-196).
    pub fn set_exporting(&mut self, on: bool) -> Vec<Effect> {
        self.exporting = on;
        self.tell_idle().into_iter().collect()
    }

    fn result_sent(&self) -> Option<bool> {
        let id = self.result.as_ref()?.4;
        let peers = self.connected_peers();
        let coming = |p: &u32| self.outgoing.get(p).is_some_and(|q| q.iter().any(|(f, _)| *f == id)) || self.in_flight.get(p).is_some_and(|q| q.contains(&id));
        (self.status == Status::Open && !peers.is_empty()).then(|| !peers.iter().any(coming))
    }

    /// Who doesn't have all of the result yet, and how many percent they have (DUB-219).
    fn getting(&self) -> Vec<(u32, u32)> {
        let Some((file, .., id)) = &self.result else { return vec![] };
        let got = |p: &Person| {
            if !p.connected {
                return self.lacking.get(&p.peer).copied();
            }
            // Back, and still to say how much of it they have: as much as they had.
            if self.outgoing.get(&p.peer).into_iter().flatten().any(|(f, w)| f == id && matches!(w, Waiting::Answer)) {
                return Some(self.lacking.get(&p.peer).copied().unwrap_or(100));
            }
            let waiting = self.outgoing.get(&p.peer).into_iter().flatten().filter(|(f, _)| f == id).map(|(_, w)| w);
            let flying = self.in_flight.get(&p.peer).into_iter().flatten().filter(|f| *f == id).count();
            let (mut left, mut any) = (flying as u64, flying > 0);
            for w in waiting {
                any = true;
                left += u64::from(matches!(w, Waiting::Piece(..)));
            }
            let all = u64::from(file.count()).max(1);
            any.then(|| (all.saturating_sub(left) * 100 / all) as u32)
        };
        self.players.iter().filter_map(|p| Some((p.peer, got(p)?))).collect()
    }

    /// Before what is on its way to a player is forgotten: how much of the result they have.
    fn note_lacking(&mut self) {
        self.lacking = self.getting().into_iter().collect();
    }

    /// The picked project's name, shown to the players (DUB-36).
    pub fn set_project(&mut self, name: String) -> Vec<Effect> {
        self.project = name;
        self.share()
    }

    /// The id the picked project goes by in every copy of it; players hear it with its name.
    pub fn set_origin(&mut self, origin: String) {
        self.origin = origin;
    }

    pub fn project(&self) -> &str {
        &self.project
    }

    /// A new name for the host (DUB-36). In a party the relay checks it first; otherwise it is
    /// just the name the next party starts with.
    pub fn rename(&mut self, name: &str) -> Vec<Effect> {
        let name = name.trim().to_string();
        self.rename_error = None;
        if self.status == Status::Open {
            return vec![Effect::Send(ClientFrame::Rename { name })];
        }
        if !name.is_empty() {
            self.host_name = name;
        }
        vec![]
    }

    /// Where takes from players are kept (DUB-12); without it they are dropped.
    pub fn with_takes(mut self, sink: Box<dyn TakeSink + Send>) -> Self {
        self.take_sink = Some(sink);
        self
    }

    pub fn set_takes(&mut self, sink: Box<dyn TakeSink + Send>) {
        self.take_sink = Some(sink);
    }

    fn takes_of(&self, character: &Id) -> u32 {
        self.lines.iter().filter(|l| l.character == *character).map(|l| self.tries.get(&l.id).copied().unwrap_or(0)).sum()
    }

    /// The host recorded a take of their own (DUB-36).
    pub fn tried(&mut self, line: Id) -> Vec<Effect> {
        *self.tries.entry(line).or_default() += 1;
        self.share()
    }

    fn kept_of(&self, character: &Id) -> u32 {
        self.lines.iter().filter(|l| l.character == *character && self.kept.contains(&l.id)).count() as u32
    }

    /// The takes that will be used count, whoever made them, also one still coming in (DUB-148).
    fn missing_of(&self, character: &Id) -> u32 {
        if !self.recording || !self.dubbed.contains(character) {
            return 0;
        }
        let coming = |line: &Id| self.takes_in.values().any(|t| t.0 == *line);
        self.lines.iter().filter(|l| l.character == *character && !self.kept.contains(&l.id) && !coming(&l.id)).count() as u32
    }

    /// Recording starts for everyone (DUB-12).
    /// A new game forgets the last one's video (Jakub, 17 Dec 21:26).
    /// Not while a connected player is still in the last one (DUB-49), nor before everyone has its video (DUB-219).
    pub fn start_recording(&mut self) -> Vec<Effect> {
        if self.players.iter().any(|p| p.connected && !p.in_lobby) || !self.getting().is_empty() {
            return vec![];
        }
        self.recording = true;
        self.cancelled = false;
        self.finishing.clear();
        self.drop_result();
        // The next game takes the project back; the host allows it again after it (DUB-55).
        let mut fx = self.withdraw_project();
        fx.extend(self.next_game());
        // Every game starts clean (Jakub, 17 Dec 22:24); the app cleared the project's takes too.
        self.kept.clear();
        self.tries.clear();
        self.takers.clear();
        self.played.clear();
        self.left.clear();
        self.dubbed = self.cast.iter().filter(|c| c.part != Part::Original).map(|c| c.character.id).collect();
        fx.extend(self.disk(false));
        fx.extend(self.share());
        fx
    }

    /// Whether there was room for the last take. The players hear when that changes (DUB-148).
    pub fn disk(&mut self, full: bool) -> Vec<Effect> {
        if std::mem::replace(&mut self.disk_full, full) == full || self.status != Status::Open {
            return vec![];
        }
        vec![self.disk_to(Route::AllPlayers)]
    }

    fn disk_to(&self, to: Route) -> Effect {
        self.tell(to, &GameMessage::HostDisk { full: self.disk_full })
    }

    /// The host started another game or left the last one: who played in a party that is over doesn't matter any more
    /// (DUB-148).
    pub fn forget_game(&mut self) {
        if self.status == Status::Closed {
            self.played.clear();
        }
    }

    /// The host went back to the lobby, or left it for a game: the players are told (DUB-138).
    pub fn set_in_lobby(&mut self, here: bool) -> Vec<Effect> {
        if std::mem::replace(&mut self.in_lobby, here) == here { vec![] } else { self.share() }
    }

    /// The takes of the game until now don't count any more, also those still on their way (DUB-121).
    fn next_game(&mut self) -> Vec<Effect> {
        self.game = self.game.wrapping_add(1);
        self.takes_in.clear();
        self.their_takes.clear();
        if self.status == Status::Open { vec![self.game_to(Route::AllPlayers)] } else { vec![] }
    }

    fn game_to(&self, to: Route) -> Effect {
        self.tell(to, &GameMessage::Game { number: self.game })
    }

    /// Recording ends for everyone: the host left Record (DUB-26).
    pub fn stop_recording(&mut self) -> Vec<Effect> {
        if self.recording {
            self.played = self.playing();
            self.recording = false;
            self.left.clear();
            if self.status == Status::Open {
                self.finishing = self.connected_peers().into_iter().collect();
            }
        }
        self.cancelled = false;
        let mut fx = self.share();
        fx.extend(self.played_to(Route::AllPlayers));
        fx
    }

    /// The cast as it is now.
    fn playing(&self) -> Vec<Played> {
        let lines = |c: &Id| self.lines.iter().filter(|l| l.character == *c).map(|l| l.id).collect();
        self.cast.iter().map(|c| Played { character: c.character.clone(), part: self.name_of(&c.part), lines: lines(&c.character.id) }).collect()
    }

    /// Who played each character: everyone with a kept take, then whoever has it.
    fn played(&self) -> Vec<(Id, Role)> {
        let role = |p: &Played| {
            let mut names: Vec<&String> = Vec::new();
            for name in p.lines.iter().filter_map(|l| self.takers.get(l)).chain(&p.part) {
                if !names.contains(&name) {
                    names.push(name);
                }
            }
            Role {
                name: p.character.name.clone(),
                colour: p.character.colour.clone(),
                lines: p.character.lines,
                played_by: (!names.is_empty()).then(|| names.into_iter().map(String::as_str).collect::<Vec<_>>().join(", ")),
                left: None,
                kept: p.lines.iter().filter(|l| self.takers.contains_key(l)).count() as u32,
                takes: p.lines.iter().filter_map(|l| self.tries.get(l)).sum(),
            }
        };
        let game = if self.recording { &self.playing() } else { &self.played };
        game.iter().map(|p| (p.character.id, role(p))).collect()
    }

    /// Tells players who played whom in the game that ended.
    fn played_to(&self, to: Route) -> Vec<Effect> {
        if self.recording || self.played.is_empty() || self.status != Status::Open {
            return vec![];
        }
        vec![self.tell(to, &GameMessage::Played { roles: self.played().into_iter().map(|p| p.1).collect() })]
    }

    fn name_of(&self, part: &Part) -> Option<String> {
        match part {
            Part::Host => Some(self.host_name.clone()),
            Part::Player(n) => Some(n.clone()),
            Part::Original => None,
        }
    }

    /// Takes kept before recording ended may still be on their way (DUB-119).
    pub fn takes_coming(&self) -> bool {
        !self.finishing.is_empty()
    }

    /// One of them has come in part.
    pub fn take_arriving(&self) -> bool {
        self.takes_in.keys().any(|(peer, _)| self.finishing.contains(peer))
    }

    /// The host left the game before its end: recording stops and the players go back to the lobby (DUB-62).
    pub fn cancel_game(&mut self) -> Vec<Effect> {
        if !self.recording {
            return vec![];
        }
        self.recording = false;
        self.cancelled = true;
        self.takers.clear();
        let mut fx = self.next_game();
        fx.extend(self.share());
        fx
    }

    /// The lines that already have a kept take (the host's own, from the project).
    pub fn set_kept(&mut self, lines: Vec<Id>) -> Vec<Effect> {
        self.kept = lines.into_iter().collect();
        self.share()
    }

    /// The host kept (or dropped) a take of their own.
    pub fn kept(&mut self, line: Id, on: bool) -> Vec<Effect> {
        if on {
            self.kept.insert(line);
            self.takers.insert(line, self.host_name.clone());
        } else {
            self.kept.remove(&line);
            self.takers.remove(&line);
        }
        self.share()
    }

    /// A piece of a take from a player; once it is whole, the player hears it's in, and it is saved if they play the line.
    fn take_piece(&mut self, from: u32, c: letsdubit_protocol::chunk::Chunk) -> Vec<Effect> {
        let key = (from, c.file_id);
        let Some((line, _, _, pieces)) = self.takes_in.get_mut(&key) else { return vec![] };
        if pieces.is_none() {
            let line = *line;
            let longest = self.lines.iter().find(|l| l.id == line).map_or(0, |l| l.end_ms.saturating_sub(l.start_ms));
            if c.total_size > sent_bytes_max(longest) {
                self.takes_in.remove(&key);
                return vec![self.tell(Route::Peer(from), &GameMessage::TakeIn { file_id: key.1 }), self.tell(Route::Peer(from), &GameMessage::TakeLost { line })];
            }
        }
        let Some((_, _, _, pieces)) = self.takes_in.get_mut(&key) else { return vec![] };
        let a = pieces.get_or_insert_with(|| Assembler::new(&c));
        if a.add(c).is_err() || !a.complete() {
            return vec![];
        }
        let (line, start_ms, normalize, pieces) = self.takes_in.remove(&key).expect("just found");
        let mut fx = vec![self.tell(Route::Peer(from), &GameMessage::TakeIn { file_id: key.1 })];
        if let Ok(wav) = pieces.expect("just made").finish() {
            fx.extend(self.save_take(from, line, start_ms, &wav, normalize));
        }
        fx
    }

    fn plays(&self, name: &str, line: &Id) -> bool {
        let line = self.lines.iter().find(|l| l.id == *line);
        line.and_then(|l| self.cast.iter().find(|c| c.character.id == l.character)).is_some_and(|c| matches!(&c.part, Part::Player(n) if n == name))
    }

    fn save_take(&mut self, from: u32, line: Id, start_ms: u64, wav: &[u8], normalize: bool) -> Vec<Effect> {
        let Some(name) = self.players.iter().find(|p| p.peer == from).map(|p| p.name.clone()) else { return vec![] };
        if !self.plays(&name, &line) {
            return vec![];
        }
        let Some(sink) = &self.take_sink else { return vec![] };
        match sink.take(&line, start_ms, wav, normalize) {
            Ok(()) => {
                self.kept.insert(line);
                self.takers.insert(line, name);
                let mut fx = self.disk(false);
                fx.extend(self.share());
                if !self.share_due.get() {
                    fx.extend(self.played_to(Route::AllPlayers));
                }
                fx
            }
            Err(e) => {
                let mut fx = vec![self.tell(Route::Peer(from), &GameMessage::TakeLost { line })];
                fx.extend(self.disk(no_room(&e)));
                fx
            }
        }
    }

    /// The lines whose clips aren't all in yet for this player: some of each still waits here or is on its way (DUB-216).
    fn clips_coming(&self, name: &str) -> BTreeSet<Id> {
        let Some(peer) = self.connected_peer(name) else { return BTreeSet::new() };
        let waiting = self.outgoing.get(&peer).into_iter().flatten().map(|(id, _)| id);
        let flying = self.in_flight.get(&peer).into_iter().flatten();
        waiting.chain(flying).filter_map(|id| self.clip_files.get(id).copied()).collect()
    }

    fn count(&self, c: &Cast) -> ClipCount {
        let ids: Vec<&Id> = self.lines.iter().filter(|l| l.character == c.character.id).map(|l| &l.id).collect();
        let sent = match &c.part {
            Part::Player(n) => {
                let coming = self.clips_coming(n);
                self.sent.get(n).map_or(0, |s| ids.iter().filter(|i| s.contains(**i) && !coming.contains(**i)).count())
            }
            _ => 0,
        };
        let failed: Vec<_> = match &c.part {
            Part::Player(_) => ids.iter().filter_map(|i| self.failed.get(*i)).collect(),
            _ => vec![],
        };
        ClipCount { sent: sent as u32, failed: failed.len() as u32, total: ids.len() as u32, disk_full: failed.contains(&&Some(NotKept::DiskFull)) }
    }

    /// The picked project's lines (DUB-10). Clips of lines that changed are made and sent again (DUB-122).
    pub fn set_lines(&mut self, lines: Vec<LineInfo>) {
        let changed: Vec<Id> = self.lines.iter().filter(|l| !lines.contains(l)).map(|l| l.id).collect();
        self.lines = lines;
        self.send_again(&changed);
    }

    /// The project's video was cut: every clip is made from the new one (DUB-122).
    pub fn video_changed(&mut self) {
        let all: Vec<Id> = self.lines.iter().map(|l| l.id).collect();
        self.send_again(&all);
    }

    fn send_again(&mut self, lines: &[Id]) {
        if lines.is_empty() {
            return;
        }
        self.failed.retain(|f, _| !lines.contains(f));
        for name in self.players.iter().map(|p| p.name.clone()).collect::<Vec<_>>() {
            self.take_back(&name, lines);
        }
    }

    /// Tells a player which lines they play, so they drop the clips of any other (DUB-122). Nothing before a project
    /// with lines is picked.
    fn lines_to(&self, player: &Person) -> Option<Effect> {
        if self.lines.is_empty() {
            return None;
        }
        let part = Part::Player(player.name.clone());
        let plays = |l: &&LineInfo| self.cast.iter().any(|c| c.character.id == l.character && c.part == part);
        Some(self.tell(Route::Peer(player.peer), &GameMessage::YourLines { lines: self.lines.iter().filter(plays).map(|l| l.id).collect() }))
    }

    fn lines_to_all(&self) -> Vec<Effect> {
        self.players.iter().filter(|p| p.connected).filter_map(|p| self.lines_to(p)).collect()
    }

    /// Tells a player which of their lines have a kept take in this game (DUB-123): a reloaded page or a restarted app
    /// doesn't know its takes any more. Nothing when there are none.
    fn kept_to(&self, player: &Person) -> Option<Effect> {
        let part = Part::Player(player.name.clone());
        let theirs = |l: &&LineInfo| self.kept.contains(&l.id) && self.cast.iter().any(|c| c.character.id == l.character && c.part == part);
        let lines: Vec<Id> = self.lines.iter().filter(theirs).map(|l| l.id).collect();
        (self.recording && !lines.is_empty()).then(|| self.tell(Route::Peer(player.peer), &GameMessage::KeptLines { lines }))
    }

    pub fn lines(&self) -> &[LineInfo] {
        &self.lines
    }

    fn connected_peer(&self, name: &str) -> Option<u32> {
        self.players.iter().find(|p| p.name == name && p.connected).map(|p| p.peer)
    }

    fn connected_peers(&self) -> Vec<u32> {
        self.players.iter().filter(|p| p.connected).map(|p| p.peer).collect()
    }

    fn tell(&self, to: Route, msg: &GameMessage) -> Effect {
        Effect::Send(ClientFrame::Send { to, payload: Payload::Message(self.codec.encode(msg)).encode() })
    }

    fn tell_connected(&self, msg: &GameMessage) -> Vec<Effect> {
        self.connected_peers().into_iter().map(|p| self.tell(Route::Peer(p), msg)).collect()
    }

    /// Clips not sent yet to a connected player, in line order.
    pub fn wanted(&self) -> Vec<Wanted> {
        if self.status != Status::Open {
            return vec![];
        }
        let mut out = Vec::new();
        for l in &self.lines {
            let Some(Part::Player(name)) = self.cast.iter().find(|c| c.character.id == l.character).map(|c| &c.part) else { continue };
            if self.connected_peer(name).is_none() || self.failed.contains_key(&l.id) || self.sent.get(name).is_some_and(|s| s.contains(&l.id)) {
                continue;
            }
            out.push(Wanted { player: name.clone(), line: l.clone(), round: self.rounds.get(name).copied().unwrap_or(0) });
        }
        out
    }

    /// Sends a line's clip to the player who plays it: the announcement, then
    /// the pieces, to that player only. Nothing if they are away or do not
    /// play that line.
    /// The dubbed video goes to everyone there, and to whoever joins later (DUB-14).
    pub fn share_result(&mut self, zip: impl Into<File>, name: String, srt: String, vtt: String) -> Vec<Effect> {
        let file_id = self.new_file();
        self.result = Some((Arc::new(zip.into()), name, srt, vtt, file_id));
        self.result_failed = false;
        self.announced.clear();
        self.lacking = self.players.iter().filter(|p| !p.connected).map(|p| (p.peer, 0)).collect();
        if self.status != Status::Open {
            return vec![];
        }
        self.connected_peers().into_iter().flat_map(|p| self.result_to(p)).collect()
    }

    /// Exporting again (Jakub, 17 Dec 23:54): nobody can download the last result meanwhile, and whoever was
    /// getting it stops.
    pub fn withdraw_result(&mut self) -> Vec<Effect> {
        if !self.drop_result() || self.status != Status::Open {
            return vec![];
        }
        self.tell_connected(&GameMessage::ResultWithdrawn)
    }

    /// The export can't be sent to the players: they're told, also whoever joins later (DUB-220).
    pub fn result_failed(&mut self) -> Vec<Effect> {
        self.drop_result();
        self.result_failed = true;
        if self.status == Status::Open { self.tell_connected(&GameMessage::ResultFailed) } else { vec![] }
    }

    /// Forgets the result and whatever of it still waits to go, or that it couldn't be sent. True if there was one.
    fn drop_result(&mut self) -> bool {
        let failed = std::mem::take(&mut self.result_failed);
        let Some((.., file_id)) = self.result.take() else { return failed };
        self.announced.clear();
        for q in self.outgoing.values_mut() {
            q.retain(|(id, ..)| *id != file_id);
        }
        true
    }

    /// Players can save the party's project from now on: this project file, named `name` (DUB-55). Everyone there
    /// is told, and whoever joins later; it goes only to a player who asks for it.
    pub fn offer_project(&mut self, file: Vec<u8>, name: String) -> Vec<Effect> {
        let _ = self.withdraw_project();
        self.project_file = Some((Arc::new(file.into()), name));
        self.connected_peers().into_iter().flat_map(|p| self.offer_to(p)).collect()
    }

    /// Players can't save the project any more; whoever was getting it stops (DUB-55).
    pub fn withdraw_project(&mut self) -> Vec<Effect> {
        if self.project_file.take().is_none() {
            return vec![];
        }
        let files = std::mem::take(&mut self.project_files);
        for q in self.outgoing.values_mut() {
            q.retain(|(id, ..)| !files.contains(id));
        }
        if self.status != Status::Open {
            return vec![];
        }
        self.tell_connected(&GameMessage::ProjectWithdrawn)
    }

    fn offer_to(&self, peer: u32) -> Vec<Effect> {
        let Some((file, name)) = &self.project_file else { return vec![] };
        if self.status != Status::Open {
            return vec![];
        }
        let msg = GameMessage::ProjectOffered { name: name.clone(), size: file.size() };
        vec![self.tell(Route::Peer(peer), &msg)]
    }

    /// A player asked for the project file: it goes to them alone, if it's offered.
    fn project_to(&mut self, peer: u32) -> Vec<Effect> {
        let Some((file, _)) = self.project_file.clone() else { return vec![] };
        // Asking again starts over: what was still waiting to go of it is dropped.
        let files = &self.project_files;
        if let Some(q) = self.outgoing.get_mut(&peer) {
            q.retain(|(id, ..)| !files.contains(id));
        }
        let file_id = self.new_file();
        self.project_files.insert(file_id);
        let msg = GameMessage::ProjectFile { file_id, pieces: file.count() };
        self.queue(peer, file_id, &msg, file)
    }

    fn result_to(&mut self, peer: u32) -> Vec<Effect> {
        let Some((file, name, srt, vtt, file_id)) = self.result.clone() else { return vec![] };
        let msg = GameMessage::Result { file_id, pieces: file.count(), sha256: file.sha256(), name, srt, vtt };
        let mut waiting = self.waiting_for(file_id, &msg, file);
        if !self.announced.insert(peer) {
            waiting.insert(1, (file_id, Waiting::Answer));
        }
        // Ahead of a project file they asked for: everyone waits for the dubbed video, not for that (DUB-216).
        let q = self.outgoing.entry(peer).or_default();
        let at = q.iter().position(|(id, _)| self.project_files.contains(id)).unwrap_or(q.len());
        let later = q.split_off(at);
        q.extend(waiting);
        q.extend(later);
        self.pump(peer)
    }

    fn new_file(&mut self) -> u64 {
        self.next_file += 1;
        self.next_file - 1
    }

    /// Puts a file's announcement and pieces in line for a player, then sends what the window allows.
    fn queue(&mut self, peer: u32, file_id: u64, msg: &GameMessage, file: Arc<File>) -> Vec<Effect> {
        let waiting = self.waiting_for(file_id, msg, file);
        self.outgoing.entry(peer).or_default().extend(waiting);
        self.pump(peer)
    }

    fn waiting_for(&self, file_id: u64, msg: &GameMessage, file: Arc<File>) -> Vec<(u64, Waiting)> {
        let announce = Payload::Message(self.codec.encode(msg)).encode();
        let pieces = (0..file.count()).map(|i| (file_id, Waiting::Piece(file.clone(), i)));
        std::iter::once((file_id, Waiting::Message(announce))).chain(pieces).collect()
    }

    fn pump(&mut self, peer: u32) -> Vec<Effect> {
        let mut fx = Vec::new();
        let Some(q) = self.outgoing.get_mut(&peer) else { return fx };
        let flying = self.in_flight.entry(peer).or_default();
        let mut unreadable = None;
        while let Some((_, next)) = q.front() {
            if matches!(next, Waiting::Answer) {
                break;
            }
            if matches!(next, Waiting::Piece(..)) {
                if flying.len() >= WINDOW {
                    break;
                }
                if self.waiting + fx.len() >= OPEN_FRAMES {
                    self.held = true;
                    break;
                }
            }
            let (file_id, next) = q.pop_front().unwrap();
            let payload = match next {
                Waiting::Message(payload) => payload,
                Waiting::Answer => unreachable!("waited for above"),
                Waiting::Piece(file, i) => {
                    let Ok(piece) = file.piece(file_id, i) else {
                        unreadable = Some(file_id);
                        break;
                    };
                    flying.push_back(file_id);
                    Payload::Chunk(piece).encode()
                }
            };
            fx.push(Effect::Send(ClientFrame::Send { to: Route::Peer(peer), payload }));
        }
        // The rest of it can't come: players aren't left waiting for it (DUB-119).
        if let Some(id) = unreadable {
            fx.extend(if self.result.as_ref().is_some_and(|r| r.4 == id) { self.result_failed() } else { self.withdraw_project() });
        }
        fx
    }

    /// A player's connection ended: what was on its way, to them and from them, is lost, and nothing more goes until
    /// they're back.
    fn forget_sends(&mut self, peer: u32) {
        self.outgoing.remove(&peer);
        self.in_flight.remove(&peer);
        self.finishing.remove(&peer);
        self.takes_in.retain(|(from, _), _| *from != peer);
    }

    /// A player is there (again): what was sent to them before may be lost, so everything goes once more, the clips in a
    /// new round (DUB-10).
    fn start_over(&mut self, peer: u32) -> Vec<Effect> {
        let Some(name) = self.players.iter().find(|p| p.peer == peer).map(|p| p.name.clone()) else { return vec![] };
        self.forget_sends(peer);
        self.sent.remove(&name);
        self.clips_again(&name);
        let mut fx = self.result_to(peer);
        fx.extend(self.result_failed.then(|| self.tell(Route::Peer(peer), &GameMessage::ResultFailed)));
        fx.extend(self.offer_to(peer));
        fx
    }

    /// Clips this player couldn't keep go to them once more, in a new round (DUB-219).
    fn clips_again(&mut self, player: &str) {
        let theirs: Vec<Id> = self.failed.iter().filter(|(l, why)| why.is_some() && self.plays(player, l)).map(|(l, _)| *l).collect();
        self.failed.retain(|l, _| !theirs.contains(l));
        self.new_round(player.to_string());
    }

    fn new_round(&mut self, player: String) {
        let next = self.rounds.values().max().map_or(1, |r| r + 1);
        self.rounds.insert(player, next);
    }

    /// The people there now, after the host was away. Who left meanwhile leaves their characters the original voice, and
    /// who took a new name keeps them (DUB-121).
    fn people_now(&mut self, now: Vec<Person>) {
        let was = std::mem::replace(&mut self.players, now);
        for p in &was {
            if !self.players.iter().any(|n| n.peer == p.peer) {
                self.free_parts(p);
            }
        }
        for c in &mut self.cast {
            if let Part::Player(name) = &c.part {
                let peer = was.iter().find(|p| p.name == *name).map(|p| p.peer);
                c.part = self.players.iter().find(|p| Some(p.peer) == peer).map_or(Part::Original, |p| Part::Player(p.name.clone()));
            }
        }
    }

    /// Someone who left (or was removed) leaves their characters the original voice.
    fn free_parts(&mut self, gone: &Person) {
        let removed = self.removed.contains(&gone.peer);
        for c in self.cast.iter_mut().filter(|c| c.part == Part::Player(gone.name.clone())) {
            c.part = Part::Original;
            if self.recording && !removed {
                self.left.insert(c.character.id, gone.name.clone());
            }
        }
    }

    /// Who left this recording and is back has the characters nobody took meanwhile. The server tells names apart
    /// without their case.
    fn give_back(&mut self, name: &str) {
        let theirs = |was: &String| was.to_lowercase() == name.to_lowercase();
        for (id, was) in self.left.extract_if(.., |_, was| theirs(was)).collect::<Vec<_>>() {
            if let Some(c) = self.cast.iter_mut().find(|c| c.character.id == id) {
                c.part = Part::Player(name.into());
            }
            self.taker_renamed(&was, name);
        }
    }

    /// Whether the clip is still the one to send: its line, its video or its player may have changed while it was made.
    fn still_wanted(&self, w: &Wanted) -> bool {
        self.rounds.get(&w.player).copied().unwrap_or(0) == w.round && self.lines.contains(&w.line)
    }

    pub fn send_clip(&mut self, w: &Wanted, lead_ms: u64, voice: Vec<u8>, bytes: Vec<u8>) -> Vec<Effect> {
        let (player, l) = (w.player.as_str(), &w.line);
        let Some(peer) = (if self.status == Status::Open && self.still_wanted(w) { self.connected_peer(player) } else { None }) else { return vec![] };
        let Some(c) = self.cast.iter().find(|c| c.character.id == l.character && c.part == Part::Player(player.to_string())) else { return vec![] };
        let character = c.character.name.clone();
        let file_id = self.new_file();
        let msg = GameMessage::Clip { line: l.clone(), character, lead_ms, voice, file_id };
        self.clip_files.insert(file_id, l.id);
        self.sent.entry(player.to_string()).or_default().insert(l.id);
        self.queue(peer, file_id, &msg, Arc::new(bytes.into()))
    }

    /// A player lost these lines: they drop the clips (DUB-38), so the host forgets it sent them, in a new round.
    fn take_back(&mut self, player: &str, lines: &[Id]) {
        if let Some(s) = self.sent.get_mut(player) {
            s.retain(|l| !lines.contains(l));
        }
        self.new_round(player.to_string());
        if let Some(q) = self.players.iter().find(|p| p.name == player).and_then(|p| self.outgoing.get_mut(&p.peer)) {
            q.retain(|(id, ..)| !self.clip_files.get(id).is_some_and(|l| lines.contains(l)));
        }
    }

    /// Another project was picked: every character keeps its original voice and nothing of it was sent, though its line and
    /// character ids may be the same as the last one's (DUB-38). Its lines and cast come next.
    pub fn new_project(&mut self) {
        let lines: Vec<Id> = self.lines.iter().map(|l| l.id).collect();
        for name in self.players.iter().map(|p| p.name.clone()).collect::<Vec<_>>() {
            self.take_back(&name, &lines);
        }
        self.sent.clear();
        self.failed.clear();
        self.cast.clear();
        self.lines.clear();
    }

    /// The lobby's project, as it is now: `another` one than before, or the same one changed. `kept` are its lines with a
    /// kept take. Everything it returns has to be carried out: the last of it can be the end of a pause, without which the
    /// players hear nothing more (DUB-213).
    pub fn pick_project(&mut self, another: bool, name: String, lines: Vec<LineInfo>, kept: Vec<Id>, cast: Vec<Character>) -> Vec<Effect> {
        let mut fx = Vec::new();
        if another {
            self.new_project();
            // Players can't save the last one any more (DUB-55).
            fx = self.withdraw_project();
        }
        self.set_lines(lines);
        fx.extend(self.set_kept(kept));
        fx.extend(self.set_project(name));
        fx.extend(self.set_cast(cast));
        fx
    }

    /// The clip of this line could not be made; it is not wanted again until
    /// its character's part is given again (Try again gives the same one).
    pub fn clip_failed(&mut self, w: &Wanted) {
        if self.still_wanted(w) {
            self.failed.insert(w.line.id, None);
        }
    }

    /// A project was picked: its characters, each keeping the original voice (Jakub, 19 Dec 20:12). A
    /// character already in the cast keeps its part, so sending the same
    /// cast again changes nothing.
    pub fn set_cast(&mut self, characters: Vec<Character>) -> Vec<Effect> {
        // Players keep clips under the character's name, so a new name needs them again (DUB-122).
        let renamed = |l: &&LineInfo| {
            let now = characters.iter().find(|c| c.id == l.character);
            self.cast.iter().any(|c| c.character.id == l.character && now.is_some_and(|n| n.name != c.character.name))
        };
        let renamed: Vec<Id> = self.lines.iter().filter(renamed).map(|l| l.id).collect();
        self.send_again(&renamed);
        let part = |id: &Id| self.cast.iter().find(|c| c.character.id == *id).map_or(Part::Original, |c| c.part.clone());
        self.cast = characters.into_iter().map(|character| Cast { part: part(&character.id), character, left: None, clips: ClipCount::default(), kept: 0, takes: 0, missing: 0 }).collect();
        let mut fx = self.share();
        if self.status == Status::Open {
            fx.extend(self.lines_to_all());
        }
        fx
    }

    /// Gives a character to someone. An unknown character changes nothing.
    pub fn assign(&mut self, character: &Id, part: Part) -> Vec<Effect> {
        match self.cast.iter_mut().find(|c| c.character.id == *character) {
            Some(c) => {
                let was = std::mem::replace(&mut c.part, part.clone());
                let id = c.character.id;
                self.left.remove(&id);
                if part == Part::Original {
                    self.dubbed.remove(&id);
                } else {
                    self.dubbed.insert(id);
                }
                let lines: Vec<Id> = self.lines.iter().filter(|l| l.character == id).map(|l| l.id).collect();
                // Try again gives the same part: a clip its player couldn't keep was made already (DUB-219).
                if let Part::Player(name) = &part
                    && lines.iter().any(|l| matches!(self.failed.get(l), Some(Some(_))))
                {
                    self.new_round(name.clone());
                }
                self.failed.retain(|f, _| !lines.contains(f));
                if let Part::Player(name) = was
                    && part != Part::Player(name.clone())
                {
                    self.take_back(&name, &lines);
                }
                let mut fx = self.share();
                if self.status == Status::Open
                    && let Part::Player(name) = &part
                {
                    fx.extend(self.players.iter().find(|p| p.connected && p.name == *name).and_then(|p| self.kept_to(p)));
                }
                fx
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
                played_by: self.name_of(&c.part),
                left: self.left.get(&c.character.id).cloned(),
                kept: self.kept_of(&c.character.id),
                takes: self.takes_of(&c.character.id),
            })
            .collect()
    }

    fn reset(&mut self, status: Status) {
        self.status = status;
        self.told_idle = None;
        self.closes_in = None;
        self.lobby = None;
        self.players.clear();
        self.finishing.clear();
        self.left.clear();
        self.removed.clear();
        self.their_takes.clear();
        self.played.clear();
        // Nobody is left to get it, and it may be a big file on disk.
        self.drop_result();
        self.attempt = 0;
    }

    /// The server gave the party up. A game goes on with the host alone: its takes, and who made them, stay (DUB-148).
    fn closed(&mut self) -> Vec<Effect> {
        let played = if self.recording { self.playing() } else { std::mem::take(&mut self.played) };
        self.recording = false;
        self.takes_in.clear();
        // Why, for the host to read.
        let idle = self.closes_in.filter(|s| *s == 0);
        self.reset(Status::Closed);
        self.closes_in = idle;
        self.played = played;
        vec![Effect::Disconnect]
    }

    /// The party another run of the app could go on with.
    pub fn open_party(&self) -> Option<OpenParty> {
        let (code, host_token) = self.lobby.clone()?;
        Some(OpenParty {
            relay_url: self.relay_url.clone(),
            code,
            host_token,
            host_name: self.host_name.clone(),
            people: self.players.iter().map(|p| (p.peer, p.name.clone())).collect(),
            cast: self.cast.iter().map(|c| (c.character.id, c.part.clone())).collect(),
            game: self.open_game(),
            cancelled: self.cancelled,
        })
    }

    /// The game of a party that is gone, which goes on with the host alone.
    pub fn game_alone(&self) -> Option<OpenGame> {
        (self.status == Status::Closed).then(|| self.open_game()).flatten()
    }

    fn open_game(&self) -> Option<OpenGame> {
        (self.recording || !self.played.is_empty()).then(|| OpenGame {
            number: self.game,
            recording: self.recording,
            dubbed: self.dubbed.iter().copied().collect(),
            tries: self.tries.iter().map(|(l, n)| (*l, *n)).collect(),
            takers: self.takers.iter().map(|(l, n)| (*l, n.clone())).collect(),
            played: self.played.iter().map(|p| (p.character.id, p.part.clone())).collect(),
        })
    }

    /// Goes on with the game of a party that is gone, alone (DUB-151). The project's lines and characters, and the lines
    /// with a kept take, are set already.
    pub fn go_on_alone(&mut self, party: OpenParty) {
        self.reset(Status::Closed);
        self.host_name = party.host_name;
        self.give_parts(party.cast);
        if let Some(game) = party.game {
            let recording = game.recording;
            self.go_on(game);
            if recording {
                self.played = self.playing();
                self.recording = false;
            }
        }
    }

    fn give_parts(&mut self, parts: Vec<(Id, Part)>) {
        for (id, part) in parts {
            if let Some(c) = self.cast.iter_mut().find(|c| c.character.id == id) {
                c.part = part;
            }
        }
    }

    /// Goes on with a party the last run of the app left open, and with its game (DUB-148). The project's lines and
    /// characters, and the lines with a kept take, are set already.
    pub fn reopen(&mut self, party: OpenParty) -> Vec<Effect> {
        if matches!(self.status, Status::Connecting | Status::Open | Status::Reconnecting) {
            return vec![];
        }
        self.reset(Status::Reconnecting);
        self.relay_url = party.relay_url;
        self.host_name = party.host_name;
        self.lobby = Some((party.code, party.host_token));
        // Until the server says who is still there.
        self.players = party.people.into_iter().map(|(peer, name)| Person { peer, name, device: Device::Desktop, connected: false, in_lobby: true }).collect();
        self.give_parts(party.cast);
        // The last run counted its files from another number: a player who still has one of them mustn't take a new one
        // for it.
        self.next_file = (u64::from(self.game) << 20) + 1;
        self.cancelled = party.cancelled;
        self.recording = false;
        if let Some(game) = party.game {
            self.go_on(game);
        }
        vec![Effect::Connect(self.relay_url.clone())]
    }

    fn go_on(&mut self, game: OpenGame) {
        self.in_lobby = false;
        self.game = game.number;
        self.recording = game.recording;
        self.dubbed = game.dubbed.into_iter().collect();
        self.tries = game.tries.into_iter().collect();
        let part = |id: &Id| game.played.iter().find(|p| p.0 == *id).and_then(|p| p.1.clone());
        let mut played = self.playing();
        if !game.recording {
            played.iter_mut().for_each(|p| p.part = part(&p.character.id));
        }
        // The takes on disk count. One saved just before the crash may not say whose it is: whoever had its character.
        let whose: BTreeMap<Id, String> = game.takers.into_iter().collect();
        let had = |line: &Id| played.iter().find(|p| p.lines.contains(line)).and_then(|p| p.part.clone());
        self.takers = self.kept.iter().filter_map(|l| Some((*l, whose.get(l).cloned().or_else(|| had(l))?))).collect();
        self.played = if game.recording { Vec::new() } else { played };
    }

    /// Host a party (also Try again and Host a new party).
    pub fn host(&mut self) -> Vec<Effect> {
        match self.status {
            Status::Idle | Status::Unreachable | Status::Closed | Status::Taken | Status::Outdated | Status::TooMany | Status::ServerFull => {
                self.reset(Status::Connecting);
                vec![Effect::Connect(self.relay_url.clone())]
            }
            _ => vec![],
        }
    }

    /// Removes a player from the party (the relay tells them and frees the name).
    pub fn remove(&mut self, peer: u32) -> Vec<Effect> {
        if self.status == Status::Open && self.players.iter().any(|p| p.peer == peer) {
            self.removed.insert(peer);
            vec![Effect::Send(ClientFrame::Kick { peer })]
        } else {
            vec![]
        }
    }

    /// The local server is about to disconnect this player, as its owner asked: that removes them too (DUB-193).
    pub fn server_removes(&mut self, name: &str) -> Vec<Effect> {
        self.removed.extend(self.players.iter().filter(|p| p.name == name).map(|p| p.peer));
        vec![]
    }

    /// Who was removed, so nobody hears that they left (DUB-193).
    fn removed_to(&self, to: Route) -> Option<Effect> {
        (!self.removed.is_empty()).then(|| self.tell(to, &GameMessage::Removed { peers: self.removed.iter().copied().collect() }))
    }

    /// Tells every player who is in the lobby.
    fn broadcast(&self) -> Vec<Effect> {
        self.share_due.set(self.waiting >= OPEN_FRAMES || self.shares.get() >= SHARES);
        if self.share_due.get() {
            return vec![];
        }
        let state = GameMessage::LobbyState { host_name: self.host_name.clone(), project: self.project.clone(), origin: self.origin.clone(), players: self.players.clone(), roles: self.roles(), recording: self.recording, cancelled: self.cancelled, host_in_lobby: self.in_lobby };
        let mut fx = vec![self.tell(Route::AllPlayers, &state)];
        if self.status == Status::Open {
            self.shares.set(self.shares.get() + 1);
            if self.shares.get() == SHARES {
                fx.push(Effect::RetryAfter(SHARE_PAUSE));
            }
        }
        fx
    }

    /// What the players didn't hear while it changed too often.
    fn share_late(&self) -> Vec<Effect> {
        if !self.share_due.get() {
            return vec![];
        }
        let mut fx = self.broadcast();
        if !self.share_due.get() {
            fx.extend(self.played_to(Route::AllPlayers));
        }
        fx
    }

    /// A player took a new name: their characters, and the clips they have, go with it (DUB-36).
    fn player_renamed(&mut self, peer: u32, name: String) -> Vec<Effect> {
        let Some(p) = self.players.iter_mut().find(|p| p.peer == peer) else { return vec![] };
        let old = std::mem::replace(&mut p.name, name.clone());
        for c in self.cast.iter_mut().filter(|c| c.part == Part::Player(old.clone())) {
            c.part = Part::Player(name.clone());
        }
        let sent = self.sent.remove(&old).unwrap_or_default();
        self.sent.insert(name.clone(), sent);
        // A clip being made for the old name isn't sent any more: it is made for the new one (DUB-148).
        self.new_round(name.clone());
        self.taker_renamed(&old, &name);
        self.broadcast()
    }

    /// A game that is over keeps the names it was played with.
    fn taker_renamed(&mut self, old: &str, name: &str) {
        if self.recording {
            self.takers.values_mut().filter(|t| *t == old).for_each(|t| *t = name.into());
        }
    }

    fn player_message(&mut self, from: u32, payload: &[u8]) -> Vec<Effect> {
        let bytes = match Payload::decode(payload) {
            Ok(Payload::Message(b)) => b,
            Ok(Payload::Chunk(c)) => return self.take_piece(from, c),
            Err(_) => return vec![],
        };
        match self.codec.decode(&bytes) {
            // Sent before the player heard of the next game (DUB-148).
            Some(GameMessage::Take { game: Some(g), .. }) if g != self.game => vec![],
            Some(GameMessage::Take { .. } | GameMessage::WantProject) if self.waiting >= FLOODED => vec![],
            Some(GameMessage::Take { line, start_ms, file_id, tries, normalize, .. }) => {
                // A line that isn't theirs (any more): they go on with their next take.
                if !self.players.iter().any(|p| p.peer == from && self.plays(&p.name, &line)) {
                    return vec![self.tell(Route::Peer(from), &GameMessage::TakeIn { file_id })];
                }
                // The player counts every take of the line; the newest count stands (DUB-36).
                self.tries.insert(line, tries.min(TRIES_MAX));
                // A player's takes come one after another, so one that isn't whole by now never will be (DUB-157).
                self.takes_in.retain(|(peer, _), _| *peer != from);
                self.takes_in.insert((from, file_id), (line, start_ms, normalize, None));
                self.share()
            }
            Some(GameMessage::WantProject) => self.project_to(from),
            Some(GameMessage::PlayerTakes { waiting, taking }) => {
                if self.players.iter().any(|p| p.peer == from) {
                    self.their_takes.insert(from, (waiting, taking));
                }
                vec![]
            }
            Some(GameMessage::ClipLost { line, disk_full }) => {
                if let Some(name) = self.players.iter().find(|p| p.peer == from && self.plays(&p.name, &line)).map(|p| p.name.clone())
                    && self.sent.get_mut(&name).is_some_and(|s| s.remove(&line))
                {
                    self.failed.insert(line, Some(if disk_full { NotKept::DiskFull } else { NotKept::Other }));
                }
                vec![]
            }
            Some(GameMessage::WantClips) => {
                if let Some(name) = self.players.iter().find(|p| p.peer == from).map(|p| p.name.clone()) {
                    self.clips_again(&name);
                }
                vec![]
            }
            Some(GameMessage::TakesSent) => {
                self.finishing.remove(&from);
                vec![]
            }
            Some(GameMessage::ResultFrom { file_id, from: first }) => {
                if let (Some((.., result)), Some(q)) = (&self.result, self.outgoing.get_mut(&from))
                    && *result == file_id
                {
                    q.retain(|(id, w)| *id != file_id || matches!(w, Waiting::Piece(_, i) if *i >= first));
                }
                self.pump(from)
            }
            Some(GameMessage::Got) => {
                if let Some(q) = self.in_flight.get_mut(&from) {
                    q.pop_front();
                }
                self.pump(from)
            }
            Some(GameMessage::PlayerStatus { in_lobby }) => match self.players.iter_mut().find(|p| p.peer == from) {
                Some(p) => {
                    p.in_lobby = in_lobby;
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
                self.tell_idle().into_iter().collect()
            }
            RelayFrame::HostResumed { players, .. } if self.status == Status::Reconnecting => {
                self.note_lacking();
                // Who is there says again how many takes wait (DUB-219).
                self.their_takes.retain(|peer, _| players.iter().any(|p| p.peer == *peer && !p.connected));
                // Whether they are in the lobby comes again from each player when they hear HostBack.
                self.people_now(players.into_iter().map(|p| Person { peer: p.peer, name: p.name, device: p.device, connected: p.connected, in_lobby: true }).collect());
                self.status = Status::Open;
                self.attempt = 0;
                // The server says so again if it still does.
                self.closes_in = None;
                self.shares.set(0);
                // Whatever was on its way when the connection dropped is lost (DUB-121).
                self.outgoing.clear();
                self.in_flight.clear();
                self.takes_in.clear();
                let mut fx = vec![self.game_to(Route::AllPlayers)];
                fx.extend(self.removed_to(Route::AllPlayers));
                fx.extend(self.broadcast());
                fx.extend(self.lines_to_all());
                fx.extend(self.disk_full.then(|| self.disk_to(Route::AllPlayers)));
                fx.extend(self.played_to(Route::AllPlayers));
                fx.extend(self.players.iter().filter(|p| p.connected).filter_map(|p| self.kept_to(p)));
                for peer in self.connected_peers() {
                    fx.extend(self.start_over(peer));
                }
                // It may not have heard the last of it.
                self.told_idle = None;
                fx.extend(self.tell_idle());
                fx
            }
            RelayFrame::PeerJoined { peer, name, device, .. } => {
                self.give_back(&name);
                self.their_takes.remove(&peer);
                self.players.retain(|p| p.peer != peer);
                self.players.push(Person { peer, name, device, connected: true, in_lobby: true });
                self.players.sort_by_key(|p| p.peer);
                let mut fx = vec![self.game_to(Route::Peer(peer))];
                fx.extend(self.removed_to(Route::Peer(peer)));
                fx.extend(self.broadcast());
                if let Some(p) = self.players.iter().find(|p| p.peer == peer) {
                    fx.extend(self.lines_to(p));
                    fx.extend(self.kept_to(p));
                }
                fx.extend(self.disk_full.then(|| self.disk_to(Route::Peer(peer))));
                fx.extend(self.played_to(Route::Peer(peer)));
                fx.extend(self.start_over(peer));
                fx
            }
            RelayFrame::PeerAway { peer } => {
                self.note_lacking();
                self.forget_sends(peer);
                // How many takes they still have stays: they come once they are back.
                if let Some(t) = self.their_takes.get_mut(&peer) {
                    t.1 = false;
                }
                if let Some(p) = self.players.iter_mut().find(|p| p.peer == peer) {
                    p.connected = false;
                }
                self.broadcast()
            }
            RelayFrame::PeerLeft { peer } => {
                self.forget_sends(peer);
                self.their_takes.remove(&peer);
                if let Some(gone) = self.players.iter().find(|p| p.peer == peer).cloned() {
                    self.free_parts(&gone);
                }
                self.players.retain(|p| p.peer != peer);
                let mut fx: Vec<Effect> = self.removed.contains(&peer).then(|| self.removed_to(Route::AllPlayers)).flatten().into_iter().collect();
                fx.extend(self.broadcast());
                fx
            }
            RelayFrame::Deliver { from, payload } if from != HOST => self.player_message(from, &payload),
            RelayFrame::Renamed { peer: HOST, name } => {
                let old = std::mem::replace(&mut self.host_name, name.clone());
                self.taker_renamed(&old, &name);
                self.rename_error = None;
                self.broadcast()
            }
            RelayFrame::Renamed { peer, name } => self.player_renamed(peer, name),
            RelayFrame::Error(ErrorCode::NameTaken) if self.status == Status::Open => {
                self.rename_error = Some(NameError::Taken);
                vec![]
            }
            RelayFrame::Error(ErrorCode::NameInvalid) if self.status == Status::Open => {
                self.rename_error = Some(NameError::Invalid);
                vec![]
            }
            RelayFrame::Error(ErrorCode::LobbyExists) => {
                self.reset(Status::Taken);
                vec![Effect::Disconnect]
            }
            RelayFrame::Error(ErrorCode::VersionMismatch) => {
                self.reset(Status::Outdated);
                vec![Effect::Disconnect]
            }
            RelayFrame::Error(code @ (ErrorCode::TooMany | ErrorCode::ServerFull)) if self.status == Status::Connecting => {
                self.reset(if code == ErrorCode::TooMany { Status::TooMany } else { Status::ServerFull });
                vec![Effect::Disconnect]
            }
            // Back after a lost connection: there may be room in a moment.
            RelayFrame::Error(ErrorCode::TooMany) if self.status == Status::Reconnecting => {
                let mut fx = vec![Effect::Disconnect];
                fx.extend(self.connection_lost());
                fx
            }
            RelayFrame::Closing { seconds } => {
                self.closes_in = seconds;
                vec![]
            }
            RelayFrame::LobbyClosed | RelayFrame::Error(ErrorCode::NoSuchLobby | ErrorCode::BadToken) => {
                self.closed()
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
                self.finishing.clear();
                let wait = backoff(self.attempt);
                self.attempt += 1;
                vec![Effect::RetryAfter(wait)]
            }
            _ => vec![],
        }
    }

    fn waiting(&mut self, frames: usize) -> Vec<Effect> {
        self.waiting = frames;
        if frames >= OPEN_FRAMES || self.status != Status::Open {
            return vec![];
        }
        let mut fx = self.share_late();
        // Here, as whatever changes it also sends something to the players.
        fx.extend(self.tell_idle());
        if !std::mem::take(&mut self.held) {
            return fx;
        }
        for peer in self.connected_peers() {
            // Each adds to what waits.
            self.waiting = frames + fx.len();
            fx.extend(self.pump(peer));
        }
        fx
    }

    fn retry_due(&mut self) -> Vec<Effect> {
        match self.status {
            Status::Reconnecting => vec![Effect::Connect(self.relay_url.clone())],
            Status::Open => {
                self.shares.set(0);
                self.share_late()
            }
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
