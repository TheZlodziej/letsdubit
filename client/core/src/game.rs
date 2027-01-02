//! Messages between the host and players, carried inside the relay's
//! Send/Deliver frames. Encoded by a `Codec` (JSON on every platform).

use crate::id::Id;
use letsdubit_protocol::{Device, PeerId};

/// Someone in the lobby other than the host, as everyone sees them.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Person {
    pub peer: PeerId,
    pub name: String,
    pub device: Device,
    pub connected: bool,
    /// In the lobby, not on Progress, Record or Result (DUB-49).
    pub in_lobby: bool,
}

/// A character of the project being dubbed, as the host's lobby lists it (DUB-9).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Character {
    pub id: Id,
    pub name: String,
    pub colour: String,
    pub lines: u32,
}

/// Who voices a character. Players are kept by name, so a rejoin keeps them.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Part {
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
    /// Who had it in this recording and left; nobody has it since (DUB-220).
    pub left: Option<String>,
    /// Lines with a kept take (DUB-12).
    pub kept: u32,
    /// Takes recorded for this character's lines, for the stats at the end (DUB-36).
    pub takes: u32,
}

/// A line of the project, as a clip carries it (DUB-10).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LineInfo {
    pub id: Id,
    /// The character's id.
    pub character: Id,
    pub start_ms: u64,
    pub end_ms: u64,
    pub text: String,
}

/// Why a new name in the lobby was refused (DUB-36).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum NameError {
    /// Someone else in the lobby has it.
    Taken,
    Invalid,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum GameMessage {
    /// Host to all players, after every change in the lobby or the cast.
    /// `project` is the picked project's name, "" before one is picked (DUB-36). `origin` is the id it goes by in every
    /// copy of it, so a player's own copy is known (DUB-219).
    /// `cancelled`: the host cancelled the last game; players go back to the lobby, not to Result (DUB-62).
    /// `host_in_lobby`: false from a game's start until the host is back in the lobby (DUB-138).
    LobbyState { host_name: String, project: String, origin: String, players: Vec<Person>, roles: Vec<Role>, recording: bool, cancelled: bool, host_in_lobby: bool },
    /// Host to players, once recording ended: who played whom in that game. `roles` go on to the next one, for which
    /// characters are handed out anew, and no longer have who left (DUB-127).
    Played { roles: Vec<Role> },
    /// Host to players: everyone the host has removed from the party, told before they are gone from its `players`, and to
    /// whoever (re)joins. An older player skips it (DUB-193).
    Removed { peers: Vec<PeerId> },
    /// Player to host.
    PlayerStatus { in_lobby: bool },
    /// Host to one player: the clip of a line follows as pieces with this
    /// file id; the line starts `lead_ms` into it (DUB-10).
    /// `voice`: how loud the line's character is in the clip, `project::WAVEFORM_PER_SECOND` bytes a second from its
    /// start; empty when the host's project has no separate voices (DUB-128).
    Clip { line: LineInfo, character: String, lead_ms: u64, voice: Vec<u8>, file_id: u64 },
    /// Host to one player: the lines they play. Clips of any other line go: it was removed, or moved to someone else's
    /// character (DUB-122).
    YourLines { lines: Vec<Id> },
    /// Host to one player who (re)joins a game, or is given a character during it: which of their lines have a kept
    /// take already (DUB-123).
    KeptLines { lines: Vec<Id> },
    /// Player to host: a kept take of a line follows as pieces; it starts at
    /// `start_ms` in the video (DUB-12).
    /// `tries`: takes recorded for the line, this one included (DUB-36).
    /// `normalize`: turned to the loudness of the voice it replaces (DUB-64); an older player's takes are.
    /// `game`: the one it was kept in, as `Game` told it, so it never lands in the next one; an older player doesn't say
    /// (DUB-148).
    Take { line: Id, start_ms: u64, file_id: u64, tries: u32, normalize: bool, game: Option<u32> },
    /// Player to host, when it changes: how many kept takes of theirs the host doesn't have yet, and whether they are
    /// recording a line right now (DUB-219).
    PlayerTakes { waiting: u32, taking: bool },
    /// Player to host: this line's clip came, but it couldn't be kept on their computer (DUB-219).
    ClipLost { line: Id, disk_full: bool },
    /// Player to host: send the clips that couldn't be kept again (DUB-219).
    WantClips,
    /// Player to host, once recording ended: every take they kept is on its way before this, so it's in when this is
    /// (DUB-119).
    TakesSent,
    /// Host to players: which game this is. Told when it starts, to whoever joins, and when the host is back after a
    /// lost connection: takes of this game the host doesn't have yet can go now, those of another one never (DUB-121).
    Game { number: u32 },
    /// Host to player: all of this take came, so it needn't be sent again (DUB-121).
    TakeIn { file_id: u64 },
    /// Host to player: the take of this line that just came couldn't be saved, so it has to be kept again (DUB-148).
    TakeLost { line: Id },
    /// Host to players: whether there is no room for takes on the host's computer. Told when it changes, and to whoever
    /// joins while there is none (DUB-148).
    HostDisk { full: bool },
    /// Player to host: the first piece of the result just announced they don't have yet, so after a lost connection it
    /// goes on from there; the number of its pieces when they have it all (DUB-121, DUB-216).
    ResultFrom { file_id: u64, from: u32 },
    /// Host to one player: the host's whole export follows as a zip in pieces
    /// with this file id, named `name`; the subtitles come along to watch it
    /// with (DUB-14, Jakub 17 Dec 22:14).
    /// `sha256` is the zip's, which tells one export from another.
    Result { file_id: u64, pieces: u32, sha256: [u8; 32], name: String, srt: String, vtt: String },
    /// Host to all players: the host is exporting again; the last result, and any of it still on its way, is gone
    /// until the new one comes (Jakub, 17 Dec 23:54).
    ResultWithdrawn,
    /// Host to players: the host exported, but the video couldn't be sent. `Result` follows if the host sends it again
    /// (DUB-220).
    ResultFailed,
    /// Player to host: a piece arrived; the host sends the next (Jakub, 17 Dec 23:54).
    Got,
    /// Host to players: they may save the party's project, a project file this big (DUB-55).
    ProjectOffered { name: String, size: u64 },
    /// Host to players: the project can't be saved any more; any of it still on its way is gone (DUB-55).
    ProjectWithdrawn,
    /// Player to host: send me the project file (DUB-55).
    WantProject,
    /// Host to one player: the project file follows as pieces with this file id (DUB-55).
    ProjectFile { file_id: u64, pieces: u32 },
}
