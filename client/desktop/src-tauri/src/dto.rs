//! What crosses the Tauri bridge besides the views (those come from codec-json).

use dubparty_core::profile::{Profile, Theme};
use serde::{Deserialize, Serialize};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProfileDto {
    name: String,
    relay_url: String,
    web_url: String,
    theme: &'static str,
    install_id: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DraftDto {
    pub name: String,
    pub relay_url: String,
    #[serde(default)]
    pub web_url: String,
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
        Self { name: p.name, relay_url: p.relay_url, web_url: p.web_url, theme, install_id: p.install_id }
    }
}
