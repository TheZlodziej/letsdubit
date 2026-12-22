//! `Codec` as JSON, and the JSON shapes of the views the UI gets. The shapes
//! live here, so core types stay free of serde.
//!
//! `{"type":"lobby_state","hostName":"Jakub","players":[{"peer":1,"name":"Ola","device":"browser","connected":true,"micReady":false}]}`
//! `{"type":"player_status","micReady":true}`

use letsdubit_core::id::Id;
use letsdubit_core::game::{GameMessage, LineInfo, Person, Role};
use letsdubit_core::ports::Codec;
use letsdubit_protocol::Device;
use serde::{Deserialize, Serialize};

pub mod views;

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct PersonJson {
    pub peer: u32,
    pub name: String,
    pub device: DeviceJson,
    pub connected: bool,
    pub mic_ready: bool,
    /// Left out while true, as apps from before DUB-49 do.
    #[serde(default = "yes", skip_serializing_if = "is_yes")]
    pub in_lobby: bool,
}

fn yes() -> bool {
    true
}

fn is_yes(b: &bool) -> bool {
    *b
}

fn one() -> u32 {
    1
}

fn is_zero(n: &u32) -> bool {
    *n == 0
}

/// A character and who plays it (DUB-9).
#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct RoleJson {
    pub name: String,
    pub colour: String,
    pub lines: u32,
    pub played_by: Option<String>,
    #[serde(default, skip_serializing_if = "is_zero")]
    pub kept: u32,
    #[serde(default, skip_serializing_if = "is_zero")]
    pub takes: u32,
}

impl From<&Role> for RoleJson {
    fn from(r: &Role) -> Self {
        Self { name: r.name.clone(), colour: r.colour.clone(), lines: r.lines, played_by: r.played_by.clone(), kept: r.kept, takes: r.takes }
    }
}

impl From<RoleJson> for Role {
    fn from(r: RoleJson) -> Self {
        Self { name: r.name, colour: r.colour, lines: r.lines, played_by: r.played_by, kept: r.kept, takes: r.takes }
    }
}

#[derive(Serialize, Deserialize, Clone, Copy)]
#[serde(rename_all = "lowercase")]
pub enum DeviceJson {
    Desktop,
    Browser,
}

#[derive(Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
enum MessageJson {
    #[serde(rename_all = "camelCase")]
    LobbyState {
        host_name: String,
        /// DUB-36; absent before a project is picked and in older messages.
        #[serde(default, skip_serializing_if = "String::is_empty")]
        project: String,
        players: Vec<PersonJson>,
        /// DUB-9; absent in messages from before it.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        roles: Vec<RoleJson>,
        /// DUB-12; absent in older messages.
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        recording: bool,
        /// DUB-62; absent while false, so older apps read the message as before.
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        cancelled: bool,
    },
    #[serde(rename_all = "camelCase")]
    PlayerStatus { mic_ready: bool, #[serde(default = "yes", skip_serializing_if = "is_yes")] in_lobby: bool },
    #[serde(rename_all = "camelCase")]
    Clip { line: LineJson, character: String, lead_ms: u64, file_id: u64 },
    #[serde(rename_all = "camelCase")]
    Take { line: String, start_ms: u64, file_id: u64, #[serde(default = "one")] tries: u32,
        /// Takes from players before DUB-64 say nothing: the host normalized them then.
        #[serde(default = "yes")]
        normalize: bool,
    },
    #[serde(rename_all = "camelCase")]
    Result { file_id: u64, pieces: u32, name: String, srt: String, vtt: String },
    ResultWithdrawn,
    Got,
    /// DUB-55; an older app ignores these.
    ProjectOffered { name: String, size: u64 },
    ProjectWithdrawn,
    WantProject,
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
        Self { peer: p.peer, name: p.name.clone(), device: p.device.into(), connected: p.connected, mic_ready: p.mic_ready, in_lobby: p.in_lobby }
    }
}

impl From<PersonJson> for Person {
    fn from(p: PersonJson) -> Self {
        Self { peer: p.peer, name: p.name, device: p.device.into(), connected: p.connected, mic_ready: p.mic_ready, in_lobby: p.in_lobby }
    }
}

#[derive(Clone, Copy, Default)]
pub struct JsonCodec;

impl Codec for JsonCodec {
    fn encode(&self, m: &GameMessage) -> Vec<u8> {
        let json = match m {
            GameMessage::LobbyState { host_name, project, players, roles, recording, cancelled } => MessageJson::LobbyState {
                host_name: host_name.clone(),
                project: project.clone(),
                players: players.iter().map(Into::into).collect(),
                roles: roles.iter().map(Into::into).collect(),
                recording: *recording,
                cancelled: *cancelled,
            },
            GameMessage::PlayerStatus { mic_ready, in_lobby } => MessageJson::PlayerStatus { mic_ready: *mic_ready, in_lobby: *in_lobby },
            GameMessage::Clip { line, character, lead_ms, file_id } => {
                MessageJson::Clip { line: line.into(), character: character.clone(), lead_ms: *lead_ms, file_id: *file_id }
            }
            GameMessage::Take { line, start_ms, file_id, tries, normalize } => MessageJson::Take { line: line.to_string(), start_ms: *start_ms, file_id: *file_id, tries: *tries, normalize: *normalize },
            GameMessage::Result { file_id, pieces, name, srt, vtt } => MessageJson::Result { file_id: *file_id, pieces: *pieces, name: name.clone(), srt: srt.clone(), vtt: vtt.clone() },
            GameMessage::ResultWithdrawn => MessageJson::ResultWithdrawn,
            GameMessage::Got => MessageJson::Got,
            GameMessage::ProjectOffered { name, size } => MessageJson::ProjectOffered { name: name.clone(), size: *size },
            GameMessage::ProjectWithdrawn => MessageJson::ProjectWithdrawn,
            GameMessage::WantProject => MessageJson::WantProject,
            GameMessage::ProjectFile { file_id, pieces } => MessageJson::ProjectFile { file_id: *file_id, pieces: *pieces },
        };
        serde_json::to_vec(&json).expect("game messages always serialize")
    }

    fn decode(&self, bytes: &[u8]) -> Option<GameMessage> {
        Some(match serde_json::from_slice(bytes).ok()? {
            MessageJson::LobbyState { host_name, project, players, roles, recording, cancelled } => GameMessage::LobbyState {
                host_name,
                project,
                players: players.into_iter().map(Into::into).collect(),
                roles: roles.into_iter().map(Into::into).collect(),
                recording,
                cancelled,
            },
            MessageJson::PlayerStatus { mic_ready, in_lobby } => GameMessage::PlayerStatus { mic_ready, in_lobby },
            MessageJson::Clip { line, character, lead_ms, file_id } => GameMessage::Clip { line: line.info()?, character, lead_ms, file_id },
            MessageJson::Take { line, start_ms, file_id, tries, normalize } => GameMessage::Take { line: Id::parse(&line)?, start_ms, file_id, tries, normalize },
            MessageJson::Result { file_id, pieces, name, srt, vtt } => GameMessage::Result { file_id, pieces, name, srt, vtt },
            MessageJson::ResultWithdrawn => GameMessage::ResultWithdrawn,
            MessageJson::Got => GameMessage::Got,
            MessageJson::ProjectOffered { name, size } => GameMessage::ProjectOffered { name, size },
            MessageJson::ProjectWithdrawn => GameMessage::ProjectWithdrawn,
            MessageJson::WantProject => GameMessage::WantProject,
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
            host_name: "Jakub".into(),
            project: String::new(),
            roles: vec![],
            recording: false,
            cancelled: false,
            players: vec![Person { peer: 1, name: "Ola".into(), device: Device::Browser, connected: true, mic_ready: false, in_lobby: true }],
        };
        let bytes = JsonCodec.encode(&state);
        assert_eq!(
            String::from_utf8(bytes.clone()).unwrap(),
            r#"{"type":"lobby_state","hostName":"Jakub","players":[{"peer":1,"name":"Ola","device":"browser","connected":true,"micReady":false}]}"#
        );
        assert_eq!(JsonCodec.decode(&bytes), Some(state));
        for in_lobby in [true, false] {
            let status = GameMessage::PlayerStatus { mic_ready: true, in_lobby };
            assert_eq!(JsonCodec.decode(&JsonCodec.encode(&status)), Some(status));
        }
        // An app from before DUB-49 doesn't say: it counts as in the lobby.
        assert_eq!(JsonCodec.decode(br#"{"type":"player_status","micReady":true}"#), Some(GameMessage::PlayerStatus { mic_ready: true, in_lobby: true }));
    }

    #[test]
    fn unknown_or_broken_messages_are_none() {
        assert_eq!(JsonCodec.decode(b"{\"type\":\"dance\"}"), None);
        assert_eq!(JsonCodec.decode(b"\x00\x01"), None);
    }

    /// DUB-9: the cast travels with the lobby; a message from before has none.
    #[test]
    fn lobby_state_carries_the_cast_and_reads_old_messages() {
        let state = GameMessage::LobbyState {
            host_name: "Jakub".into(),
            project: String::new(),
            players: vec![],
            roles: vec![Role { name: "Vela".into(), colour: "#A98BFF".into(), lines: 31, played_by: Some("Ola".into()), kept: 0, takes: 0 }],
            recording: false,
            cancelled: false,
        };
        let bytes = JsonCodec.encode(&state);
        assert!(String::from_utf8(bytes.clone()).unwrap().contains(r##""roles":[{"name":"Vela","colour":"#A98BFF","lines":31,"playedBy":"Ola"}]"##));
        assert_eq!(JsonCodec.decode(&bytes), Some(state));
        let old = JsonCodec.decode(br#"{"type":"lobby_state","hostName":"Jakub","players":[]}"#);
        assert_eq!(old, Some(GameMessage::LobbyState { host_name: "Jakub".into(), project: String::new(), players: vec![], roles: vec![], recording: false, cancelled: false }));
    }

    /// Ids go as UUID text (DUB-60).
    const LINE: &str = "3f2b8c1e-9a4d-4e7f-b2c6-1d0e5a9f8b7c";
    const CHARACTER: &str = "00010203-0405-4607-8809-0a0b0c0d0e0f";

    /// DUB-10: a clip's announcement.
    #[test]
    fn a_clip_announcement_round_trips() {
        let line = LineInfo { id: Id::parse(LINE).unwrap(), character: Id::parse(CHARACTER).unwrap(), start_ms: 2000, end_ms: 3000, text: "Hi".into() };
        let m = GameMessage::Clip { line, character: "Vela".into(), lead_ms: 2000, file_id: 9 };
        let bytes = JsonCodec.encode(&m);
        assert_eq!(
            String::from_utf8(bytes.clone()).unwrap(),
            r#"{"type":"clip","line":{"id":"3f2b8c1e-9a4d-4e7f-b2c6-1d0e5a9f8b7c","character":"00010203-0405-4607-8809-0a0b0c0d0e0f","startMs":2000,"endMs":3000,"text":"Hi"},"character":"Vela","leadMs":2000,"fileId":9}"#
        );
        assert_eq!(JsonCodec.decode(&bytes), Some(m));
    }

    /// DUB-14: the result's announcement, with its subtitles.
    #[test]
    fn the_result_round_trips() {
        let m = GameMessage::Result { file_id: 9, pieces: 3, name: "Space Pirates 2026-12-17.zip".into(), srt: "1\n00:00:01,000 --> 00:00:02,000\nHi\n\n".into(), vtt: "WEBVTT\n\n".into() };
        let bytes = JsonCodec.encode(&m);
        assert!(String::from_utf8(bytes.clone()).unwrap().starts_with(r#"{"type":"result","fileId":9,"pieces":3,"name":"Space Pirates 2026-12-17.zip","srt":"1\n"#));
        assert_eq!(JsonCodec.decode(&bytes), Some(m));
    }

    /// DUB-55: the project offered, taken back, asked for and sent.
    #[test]
    fn the_project_messages_round_trip() {
        let cases = [
            (GameMessage::ProjectOffered { name: "Space Pirates.dubit".into(), size: 5_000_000_000 }, r#"{"type":"project_offered","name":"Space Pirates.dubit","size":5000000000}"#),
            (GameMessage::ProjectWithdrawn, r#"{"type":"project_withdrawn"}"#),
            (GameMessage::WantProject, r#"{"type":"want_project"}"#),
            (GameMessage::ProjectFile { file_id: 4, pieces: 12 }, r#"{"type":"project_file","fileId":4,"pieces":12}"#),
        ];
        for (m, json) in cases {
            let bytes = JsonCodec.encode(&m);
            assert_eq!(String::from_utf8(bytes.clone()).unwrap(), json);
            assert_eq!(JsonCodec.decode(&bytes), Some(m));
        }
    }

    /// DUB-33: a player says a piece arrived.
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

    /// DUB-36: a take from an older app, without its count, still reads.
    #[test]
    fn a_take_without_tries_reads_as_one_normalized() {
        let bytes = br#"{"type":"take","line":"3f2b8c1e-9a4d-4e7f-b2c6-1d0e5a9f8b7c","startMs":2100,"fileId":4}"#;
        assert_eq!(JsonCodec.decode(bytes), Some(GameMessage::Take { line: Id::parse(LINE).unwrap(), start_ms: 2100, file_id: 4, tries: 1, normalize: true }));
    }

    /// DUB-12: a take's announcement, and recording and kept in the lobby.
    #[test]
    fn a_take_and_progress_round_trip() {
        let m = GameMessage::Take { line: Id::parse(LINE).unwrap(), start_ms: 2100, file_id: 4, tries: 3, normalize: false };
        let bytes = JsonCodec.encode(&m);
        assert_eq!(String::from_utf8(bytes.clone()).unwrap(), r#"{"type":"take","line":"3f2b8c1e-9a4d-4e7f-b2c6-1d0e5a9f8b7c","startMs":2100,"fileId":4,"tries":3,"normalize":false}"#);
        assert_eq!(JsonCodec.decode(&bytes), Some(m));
        let state = GameMessage::LobbyState {
            host_name: "Jakub".into(),
            project: String::new(),
            players: vec![],
            roles: vec![Role { name: "Vela".into(), colour: "#A98BFF".into(), lines: 31, played_by: None, kept: 12, takes: 20 }],
            recording: true,
            cancelled: false,
        };
        let bytes = JsonCodec.encode(&state);
        assert!(String::from_utf8(bytes.clone()).unwrap().contains(r#""kept":12,"takes":20}],"recording":true}"#));
        assert_eq!(JsonCodec.decode(&bytes), Some(state));
    }

    /// DUB-62: a cancelled game says so; while it isn't, the message is as before.
    #[test]
    fn lobby_state_says_a_game_was_cancelled() {
        let state = GameMessage::LobbyState { host_name: "Jakub".into(), project: String::new(), players: vec![], roles: vec![], recording: false, cancelled: true };
        let bytes = JsonCodec.encode(&state);
        assert_eq!(String::from_utf8(bytes.clone()).unwrap(), r#"{"type":"lobby_state","hostName":"Jakub","players":[],"cancelled":true}"#);
        assert_eq!(JsonCodec.decode(&bytes), Some(state));
    }

    /// DUB-36: players see the host's project by name; older messages have none.
    #[test]
    fn lobby_state_carries_the_project_name() {
        let state = GameMessage::LobbyState { host_name: "Ola".into(), project: "Night bus - pilot scene".into(), players: vec![], roles: vec![], recording: false, cancelled: false };
        let bytes = JsonCodec.encode(&state);
        assert!(String::from_utf8(bytes.clone()).unwrap().contains(r#""project":"Night bus - pilot scene""#));
        assert_eq!(JsonCodec.decode(&bytes), Some(state));
    }
}
