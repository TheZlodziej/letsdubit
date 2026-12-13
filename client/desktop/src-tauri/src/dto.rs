//! What crosses the Tauri bridge, shaped like client/ui/src/ports.

use dubparty_core::host::{LobbyView, Status};
use dubparty_core::profile::{Profile, Theme};
use dubparty_protocol::Device;
use serde::{Deserialize, Serialize};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProfileDto {
    name: String,
    relay_url: String,
    theme: &'static str,
    install_id: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DraftDto {
    pub name: String,
    pub relay_url: String,
    pub theme: String,
}

pub fn theme_from(s: &str) -> Theme {
    match s {
        "light" => Theme::Light,
        "dark" => Theme::Dark,
        _ => Theme::System,
    }
}

impl From<Profile> for ProfileDto {
    fn from(p: Profile) -> Self {
        let theme = match p.theme {
            Theme::System => "system",
            Theme::Light => "light",
            Theme::Dark => "dark",
        };
        Self { name: p.name, relay_url: p.relay_url, theme, install_id: p.install_id }
    }
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct PlayerDto {
    peer: u32,
    name: String,
    device: &'static str,
    connected: bool,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct LobbyDto {
    status: &'static str,
    code: Option<String>,
    join_link: Option<String>,
    players: Vec<PlayerDto>,
}

impl From<LobbyView> for LobbyDto {
    fn from(v: LobbyView) -> Self {
        let status = match v.status {
            Status::Idle => "idle",
            Status::Connecting => "connecting",
            Status::Open => "open",
            Status::Reconnecting => "reconnecting",
            Status::Unreachable => "unreachable",
            Status::Closed => "closed",
        };
        let players = v
            .players
            .into_iter()
            .map(|p| PlayerDto {
                peer: p.peer,
                name: p.name,
                device: match p.device {
                    Device::Desktop => "desktop",
                    Device::Browser => "browser",
                },
                connected: p.connected,
            })
            .collect();
        Self { status, code: v.code, join_link: v.join_link, players }
    }
}
