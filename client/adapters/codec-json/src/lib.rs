//! `Codec` as JSON, and the JSON shapes of the views the UI gets. The shapes
//! live here, so core types stay free of serde.
//!
//! `{"type":"lobby_state","hostName":"Jakub","project":"","players":[{"peer":1,"name":"Ola","device":"browser","connected":true,"inLobby":true}],"roles":[],"recording":false,"cancelled":false}`
//! `{"type":"player_status","inLobby":true}`

use letsdubit_core::id::Id;
use letsdubit_core::game::{GameMessage, LineInfo, Person, Role};
use letsdubit_core::ports::Codec;
use letsdubit_protocol::Device;
use serde::{Deserialize, Serialize};

pub mod views;

#[derive(Serialize, Deserialize, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PersonJson {
    pub peer: u32,
    pub name: String,
    pub device: DeviceJson,
    pub connected: bool,
    /// Back in the lobby since the last game (DUB-49).
    pub in_lobby: bool,
}

/// A character and who plays it (DUB-9).
#[derive(Serialize, Deserialize, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RoleJson {
    pub name: String,
    pub colour: String,
    pub lines: u32,
    pub played_by: Option<String>,
    /// DUB-220.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub left: Option<String>,
    pub kept: u32,
    pub takes: u32,
}

impl From<&Role> for RoleJson {
    fn from(r: &Role) -> Self {
        Self { name: r.name.clone(), colour: r.colour.clone(), lines: r.lines, played_by: r.played_by.clone(), left: r.left.clone(), kept: r.kept, takes: r.takes }
    }
}

impl From<RoleJson> for Role {
    fn from(r: RoleJson) -> Self {
        Self { name: r.name, colour: r.colour, lines: r.lines, played_by: r.played_by, left: r.left, kept: r.kept, takes: r.takes }
    }
}

#[derive(Serialize, Deserialize, Clone, Copy, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum DeviceJson {
    Desktop,
    Browser,
}

fn yes() -> bool {
    true
}

fn is_true(b: &bool) -> bool {
    *b
}

#[derive(Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
enum MessageJson {
    #[serde(rename_all = "camelCase")]
    LobbyState {
        host_name: String,
        /// Empty before a project is picked (DUB-36).
        project: String,
        /// DUB-219.
        #[serde(default, skip_serializing_if = "String::is_empty")]
        origin: String,
        players: Vec<PersonJson>,
        roles: Vec<RoleJson>,
        recording: bool,
        /// The host cancelled the last game (DUB-62).
        cancelled: bool,
        /// Left out while true, as an older host does (DUB-138).
        #[serde(default = "yes", skip_serializing_if = "is_true")]
        host_in_lobby: bool,
    },
    /// DUB-193.
    Removed { peers: Vec<u32> },
    /// DUB-127.
    Played { roles: Vec<RoleJson> },
    #[serde(rename_all = "camelCase")]
    PlayerStatus { in_lobby: bool },
    #[serde(rename_all = "camelCase")]
    Clip {
        line: LineJson,
        character: String,
        lead_ms: u64,
        /// Not from an older host, nor for a project without separate voices (DUB-128).
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        voice: Vec<u8>,
        file_id: u64,
    },
    /// DUB-122.
    YourLines { lines: Vec<String> },
    /// DUB-123.
    KeptLines { lines: Vec<String> },
    #[serde(rename_all = "camelCase")]
    Take {
        line: String,
        start_ms: u64,
        file_id: u64,
        tries: u32,
        normalize: bool,
        /// Not from an older player (DUB-148).
        #[serde(default, skip_serializing_if = "Option::is_none")]
        game: Option<u32>,
    },
    #[serde(rename_all = "camelCase")]
    Result { file_id: u64, pieces: u32, sha256: [u8; 32], name: String, srt: String, vtt: String },
    ResultWithdrawn,
    /// DUB-220.
    ResultFailed,
    Got,
    /// DUB-55.
    ProjectOffered { name: String, size: u64 },
    ProjectWithdrawn,
    WantProject,
    /// DUB-219.
    PlayerTakes { waiting: u32, taking: bool },
    #[serde(rename_all = "camelCase")]
    ClipLost { line: String, disk_full: bool },
    WantClips,
    /// DUB-119.
    TakesSent,
    /// DUB-121.
    Game { number: u32 },
    #[serde(rename_all = "camelCase")]
    TakeIn { file_id: u64 },
    /// DUB-148.
    TakeLost { line: String },
    HostDisk { full: bool },
    #[serde(rename_all = "camelCase")]
    ResultFrom { file_id: u64, from: u32 },
    #[serde(rename_all = "camelCase")]
    ProjectFile { file_id: u64, pieces: u32 },
}

/// A line inside a clip announcement (DUB-10).
#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct LineJson {
    pub id: String,
    pub character: String,
    pub start_ms: u64,
    pub end_ms: u64,
    pub text: String,
}

impl From<&LineInfo> for LineJson {
    fn from(l: &LineInfo) -> Self {
        Self { id: l.id.to_string(), character: l.character.to_string(), start_ms: l.start_ms, end_ms: l.end_ms, text: l.text.clone() }
    }
}

impl LineJson {
    /// None when an id isn't one.
    fn info(self) -> Option<LineInfo> {
        Some(LineInfo { id: Id::parse(&self.id)?, character: Id::parse(&self.character)?, start_ms: self.start_ms, end_ms: self.end_ms, text: self.text })
    }
}

impl From<Device> for DeviceJson {
    fn from(d: Device) -> Self {
        match d {
            Device::Desktop => Self::Desktop,
            Device::Browser => Self::Browser,
        }
    }
}

impl From<DeviceJson> for Device {
    fn from(d: DeviceJson) -> Self {
        match d {
            DeviceJson::Desktop => Self::Desktop,
            DeviceJson::Browser => Self::Browser,
        }
    }
}

impl From<&Person> for PersonJson {
    fn from(p: &Person) -> Self {
        Self { peer: p.peer, name: p.name.clone(), device: p.device.into(), connected: p.connected, in_lobby: p.in_lobby }
    }
}

impl From<PersonJson> for Person {
    fn from(p: PersonJson) -> Self {
        Self { peer: p.peer, name: p.name, device: p.device.into(), connected: p.connected, in_lobby: p.in_lobby }
    }
}

#[derive(Clone, Copy, Default)]
pub struct JsonCodec;

impl Codec for JsonCodec {
    fn encode(&self, m: &GameMessage) -> Vec<u8> {
        let json = match m {
            GameMessage::LobbyState { host_name, project, origin, players, roles, recording, cancelled, host_in_lobby } => MessageJson::LobbyState {
                host_name: host_name.clone(),
                project: project.clone(),
                origin: origin.clone(),
                players: players.iter().map(Into::into).collect(),
                roles: roles.iter().map(Into::into).collect(),
                recording: *recording,
                cancelled: *cancelled,
                host_in_lobby: *host_in_lobby,
            },
            GameMessage::Removed { peers } => MessageJson::Removed { peers: peers.clone() },
            GameMessage::Played { roles } => MessageJson::Played { roles: roles.iter().map(Into::into).collect() },
            GameMessage::PlayerStatus { in_lobby } => MessageJson::PlayerStatus { in_lobby: *in_lobby },
            GameMessage::Clip { line, character, lead_ms, voice, file_id } => {
                MessageJson::Clip { line: line.into(), character: character.clone(), lead_ms: *lead_ms, voice: voice.clone(), file_id: *file_id }
            }
            GameMessage::YourLines { lines } => MessageJson::YourLines { lines: lines.iter().map(Id::to_string).collect() },
            GameMessage::KeptLines { lines } => MessageJson::KeptLines { lines: lines.iter().map(Id::to_string).collect() },
            GameMessage::Take { line, start_ms, file_id, tries, normalize, game } => MessageJson::Take { line: line.to_string(), start_ms: *start_ms, file_id: *file_id, tries: *tries, normalize: *normalize, game: *game },
            GameMessage::Result { file_id, pieces, sha256, name, srt, vtt } => MessageJson::Result { file_id: *file_id, pieces: *pieces, sha256: *sha256, name: name.clone(), srt: srt.clone(), vtt: vtt.clone() },
            GameMessage::ResultWithdrawn => MessageJson::ResultWithdrawn,
            GameMessage::ResultFailed => MessageJson::ResultFailed,
            GameMessage::Got => MessageJson::Got,
            GameMessage::ProjectOffered { name, size } => MessageJson::ProjectOffered { name: name.clone(), size: *size },
            GameMessage::ProjectWithdrawn => MessageJson::ProjectWithdrawn,
            GameMessage::WantProject => MessageJson::WantProject,
            GameMessage::PlayerTakes { waiting, taking } => MessageJson::PlayerTakes { waiting: *waiting, taking: *taking },
            GameMessage::ClipLost { line, disk_full } => MessageJson::ClipLost { line: line.to_string(), disk_full: *disk_full },
            GameMessage::WantClips => MessageJson::WantClips,
            GameMessage::TakesSent => MessageJson::TakesSent,
            GameMessage::Game { number } => MessageJson::Game { number: *number },
            GameMessage::TakeIn { file_id } => MessageJson::TakeIn { file_id: *file_id },
            GameMessage::TakeLost { line } => MessageJson::TakeLost { line: line.to_string() },
            GameMessage::HostDisk { full } => MessageJson::HostDisk { full: *full },
            GameMessage::ResultFrom { file_id, from } => MessageJson::ResultFrom { file_id: *file_id, from: *from },
            GameMessage::ProjectFile { file_id, pieces } => MessageJson::ProjectFile { file_id: *file_id, pieces: *pieces },
        };
        serde_json::to_vec(&json).expect("game messages always serialize")
    }

    fn decode(&self, bytes: &[u8]) -> Option<GameMessage> {
        Some(match serde_json::from_slice(bytes).ok()? {
            MessageJson::LobbyState { host_name, project, origin, players, roles, recording, cancelled, host_in_lobby } => GameMessage::LobbyState {
                host_name,
                project,
                origin,
                players: players.into_iter().map(Into::into).collect(),
                roles: roles.into_iter().map(Into::into).collect(),
                recording,
                cancelled,
                host_in_lobby,
            },
            MessageJson::Removed { peers } => GameMessage::Removed { peers },
            MessageJson::Played { roles } => GameMessage::Played { roles: roles.into_iter().map(Into::into).collect() },
            MessageJson::PlayerStatus { in_lobby } => GameMessage::PlayerStatus { in_lobby },
            MessageJson::Clip { line, character, lead_ms, voice, file_id } => GameMessage::Clip { line: line.info()?, character, lead_ms, voice, file_id },
            MessageJson::YourLines { lines } => GameMessage::YourLines { lines: lines.iter().map(|l| Id::parse(l)).collect::<Option<_>>()? },
            MessageJson::KeptLines { lines } => GameMessage::KeptLines { lines: lines.iter().map(|l| Id::parse(l)).collect::<Option<_>>()? },
            MessageJson::Take { line, start_ms, file_id, tries, normalize, game } => GameMessage::Take { line: Id::parse(&line)?, start_ms, file_id, tries, normalize, game },
            MessageJson::Result { file_id, pieces, sha256, name, srt, vtt } => GameMessage::Result { file_id, pieces, sha256, name, srt, vtt },
            MessageJson::ResultWithdrawn => GameMessage::ResultWithdrawn,
            MessageJson::ResultFailed => GameMessage::ResultFailed,
            MessageJson::Got => GameMessage::Got,
            MessageJson::ProjectOffered { name, size } => GameMessage::ProjectOffered { name, size },
            MessageJson::ProjectWithdrawn => GameMessage::ProjectWithdrawn,
            MessageJson::WantProject => GameMessage::WantProject,
            MessageJson::PlayerTakes { waiting, taking } => GameMessage::PlayerTakes { waiting, taking },
            MessageJson::ClipLost { line, disk_full } => GameMessage::ClipLost { line: Id::parse(&line)?, disk_full },
            MessageJson::WantClips => GameMessage::WantClips,
            MessageJson::TakesSent => GameMessage::TakesSent,
            MessageJson::Game { number } => GameMessage::Game { number },
            MessageJson::TakeIn { file_id } => GameMessage::TakeIn { file_id },
            MessageJson::TakeLost { line } => GameMessage::TakeLost { line: Id::parse(&line)? },
            MessageJson::HostDisk { full } => GameMessage::HostDisk { full },
            MessageJson::ResultFrom { file_id, from } => GameMessage::ResultFrom { file_id, from },
            MessageJson::ProjectFile { file_id, pieces } => GameMessage::ProjectFile { file_id, pieces },
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn messages_round_trip_in_the_documented_shape() {
        let state = GameMessage::LobbyState {
            host_in_lobby: true,
            host_name: "Jakub".into(),
            project: String::new(), origin: String::new(),
            roles: vec![],
            recording: false,
            cancelled: false,
            players: vec![Person { peer: 1, name: "Ola".into(), device: Device::Browser, connected: true, in_lobby: true }],
        };
        let bytes = JsonCodec.encode(&state);
        assert_eq!(
            String::from_utf8(bytes.clone()).unwrap(),
            r#"{"type":"lobby_state","hostName":"Jakub","project":"","players":[{"peer":1,"name":"Ola","device":"browser","connected":true,"inLobby":true}],"roles":[],"recording":false,"cancelled":false}"#
        );
        assert_eq!(JsonCodec.decode(&bytes), Some(state));
        for in_lobby in [true, false] {
            let status = GameMessage::PlayerStatus { in_lobby };
            assert_eq!(JsonCodec.decode(&JsonCodec.encode(&status)), Some(status));
        }
        // A message says everything: with a field missing it isn't one.
        assert_eq!(JsonCodec.decode(br#"{"type":"player_status"}"#), None);
    }

    #[test]
    fn unknown_or_broken_messages_are_none() {
        assert_eq!(JsonCodec.decode(b"{\"type\":\"dance\"}"), None);
        assert_eq!(JsonCodec.decode(b"\x00\x01"), None);
    }

    /// DUB-9: the cast travels with the lobby.
    #[test]
    fn lobby_state_carries_the_cast() {
        let state = GameMessage::LobbyState {
            host_in_lobby: true,
            host_name: "Jakub".into(),
            project: String::new(), origin: String::new(),
            players: vec![],
            roles: vec![Role { name: "Vela".into(), colour: "#A98BFF".into(), lines: 31, played_by: Some("Ola".into()), left: None, kept: 0, takes: 0 }],
            recording: false,
            cancelled: false,
        };
        let bytes = JsonCodec.encode(&state);
        assert!(String::from_utf8(bytes.clone()).unwrap().contains(r##""roles":[{"name":"Vela","colour":"#A98BFF","lines":31,"playedBy":"Ola","kept":0,"takes":0}]"##));
        assert_eq!(JsonCodec.decode(&bytes), Some(state));
    }

    /// Ids go as UUID text (DUB-60).
    const LINE: &str = "3f2b8c1e-9a4d-4e7f-b2c6-1d0e5a9f8b7c";
    const CHARACTER: &str = "00010203-0405-4607-8809-0a0b0c0d0e0f";

    /// DUB-10: a clip's announcement.
    #[test]
    fn a_clip_announcement_round_trips() {
        let line = LineInfo { id: Id::parse(LINE).unwrap(), character: Id::parse(CHARACTER).unwrap(), start_ms: 2000, end_ms: 3000, text: "Hi".into() };
        let m = GameMessage::Clip { line, character: "Vela".into(), lead_ms: 2000, voice: vec![], file_id: 9 };
        let bytes = JsonCodec.encode(&m);
        assert_eq!(
            String::from_utf8(bytes.clone()).unwrap(),
            r#"{"type":"clip","line":{"id":"3f2b8c1e-9a4d-4e7f-b2c6-1d0e5a9f8b7c","character":"00010203-0405-4607-8809-0a0b0c0d0e0f","startMs":2000,"endMs":3000,"text":"Hi"},"character":"Vela","leadMs":2000,"fileId":9}"#
        );
        assert_eq!(JsonCodec.decode(&bytes), Some(m));
    }

    /// DUB-128: with how loud the character is in it. Without it, as above, it's as an older host sends it.
    #[test]
    fn a_clip_announcement_has_the_characters_voice() {
        let line = LineInfo { id: Id::parse(LINE).unwrap(), character: Id::parse(CHARACTER).unwrap(), start_ms: 2000, end_ms: 3000, text: "Hi".into() };
        let m = GameMessage::Clip { line, character: "Vela".into(), lead_ms: 2000, voice: vec![0, 180, 255], file_id: 9 };
        let bytes = JsonCodec.encode(&m);
        assert!(String::from_utf8(bytes.clone()).unwrap().ends_with(r#""leadMs":2000,"voice":[0,180,255],"fileId":9}"#));
        assert_eq!(JsonCodec.decode(&bytes), Some(m));
    }

    /// DUB-122: the lines a player plays.
    #[test]
    fn a_players_lines_round_trip() {
        let m = GameMessage::YourLines { lines: vec![Id::parse(LINE).unwrap()] };
        let bytes = JsonCodec.encode(&m);
        assert_eq!(String::from_utf8(bytes.clone()).unwrap(), r#"{"type":"your_lines","lines":["3f2b8c1e-9a4d-4e7f-b2c6-1d0e5a9f8b7c"]}"#);
        assert_eq!(JsonCodec.decode(&bytes), Some(m));
        assert_eq!(JsonCodec.decode(br#"{"type":"your_lines","lines":["l1"]}"#), None);
    }

    /// DUB-123: the lines of theirs the host has a kept take of.
    #[test]
    fn a_players_kept_lines_round_trip() {
        let m = GameMessage::KeptLines { lines: vec![Id::parse(LINE).unwrap()] };
        let bytes = JsonCodec.encode(&m);
        assert_eq!(String::from_utf8(bytes.clone()).unwrap(), r#"{"type":"kept_lines","lines":["3f2b8c1e-9a4d-4e7f-b2c6-1d0e5a9f8b7c"]}"#);
        assert_eq!(JsonCodec.decode(&bytes), Some(m));
    }

    /// DUB-14: the result's announcement, with its subtitles.
    #[test]
    fn the_result_round_trips() {
        let m = GameMessage::Result { file_id: 9, pieces: 3, sha256: [7; 32], name: "Space Pirates 2026-12-17.zip".into(), srt: "1\n00:00:01,000 --> 00:00:02,000\nHi\n\n".into(), vtt: "WEBVTT\n\n".into() };
        let bytes = JsonCodec.encode(&m);
        assert!(String::from_utf8(bytes.clone()).unwrap().replace(&"7,".repeat(31), "").starts_with(r#"{"type":"result","fileId":9,"pieces":3,"sha256":[7],"name":"Space Pirates 2026-12-17.zip","srt":"1\n"#));
        assert_eq!(JsonCodec.decode(&bytes), Some(m));
    }

    /// DUB-55: the project offered, taken back, asked for and sent.
    #[test]
    fn the_project_messages_round_trip() {
        let cases = [
            (GameMessage::ProjectOffered { name: "Space Pirates.dubit".into(), size: 5_000_000_000 }, r#"{"type":"project_offered","name":"Space Pirates.dubit","size":5000000000}"#),
            (GameMessage::ProjectWithdrawn, r#"{"type":"project_withdrawn"}"#),
            (GameMessage::WantProject, r#"{"type":"want_project"}"#),
            (GameMessage::TakesSent, r#"{"type":"takes_sent"}"#),
            (GameMessage::PlayerTakes { waiting: 2, taking: true }, r#"{"type":"player_takes","waiting":2,"taking":true}"#),
            (GameMessage::ClipLost { line: Id::parse(LINE).unwrap(), disk_full: true }, r#"{"type":"clip_lost","line":"3f2b8c1e-9a4d-4e7f-b2c6-1d0e5a9f8b7c","diskFull":true}"#),
            (GameMessage::WantClips, r#"{"type":"want_clips"}"#),
            (GameMessage::Game { number: 2 }, r#"{"type":"game","number":2}"#),
            (GameMessage::TakeIn { file_id: 4 }, r#"{"type":"take_in","fileId":4}"#),
            (GameMessage::ResultFrom { file_id: 9, from: 3 }, r#"{"type":"result_from","fileId":9,"from":3}"#),
            (GameMessage::ProjectFile { file_id: 4, pieces: 12 }, r#"{"type":"project_file","fileId":4,"pieces":12}"#),
        ];
        for (m, json) in cases {
            let bytes = JsonCodec.encode(&m);
            assert_eq!(String::from_utf8(bytes.clone()).unwrap(), json);
            assert_eq!(JsonCodec.decode(&bytes), Some(m));
        }
    }

    /// DUB-33: a player says a piece arrived.
    // DUB-127. An older app doesn't know it and takes no notice.
    #[test]
    fn who_played_round_trips() {
        let m = GameMessage::Played { roles: vec![Role { name: "Vela".into(), colour: "#A98BFF".into(), lines: 2, played_by: Some("Ola".into()), left: None, kept: 1, takes: 3 }] };
        let bytes = JsonCodec.encode(&m);
        assert!(std::str::from_utf8(&bytes).unwrap().starts_with(r#"{"type":"played","roles":[{"#));
        assert_eq!(JsonCodec.decode(&bytes), Some(m));
        assert_eq!(JsonCodec.decode(br#"{"type":"something_newer"}"#), None);
    }

    #[test]
    fn got_round_trips() {
        let bytes = JsonCodec.encode(&GameMessage::Got);
        assert_eq!(String::from_utf8(bytes.clone()).unwrap(), r#"{"type":"got"}"#);
        assert_eq!(JsonCodec.decode(&bytes), Some(GameMessage::Got));
    }

    /// DUB-33: exporting again takes the result back.
    #[test]
    fn a_withdrawn_result_round_trips() {
        let bytes = JsonCodec.encode(&GameMessage::ResultWithdrawn);
        assert_eq!(String::from_utf8(bytes.clone()).unwrap(), r#"{"type":"result_withdrawn"}"#);
        assert_eq!(JsonCodec.decode(&bytes), Some(GameMessage::ResultWithdrawn));
    }

    /// DUB-138: whether the host is in the lobby; an older app's message has nothing about it.
    #[test]
    fn a_host_still_in_the_game_round_trips() {
        let state = |host_in_lobby| GameMessage::LobbyState { host_in_lobby, host_name: "Ola".into(), project: String::new(), origin: String::new(), players: vec![], roles: vec![], recording: false, cancelled: false };
        let away = JsonCodec.encode(&state(false));
        assert!(String::from_utf8(away.clone()).unwrap().ends_with(r#""cancelled":false,"hostInLobby":false}"#));
        assert_eq!(JsonCodec.decode(&away), Some(state(false)));
        let here = JsonCodec.encode(&state(true));
        assert!(!String::from_utf8(here.clone()).unwrap().contains("hostInLobby"));
        assert_eq!(JsonCodec.decode(&here), Some(state(true)));
    }

    /// DUB-12: a take's announcement, and recording and kept in the lobby.
    #[test]
    fn a_take_and_progress_round_trip() {
        let m = GameMessage::Take { line: Id::parse(LINE).unwrap(), start_ms: 2100, file_id: 4, tries: 3, normalize: false, game: None };
        let bytes = JsonCodec.encode(&m);
        assert_eq!(String::from_utf8(bytes.clone()).unwrap(), r#"{"type":"take","line":"3f2b8c1e-9a4d-4e7f-b2c6-1d0e5a9f8b7c","startMs":2100,"fileId":4,"tries":3,"normalize":false}"#);
        assert_eq!(JsonCodec.decode(&bytes), Some(m));
        let state = GameMessage::LobbyState {
            host_in_lobby: true,
            host_name: "Jakub".into(),
            project: String::new(), origin: String::new(),
            players: vec![],
            roles: vec![Role { name: "Vela".into(), colour: "#A98BFF".into(), lines: 31, played_by: None, left: None, kept: 12, takes: 20 }],
            recording: true,
            cancelled: false,
        };
        let bytes = JsonCodec.encode(&state);
        assert!(String::from_utf8(bytes.clone()).unwrap().contains(r#""kept":12,"takes":20}],"recording":true,"cancelled":false}"#));
        assert_eq!(JsonCodec.decode(&bytes), Some(state));
    }

    /// DUB-62: a cancelled game says so.
    #[test]
    fn lobby_state_says_a_game_was_cancelled() {
        let state = GameMessage::LobbyState { host_in_lobby: true, host_name: "Jakub".into(), project: String::new(), origin: String::new(), players: vec![], roles: vec![], recording: false, cancelled: true };
        let bytes = JsonCodec.encode(&state);
        assert_eq!(String::from_utf8(bytes.clone()).unwrap(), r#"{"type":"lobby_state","hostName":"Jakub","project":"","players":[],"roles":[],"recording":false,"cancelled":true}"#);
        assert_eq!(JsonCodec.decode(&bytes), Some(state));
    }

    /// DUB-36: players see the host's project by name.
    #[test]
    fn lobby_state_carries_the_project_name() {
        let state = GameMessage::LobbyState { host_in_lobby: true, host_name: "Ola".into(), project: "Night bus - pilot scene".into(), origin: String::new(), players: vec![], roles: vec![], recording: false, cancelled: false };
        let bytes = JsonCodec.encode(&state);
        assert!(String::from_utf8(bytes.clone()).unwrap().contains(r#""project":"Night bus - pilot scene""#));
        assert_eq!(JsonCodec.decode(&bytes), Some(state));
    }

    /// DUB-148: what older apps don't know is left out, or is a message of its own, which they skip.
    #[test]
    fn a_take_says_its_game_and_the_host_which_take_is_lost() {
        let old = format!(r#"{{"type":"take","line":"{LINE}","startMs":1,"fileId":4,"tries":1,"normalize":true}}"#);
        let take = |game| GameMessage::Take { line: Id::parse(LINE).unwrap(), start_ms: 1, file_id: 4, tries: 1, normalize: true, game };
        assert_eq!(JsonCodec.decode(old.as_bytes()), Some(take(None)));
        assert_eq!(String::from_utf8(JsonCodec.encode(&take(None))).unwrap(), old);
        for m in [take(Some(7)), GameMessage::TakeLost { line: Id::parse(LINE).unwrap() }, GameMessage::HostDisk { full: true }, GameMessage::Removed { peers: vec![2, 5] }] {
            assert_eq!(JsonCodec.decode(&JsonCodec.encode(&m)), Some(m));
        }
    }
}
