//! What crosses the Tauri bridge besides the views (those come from codec-json).

use letsdubit_core::profile::{Profile, Theme};
use letsdubit_core::script::{Character, Line, Script};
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
        Self {
            name: p.name,
            relay_url: p.relay_url,
            web_url: p.web_url,
            theme,
            install_id: p.install_id,
        }
    }
}

/// A project row for the UI; `percent` while the playback copy is being made.
#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ProjectDto {
    id: String,
    name: String,
    length_ms: Option<u64>,
    edited_ms: u64,
    state: &'static str,
    percent: Option<u8>,
    /// Counts from the script; `None` when it wasn't read.
    characters: Option<usize>,
    lines: Option<usize>,
    /// While finding lines: "sound", "words", "voices" or "group".
    #[serde(skip_serializing_if = "Option::is_none")]
    step: Option<&'static str>,
    /// Why it's unfinished, right after it failed.
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<String>,
    /// The parts of the whole video kept, when it was cut (DUB-17).
    #[serde(skip_serializing_if = "Option::is_none")]
    clip: Option<ClipDto>,
}

#[derive(serde::Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ClipDto {
    source_ms: u64,
    parts: Vec<[u64; 2]>,
}

impl ProjectDto {
    pub fn new(p: &letsdubit_core::project::Project, percent: Option<u8>) -> Self {
        use letsdubit_core::project::ProjectState::*;
        let state = match p.state {
            Downloading => "downloading",
            Copying => "copying",
            Finding => "finding",
            Ready => "ready",
            Unreadable => "unreadable",
            Unfinished => "unfinished",
        };
        Self {
            id: p.id.clone(),
            name: p.name.clone(),
            length_ms: p.length_ms,
            edited_ms: p.edited_ms,
            state,
            percent,
            characters: None,
            lines: None,
            step: None,
            error: None,
            clip: p.clip.as_ref().map(|c| ClipDto {
                source_ms: c.source_ms,
                parts: c.parts.iter().map(|&(a, b)| [a, b]).collect(),
            }),
        }
    }

    pub fn with_error(mut self, error: Option<String>) -> Self {
        self.error = error;
        self
    }

    pub fn with_step(mut self, step: &'static str) -> Self {
        self.step = Some(step);
        self
    }

    pub fn with_counts(mut self, s: &Script) -> Self {
        self.characters = Some(s.characters.len());
        self.lines = Some(s.lines.len());
        self
    }
}

#[derive(Serialize, Deserialize)]
pub struct CharacterDto {
    id: String,
    name: String,
    colour: String,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LineDto {
    id: String,
    character: Option<String>,
    start_ms: u64,
    end_ms: u64,
    text: String,
}

#[derive(Serialize, Deserialize)]
pub struct ScriptDto {
    characters: Vec<CharacterDto>,
    lines: Vec<LineDto>,
}

impl From<&Script> for ScriptDto {
    fn from(s: &Script) -> Self {
        Self {
            characters: s
                .characters
                .iter()
                .map(|c| CharacterDto {
                    id: c.id.clone(),
                    name: c.name.clone(),
                    colour: c.colour.clone(),
                })
                .collect(),
            lines: s
                .lines
                .iter()
                .map(|l| LineDto {
                    id: l.id.clone(),
                    character: l.character.clone(),
                    start_ms: l.start_ms,
                    end_ms: l.end_ms,
                    text: l.text.clone(),
                })
                .collect(),
        }
    }
}

impl From<ScriptDto> for Script {
    fn from(s: ScriptDto) -> Self {
        Self {
            characters: s
                .characters
                .into_iter()
                .map(|c| Character {
                    id: c.id,
                    name: c.name,
                    colour: c.colour,
                })
                .collect(),
            lines: s
                .lines
                .into_iter()
                .map(|l| Line {
                    id: l.id,
                    character: l.character,
                    start_ms: l.start_ms,
                    end_ms: l.end_ms,
                    text: l.text,
                })
                .collect(),
        }
    }
}

/// A line and its take, as the Record screen lists it (DUB-11).
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LineTakeDto {
    line: String,
    state: &'static str,
    start_ms: Option<u64>,
    offset_ms: i64,
}

impl From<&letsdubit_core::take::LineTake> for LineTakeDto {
    fn from(t: &letsdubit_core::take::LineTake) -> Self {
        use letsdubit_core::take::LineState::*;
        Self {
            line: t.line.clone(),
            state: match t.state {
                Todo => "todo",
                Recorded => "recorded",
                Kept => "kept",
                Later => "later",
                Moved => "moved",
            },
            start_ms: t.take.as_ref().map(|t| t.start_ms),
            offset_ms: t.take.as_ref().map_or(0, |t| t.offset_ms),
        }
    }
}
