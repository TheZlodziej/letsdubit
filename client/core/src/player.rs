//! A player's side of a lobby, as a state machine without any I/O. Runs on
//! desktop and, compiled to WebAssembly, in the browser.

use crate::id::Id;
use letsdubit_protocol::{display_code, normalize_code, ClientFrame, Device, ErrorCode, PeerId, Payload, RelayFrame, Route, HOST};

use crate::game::{GameMessage, LineInfo, NameError, Person, Role};
use crate::ports::{ClipStore, ResultBundle, ResultStore};
use letsdubit_protocol::chunk::Assembler;
use std::collections::{BTreeMap, BTreeSet, VecDeque};
use crate::ports::Codec;
use crate::session::{backoff, Effect, Session};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum JoinError {
    NameTaken,
    NameInvalid,
    NoSuchLobby,
    LobbyFull,
    /// The host removed this player while they were away (DUB-129). The relay says it once: the next join works.
    Removed,
    /// The relay speaks another protocol version.
    Outdated,
    /// Too many people on this network are on the server (DUB-196).
    TooMany,
}

/// Why something the host sent couldn't be kept on this computer (DUB-157).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum NotKept {
    DiskFull,
    Other,
}

impl From<std::io::Error> for NotKept {
    fn from(e: std::io::Error) -> Self {
        if crate::host::no_room(&e) { Self::DiskFull } else { Self::Other }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EndReason {
    /// The host closed it, or it waited too long for a game.
    LobbyClosed,
    /// The host was away for too long (DUB-220).
    HostLost,
    /// The server has no such party any more after the connection to it was lost (DUB-220).
    ServerLost,
    /// Another tab or device has this player's place (DUB-220).
    Replaced,
    Kicked,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PlayerStatus {
    Idle,
    Connecting,
    Joined,
    Reconnecting,
    Unreachable,
    /// The Local party's server can't encrypt (DUB-164).
    NotEncrypted,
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
    /// Everyone the host has removed from the party; an older host doesn't say (DUB-193).
    pub removed: Vec<PeerId>,
    /// Every character and who plays it (DUB-9). This player's own takes count once they are kept here, also before the
    /// host has them (DUB-220).
    pub roles: Vec<Role>,
    /// This player's characters with a take the host doesn't have yet, by name (DUB-220).
    pub sending: Vec<String>,
    /// The cast of the last game, once its recording ended and until the next one starts (DUB-127).
    pub played: Vec<Role>,
    /// Clips saved, per character name (DUB-10).
    pub clips: Vec<(String, u32)>,
    /// The player's lines the host had a kept take of when they (re)joined the game (DUB-123).
    pub kept: Vec<Id>,
    /// Which game the host is in; None until it said so. No two parties share one, so it names the game's takes (DUB-123).
    pub game: Option<u32>,
    /// Lines with a take the host doesn't have yet (DUB-123).
    pub unsent: Vec<Id>,
    /// Lines whose last take the host couldn't save: it has to be kept again (DUB-148).
    pub lost: Vec<Id>,
    /// Why some of the clips that came couldn't be kept: `want_clips` asks for them again (DUB-219).
    pub clips_not_kept: Option<NotKept>,
    /// What those lines say, in the same order (DUB-220).
    pub lost_texts: Vec<String>,
    /// There is no room for takes on the host's computer (DUB-148).
    pub host_disk_full: bool,
    /// The host started recording (DUB-12).
    pub recording: bool,
    /// The host cancelled the last game: back to the lobby, no Result (DUB-62).
    pub cancelled: bool,
    /// The host is in the lobby, not in a game or on its result; an older host doesn't say (DUB-138).
    pub host_in_lobby: bool,
    /// The dubbed video on its way: pieces in, of how many (DUB-14).
    pub result: Option<(u32, u32)>,
    /// All of it came, but it couldn't be kept: `keep_result` tries again (DUB-157).
    pub result_not_kept: Option<NotKept>,
    /// The host took the last one back and exports again (DUB-220).
    pub exporting_again: bool,
    /// The host exported, but couldn't send it (DUB-220).
    pub result_failed: bool,
    /// The player saved this result already (DUB-89).
    pub downloaded: bool,
    /// The host's project, "" until one is picked (DUB-36).
    pub project: String,
    /// The id it goes by in every copy of it (DUB-219).
    pub origin: String,
    /// The last new name the relay refused (DUB-36).
    pub rename_error: Option<NameError>,
    /// The project file the host lets players save (DUB-55).
    pub project_file: Option<ProjectOffer>,
    /// The server closes the lobby after this many seconds unless a game starts; 0: it closed it for that (DUB-196).
    pub closes_in: Option<u32>,
}

/// The party's project, which the host lets players save (DUB-55).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ProjectOffer {
    /// "Space Pirates.dubit".
    pub name: String,
    pub size: u64,
    /// Pieces in, of how many, once asked for.
    pub getting: Option<(u32, u32)>,
    /// It was on its way when this player's connection was lost: asking for it again starts over (DUB-220).
    pub cut: bool,
    /// All of it came and was kept.
    pub saved: bool,
    /// All of it came, but it couldn't be kept: asking for it again tries again (DUB-157).
    pub not_kept: Option<NotKept>,
    /// The player saved it already (DUB-89).
    pub downloaded: bool,
}

/// A file on its way: a clip with its line, or the dubbed video with its subtitles.
enum Incoming {
    Clip { line: LineInfo, character: String, lead_ms: u64, voice: Vec<u8>, pieces: Option<Assembler> },
    Result { name: String, srt: String, vtt: String, pieces: Option<Assembler> },
    Project { pieces: Option<Assembler> },
}

impl Incoming {
    fn pieces(&mut self) -> &mut Option<Assembler> {
        match self {
            Incoming::Clip { pieces, .. } | Incoming::Result { pieces, .. } | Incoming::Project { pieces } => pieces,
        }
    }
}

/// A kept take the host doesn't have yet (DUB-121).
struct Unsent {
    line: Id,
    start_ms: u64,
    wav: Vec<u8>,
    tries: u32,
    normalize: bool,
}

pub struct PlayerSession<C: Codec + Clone> {
    relay_url: String,
    code: Option<String>,
    typed_code: String,
    name: String,
    device: Device,
    /// This session's secret, and the one the same player had before it: with either, the relay gives them their place
    /// back also while it still holds the old connection (DUB-216).
    key: String,
    last_key: String,
    codec: C,
    status: PlayerStatus,
    me: Option<PeerId>,
    host_away: bool,
    host_name: Option<String>,
    people: Vec<Person>,
    roles: Vec<Role>,
    played: Vec<Role>,
    /// On the lobby, not on Progress, Record or Result (DUB-49).
    in_lobby: bool,
    attempt: usize,
    clip_store: Option<Box<dyn ClipStore + Send>>,
    result_store: Option<Box<dyn ResultStore + Send>>,
    incoming: BTreeMap<u64, Incoming>,
    /// The dubbed video: its file id and pieces in, of how many.
    result: Option<(u64, u32, u32)>,
    /// The SHA-256 of the announced zip, of the one that is all in, and of the one the player saved (DUB-89). The host
    /// announces the same zip again after a lost connection, so they are told apart by what's in them.
    announced: [u8; 32],
    whole: Option<[u8; 32]>,
    downloaded: Option<[u8; 32]>,
    /// The pieces of a zip whose connection was lost: if the host announces it again, the rest follows (DUB-216).
    half: Option<([u8; 32], Assembler)>,
    /// A result that is all in but couldn't be kept yet, and why.
    not_kept: Option<(ResultBundle, NotKept)>,
    exporting_again: bool,
    result_failed: bool,
    /// Lines saved, per character name.
    saved: BTreeMap<String, BTreeSet<Id>>,
    /// Lines whose clip came but couldn't be kept (DUB-219).
    clips_lost: BTreeMap<Id, NotKept>,
    /// Lines of this game the host has a kept take of, as it said last (DUB-123).
    kept: Vec<Id>,
    /// Those, and the ones that came in since (DUB-220).
    at_host: BTreeSet<Id>,
    /// What the line of each clip says.
    texts: BTreeMap<Id, String>,
    recording: bool,
    cancelled: bool,
    host_in_lobby: bool,
    next_file: u64,
    /// The game the host is in; an older host doesn't say (DUB-121).
    game: Option<u32>,
    /// Kept takes of this game until the host has them, oldest first. They go one at a time.
    unsent: VecDeque<Unsent>,
    lost: BTreeSet<Id>,
    /// Who the host removed from the party (DUB-193).
    removed: Vec<PeerId>,
    host_disk_full: bool,
    /// The file id the first of them is on its way under.
    sending: Option<u64>,
    /// The host is there and said which game it is, so takes can go.
    host_ready: bool,
    /// Recording ended: TakesSent follows the last take.
    last_takes: bool,
    /// The player is on Record: what they are saying there is still to come when recording ends (DUB-213).
    at_record: bool,
    /// A line is being recorded right now, and what the host last heard of that and of the takes that wait (DUB-219).
    taking: bool,
    told_takes: (u32, bool),
    project: String,
    origin: String,
    rename_error: Option<NameError>,
    closes_in: Option<u32>,
    /// The project file offered, and the file id it's coming under once asked for (DUB-55).
    offer: Option<(ProjectOffer, Option<u64>)>,
}

impl<C: Codec + Clone> PlayerSession<C> {
    pub fn new(relay_url: String, code: String, name: String, device: Device, codec: C) -> Self {
        Self {
            relay_url,
            // No code: the server's one lobby (DUB-31).
            code: if code.trim().is_empty() { Some(String::new()) } else { normalize_code(&code) },
            typed_code: code.trim().to_string(),
            name: name.trim().to_string(),
            device,
            key: String::new(),
            last_key: String::new(),
            codec,
            status: PlayerStatus::Idle,
            me: None,
            host_away: false,
            host_name: None,
            people: Vec::new(),
            removed: Vec::new(),
            roles: Vec::new(),
            played: Vec::new(),
            in_lobby: true,
            attempt: 0,
            clip_store: None,
            result_store: None,
            incoming: BTreeMap::new(),
            result: None,
            announced: [0; 32],
            whole: None,
            downloaded: None,
            half: None,
            not_kept: None,
            exporting_again: false,
            result_failed: false,
            saved: BTreeMap::new(),
            clips_lost: BTreeMap::new(),
            kept: Vec::new(),
            at_host: BTreeSet::new(),
            texts: BTreeMap::new(),
            recording: false,
            cancelled: false,
            host_in_lobby: true,
            next_file: 1,
            game: None,
            unsent: VecDeque::new(),
            lost: BTreeSet::new(),
            host_disk_full: false,
            sending: None,
            host_ready: false,
            last_takes: false,
            at_record: false,
            taking: false,
            told_takes: (0, false),
            project: String::new(),
            origin: String::new(),
            rename_error: None,
            closes_in: None,
            offer: None,
        }
    }

    /// `key`: a new secret; `last`: the one the same player joined with before, if any (DUB-216).
    pub fn with_keys(mut self, key: String, last: String) -> Self {
        self.key = key;
        self.last_key = last;
        self
    }

    /// Asks the host for the project file, if it's offered and not on its way or saved already (DUB-55).
    pub fn want_project(&mut self) -> Vec<Effect> {
        let Some((o, _)) = self.offer.as_mut().filter(|(o, _)| !o.saved && o.getting.is_none()) else { return vec![] };
        if self.status != PlayerStatus::Joined {
            return vec![];
        }
        o.getting = Some((0, 0));
        o.cut = false;
        o.not_kept = None;
        vec![self.say(&GameMessage::WantProject)]
    }

    fn keep(&mut self, result: ResultBundle) {
        self.not_kept = match self.result_store.as_ref().map(|store| store.save(&result)) {
            Some(Err(e)) => Some((result, e.into())),
            _ => None,
        };
    }

    /// Tries again to keep a dubbed video there was no room for.
    pub fn keep_result(&mut self) -> Vec<Effect> {
        if let Some((result, _)) = self.not_kept.take() {
            self.keep(result);
        }
        vec![]
    }

    /// The player saved the dubbed video: only a new export can be saved again (DUB-89).
    pub fn result_downloaded(&mut self) -> Vec<Effect> {
        if self.whole.is_some() {
            self.downloaded = self.whole;
        }
        vec![]
    }

    /// The player saved the project: only a new offer can be saved again (DUB-89).
    pub fn project_downloaded(&mut self) -> Vec<Effect> {
        if let Some((o, _)) = self.offer.as_mut().filter(|(o, _)| o.saved) {
            o.downloaded = true;
        }
        vec![]
    }

    /// The host took the result back, or the next game started.
    fn drop_result(&mut self) {
        if let Some((old, ..)) = self.result.take() {
            self.incoming.remove(&old);
        }
        self.half = None;
        self.whole = None;
        self.downloaded = None;
        self.not_kept = None;
        self.exporting_again = false;
        self.result_failed = false;
    }

    fn drop_offer(&mut self) {
        if let Some((_, Some(id))) = self.offer.take() {
            self.incoming.remove(&id);
        }
    }

    /// Sends a kept take to the host (DUB-12), now or once both are connected, until the host has it (DUB-121).
    /// `normalize`: Normalize loudness (DUB-64).
    pub fn send_take(&mut self, line: Id, start_ms: u64, wav: Vec<u8>, tries: u32, normalize: bool) -> Vec<Effect> {
        self.lost.remove(&line);
        let take = Unsent { line, start_ms, wav, tries, normalize };
        match self.status {
            // An older host never says a take is in, so it's sent once.
            PlayerStatus::Joined if self.game.is_none() => self.take_to_host(&take).1,
            PlayerStatus::Joined | PlayerStatus::Reconnecting if self.game.is_some() => {
                // Kept again before it went: only the newest goes. One on its way stays first.
                let on_its_way = usize::from(self.sending.is_some());
                let mut n = 0;
                self.unsent.retain(|t| {
                    n += 1;
                    n <= on_its_way || t.line != line
                });
                self.unsent.push_back(take);
                let mut fx = self.next_take();
                fx.extend(self.tell_takes());
                fx
            }
            _ => vec![],
        }
    }

    /// The take's announcement and pieces, under a new file id.
    fn take_to_host(&mut self, t: &Unsent) -> (u64, Vec<Effect>) {
        let file_id = self.next_file;
        self.next_file += 1;
        let mut fx = vec![self.say(&GameMessage::Take { line: t.line, start_ms: t.start_ms, file_id, tries: t.tries, normalize: t.normalize, game: self.game })];
        fx.extend(letsdubit_protocol::chunk::split(file_id, t.wav.clone()).into_iter().map(|c| Effect::Send(ClientFrame::Send { to: Route::Host, payload: Payload::Chunk(c).encode() })));
        (file_id, fx)
    }

    /// The next take that waits, once the one before is in.
    fn next_take(&mut self) -> Vec<Effect> {
        if !self.host_ready || self.sending.is_some() {
            return vec![];
        }
        let Some(take) = self.unsent.pop_front() else {
            return if !self.at_record && std::mem::take(&mut self.last_takes) { vec![self.say(&GameMessage::TakesSent)] } else { vec![] };
        };
        let (file_id, fx) = self.take_to_host(&take);
        self.unsent.push_front(take);
        self.sending = Some(file_id);
        fx
    }

    /// The player opened Record, or left it and every take of theirs is kept (DUB-213).
    pub fn set_at_record(&mut self, on: bool) -> Vec<Effect> {
        self.at_record = on;
        if on || self.status != PlayerStatus::Joined { vec![] } else { self.next_take() }
    }

    /// A line is being recorded, or no longer.
    pub fn set_taking(&mut self, on: bool) -> Vec<Effect> {
        self.taking = on;
        self.tell_takes()
    }

    /// Tells the host how many takes wait and whether one is being recorded, when that changed.
    fn tell_takes(&mut self) -> Vec<Effect> {
        let now = (self.unsent.len() as u32, self.taking);
        if !self.host_ready || self.status != PlayerStatus::Joined || std::mem::replace(&mut self.told_takes, now) == now {
            return vec![];
        }
        vec![self.say(&GameMessage::PlayerTakes { waiting: now.0, taking: now.1 })]
    }

    /// Asks for the clips that couldn't be kept once more.
    pub fn want_clips(&mut self) -> Vec<Effect> {
        if self.status != PlayerStatus::Joined || self.clips_lost.is_empty() {
            return vec![];
        }
        self.clips_lost.clear();
        vec![self.say(&GameMessage::WantClips)]
    }

    /// The host may be gone: a take on its way goes again once the host says which game it is.
    fn wait_for_host(&mut self) {
        self.host_ready = false;
        self.sending = None;
        self.told_takes = (0, false);
    }

    fn forget_takes(&mut self) {
        self.unsent.clear();
        self.lost.clear();
        self.sending = None;
        self.last_takes = false;
    }

    fn say(&self, msg: &GameMessage) -> Effect {
        Effect::Send(ClientFrame::Send { to: Route::Host, payload: Payload::Message(self.codec.encode(msg)).encode() })
    }

    /// Where clips from the host are kept (DUB-10); without it they are dropped.
    pub fn with_clips(mut self, store: Box<dyn ClipStore + Send>) -> Self {
        self.clip_store = Some(store);
        self
    }

    /// Where the dubbed video is kept (DUB-14); without it, it is dropped.
    pub fn with_result(mut self, store: Box<dyn ResultStore + Send>) -> Self {
        self.result_store = Some(store);
        self
    }

    /// Clips of characters this player no longer plays go, also ones on their way (Jakub, 18 Dec 12:52: "changed
    /// player's assignment but the old lines stayed"). The host sends them again if the character comes back.
    fn drop_lost_clips(&mut self) {
        // By the name the host has for them: it may not have heard a new one yet (DUB-131).
        let me = self.people.iter().find(|p| Some(p.peer) == self.me).map_or(&self.name, |p| &p.name);
        let mine: BTreeSet<String> = self.roles.iter().filter(|r| r.played_by.as_ref() == Some(me)).map(|r| r.name.clone()).collect();
        self.incoming.retain(|_, i| !matches!(i, Incoming::Clip { character, .. } if !mine.contains(character)));
        let lost: Vec<Id> = self.saved.iter().filter(|(c, _)| !mine.contains(*c)).flat_map(|(_, l)| l.iter().cloned()).collect();
        self.saved.retain(|c, _| mine.contains(c));
        if mine.is_empty() {
            self.clips_lost.clear();
        }
        if let Some(store) = &self.clip_store {
            for line in lost {
                let _ = store.remove(&line);
            }
        }
    }

    /// Clips of lines this player no longer plays go, also ones on their way: a line was removed, or moved to someone
    /// else's character (DUB-122).
    fn keep_lines(&mut self, lines: &[Id]) {
        self.incoming.retain(|_, i| !matches!(i, Incoming::Clip { line, .. } if !lines.contains(&line.id)));
        self.clips_lost.retain(|l, _| lines.contains(l));
        let store = &self.clip_store;
        self.saved.retain(|_, saved| {
            saved.retain(|l| {
                let mine = lines.contains(l);
                if !mine && let Some(store) = store {
                    let _ = store.remove(l);
                }
                mine
            });
            !saved.is_empty()
        });
    }

    /// Keeps a piece that came, and what it completes. Gives what the host has to hear besides `Got`.
    fn piece(&mut self, c: letsdubit_protocol::chunk::Chunk) -> Vec<Effect> {
        let Some(inc) = self.incoming.get_mut(&c.file_id) else { return vec![] };
        let id = c.file_id;
        let a = inc.pieces().get_or_insert_with(|| Assembler::new(&c));
        if a.add(c).is_err() {
            return vec![];
        }
        let (have, count) = a.have();
        if let Some(r) = self.result.as_mut().filter(|r| r.0 == id) {
            *r = (id, have, count);
        }
        if let Some((o, _)) = self.offer.as_mut().filter(|(_, f)| *f == Some(id)) {
            o.getting = Some((have, count));
        }
        if have < count {
            return vec![];
        }
        match self.incoming.remove(&id).expect("just found") {
            Incoming::Clip { line, character, lead_ms, voice, pieces } => {
                let Ok(bytes) = pieces.expect("just made").finish() else { return vec![] };
                // Players know characters by name, as roles name them: the clip is saved with its character's name, so
                // Record can show each line's character and colour, and filter by character (Jakub, 20 Dec).
                match self.clip_store.as_ref().map(|store| store.save(&line, &character, lead_ms, &voice, &bytes)) {
                    Some(Ok(())) => {
                        // It may have been another character's until now.
                        self.saved.retain(|_, s| { s.remove(&line.id); !s.is_empty() });
                        self.saved.entry(character).or_default().insert(line.id);
                        self.clips_lost.remove(&line.id);
                        self.texts.insert(line.id, line.text);
                    }
                    Some(Err(e)) => {
                        let why = NotKept::from(e);
                        self.clips_lost.insert(line.id, why);
                        return vec![self.say(&GameMessage::ClipLost { line: line.id, disk_full: why == NotKept::DiskFull })];
                    }
                    None => {}
                }
            }
            Incoming::Result { name, srt, vtt, pieces } => {
                let Ok(zip) = pieces.expect("just made").finish() else { return vec![] };
                self.whole = Some(self.announced);
                // The dubbed video, taken out of the zip to watch.
                let video = crate::zip::unzip(&zip).and_then(|f| f.into_iter().find(|(n, _)| n.ends_with(" (dubbed).mp4"))).map(|(_, b)| b).unwrap_or_default();
                self.keep(ResultBundle { name, zip, video, srt, vtt });
            }
            Incoming::Project { pieces } => {
                let Some((o, _)) = self.offer.as_mut() else { return vec![] };
                let kept = match (pieces.expect("just made").finish(), &self.result_store) {
                    (Ok(file), Some(store)) => store.save_project(&o.name, &file).map_err(NotKept::from),
                    _ => Err(NotKept::Other),
                };
                // Kept, or asked for again with Download.
                o.saved = kept.is_ok();
                o.not_kept = kept.err();
                o.getting = None;
            }
        }
        vec![]
    }

    /// The characters, with this player's takes as they are here.
    fn roles_here(&self) -> Vec<Role> {
        let here = |r: &Role| self.saved.get(&r.name).map_or(0, |lines| lines.iter().filter(|l| self.at_host.contains(l) || self.unsent.iter().any(|t| t.line == **l)).count() as u32);
        let count = |r: &Role| if self.recording && r.played_by.as_ref() == Some(&self.name) { Role { kept: r.kept.max(here(r)), ..r.clone() } } else { r.clone() };
        self.roles.iter().map(count).collect()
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
            removed: self.removed.clone(),
            roles: self.roles_here(),
            sending: self.saved.iter().filter(|(_, lines)| self.unsent.iter().any(|t| lines.contains(&t.line))).map(|(name, _)| name.clone()).collect(),
            played: self.played.clone(),
            clips: self.saved.iter().map(|(k, v)| (k.clone(), v.len() as u32)).collect(),
            kept: self.kept.clone(),
            game: self.game,
            unsent: self.unsent.iter().map(|t| t.line).collect::<BTreeSet<_>>().into_iter().collect(),
            lost: self.lost.iter().copied().collect(),
            clips_not_kept: self.clips_lost.values().find(|w| **w == NotKept::DiskFull).or_else(|| self.clips_lost.values().next()).copied(),
            lost_texts: self.lost.iter().map(|l| self.texts.get(l).cloned().unwrap_or_default()).collect(),
            host_disk_full: self.host_disk_full,
            recording: self.recording,
            cancelled: self.cancelled,
            host_in_lobby: self.host_in_lobby,
            result: self.result.map(|(_, got, of)| (got, of)),
            result_not_kept: self.not_kept.as_ref().map(|n| n.1),
            exporting_again: self.exporting_again,
            result_failed: self.result_failed,
            downloaded: self.whole.is_some() && self.whole == self.downloaded,
            project: self.project.clone(),
            origin: self.origin.clone(),
            rename_error: self.rename_error,
            project_file: self.offer.as_ref().map(|(o, _)| o.clone()),
            closes_in: self.closes_in,
        }
    }

    /// A new name in the party (DUB-36); the relay checks nobody else has it.
    pub fn rename(&mut self, name: &str) -> Vec<Effect> {
        self.rename_error = None;
        if self.status != PlayerStatus::Joined {
            return vec![];
        }
        vec![Effect::Send(ClientFrame::Rename { name: name.trim().to_string() })]
    }

    pub fn join(&mut self) -> Vec<Effect> {
        match self.status {
            PlayerStatus::Idle | PlayerStatus::Unreachable | PlayerStatus::NotEncrypted | PlayerStatus::Refused(_) | PlayerStatus::Ended(_) => {
                self.me = None;
                self.host_away = false;
                self.closes_in = None;
                self.host_name = None;
                self.people.clear();
                self.removed.clear();
                self.roles.clear();
                self.played.clear();
                self.project.clear();
                self.origin.clear();
                self.rename_error = None;
                self.game = None;
                self.kept.clear();
                self.at_host.clear();
                self.forget_takes();
                self.clips_lost.clear();
                self.taking = false;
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

    /// Joins another party with this session, unless it is in one already. `key`: a new secret.
    pub fn start(&mut self, relay_url: String, code: String, name: String, key: String) -> Vec<Effect> {
        if matches!(self.status, PlayerStatus::Connecting | PlayerStatus::Joined | PlayerStatus::Reconnecting) {
            return vec![];
        }
        let clips = self.clip_store.take();
        let result = self.result_store.take();
        let last = std::mem::take(&mut self.key);
        *self = Self::new(relay_url, code, name, self.device, self.codec.clone()).with_keys(key, last);
        self.clip_store = clips;
        self.result_store = result;
        self.join()
    }

    /// The player went back to the lobby, or left it for a game (DUB-49).
    pub fn set_in_lobby(&mut self, here: bool) -> Vec<Effect> {
        let changed = std::mem::replace(&mut self.in_lobby, here) != here;
        if changed && self.status == PlayerStatus::Joined { self.status_to_host() } else { vec![] }
    }

    /// What the host assumes of someone who just (re)joined needs no message.
    fn status_after_join(&self) -> Vec<Effect> {
        if self.in_lobby { vec![] } else { self.status_to_host() }
    }

    fn status_to_host(&self) -> Vec<Effect> {
        vec![self.say(&GameMessage::PlayerStatus { in_lobby: self.in_lobby })]
    }

    fn end(&mut self, why: EndReason) -> Vec<Effect> {
        self.status = PlayerStatus::Ended(why);
        self.forget_takes();
        self.me = None;
        vec![Effect::Disconnect]
    }

    fn refused(&mut self, code: ErrorCode) -> Vec<Effect> {
        let why = match code {
            ErrorCode::NameTaken => JoinError::NameTaken,
            ErrorCode::NameInvalid => JoinError::NameInvalid,
            ErrorCode::LobbyFull => JoinError::LobbyFull,
            ErrorCode::VersionMismatch => JoinError::Outdated,
            ErrorCode::TooMany => JoinError::TooMany,
            _ => JoinError::NoSuchLobby,
        };
        self.refuse(why)
    }

    fn refuse(&mut self, why: JoinError) -> Vec<Effect> {
        self.status = PlayerStatus::Refused(why);
        vec![Effect::Disconnect]
    }
}

impl<C: Codec + Clone> Session for PlayerSession<C> {
    fn connected(&mut self) -> Vec<Effect> {
        match (self.status, &self.code) {
            (PlayerStatus::Connecting | PlayerStatus::Reconnecting, Some(code)) => {
                vec![Effect::Send(ClientFrame::Join { code: code.clone(), name: self.name.clone(), device: self.device, key: self.key.clone(), last: self.last_key.clone() })]
            }
            _ => vec![],
        }
    }

    fn frame(&mut self, frame: RelayFrame) -> Vec<Effect> {
        match (self.status, frame) {
            (PlayerStatus::Connecting | PlayerStatus::Reconnecting, RelayFrame::Joined { peer, .. }) => {
                self.status = PlayerStatus::Joined;
                self.me = Some(peer);
                // Only for taking a place over: once another tab or device has this one, nothing but "Use this one" takes it
                // back (DUB-220).
                self.last_key.clear();
                // The server says so again if it still does.
                self.closes_in = None;
                self.attempt = 0;
                // The host says so again if it still is.
                self.host_disk_full = false;
                self.wait_for_host();
                self.status_after_join()
            }
            (PlayerStatus::Connecting, RelayFrame::Error(code)) => self.refused(code),
            (PlayerStatus::Connecting, RelayFrame::Kicked) => self.refuse(JoinError::Removed),
            // Our key gives us our place back, so somebody else has it (DUB-220).
            (PlayerStatus::Reconnecting, RelayFrame::Error(ErrorCode::NameTaken)) => self.end(EndReason::Replaced),
            (PlayerStatus::Reconnecting, RelayFrame::Error(ErrorCode::TooMany)) => {
                let mut fx = vec![Effect::Disconnect];
                fx.extend(self.connection_lost());
                fx
            }
            (PlayerStatus::Reconnecting, RelayFrame::Error(ErrorCode::NoSuchLobby)) => self.end(EndReason::ServerLost),
            (PlayerStatus::Reconnecting, RelayFrame::Error(code)) => self.refused(code),
            (PlayerStatus::Joined, RelayFrame::Renamed { peer, name }) if Some(peer) == self.me => {
                self.name = name;
                self.rename_error = None;
                vec![]
            }
            // While joined, a refused name is a new name refused, not the party.
            (PlayerStatus::Joined, RelayFrame::Error(ErrorCode::NameTaken)) => {
                self.rename_error = Some(NameError::Taken);
                vec![]
            }
            (PlayerStatus::Joined, RelayFrame::Error(ErrorCode::NameInvalid)) => {
                self.rename_error = Some(NameError::Invalid);
                vec![]
            }
            (_, RelayFrame::Closing { seconds }) => {
                self.closes_in = seconds;
                vec![]
            }
            // The host said more than that, if they said anything.
            (PlayerStatus::Joined, RelayFrame::People { host_name, players }) => {
                if self.host_name.is_none() {
                    self.host_name = Some(host_name);
                    self.people = players.into_iter().map(|p| Person { peer: p.peer, name: p.name, device: p.device, connected: p.connected, in_lobby: true }).collect();
                }
                vec![]
            }
            (_, RelayFrame::HostAway) => {
                self.host_away = true;
                self.wait_for_host();
                vec![]
            }
            (PlayerStatus::Joined, RelayFrame::HostBack) => {
                self.host_away = false;
                self.host_disk_full = false;
                self.wait_for_host();
                self.status_after_join()
            }
            (PlayerStatus::Joined | PlayerStatus::Reconnecting, RelayFrame::LobbyClosed) => self.end(if self.host_away { EndReason::HostLost } else { EndReason::LobbyClosed }),
            (PlayerStatus::Joined | PlayerStatus::Reconnecting, RelayFrame::Kicked) => self.end(EndReason::Kicked),
            (PlayerStatus::Joined, RelayFrame::Deliver { from: HOST, payload }) => {
                // The host is there, also when they came back while this player was away: only who is there then hears
                // HostBack (DUB-138).
                self.host_away = false;
                match Payload::decode(&payload) {
                    Ok(Payload::Message(bytes)) => match self.codec.decode(&bytes) {
                        Some(GameMessage::LobbyState { host_name, project, origin, players, roles, recording, cancelled, host_in_lobby }) => {
                            self.host_name = Some(host_name);
                            self.project = project;
                            self.origin = origin;
                            self.people = players;
                            self.roles = roles;
                            self.drop_lost_clips();
                            // The next game starts clean (Jakub, 17 Dec 21:26).
                            if recording && !self.recording {
                                self.drop_result();
                                self.drop_offer();
                                self.played.clear();
                            }
                            self.cancelled = cancelled;
                            self.host_in_lobby = host_in_lobby;
                            self.exporting_again &= !host_in_lobby;
                            // The host waits for the takes sent before this (DUB-119).
                            if std::mem::replace(&mut self.recording, recording) && !recording {
                                if self.unsent.is_empty() && !self.at_record {
                                    return vec![self.say(&GameMessage::TakesSent)];
                                }
                                self.last_takes = true;
                            }
                        }
                        Some(GameMessage::Removed { peers }) => self.removed = peers,
                        Some(GameMessage::Played { roles }) => self.played = roles,
                        Some(GameMessage::Game { number }) => {
                            if self.game.replace(number) != Some(number) {
                                self.forget_takes();
                                self.kept.clear();
                                self.at_host.clear();
                            }
                            // The host is back, or the player: the rest of what was half in comes next, or never (DUB-208).
                            if !self.host_ready
                                && self.whole.is_none()
                                && let Some((old, ..)) = self.result.take()
                                && let Some(Incoming::Result { pieces: Some(half), .. }) = self.incoming.remove(&old)
                            {
                                self.half = Some((self.announced, half));
                            }
                            self.host_ready = true;
                            let mut fx = self.next_take();
                            fx.extend(self.tell_takes());
                            return fx;
                        }
                        Some(GameMessage::TakeIn { file_id }) if self.sending == Some(file_id) => {
                            self.at_host.extend(self.unsent.pop_front().map(|t| t.line));
                            self.sending = None;
                            let mut fx = self.next_take();
                            fx.extend(self.tell_takes());
                            return fx;
                        }
                        // Not when a newer take of the line is on its way.
                        Some(GameMessage::TakeLost { line }) if !self.unsent.iter().any(|t| t.line == line) => {
                            self.kept.retain(|l| *l != line);
                            self.at_host.remove(&line);
                            self.lost.insert(line);
                        }
                        Some(GameMessage::HostDisk { full }) => self.host_disk_full = full,
                        Some(GameMessage::Clip { line, character, lead_ms, voice, file_id }) => {
                            self.incoming.insert(file_id, Incoming::Clip { line, character, lead_ms, voice, pieces: None });
                        }
                        Some(GameMessage::YourLines { lines }) => self.keep_lines(&lines),
                        Some(GameMessage::KeptLines { lines }) => {
                            self.at_host = lines.iter().copied().collect();
                            self.kept = lines;
                        }
                        // Sent again after a lost connection, but all of it is here (DUB-121).
                        Some(GameMessage::Result { file_id, pieces, sha256, .. }) if self.whole == Some(sha256) => {
                            self.result = Some((file_id, pieces, pieces));
                            return vec![self.say(&GameMessage::ResultFrom { file_id, from: pieces })];
                        }
                        Some(GameMessage::Result { file_id, pieces, sha256, name, srt, vtt }) => {
                            // A newer result replaces one still on its way.
                            if let Some((old, ..)) = self.result {
                                self.incoming.remove(&old);
                            }
                            let half = self.half.take().filter(|(of, half)| *of == sha256 && half.file_id() == file_id).map(|(_, half)| half);
                            let from = half.as_ref().map_or(0, Assembler::next);
                            self.incoming.insert(file_id, Incoming::Result { name, srt, vtt, pieces: half });
                            self.result = Some((file_id, from, pieces));
                            self.announced = sha256;
                            self.whole = None;
                            self.not_kept = None;
                            self.exporting_again = false;
                            self.result_failed = false;
                            return vec![self.say(&GameMessage::ResultFrom { file_id, from })];
                        }
                        Some(GameMessage::ProjectOffered { name, size }) => {
                            // Told again after a lost connection: a project saved already stays saved (DUB-89).
                            let same = self.offer.as_ref().filter(|(o, _)| o.name == name && o.size == size);
                            if !same.is_some_and(|(o, _)| o.downloaded) {
                                // It was on its way when the host's connection dropped (DUB-121).
                                let getting = same.is_some_and(|(o, _)| o.getting.is_some());
                                let cut = same.is_some_and(|(o, _)| o.cut);
                                self.drop_offer();
                                self.offer = Some((ProjectOffer { name, size, getting: None, cut, saved: false, not_kept: None, downloaded: false }, None));
                                if getting {
                                    return self.want_project();
                                }
                            }
                        }
                        Some(GameMessage::ProjectWithdrawn) => self.drop_offer(),
                        Some(GameMessage::ProjectFile { file_id, pieces }) => {
                            // Only what was asked for, and the newest of it.
                            if let Some((o, f)) = self.offer.as_mut().filter(|(o, _)| o.getting.is_some()) {
                                if let Some(old) = f.replace(file_id) {
                                    self.incoming.remove(&old);
                                }
                                o.getting = Some((0, pieces));
                                self.incoming.insert(file_id, Incoming::Project { pieces: None });
                            }
                        }
                        Some(GameMessage::ResultWithdrawn) => {
                            self.drop_result();
                            self.exporting_again = true;
                        }
                        Some(GameMessage::ResultFailed) => {
                            self.drop_result();
                            self.result_failed = true;
                        }
                        _ => {}
                    },
                    Ok(Payload::Chunk(c)) => {
                        let mut fx = self.piece(c);
                        // Each piece is answered, so the host sends the next (Jakub, 17 Dec 23:54).
                        fx.push(self.say(&GameMessage::Got));
                        return fx;
                    }
                    Err(_) => {}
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
                self.wait_for_host();
                // The host stops sending the project file: Download asks again (DUB-55).
                if let Some((o, f)) = self.offer.as_mut() {
                    o.cut |= o.getting.take().is_some();
                    if let Some(id) = f.take() {
                        self.incoming.remove(&id);
                    }
                }
                let wait = backoff(self.attempt);
                self.attempt += 1;
                vec![Effect::RetryAfter(wait)]
            }
            _ => vec![],
        }
    }

    fn not_encrypted(&mut self) -> Vec<Effect> {
        if self.status != PlayerStatus::Connecting {
            return self.connection_lost();
        }
        self.status = PlayerStatus::NotEncrypted;
        vec![]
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
                self.not_kept = None;
                self.forget_takes();
                self.me = None;
                vec![Effect::Send(ClientFrame::Leave), Effect::Disconnect]
            }
            _ => vec![],
        }
    }
}
