//! What crosses the Tauri bridge besides the views (those come from codec-json).

use letsdubit_core::detect::Rules;
use letsdubit_core::id::Id;
use letsdubit_core::profile::{Colours, Profile, Theme, ThemeColours};
use letsdubit_core::script::{Character, Line, Script};
use letsdubit_core::speech::{Changes, Hints};
use serde::{Deserialize, Serialize};

/// One theme's own colours (DUB-81); one left out is the theme's.
#[derive(Serialize, Deserialize)]
pub struct ColoursDto {
    #[serde(skip_serializing_if = "Option::is_none")]
    accent: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    background: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    panels: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    text: Option<String>,
}

#[derive(Serialize, Deserialize)]
pub struct ThemeColoursDto {
    light: ColoursDto,
    dark: ColoursDto,
}

impl From<ThemeColours> for ThemeColoursDto {
    fn from(t: ThemeColours) -> Self {
        let one = |c: Colours| ColoursDto { accent: c.accent, background: c.background, panels: c.panels, text: c.text };
        Self { light: one(t.light), dark: one(t.dark) }
    }
}

impl From<ThemeColoursDto> for ThemeColours {
    fn from(t: ThemeColoursDto) -> Self {
        let one = |c: ColoursDto| Colours { accent: c.accent, background: c.background, panels: c.panels, text: c.text };
        Self { light: one(t.light), dark: one(t.dark) }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProfileDto {
    name: String,
    relay_url: String,
    web_url: String,
    theme: &'static str,
    colours: ThemeColoursDto,
    install_id: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DraftDto {
    pub name: String,
    pub relay_url: String,
    pub web_url: String,
    pub theme: String,
    pub colours: ThemeColoursDto,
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
        Self { name: p.name, relay_url: p.relay_url, web_url: p.web_url, theme, colours: p.colours.into(), install_id: p.install_id }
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
    /// How many of the lines have no character (DUB-219).
    unassigned: Option<usize>,
    /// The id it goes by in every copy of it, which a party says too (DUB-219).
    origin: String,
    /// While finding lines: "sound", "words", "voices" or "group".
    #[serde(skip_serializing_if = "Option::is_none")]
    step: Option<&'static str>,
    /// Why it's unfinished, right after it failed.
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<String>,
    /// The parts of the whole video kept, when it was cut (DUB-17).
    #[serde(skip_serializing_if = "Option::is_none")]
    clip: Option<ClipDto>,
    /// Disk space its folder takes (DUB-51); left out when not read.
    #[serde(skip_serializing_if = "Option::is_none")]
    size_bytes: Option<u64>,
    /// Its voices don't match its lines: it can't be used until they're made again (DUB-102).
    needs_voices: bool,
    /// Stop was pressed, and the work on it hasn't ended yet.
    stopping: bool,
    /// How its lines were found: Regenerate starts with the same (DUB-135).
    #[serde(skip_serializing_if = "Option::is_none")]
    find: Option<FindDto>,
}

/// How the lines are found, both ways.
#[derive(Serialize, Deserialize, Clone)]
pub struct FindDto {
    characters: Option<u32>,
    language: Option<String>,
    #[serde(default)]
    skip: bool,
    #[serde(default)]
    changes: ChangesDto,
}

/// The Advanced settings that were changed (DUB-142); the rest is left out.
#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct ChangesDto {
    #[serde(skip_serializing_if = "Option::is_none")]
    one_person: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    person_ms: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pause_ms: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    line_ms: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    line_letters: Option<u32>,
}

impl From<FindDto> for Hints {
    fn from(f: FindDto) -> Self {
        let c = f.changes;
        Self { characters: f.characters, language: f.language, skip: f.skip,
            changes: Changes { one_person: c.one_person, person_ms: c.person_ms, pause_ms: c.pause_ms, line_ms: c.line_ms, line_letters: c.line_letters } }
    }
}

impl From<&Hints> for FindDto {
    fn from(h: &Hints) -> Self {
        let c = &h.changes;
        Self { characters: h.characters, language: h.language.clone(), skip: h.skip,
            changes: ChangesDto { one_person: c.one_person, person_ms: c.person_ms, pause_ms: c.pause_ms, line_ms: c.line_ms, line_letters: c.line_letters } }
    }
}

/// The Advanced settings nobody changed.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RulesDto {
    /// In percent.
    one_person: u32,
    person_ms: u64,
    pause_ms: u64,
    line_ms: u64,
    /// 0 is no limit.
    line_letters: usize,
}

impl From<Rules> for RulesDto {
    fn from(r: Rules) -> Self {
        Self { one_person: (r.one_person * 100.0).round() as u32, person_ms: r.person_ms, pause_ms: r.pause_ms, line_ms: r.line_ms, line_letters: r.line_letters.unwrap_or(0) }
    }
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
        Self { id: p.id.clone(), name: p.name.clone(), length_ms: p.length_ms, edited_ms: p.edited_ms, state, percent, characters: None, lines: None, unassigned: None, origin: letsdubit_core::project_file::origin_of(p).to_string(), step: None, error: None, size_bytes: None, needs_voices: false, stopping: false,
            find: p.find.as_ref().map(FindDto::from),
            clip: p.clip.as_ref().map(|c| ClipDto { source_ms: c.source_ms, parts: c.parts.iter().map(|&(a, b)| [a, b]).collect() }) }
    }

    pub fn id(&self) -> &str {
        &self.id
    }

    pub fn with_stopping(mut self, stopping: bool) -> Self {
        self.stopping = stopping;
        self
    }

    pub fn with_error(mut self, error: Option<String>) -> Self {
        self.error = error;
        self
    }

    pub fn with_step(mut self, step: &'static str) -> Self {
        self.step = Some(step);
        self
    }

    pub fn with_size(mut self, bytes: u64) -> Self {
        self.size_bytes = Some(bytes);
        self
    }

    pub fn with_needs_voices(mut self, needs: bool) -> Self {
        self.needs_voices = needs;
        self
    }

    pub fn with_counts(mut self, s: &Script) -> Self {
        self.characters = Some(s.characters.len());
        self.lines = Some(s.lines.len());
        self.unassigned = Some(s.lines.iter().filter(|l| l.character.is_none()).count());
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
            characters: s.characters.iter().map(|c| CharacterDto { id: c.id.to_string(), name: c.name.clone(), colour: c.colour.clone() }).collect(),
            lines: s.lines.iter().map(|l| LineDto { id: l.id.to_string(), character: l.character.map(|c| c.to_string()), start_ms: l.start_ms, end_ms: l.end_ms, text: l.text.clone() }).collect(),
        }
    }
}

impl ScriptDto {
    pub fn script(self) -> Result<Script, String> {
        Ok(Script {
            characters: self.characters.into_iter().map(|c| Ok(Character { id: id_from(&c.id)?, name: c.name, colour: c.colour })).collect::<Result<_, String>>()?,
            lines: self
                .lines
                .into_iter()
                .map(|l| Ok(Line { id: id_from(&l.id)?, character: l.character.as_deref().map(id_from).transpose()?, start_ms: l.start_ms, end_ms: l.end_ms, text: l.text }))
                .collect::<Result<_, String>>()?,
        })
    }
}

/// The id of a character or line as the page sends it.
pub fn id_from(text: &str) -> Result<Id, String> {
    Id::parse(text).ok_or_else(|| format!("{text:?} isn't an id"))
}

/// A line and its take, as the Record screen lists it (DUB-11).
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LineTakeDto {
    line: String,
    state: &'static str,
    number: Option<u32>,
    start_ms: Option<u64>,
    offset_ms: i64,
    normalized: bool,
    previous: Vec<PreviousTakeDto>,
}

/// A take to go back to (DUB-93).
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PreviousTakeDto {
    number: u32,
    start_ms: u64,
    offset_ms: i64,
}

impl From<&letsdubit_core::take::LineTake> for LineTakeDto {
    fn from(t: &letsdubit_core::take::LineTake) -> Self {
        use letsdubit_core::take::LineState::*;
        Self {
            line: t.line.to_string(),
            state: match t.state { Todo => "todo", Recorded => "recorded", Kept => "kept", Later => "later", Moved => "moved" },
            number: t.take.as_ref().map(|t| t.number),
            start_ms: t.take.as_ref().map(|t| t.start_ms),
            offset_ms: t.take.as_ref().map_or(0, |t| t.offset_ms),
            normalized: t.take.as_ref().is_some_and(|t| t.normalized),
            previous: t.previous.iter().map(|t| PreviousTakeDto { number: t.number, start_ms: t.start_ms, offset_ms: t.offset_ms }).collect(),
        }
    }
}
