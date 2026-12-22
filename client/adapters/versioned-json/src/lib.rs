//! JSON files with a version, so what the app keeps can change shape (DUB-74).
//!
//! Each kind of file has a list of steps; step 1 turns version 1 into version 2, and so on. Reading runs the steps a
//! file still needs, in order, so the rest of the app only ever sees the newest shape. To change a file's shape: change
//! its struct and add one step at the end of its list. Steps already there never change.

use serde::de::DeserializeOwned;
use serde::Serialize;
use serde_json::Value;
use std::io;
use std::path::Path;

/// Turns a file of one version into the next one.
pub type Step = fn(Value) -> Value;

/// One kind of file, by its steps so far.
pub struct Versions(pub &'static [Step]);

#[derive(Serialize)]
struct Written<'a, T> {
    version: u64,
    #[serde(flatten)]
    data: &'a T,
}

impl Versions {
    /// The version written now.
    fn newest(&self) -> u64 {
        self.0.len() as u64 + 1
    }

    /// Reads a file of any version up to now; one without a version is version 1. A file from a newer app is
    /// `Unsupported`, anything else that can't be read is `InvalidData`.
    pub fn read<T: DeserializeOwned>(&self, json: &[u8]) -> io::Result<T> {
        let bad = |e: serde_json::Error| io::Error::new(io::ErrorKind::InvalidData, e);
        let file: Value = serde_json::from_slice(json).map_err(bad)?;
        let version = file.get("version").and_then(Value::as_u64).unwrap_or(1).max(1);
        if version > self.newest() {
            return Err(io::Error::new(io::ErrorKind::Unsupported, "Made by a newer version of Let\u{2019}s dub it! Update the app to open it."));
        }
        let now = self.0.iter().skip(version as usize - 1).fold(file, |f, step| step(f));
        serde_json::from_value(now).map_err(bad)
    }

    /// [`read`](Self::read)s the file at `path`; `None` when there is none.
    pub fn load<T: DeserializeOwned>(&self, path: &Path) -> io::Result<Option<T>> {
        match std::fs::read(path) {
            Ok(json) => self.read(&json).map(Some),
            Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(None),
            Err(e) => Err(e),
        }
    }

    /// [`write`](Self::write)s the file at `path`, whole ([`write_whole`]).
    pub fn save<T: Serialize>(&self, path: &Path, data: &T) -> io::Result<()> {
        write_whole(path, &self.write(data)?)
    }

    /// The file's text, with the newest version.
    pub fn write<T: Serialize>(&self, data: &T) -> io::Result<Vec<u8>> {
        serde_json::to_vec_pretty(&Written { version: self.newest(), data }).map_err(io::Error::other)
    }
}

/// Writes the file beside its place and renames it there, so a crash never leaves half of one. Makes its folder.
pub fn write_whole(path: &Path, bytes: &[u8]) -> io::Result<()> {
    if let Some(folder) = path.parent() {
        std::fs::create_dir_all(folder)?;
    }
    let mut tmp = path.as_os_str().to_owned();
    tmp.push(".tmp");
    std::fs::write(&tmp, bytes)?;
    std::fs::rename(tmp, path)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde::Deserialize;
    use serde_json::json;

    #[derive(Serialize, Deserialize, Debug, PartialEq)]
    struct Pet {
        full_name: String,
        legs: u32,
    }

    /// Version 2 renamed `name`, version 3 added `legs`.
    const PETS: Versions = Versions(&[
        |mut f| {
            f["full_name"] = f["name"].take();
            f
        },
        |mut f| {
            f["legs"] = json!(4);
            f
        },
    ]);

    fn rex() -> Pet {
        Pet { full_name: "Rex".into(), legs: 4 }
    }

    #[test]
    fn a_file_of_each_version_reads_as_the_newest() {
        for file in [r#"{"name":"Rex"}"#, r#"{"version":1,"name":"Rex"}"#, r#"{"version":2,"full_name":"Rex"}"#, r#"{"version":3,"full_name":"Rex","legs":4}"#] {
            assert_eq!(PETS.read::<Pet>(file.as_bytes()).unwrap(), rex(), "{file}");
        }
    }

    #[test]
    fn writes_the_newest_version_and_runs_no_step_on_it_again() {
        let three = Pet { legs: 3, ..rex() };
        let text = PETS.write(&three).unwrap();
        assert_eq!(serde_json::from_slice::<Value>(&text).unwrap(), json!({ "version": 3, "full_name": "Rex", "legs": 3 }));
        assert_eq!(PETS.read::<Pet>(&text).unwrap(), three);
    }

    #[test]
    fn a_newer_file_and_a_damaged_one_are_told_apart() {
        let kind = |f: &str| PETS.read::<Pet>(f.as_bytes()).unwrap_err().kind();
        assert_eq!(kind(r#"{"version":4,"full_name":"Rex","legs":4}"#), io::ErrorKind::Unsupported);
        assert_eq!(kind("{ nope"), io::ErrorKind::InvalidData);
        assert_eq!(kind(r#"{"version":3}"#), io::ErrorKind::InvalidData);
    }

    #[test]
    fn a_file_is_saved_whole_in_a_new_folder_and_loaded() {
        let dir = std::env::temp_dir().join(format!("letsdubit-versions-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let file = dir.join("pets").join("rex.json");
        assert_eq!(PETS.load::<Pet>(&file).unwrap(), None, "no file yet");
        PETS.save(&file, &rex()).unwrap();
        assert_eq!(PETS.load(&file).unwrap(), Some(rex()));
        assert_eq!(std::fs::read_dir(dir.join("pets")).unwrap().count(), 1, "nothing left beside it");
        let _ = std::fs::remove_dir_all(&dir);
    }
}
