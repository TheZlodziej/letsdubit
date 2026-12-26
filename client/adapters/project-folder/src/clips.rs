//! A player's clips from the host (DUB-10): `<line>.mp4` and `<line>.json`
//! (the line and where it starts in the clip) in one folder.

use letsdubit_core::game::LineInfo;
use letsdubit_core::id::Id;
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
    id: String,
    character: String,
    start_ms: u64,
    end_ms: u64,
    text: &'a str,
    lead_ms: u64,
    voice: &'a [u8],
}

impl ClipFolder {
    pub fn new(dir: impl Into<PathBuf>) -> Self {
        Self { dir: dir.into() }
    }
}

impl ClipStore for ClipFolder {
    fn save(&self, line: &LineInfo, character: &str, lead_ms: u64, voice: &[u8], bytes: &[u8]) -> io::Result<()> {
        std::fs::create_dir_all(&self.dir)?;
        std::fs::write(self.dir.join(format!("{}.mp4", line.id)), bytes)?;
        let about = ClipLine { id: line.id.to_string(), character: character.to_string(), start_ms: line.start_ms, end_ms: line.end_ms, text: &line.text, lead_ms, voice };
        std::fs::write(self.dir.join(format!("{}.json", line.id)), serde_json::to_vec(&about).map_err(io::Error::other)?)
    }

    fn remove(&self, line: &Id) -> io::Result<()> {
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

/// The folder in a project where the host keeps the clips it made for players.
pub(crate) const MADE_DIR: &str = "clips";

impl crate::ProjectFolder {
    /// Where the clip of a line is kept once it's made. Its times are in the name, so a line moved in time gets a new
    /// clip (DUB-122).
    pub fn clip_path(&self, project: &str, line: &LineInfo) -> PathBuf {
        self.folder_of(project).join(MADE_DIR).join(format!("{}-{}-{}.mp4", line.id, line.start_ms, line.end_ms))
    }

    /// Makes room for a new clip of the line: the ones made for its earlier times go.
    pub fn drop_line_clips(&self, project: &str, line: &LineInfo) -> io::Result<()> {
        let dir = self.folder_of(project).join(MADE_DIR);
        std::fs::create_dir_all(&dir)?;
        let id = line.id.to_string();
        for e in std::fs::read_dir(&dir)?.flatten().filter(|e| e.file_name().to_string_lossy().starts_with(&id)) {
            let _ = std::fs::remove_file(e.path());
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

    /// Writes `<folder>/<name>`, the only file there.
    fn only_file(&self, folder: &str, name: &str, bytes: &[u8]) -> io::Result<()> {
        let dir = self.dir.join(folder);
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir)?;
        std::fs::write(dir.join(name), bytes)
    }
}

/// A name the host sent, that must stay in the folder it's written to.
fn file_name(name: &str) -> io::Result<&str> {
    if name.contains(':') {
        return Err(io::Error::new(io::ErrorKind::InvalidInput, "not a file name"));
    }
    crate::safe(name)
}

impl letsdubit_core::ports::ResultStore for ResultFolder {
    fn save(&self, r: &letsdubit_core::ports::ResultBundle) -> io::Result<()> {
        let name = file_name(&r.name)?;
        self.write_result(name, r).inspect_err(|_| {
            // Half of one is no use, and it fills a disk that is full already (DUB-157).
            let _ = std::fs::remove_dir_all(self.dir.join("zip"));
            for f in ["dubbed.mp4", "dubbed.srt", "dubbed.vtt"] {
                let _ = std::fs::remove_file(self.dir.join(f));
            }
        })
    }

    /// The party's project file (DUB-55), as `project/<name>`, the only file there.
    fn save_project(&self, name: &str, file: &[u8]) -> io::Result<()> {
        self.only_file("project", file_name(name)?, file).inspect_err(|_| {
            let _ = std::fs::remove_dir_all(self.dir.join("project"));
        })
    }
}

impl ResultFolder {
    fn write_result(&self, name: &str, r: &letsdubit_core::ports::ResultBundle) -> io::Result<()> {
        std::fs::create_dir_all(&self.dir)?;
        let video = self.dir.join("dubbed.mp4");
        if r.video.is_empty() {
            let _ = std::fs::remove_file(&video);
        } else {
            std::fs::write(&video, &r.video)?;
        }
        std::fs::write(self.dir.join("dubbed.srt"), &r.srt)?;
        std::fs::write(self.dir.join("dubbed.vtt"), &r.vtt)?;
        self.only_file("zip", name, &r.zip)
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

    /// DUB-157: half of a dubbed video stayed on a disk that was full.
    #[test]
    fn a_result_that_cant_be_kept_leaves_nothing_behind() {
        let dir = std::env::temp_dir().join(format!("letsdubit-result-full-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        // The zip, written last, has nowhere to go.
        std::fs::write(dir.join("zip"), "in the way").unwrap();
        assert!(ResultFolder::new(&dir).save(&bundle("a.zip", b"mp4")).is_err());
        let left: Vec<_> = std::fs::read_dir(&dir).unwrap().flatten().map(|e| e.file_name()).collect();
        assert_eq!(left, vec![std::ffi::OsString::from("zip")]);
        let _ = std::fs::remove_dir_all(&dir);
    }

    const LINE: &str = "3f2b8c1e-9a4d-4e7f-b2c6-1d0e5a9f8b7c";
    const CHARACTER: &str = "00010203-0405-4607-8809-0a0b0c0d0e0f";

    fn line() -> LineInfo {
        LineInfo { id: Id::parse(LINE).unwrap(), character: Id::parse(CHARACTER).unwrap(), start_ms: 2000, end_ms: 3000, text: "Hi".into() }
    }

    /// DUB-122: after a line's times changed, players got the clip made for the old ones.
    #[test]
    fn a_line_with_new_times_has_a_new_clip_and_the_old_one_goes() {
        let root = std::env::temp_dir().join(format!("letsdubit-made-clips-{}", std::process::id()));
        let store = crate::ProjectFolder::new(&root);
        let dir = store.folder_of("p").join("clips");
        store.drop_line_clips("p", &line()).unwrap();
        // One from before the times were in the name, and one for the old times.
        std::fs::write(dir.join(format!("{LINE}.mp4")), b"oldest").unwrap();
        std::fs::write(store.clip_path("p", &line()), b"old").unwrap();
        std::fs::write(dir.join("other.mp4"), b"other").unwrap();
        let moved = LineInfo { start_ms: 1500, ..line() };
        assert_ne!(store.clip_path("p", &moved), store.clip_path("p", &line()));
        assert_eq!(store.clip_path("p", &LineInfo { text: "Hello".into(), ..line() }), store.clip_path("p", &line()), "the same picture and sound");
        store.drop_line_clips("p", &moved).unwrap();
        assert_eq!(std::fs::read_dir(&dir).unwrap().flatten().map(|e| e.file_name()).collect::<Vec<_>>(), ["other.mp4"]);
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn a_clip_and_its_line_are_kept_under_the_line_id() {
        // Its character by name, as the player's roles name it (DUB-54).
        let dir = std::env::temp_dir().join(format!("letsdubit-clips-{}", std::process::id()));
        let f = ClipFolder::new(&dir);
        f.save(&line(), "Vela", 1500, &[0, 180], b"mp4").unwrap();
        assert_eq!(std::fs::read(dir.join(format!("{LINE}.mp4"))).unwrap(), b"mp4");
        let about = std::fs::read_to_string(dir.join(format!("{LINE}.json"))).unwrap();
        assert_eq!(about, format!(r#"{{"id":"{LINE}","character":"Vela","startMs":2000,"endMs":3000,"text":"Hi","leadMs":1500,"voice":[0,180]}}"#));
        // The character went to someone else (DUB-38).
        f.remove(&line().id).unwrap();
        assert_eq!(std::fs::read_dir(&dir).unwrap().count(), 0);
        f.remove(&line().id).unwrap();
        let _ = std::fs::remove_dir_all(&dir);
    }
}
