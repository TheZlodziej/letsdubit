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
}

/// The dubbed video the host sent and its subtitles (DUB-14): `dubbed.mp4`, `dubbed.srt`, `dubbed.vtt`.
pub struct ResultFolder {
    dir: PathBuf,
}

impl ResultFolder {
    pub fn new(dir: impl Into<PathBuf>) -> Self {
        Self { dir: dir.into() }
    }
}

impl letsdubit_core::ports::ResultStore for ResultFolder {
    fn save(&self, video: &[u8], srt: &str, vtt: &str) -> io::Result<()> {
        std::fs::create_dir_all(&self.dir)?;
        std::fs::write(self.dir.join("dubbed.mp4"), video)?;
        std::fs::write(self.dir.join("dubbed.srt"), srt)?;
        std::fs::write(self.dir.join("dubbed.vtt"), vtt)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use letsdubit_core::ports::ResultStore;

    #[test]
    fn the_result_is_kept_with_its_subtitles() {
        let dir = std::env::temp_dir().join(format!("letsdubit-result-{}", std::process::id()));
        ResultFolder::new(&dir).save(b"mp4", "1\n", "WEBVTT\n").unwrap();
        assert_eq!(std::fs::read(dir.join("dubbed.mp4")).unwrap(), b"mp4");
        assert_eq!(std::fs::read_to_string(dir.join("dubbed.srt")).unwrap(), "1\n");
        assert_eq!(std::fs::read_to_string(dir.join("dubbed.vtt")).unwrap(), "WEBVTT\n");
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
        assert!(f.save(&line("../x"), 0, b"").is_err());
        assert!(f.save(&line(""), 0, b"").is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }
}
