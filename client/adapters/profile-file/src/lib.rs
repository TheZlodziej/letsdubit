//! Keeps the profile as `profile.json` in a folder (the app data folder on desktop).

use letsdubit_core::ports::ProfileStore;
use letsdubit_core::profile::{Profile, Theme};
use letsdubit_versioned_json::Versions;
use serde::{Deserialize, Serialize};
use std::io;
use std::path::PathBuf;

const PROFILE: Versions = Versions(&[]);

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
    install_id: String,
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
        let text = match std::fs::read(&self.path) {
            Ok(t) => t,
            Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(None),
            Err(e) => return Err(e),
        };
        let s: Stored = match PROFILE.read(&text) {
            Ok(s) => s,
            // Saved over by nothing: only a newer app reads it.
            Err(e) if e.kind() == io::ErrorKind::Unsupported => return Err(e),
            // A damaged file counts as no profile: the app asks again (first launch).
            Err(_) => return Ok(None),
        };
        Ok(Profile::new(&s.name, &s.relay_url, &s.web_url, theme_from(&s.theme), s.install_id).ok())
    }

    fn save(&self, p: &Profile) -> io::Result<()> {
        if let Some(dir) = self.path.parent() {
            std::fs::create_dir_all(dir)?;
        }
        let s = Stored { name: p.name.clone(), relay_url: p.relay_url.clone(), web_url: p.web_url.clone(), theme: theme_name(p.theme).into(), install_id: p.install_id.clone() };
        // Write then rename, so a crash never leaves half a file.
        let tmp = self.path.with_extension("json.tmp");
        std::fs::write(&tmp, PROFILE.write(&s)?)?;
        std::fs::rename(tmp, &self.path)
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
        let p = Profile::new("Zoë", "wss://dub.example.net/relay", "http://localhost:8080", Theme::Light, "dp-0000-1111-2222".into()).unwrap();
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
        assert_eq!(store.load().unwrap().unwrap().name, "Zoë");
        std::fs::write(dir.join("profile.json"), file("\"version\":99,")).unwrap();
        assert_eq!(store.load().unwrap_err().kind(), io::ErrorKind::Unsupported);
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_damaged_file_counts_as_no_profile() {
        let dir = temp_dir("damaged");
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("profile.json"), "{ not json").unwrap();
        assert_eq!(ProfileFile::in_folder(&dir).load().unwrap(), None);
        std::fs::remove_dir_all(dir).unwrap();
    }
}
