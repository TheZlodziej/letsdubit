//! A player's clips from the host (DUB-10): `<line>.mp4` and `<line>.json`
//! (the line and where it starts in the clip) in one folder.

use letsdubit_core::game::LineInfo;
use letsdubit_core::ports::ClipStore;
use serde::Serialize;
use std::io;
use std::path::PathBuf;

pub struct ClipFolder {
    dir: PathBuf,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ClipLine<'a> {
    id: &'a str,
    character: &'a str,
    start_ms: u64,
    end_ms: u64,
    text: &'a str,
    lead_ms: u64,
}

impl ClipFolder {
    pub fn new(dir: impl Into<PathBuf>) -> Self {
        Self { dir: dir.into() }
    }
}

/// Line ids name files, so only plain ones are kept.
fn plain(id: &str) -> bool {
    !id.is_empty() && id.len() <= 64 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

impl ClipStore for ClipFolder {
    fn save(&self, line: &LineInfo, lead_ms: u64, bytes: &[u8]) -> io::Result<()> {
        if !plain(&line.id) {
            return Err(io::Error::other("not a line id"));
        }
        std::fs::create_dir_all(&self.dir)?;
        std::fs::write(self.dir.join(format!("{}.mp4", line.id)), bytes)?;
        let about = ClipLine { id: &line.id, character: &line.character, start_ms: line.start_ms, end_ms: line.end_ms, text: &line.text, lead_ms };
        std::fs::write(self.dir.join(format!("{}.json", line.id)), serde_json::to_vec(&about).map_err(io::Error::other)?)
    }

    fn remove(&self, line: &str) -> io::Result<()> {
        if !plain(line) {
            return Err(io::Error::other("not a line id"));
        }
        // The line first: without it the clip isn't listed, even if the video is still open somewhere.
        for ext in ["json", "mp4"] {
            match std::fs::remove_file(self.dir.join(format!("{line}.{ext}"))) {
                Err(e) if e.kind() != io::ErrorKind::NotFound => return Err(e),
                _ => {}
            }
        }
        Ok(())
    }
}

/// What the host sent (DUB-14): `dubbed.mp4` (if the export had it), `dubbed.srt`, `dubbed.vtt`,
/// and the whole export as `zip/<name>` (Jakub, 17 Dec 22:14).
pub struct ResultFolder {
    dir: PathBuf,
}

impl ResultFolder {
    pub fn new(dir: impl Into<PathBuf>) -> Self {
        Self { dir: dir.into() }
    }
}

impl letsdubit_core::ports::ResultStore for ResultFolder {
    fn save(&self, r: &letsdubit_core::ports::ResultBundle) -> io::Result<()> {
        if r.name.is_empty() || r.name.contains(['/', '\\', ':']) || r.name.contains("..") {
            return Err(io::Error::new(io::ErrorKind::InvalidInput, "not a file name"));
        }
        std::fs::create_dir_all(&self.dir)?;
        let video = self.dir.join("dubbed.mp4");
        if r.video.is_empty() {
            let _ = std::fs::remove_file(&video);
        } else {
            std::fs::write(&video, &r.video)?;
        }
        std::fs::write(self.dir.join("dubbed.srt"), &r.srt)?;
        std::fs::write(self.dir.join("dubbed.vtt"), &r.vtt)?;
        let zips = self.dir.join("zip");
        let _ = std::fs::remove_dir_all(&zips);
        std::fs::create_dir_all(&zips)?;
        std::fs::write(zips.join(&r.name), &r.zip)
    }

    /// The party's project file (DUB-55), as `project/<name>`, the only file there.
    fn save_project(&self, name: &str, file: &[u8]) -> io::Result<()> {
        if name.is_empty() || name.contains(['/', '\\', ':']) || name.contains("..") {
            return Err(io::Error::new(io::ErrorKind::InvalidInput, "not a file name"));
        }
        let dir = self.dir.join("project");
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir)?;
        std::fs::write(dir.join(name), file)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use letsdubit_core::ports::ResultStore;

    fn bundle(name: &str, video: &[u8]) -> letsdubit_core::ports::ResultBundle {
        letsdubit_core::ports::ResultBundle { name: name.into(), zip: b"PK".to_vec(), video: video.to_vec(), srt: "1\n".into(), vtt: "WEBVTT\n".into() }
    }

    // Jakub, 17 Dec 22:14: players get the host's whole export, zipped.
    #[test]
    fn the_result_is_kept_with_its_subtitles_and_the_zip() {
        let dir = std::env::temp_dir().join(format!("letsdubit-result-{}", std::process::id()));
        let f = ResultFolder::new(&dir);
        f.save(&bundle("Space Pirates 2026-12-17.zip", b"mp4")).unwrap();
        assert_eq!(std::fs::read(dir.join("dubbed.mp4")).unwrap(), b"mp4");
        assert_eq!(std::fs::read_to_string(dir.join("dubbed.srt")).unwrap(), "1\n");
        assert_eq!(std::fs::read_to_string(dir.join("dubbed.vtt")).unwrap(), "WEBVTT\n");
        assert_eq!(std::fs::read(dir.join("zip").join("Space Pirates 2026-12-17.zip")).unwrap(), b"PK");
        // An export without the dubbed video: no old video left over, the newer zip only.
        f.save(&bundle("Space Pirates 2026-12-18.zip", b"")).unwrap();
        assert!(!dir.join("dubbed.mp4").exists());
        let zips: Vec<_> = std::fs::read_dir(dir.join("zip")).unwrap().flatten().map(|e| e.file_name()).collect();
        assert_eq!(zips, vec![std::ffi::OsString::from("Space Pirates 2026-12-18.zip")]);
        assert!(f.save(&bundle("../evil.zip", b"")).is_err());
        assert!(f.save(&bundle("a\\b.zip", b"")).is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }

    fn line(id: &str) -> LineInfo {
        LineInfo { id: id.into(), character: "c1".into(), start_ms: 2000, end_ms: 3000, text: "Hi".into() }
    }

    #[test]
    fn a_clip_and_its_line_are_kept_and_odd_ids_refused() {
        let dir = std::env::temp_dir().join(format!("letsdubit-clips-{}", std::process::id()));
        let f = ClipFolder::new(&dir);
        f.save(&line("a1-b_2"), 1500, b"mp4").unwrap();
        assert_eq!(std::fs::read(dir.join("a1-b_2.mp4")).unwrap(), b"mp4");
        let about = std::fs::read_to_string(dir.join("a1-b_2.json")).unwrap();
        assert_eq!(about, r#"{"id":"a1-b_2","character":"c1","startMs":2000,"endMs":3000,"text":"Hi","leadMs":1500}"#);
        // The character went to someone else (DUB-38).
        f.remove("a1-b_2").unwrap();
        assert_eq!(std::fs::read_dir(&dir).unwrap().count(), 0);
        f.remove("a1-b_2").unwrap();
        assert!(f.remove("../x").is_err());
        assert!(f.save(&line("../x"), 0, b"").is_err());
        assert!(f.save(&line(""), 0, b"").is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }
}
