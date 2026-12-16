//! What the UI receives, shaped like client/ui/src/ports (camelCase). Shared by
//! the desktop bridge (Tauri) and the browser bridge (WebAssembly).

use letsdubit_core::host::{LobbyView, Status};
use letsdubit_core::player::{EndReason, JoinError, PlayerStatus, PlayerView};
use serde::Serialize;

use crate::PersonJson;

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct LobbyJson {
    status: &'static str,
    code: Option<String>,
    join_link: Option<String>,
    players: Vec<PersonJson>,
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
        };
        Self { status, code: v.code.clone(), join_link: v.join_link.clone(), players: v.players.iter().map(Into::into).collect() }
    }
}

#[derive(Serialize, Clone)]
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
}

impl From<&PlayerView> for PlayerJson {
    fn from(v: &PlayerView) -> Self {
        let (status, error, ended) = match v.status {
            PlayerStatus::Idle => ("idle", None, None),
            PlayerStatus::Connecting => ("connecting", None, None),
            PlayerStatus::Joined => ("joined", None, None),
            PlayerStatus::Reconnecting => ("reconnecting", None, None),
            PlayerStatus::Unreachable => ("unreachable", None, None),
            PlayerStatus::Refused(e) => (
                "refused",
                Some(match e {
                    JoinError::NameTaken => "name_taken",
                    JoinError::NameInvalid => "name_invalid",
                    JoinError::NoSuchLobby => "no_such_lobby",
                    JoinError::LobbyFull => "lobby_full",
                    JoinError::Outdated => "outdated",
                }),
                None,
            ),
            PlayerStatus::Ended(r) => (
                "ended",
                None,
                Some(match r {
                    EndReason::LobbyClosed => "lobby_closed",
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
        }
    }
}
