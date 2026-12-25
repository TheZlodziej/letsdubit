//! Keeps the profile as `profile.json` in a folder (the app data folder on desktop).

use letsdubit_core::ports::ProfileStore;
use letsdubit_core::profile::{Colours, Profile, Theme, ThemeColours};
use letsdubit_versioned_json::Versions;
use serde::{Deserialize, Serialize};
use std::io;
use std::path::PathBuf;

/// Version 2 added the colours (DUB-81).
const PROFILE: Versions = Versions(&[|mut profile| {
    // A damaged file can be a list or a number.
    if let Some(p) = profile.as_object_mut() {
        p.insert("colours".into(), serde_json::json!({ "light": {}, "dark": {} }));
    }
    profile
}]);

pub struct ProfileFile {
    path: PathBuf,
}

impl ProfileFile {
    pub fn in_folder(folder: impl Into<PathBuf>) -> Self {
        Self { path: folder.into().join("profile.json") }
    }
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Stored {
    name: String,
    relay_url: String,
    web_url: String,
    theme: String,
    colours: StoredThemes,
    install_id: String,
}

#[derive(Serialize, Deserialize)]
struct StoredThemes {
    light: StoredColours,
    dark: StoredColours,
}

/// Only the changed ones are written.
#[derive(Serialize, Deserialize)]
struct StoredColours {
    #[serde(skip_serializing_if = "Option::is_none")]
    accent: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    background: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    panels: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    text: Option<String>,
}

impl From<Colours> for StoredColours {
    fn from(c: Colours) -> Self {
        Self { accent: c.accent, background: c.background, panels: c.panels, text: c.text }
    }
}

impl From<StoredColours> for Colours {
    fn from(c: StoredColours) -> Self {
        Self { accent: c.accent, background: c.background, panels: c.panels, text: c.text }
    }
}

fn theme_name(t: Theme) -> &'static str {
    match t {
        Theme::System => "system",
        Theme::Light => "light",
        Theme::Dark => "dark",
    }
}

fn theme_from(s: &str) -> Theme {
    match s {
        "light" => Theme::Light,
        "dark" => Theme::Dark,
        _ => Theme::System,
    }
}

impl ProfileStore for ProfileFile {
    fn load(&self) -> io::Result<Option<Profile>> {
        let s: Stored = match PROFILE.load(&self.path) {
            Ok(Some(s)) => s,
            // A damaged file counts as no profile: the app asks again (first launch).
            Err(e) if e.kind() == io::ErrorKind::InvalidData => return Ok(None),
            Ok(None) => return Ok(None),
            // One from a newer app is never saved over: only that app reads it.
            Err(e) => return Err(e),
        };
        let colours = ThemeColours { light: s.colours.light.into(), dark: s.colours.dark.into() };
        Ok(Profile::new(&s.name, &s.relay_url, &s.web_url, theme_from(&s.theme), s.install_id).ok().map(|p| p.with_colours(colours)))
    }

    fn save(&self, p: &Profile) -> io::Result<()> {
        let s = Stored {
            name: p.name.clone(),
            relay_url: p.relay_url.clone(),
            web_url: p.web_url.clone(),
            theme: theme_name(p.theme).into(),
            colours: StoredThemes { light: p.colours.light.clone().into(), dark: p.colours.dark.clone().into() },
            install_id: p.install_id.clone(),
        };
        PROFILE.save(&self.path, &s)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("letsdubit-profile-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        d
    }

    #[test]
    fn no_file_means_first_launch() {
        assert_eq!(ProfileFile::in_folder(temp_dir("none")).load().unwrap(), None);
    }

    #[test]
    fn saves_and_loads_a_profile() {
        let dir = temp_dir("roundtrip");
        let store = ProfileFile::in_folder(&dir);
        let p = Profile::new("Zoë", "wss://dub.example.net/relay", "http://localhost:8080", Theme::Light, "dp-0000-1111-2222".into()).unwrap()
            .with_colours(ThemeColours { dark: Colours { accent: Some("#F08A32".into()), ..Default::default() }, ..Default::default() });
        store.save(&p).unwrap();
        assert_eq!(store.load().unwrap(), Some(p));
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn one_without_a_version_is_read_and_one_from_a_newer_app_is_not_taken_for_a_first_launch() {
        let dir = temp_dir("versions");
        std::fs::create_dir_all(&dir).unwrap();
        let file = |version: &str| format!(r#"{{{version}"name":"Zoë","relayUrl":"","webUrl":"","theme":"dark","installId":"dp-1"}}"#);
        let store = ProfileFile::in_folder(&dir);
        std::fs::write(dir.join("profile.json"), file("")).unwrap();
        let old = store.load().unwrap().unwrap();
        assert_eq!((old.name.as_str(), old.colours), ("Zoë", ThemeColours::default()));
        std::fs::write(dir.join("profile.json"), file("\"version\":99,")).unwrap();
        assert_eq!(store.load().unwrap_err().kind(), io::ErrorKind::Unsupported);
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_damaged_file_counts_as_no_profile() {
        let dir = temp_dir("damaged");
        std::fs::create_dir_all(&dir).unwrap();
        // DUB-145: "[]" closed the app at every start.
        for damaged in ["{ not json", "", "\0\0\0\0", "[]", "7", "\"a\"", "null", "{}", r#"{"version":2,"name":7}"#] {
            std::fs::write(dir.join("profile.json"), damaged).unwrap();
            assert_eq!(ProfileFile::in_folder(&dir).load().unwrap(), None, "{damaged:?}");
        }
        std::fs::remove_dir_all(dir).unwrap();
    }
}
