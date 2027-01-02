//! What the UI receives, shaped like client/ui/src/ports (camelCase). Shared by
//! the desktop bridge (Tauri) and the browser bridge (WebAssembly).

use letsdubit_core::id::Id;
use letsdubit_core::game::{Character, NameError, Part};
use letsdubit_core::host::{LobbyView, Status};
use letsdubit_core::player::{EndReason, JoinError, NotKept, PlayerStatus, PlayerView};
use serde::{Deserialize, Serialize};

use crate::{PersonJson, RoleJson};

/// Who plays a character, as the UI sends and receives it (DUB-9).
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum PartJson {
    Host,
    Player { name: String },
    Original,
}

impl From<&Part> for PartJson {
    fn from(p: &Part) -> Self {
        match p {
            Part::Host => Self::Host,
            Part::Player(name) => Self::Player { name: name.clone() },
            Part::Original => Self::Original,
        }
    }
}

impl From<PartJson> for Part {
    fn from(p: PartJson) -> Self {
        match p {
            PartJson::Host => Self::Host,
            PartJson::Player { name } => Self::Player(name),
            PartJson::Original => Self::Original,
        }
    }
}

/// A project's character, as the UI sends it when a project is picked.
#[derive(Deserialize, Clone)]
pub struct CharacterJson {
    pub id: String,
    pub name: String,
    pub colour: String,
    pub lines: u32,
}

impl CharacterJson {
    /// None when its id isn't one.
    pub fn character(self) -> Option<Character> {
        Some(Character { id: Id::parse(&self.id)?, name: self.name, colour: self.colour, lines: self.lines })
    }
}

#[derive(Serialize, Clone, PartialEq)]
pub struct CastJson {
    id: String,
    part: PartJson,
    /// Who had it in this recording and left (DUB-220).
    left: Option<String>,
    /// Clips of this character's lines sent to its player (DUB-10).
    clips: ClipsJson,
    /// Lines with a kept take (DUB-12).
    kept: u32,
    /// Takes recorded for this character's lines (DUB-36).
    takes: u32,
    /// Lines that would keep the original voice if the game ended now (DUB-148).
    missing: u32,
}

#[derive(Serialize, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ClipsJson {
    sent: u32,
    failed: u32,
    total: u32,
    disk_full: bool,
}

/// Something of a player on its way: takes to the host, or the dubbed video from them (DUB-219).
#[derive(Serialize, Clone, PartialEq)]
pub struct SendingJson {
    peer: u32,
    takes: u32,
}

#[derive(Serialize, Clone, PartialEq)]
pub struct GettingJson {
    peer: u32,
    percent: u32,
}

/// Clips a player has, per character name (DUB-10).
#[derive(Serialize, Clone, PartialEq)]
pub struct HaveJson {
    character: String,
    count: u32,
}

#[derive(Serialize, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct LobbyJson {
    status: &'static str,
    code: Option<String>,
    join_link: Option<String>,
    players: Vec<PersonJson>,
    /// Who the host removed (DUB-193).
    removed: Vec<u32>,
    cast: Vec<CastJson>,
    recording: bool,
    /// The host's name in the party, and a new one refused (DUB-36).
    name: String,
    rename_error: Option<&'static str>,
    /// Players can save the project (DUB-55).
    project_offered: bool,
    /// Who played whom in the game, for Result (DUB-127).
    played: Vec<RoleJson>,
    /// There was no room for the last take on this computer (DUB-148).
    disk_full: bool,
    /// Whether every player there has the dubbed video (DUB-157).
    result_sent: Option<bool>,
    /// Who doesn't have all of it, who has takes on their way, and who records one right now (DUB-219).
    getting: Vec<GettingJson>,
    sending: Vec<SendingJson>,
    taking: Vec<u32>,
    /// The last export couldn't be sent to them (DUB-220).
    result_failed: bool,
    /// The server closes the lobby in this many seconds; 0: it did (DUB-196).
    closes_in: Option<u32>,
}

impl LobbyJson {
    /// The party is up, or coming up (again).
    pub fn is_running(&self) -> bool {
        matches!(self.status, "connecting" | "open" | "reconnecting")
    }

    /// The party's game is being recorded.
    pub fn is_recording(&self) -> bool {
        self.is_running() && self.recording
    }
}

/// A refused new name as the UI says it (DUB-36), in the words of a refused join.
fn name_error(e: Option<NameError>) -> Option<&'static str> {
    e.map(|e| match e {
        NameError::Taken => "name_taken",
        NameError::Invalid => "name_invalid",
    })
}

fn not_kept(why: Option<NotKept>) -> Option<&'static str> {
    why.map(|w| match w {
        NotKept::DiskFull => "disk_full",
        NotKept::Other => "other",
    })
}

impl From<&LobbyView> for LobbyJson {
    fn from(v: &LobbyView) -> Self {
        let status = match v.status {
            Status::Idle => "idle",
            Status::Connecting => "connecting",
            Status::Open => "open",
            Status::Reconnecting => "reconnecting",
            Status::Unreachable => "unreachable",
            Status::Closed => "closed",
            Status::Taken => "taken",
            Status::Outdated => "outdated",
            Status::TooMany => "too_many",
            Status::ServerFull => "server_full",
        };
        Self {
            status, code: v.code.clone(), join_link: v.join_link.clone(), players: v.players.iter().map(Into::into).collect(), removed: v.removed.clone(),
            cast: v.cast.iter().map(|c| CastJson {
                    id: c.character.id.to_string(),
                    part: (&c.part).into(),
                    left: c.left.clone(),
                    clips: ClipsJson { sent: c.clips.sent, failed: c.clips.failed, total: c.clips.total, disk_full: c.clips.disk_full },
                    kept: c.kept,
                    takes: c.takes,
                    missing: c.missing,
                }).collect(),
            recording: v.recording,
            name: v.name.clone(),
            rename_error: name_error(v.rename_error),
            project_offered: v.project_offered,
            played: v.played.iter().map(|(_, r)| r.into()).collect(),
            disk_full: v.disk_full,
            result_sent: v.result_sent,
            getting: v.getting.iter().map(|&(peer, percent)| GettingJson { peer, percent }).collect(),
            sending: v.sending.iter().map(|&(peer, takes)| SendingJson { peer, takes }).collect(),
            taking: v.taking.clone(),
            result_failed: v.result_failed,
            closes_in: v.closes_in,
        }
    }
}

/// The project file the host lets players save (DUB-55).
#[derive(Serialize, Clone, PartialEq, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ProjectFileJson {
    name: String,
    size: u64,
    getting: Option<GotJson>,
    /// It was on its way when the connection was lost (DUB-220).
    cut: bool,
    saved: bool,
    not_kept: Option<&'static str>,
    downloaded: bool,
}

#[derive(Serialize, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PlayerJson {
    status: &'static str,
    error: Option<&'static str>,
    ended: Option<&'static str>,
    code: String,
    name: String,
    me: Option<u32>,
    host_away: bool,
    host_name: Option<String>,
    people: Vec<PersonJson>,
    /// Who the host removed (DUB-193).
    removed: Vec<u32>,
    roles: Vec<RoleJson>,
    /// This player's characters with a take the host doesn't have yet (DUB-220).
    sending: Vec<String>,
    /// Who played whom in the game that ended, for Result (DUB-127).
    played: Vec<RoleJson>,
    clips: Vec<HaveJson>,
    /// Why some of them couldn't be kept (DUB-219).
    clips_not_kept: Option<&'static str>,
    /// Lines the host has a kept take of (DUB-123).
    kept: Vec<String>,
    /// Which game this is, and the lines with a take the host doesn't have yet (DUB-123).
    game: Option<u32>,
    unsent: Vec<String>,
    /// Lines whose take the host couldn't save, and whether its disk is full (DUB-148).
    lost: Vec<String>,
    lost_texts: Vec<String>,
    host_disk_full: bool,
    recording: bool,
    /// The host cancelled the last game (DUB-62).
    cancelled: bool,
    /// The host is in the lobby (DUB-138).
    host_in_lobby: bool,
    /// The dubbed video on its way (DUB-14).
    result: Option<GotJson>,
    /// Why it couldn't be kept on this computer (DUB-157).
    result_not_kept: Option<&'static str>,
    /// The host exports again, or couldn't send it (DUB-220).
    exporting_again: bool,
    result_failed: bool,
    /// Saved already (DUB-89).
    downloaded: bool,
    /// The host's project's name, and a new name refused (DUB-36).
    project: String,
    /// The id it goes by in every copy of it (DUB-219).
    origin: String,
    rename_error: Option<&'static str>,
    project_file: Option<ProjectFileJson>,
    /// The server closes the lobby in this many seconds; 0: it did (DUB-196).
    closes_in: Option<u32>,
}

#[derive(Serialize, Clone, Default, PartialEq, Debug)]
pub struct GotJson {
    got: u32,
    of: u32,
}

impl From<&PlayerView> for PlayerJson {
    fn from(v: &PlayerView) -> Self {
        let (status, error, ended) = match v.status {
            PlayerStatus::Idle => ("idle", None, None),
            PlayerStatus::Connecting => ("connecting", None, None),
            PlayerStatus::Joined => ("joined", None, None),
            PlayerStatus::Reconnecting => ("reconnecting", None, None),
            PlayerStatus::Unreachable => ("unreachable", None, None),
            PlayerStatus::NotEncrypted => ("unreachable", Some("not_encrypted"), None),
            PlayerStatus::Refused(e) => (
                "refused",
                Some(match e {
                    JoinError::NameTaken => "name_taken",
                    JoinError::NameInvalid => "name_invalid",
                    JoinError::NoSuchLobby => "no_such_lobby",
                    JoinError::LobbyFull => "lobby_full",
                    JoinError::Removed => "removed",
                    JoinError::Outdated => "outdated",
                    JoinError::TooMany => "too_many",
                }),
                None,
            ),
            PlayerStatus::Ended(r) => (
                "ended",
                None,
                Some(match r {
                    EndReason::LobbyClosed => "lobby_closed",
                    EndReason::HostLost => "host_lost",
                    EndReason::ServerLost => "server_lost",
                    EndReason::Replaced => "replaced",
                    EndReason::Kicked => "kicked",
                }),
            ),
        };
        Self {
            status,
            error,
            ended,
            code: v.code.clone(),
            name: v.name.clone(),
            me: v.me,
            host_away: v.host_away,
            host_name: v.host_name.clone(),
            people: v.people.iter().map(Into::into).collect(),
            removed: v.removed.clone(),
            roles: v.roles.iter().map(Into::into).collect(),
            sending: v.sending.clone(),
            played: v.played.iter().map(Into::into).collect(),
            clips: v.clips.iter().map(|(character, count)| HaveJson { character: character.clone(), count: *count }).collect(),
            clips_not_kept: not_kept(v.clips_not_kept),
            kept: v.kept.iter().map(|l| l.to_string()).collect(),
            game: v.game,
            unsent: v.unsent.iter().map(|l| l.to_string()).collect(),
            lost: v.lost.iter().map(|l| l.to_string()).collect(),
            lost_texts: v.lost_texts.clone(),
            host_disk_full: v.host_disk_full,
            recording: v.recording,
            cancelled: v.cancelled,
            host_in_lobby: v.host_in_lobby,
            result: v.result.map(|(got, of)| GotJson { got, of }),
            result_not_kept: not_kept(v.result_not_kept),
            exporting_again: v.exporting_again,
            result_failed: v.result_failed,
            downloaded: v.downloaded,
            project: v.project.clone(),
            origin: v.origin.clone(),
            rename_error: name_error(v.rename_error),
            project_file: v.project_file.as_ref().map(|o| ProjectFileJson {
                name: o.name.clone(),
                size: o.size,
                getting: o.getting.map(|(got, of)| GotJson { got, of }),
                cut: o.cut,
                saved: o.saved,
                not_kept: not_kept(o.not_kept),
                downloaded: o.downloaded,
            }),
            closes_in: v.closes_in,
        }
    }
}
