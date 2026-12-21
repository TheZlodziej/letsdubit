//! Projects on disk: `<projects folder>/<id>/` holding `letsdubit.json`,
//! `original.<ext>`, `proxy.mp4`, `script.json`, and `takes.json` with `takes/<line>.wav`.
//! A folder whose name starts with a dot is a project file being unpacked (DUB-52), not a project.

mod clips;
mod moving;
mod project_files;
pub use clips::{ClipFolder, ResultFolder};
pub use moving::{move_folders, move_projects, Moved};

use letsdubit_core::id::Id;
use letsdubit_core::original::{BACKGROUND_FILE, SOUND16_FILE, SPEECH_FILE, TAKES_DIR, VOICES16_FILE, VOICES_FILE};
use letsdubit_core::ports::{ProjectStore, TakeStore};
use letsdubit_core::take::{Take, Takes};
use letsdubit_core::clip::Clip;
use letsdubit_core::project::{Link, Project, ProjectState};
use letsdubit_core::script::{Character, Line, Script};
use serde::{Deserialize, Serialize};
use std::io;
use std::path::{Path, PathBuf};

const FILE: &str = "letsdubit.json";
/// The same file, from before the app was renamed (DUB-23).
const OLD_FILE: &str = "dubparty.json";

pub struct ProjectFolder {
    root: PathBuf,
}

impl ProjectFolder {
    pub fn new(root: impl Into<PathBuf>) -> Self {
        Self { root: root.into() }
    }

    pub fn root(&self) -> &Path {
        &self.root
    }

    fn dir(&self, id: &str) -> PathBuf {
        self.root.join(id)
    }

    /// The project's own folder.
    pub fn folder_of(&self, id: &str) -> PathBuf {
        self.dir(id)
    }
}

/// The disk space a folder and everything in it takes, in bytes; links aren't followed and what can't be read
/// counts as nothing (DUB-51: the Size column).
pub fn folder_size(path: &Path) -> u64 {
    let Ok(entries) = std::fs::read_dir(path) else { return 0 };
    entries
        .flatten()
        .map(|e| match e.file_type() {
            Ok(t) if t.is_dir() => folder_size(&e.path()),
            Ok(t) if t.is_file() => e.metadata().map(|m| m.len()).unwrap_or(0),
            _ => 0,
        })
        .sum()
}

/// explorer's "/select," argument. It only takes backslashes, and a folder
/// given as "C:/x/projects" (as LETSDUBIT_DATA_DIR may be) opened Documents.
#[cfg(windows)]
fn select_arg(path: &Path) -> String {
    format!("/select,\"{}\"", path.display().to_string().replace('/', "\\"))
}

/// Opens the system file manager with `path` selected.
pub fn reveal(path: &Path) -> io::Result<()> {
    if !path.exists() {
        return Err(io::Error::new(io::ErrorKind::NotFound, "the folder is gone"));
    }
    #[cfg(windows)]
    {
        // explorer wants "/select," and the path as one argument, and exits with 1 even when it worked.
        use std::os::windows::process::CommandExt;
        std::process::Command::new("explorer").raw_arg(select_arg(path)).spawn()?;
    }
    #[cfg(target_os = "macos")]
    std::process::Command::new("open").arg("-R").arg(path).spawn()?;
    #[cfg(all(unix, not(target_os = "macos")))]
    std::process::Command::new("xdg-open").arg(path.parent().unwrap_or(path)).spawn()?;
    Ok(())
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Stored {
    version: u32,
    id: String,
    name: String,
    source: PathBuf,
    /// Relative to the project folder.
    video: PathBuf,
    length_ms: Option<u64>,
    edited_ms: u64,
    state: String,
    /// A project made from a link (DUB-16).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    link: Option<StoredLink>,
    /// The parts of the video kept (DUB-17).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    clip: Option<StoredClip>,
    /// The id of the project it was first exported from, once imported (DUB-52).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    origin: Option<String>,
    /// The characters left out of the dubbed video (DUB-56).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    muted: Vec<String>,
}

impl Stored {
    /// The project kept in `dir`.
    fn into_project(self, dir: &Path) -> Project {
        let video = if self.video.as_os_str().is_empty() { PathBuf::new() } else { dir.join(&self.video) };
        Project { id: self.id, name: self.name, source: self.source, video, length_ms: self.length_ms, edited_ms: self.edited_ms, state: state_from(&self.state),
            link: self.link.map(|l| Link { url: l.url, from_ms: l.from_ms, to_ms: l.to_ms, max_height: l.max_height }),
            clip: self.clip.map(|c| Clip { source_ms: c.source_ms, parts: c.parts.into_iter().map(|[a, b]| (a, b)).collect() }), origin: self.origin, muted: self.muted.iter().map(|c| Id::read(c)).collect() }
    }
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct StoredClip {
    source_ms: u64,
    /// [from, to] in ms of the whole video.
    parts: Vec<[u64; 2]>,
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct StoredLink {
    url: String,
    #[serde(default)]
    from_ms: Option<u64>,
    #[serde(default)]
    to_ms: Option<u64>,
    #[serde(default)]
    max_height: Option<u32>,
}

#[derive(Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct StoredScript {
    version: u32,
    characters: Vec<StoredCharacter>,
    lines: Vec<StoredLine>,
}

#[derive(Serialize, Deserialize)]
struct StoredCharacter {
    id: String,
    name: String,
    colour: String,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct StoredLine {
    id: String,
    character: Option<String>,
    start_ms: u64,
    end_ms: u64,
    text: String,
}

fn state_name(s: ProjectState) -> &'static str {
    match s {
        ProjectState::Downloading => "downloading",
        ProjectState::Copying => "copying",
        ProjectState::Finding => "finding",
        ProjectState::Ready => "ready",
        ProjectState::Unreadable => "unreadable",
        ProjectState::Unfinished => "unfinished",
    }
}

fn state_from(s: &str) -> ProjectState {
    match s {
        "ready" => ProjectState::Ready,
        "unreadable" => ProjectState::Unreadable,
        "downloading" => ProjectState::Downloading,
        "copying" => ProjectState::Copying,
        "finding" => ProjectState::Finding,
        _ => ProjectState::Unfinished,
    }
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct StoredTakes {
    version: u32,
    takes: Vec<StoredTake>,
    later: Vec<String>,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct StoredTake {
    line: String,
    start_ms: u64,
    length_ms: u64,
    offset_ms: i64,
    kept: bool,
    line_start_ms: u64,
    line_end_ms: u64,
    /// Takes saved before DUB-64 have none: they're as recorded.
    #[serde(default)]
    normalized: bool,
}

/// Writes the file under another name first, so it is never left half written.
fn write_whole(to: &Path, bytes: &[u8]) -> io::Result<()> {
    std::fs::create_dir_all(to.parent().unwrap())?;
    let tmp = to.with_extension("wav.tmp");
    std::fs::write(&tmp, bytes)?;
    std::fs::rename(tmp, to)
}

/// Never let an id walk out of its folder.
fn safe(id: &str) -> io::Result<&str> {
    if id.is_empty() || id.contains(['/', '\\']) || id.contains("..") {
        return Err(io::Error::new(io::ErrorKind::InvalidInput, "bad id"));
    }
    Ok(id)
}

impl ProjectFolder {
    /// Where a line's take is kept.
    pub fn take_path(&self, project: &str, line: &Id) -> io::Result<PathBuf> {
        Ok(self.dir(safe(project)?).join("takes").join(format!("{line}.wav")))
    }

    /// The recording as it was made, before its loudness was matched (DUB-64).
    fn raw_take_path(&self, project: &str, line: &Id) -> io::Result<PathBuf> {
        Ok(self.dir(safe(project)?).join("takes").join("raw").join(format!("{line}.wav")))
    }
}

impl TakeStore for ProjectFolder {
    fn load_takes(&self, project: &str) -> io::Result<Takes> {
        let text = match std::fs::read_to_string(self.dir(safe(project)?).join("takes.json")) {
            Ok(t) => t,
            Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(Takes::default()),
            Err(e) => return Err(e),
        };
        let s: StoredTakes = serde_json::from_str(&text).map_err(|e| io::Error::new(io::ErrorKind::InvalidData, e))?;
        let takes = Takes {
            takes: s.takes.iter().map(|t| Take { line: Id::read(&t.line), start_ms: t.start_ms, length_ms: t.length_ms, offset_ms: t.offset_ms, kept: t.kept, line_start_ms: t.line_start_ms, line_end_ms: t.line_end_ms, normalized: t.normalized }).collect(),
            later: s.later.iter().map(|l| Id::read(l)).collect(),
        };
        // Takes recorded before DUB-60 are named after an older line id: they move to the line's UUID, once.
        let old: Vec<&str> = s.takes.iter().map(|t| t.line.as_str()).chain(s.later.iter().map(String::as_str)).filter(|l| Id::parse(l).is_none()).collect();
        if !old.is_empty() {
            let takes_dir = self.dir(project).join("takes");
            for line in old.iter().filter_map(|l| safe(l).ok()) {
                let new = Id::read(line);
                for (from, to) in [(takes_dir.join(format!("{line}.wav")), self.take_path(project, &new)?), (takes_dir.join("raw").join(format!("{line}.wav")), self.raw_take_path(project, &new)?)] {
                    if from.is_file() {
                        std::fs::rename(from, to)?;
                    }
                }
            }
            self.save_takes(project, &takes)?;
        }
        Ok(takes)
    }

    fn save_takes(&self, project: &str, takes: &Takes) -> io::Result<()> {
        let s = StoredTakes {
            version: 1,
            takes: takes.takes.iter().map(|t| StoredTake { line: t.line.to_string(), start_ms: t.start_ms, length_ms: t.length_ms, offset_ms: t.offset_ms, kept: t.kept, line_start_ms: t.line_start_ms, line_end_ms: t.line_end_ms, normalized: t.normalized }).collect(),
            later: takes.later.iter().map(Id::to_string).collect(),
        };
        let dir = self.dir(safe(project)?);
        std::fs::create_dir_all(&dir)?;
        let tmp = dir.join("takes.json.tmp");
        std::fs::write(&tmp, serde_json::to_vec_pretty(&s).map_err(io::Error::other)?)?;
        std::fs::rename(tmp, dir.join("takes.json"))
    }

    fn write_take_audio(&self, project: &str, line: &Id, wav: &[u8]) -> io::Result<()> {
        write_whole(&self.take_path(project, line)?, wav)
    }

    fn write_raw_take_audio(&self, project: &str, line: &Id, wav: &[u8]) -> io::Result<()> {
        write_whole(&self.raw_take_path(project, line)?, wav)
    }

    fn read_raw_take_audio(&self, project: &str, line: &Id) -> io::Result<Vec<u8>> {
        match std::fs::read(self.raw_take_path(project, line)?) {
            Err(e) if e.kind() == io::ErrorKind::NotFound => std::fs::read(self.take_path(project, line)?),
            r => r,
        }
    }

    fn remove_take_audio(&self, project: &str, line: &Id) -> io::Result<()> {
        for path in [self.take_path(project, line)?, self.raw_take_path(project, line)?] {
            match std::fs::remove_file(path) {
                Err(e) if e.kind() == io::ErrorKind::NotFound => {}
                r => r?,
            }
        }
        Ok(())
    }
}

impl ProjectStore for ProjectFolder {
    fn load_script(&self, id: &str) -> io::Result<Script> {
        let text = match std::fs::read_to_string(self.dir(id).join("script.json")) {
            Ok(t) => t,
            Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(Script::default()),
            Err(e) => return Err(e),
        };
        let s: StoredScript = serde_json::from_str(&text).map_err(|e| io::Error::new(io::ErrorKind::InvalidData, e))?;
        Ok(Script {
            characters: s.characters.into_iter().map(|c| Character { id: Id::read(&c.id), name: c.name, colour: c.colour }).collect(),
            lines: s.lines.into_iter().map(|l| Line { id: Id::read(&l.id), character: l.character.as_deref().map(Id::read), start_ms: l.start_ms, end_ms: l.end_ms, text: l.text }).collect(),
        })
    }

    fn save_script(&self, id: &str, script: &Script) -> io::Result<()> {
        let s = StoredScript {
            version: 1,
            characters: script.characters.iter().map(|c| StoredCharacter { id: c.id.to_string(), name: c.name.clone(), colour: c.colour.clone() }).collect(),
            lines: script.lines.iter().map(|l| StoredLine { id: l.id.to_string(), character: l.character.map(|c| c.to_string()), start_ms: l.start_ms, end_ms: l.end_ms, text: l.text.clone() }).collect(),
        };
        let dir = self.dir(id);
        std::fs::create_dir_all(&dir)?;
        // Write beside it and rename, so a crash never leaves half a script.
        let tmp = dir.join("script.json.tmp");
        std::fs::write(&tmp, serde_json::to_vec_pretty(&s).map_err(io::Error::other)?)?;
        std::fs::rename(tmp, dir.join("script.json"))
    }

    fn list(&self) -> io::Result<Vec<Project>> {
        let entries = match std::fs::read_dir(&self.root) {
            Ok(e) => e,
            Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(vec![]),
            Err(e) => return Err(e),
        };
        let mut out = vec![];
        for entry in entries.flatten() {
            if entry.file_name().to_string_lossy().starts_with('.') {
                continue;
            }
            let dir = entry.path();
            // Saved before the rename (DUB-23): give the old file the new name.
            if !dir.join(FILE).exists() && dir.join(OLD_FILE).is_file() {
                let _ = std::fs::rename(dir.join(OLD_FILE), dir.join(FILE));
            }
            // Folders without a readable letsdubit.json are not projects.
            let Ok(text) = std::fs::read_to_string(dir.join(FILE)) else { continue };
            let Ok(s) = serde_json::from_str::<Stored>(&text) else { continue };
            out.push(s.into_project(&dir));
        }
        Ok(out)
    }

    fn save(&self, p: &Project) -> io::Result<()> {
        let dir = self.dir(&p.id);
        std::fs::create_dir_all(&dir)?;
        let video = p.video.strip_prefix(&dir).map(Path::to_path_buf).unwrap_or_else(|_| p.video.clone());
        let s = Stored {
            version: 1,
            id: p.id.clone(),
            name: p.name.clone(),
            source: p.source.clone(),
            video,
            length_ms: p.length_ms,
            edited_ms: p.edited_ms,
            state: state_name(p.state).into(),
            link: p.link.as_ref().map(|l| StoredLink { url: l.url.clone(), from_ms: l.from_ms, to_ms: l.to_ms, max_height: l.max_height }),
            clip: p.clip.as_ref().map(|c| StoredClip { source_ms: c.source_ms, parts: c.parts.iter().map(|&(a, b)| [a, b]).collect() }),
            origin: p.origin.clone(),
            muted: p.muted.iter().map(Id::to_string).collect(),
        };
        let text = serde_json::to_string_pretty(&s).map_err(io::Error::other)?;
        // Write then rename, so a crash never leaves half a file.
        let tmp = dir.join("letsdubit.json.tmp");
        std::fs::write(&tmp, text)?;
        std::fs::rename(tmp, dir.join(FILE))
    }

    fn remove(&self, id: &str) -> io::Result<()> {
        // Never let an id walk out of the projects folder.
        if id.is_empty() || id.contains(['/', '\\']) || id.contains("..") {
            return Err(io::Error::new(io::ErrorKind::InvalidInput, "bad project id"));
        }
        match std::fs::remove_dir_all(self.dir(id)) {
            Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(()),
            r => r,
        }
    }

    fn copy_in(&self, id: &str, source: &Path, go_on: &mut dyn FnMut() -> bool) -> io::Result<PathBuf> {
        let ext = source.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_else(|| "video".into());
        let to = self.dir(id).join(format!("original.{ext}"));
        std::fs::create_dir_all(self.dir(id))?;
        match moving::copy_file(source, &to, go_on, &mut |_| {}) {
            Ok(()) => Ok(to),
            Err(e) => {
                let _ = std::fs::remove_file(&to);
                Err(e)
            }
        }
    }

    fn proxy_path(&self, id: &str) -> PathBuf {
        self.dir(id).join("proxy.mp4")
    }

    fn swap_proxy(&self, id: &str, made: &Path) -> io::Result<()> {
        std::fs::rename(made, self.proxy_path(id))?;
        // And what was made from its sound (DUB-56): the split, where the lines were spoken, the original takes, and
        // the sound the lines were found in, which takes match the loudness of (DUB-64).
        for name in ["picture.jpg", "waveform.bin", VOICES_FILE, BACKGROUND_FILE, VOICES16_FILE, SPEECH_FILE, SOUND16_FILE] {
            let _ = std::fs::remove_file(self.cache_path(id, name));
        }
        let _ = std::fs::remove_dir_all(self.cache_path(id, TAKES_DIR));
        Ok(())
    }

    fn cache_path(&self, id: &str, name: &str) -> PathBuf {
        self.dir(id).join(name)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scratch(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("letsdubit-pf-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        d
    }

    #[test]
    fn a_folder_size_counts_everything_in_it() {
        let root = scratch("size");
        std::fs::create_dir_all(root.join("takes")).unwrap();
        std::fs::write(root.join("proxy.mp4"), vec![0u8; 1000]).unwrap();
        std::fs::write(root.join("takes").join("a.wav"), vec![0u8; 24]).unwrap();
        assert_eq!(folder_size(&root), 1024);
        assert_eq!(folder_size(&root.join("gone")), 0);
        let _ = std::fs::remove_dir_all(&root);
    }

    #[cfg(windows)]
    #[test]
    fn reveal_gives_explorer_backslashes() {
        assert_eq!(select_arg(Path::new("C:/data/projects\\abc")), "/select,\"C:\\data\\projects\\abc\"");
    }

    /// DUB-68: stopping deletes the half-written copy; the picked video stays.
    #[test]
    fn a_stopped_copy_leaves_no_file() {
        let root = scratch("stop-copy");
        std::fs::create_dir_all(&root).unwrap();
        let src = root.join("in.mkv");
        std::fs::write(&src, vec![7; 3_000_000]).unwrap();
        let mut asked = 0;
        let e = ProjectFolder::new(&root).copy_in("p1", &src, &mut || { asked += 1; asked < 3 }).unwrap_err();
        assert_eq!((e.kind(), asked), (io::ErrorKind::Interrupted, 3));
        assert!(!root.join("p1").join("original.mkv").exists());
        assert!(src.exists());
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn saves_lists_copies_and_removes() {
        let root = scratch("round");
        let store = ProjectFolder::new(&root);
        assert!(store.list().unwrap().is_empty());
        let src = root.join("in.MKV");
        std::fs::create_dir_all(&root).unwrap();
        std::fs::write(&src, b"video").unwrap();
        let video = store.copy_in("p1", &src, &mut || true).unwrap();
        assert_eq!(video, root.join("p1").join("original.mkv"));
        let p = Project { id: "p1".into(), name: "Zoë".into(), source: src, video, length_ms: Some(5), edited_ms: 9, state: ProjectState::Ready, link: None, clip: None, origin: None, muted: vec![] };
        store.save(&p).unwrap();
        assert_eq!(store.list().unwrap(), vec![p.clone()]);
        let json = std::fs::read_to_string(root.join("p1").join("letsdubit.json")).unwrap();
        assert!(json.contains("\"video\": \"original.mkv\""), "{json}");
        assert_eq!(store.proxy_path("p1"), root.join("p1").join("proxy.mp4"));
        store.remove("p1").unwrap();
        assert!(!root.join("p1").exists());
        assert!(store.remove("../x").is_err());
        let _ = std::fs::remove_dir_all(root);
    }

    /// DUB-23: projects saved before the rename keep opening.
    #[test]
    fn a_project_saved_under_the_old_name_is_listed_and_its_file_renamed() {
        let root = scratch("old");
        let store = ProjectFolder::new(&root);
        let p = Project { id: "p3".into(), name: "Old".into(), source: PathBuf::new(), video: PathBuf::new(), length_ms: None, edited_ms: 1, state: ProjectState::Ready, link: None, clip: None, origin: None, muted: vec![] };
        store.save(&p).unwrap();
        std::fs::rename(root.join("p3").join(FILE), root.join("p3").join(OLD_FILE)).unwrap();
        assert_eq!(store.list().unwrap(), vec![p]);
        assert!(root.join("p3").join(FILE).exists());
        assert!(!root.join("p3").join(OLD_FILE).exists());
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn a_linked_project_keeps_its_link_and_part() {
        let root = scratch("link");
        let store = ProjectFolder::new(&root);
        let link = Link { url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ".into(), from_ms: Some(1000), to_ms: None, max_height: Some(480) };
        let p = Project { id: "p2".into(), name: "Clip".into(), source: store.cache_path("p2", "download.mp4"), video: PathBuf::new(), length_ms: None, edited_ms: 1, state: ProjectState::Downloading, link: Some(link), clip: None, origin: None, muted: vec![] };
        store.save(&p).unwrap();
        assert_eq!(store.list().unwrap(), vec![p]);
        let json = std::fs::read_to_string(root.join("p2").join("letsdubit.json")).unwrap();
        assert!(json.contains("\"state\": \"downloading\"") && json.contains("\"fromMs\": 1000"), "{json}");
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn muted_characters_are_kept_with_the_project() {
        let root = scratch("muted");
        let store = ProjectFolder::new(&root);
        let mut p = Project { id: "p4".into(), name: "Quiet".into(), source: "a.mp4".into(), video: PathBuf::new(), length_ms: Some(30_000), edited_ms: 1, state: ProjectState::Ready, link: None, clip: None, origin: None, muted: vec![Id::read("v2")] };
        store.save(&p).unwrap();
        assert_eq!(store.list().unwrap(), vec![p.clone()]);
        p.muted.clear();
        store.save(&p).unwrap();
        assert!(!std::fs::read_to_string(root.join("p4").join("letsdubit.json")).unwrap().contains("muted"));
        let _ = std::fs::remove_dir_all(root);
    }

    /// DUB-56: the split sound and the speech spans belong to the old cut.
    #[test]
    fn a_new_playback_copy_drops_what_was_made_from_the_old_sound() {
        let root = scratch("swap-sound");
        let store = ProjectFolder::new(&root);
        let dir = root.join("p5");
        std::fs::create_dir_all(&dir).unwrap();
        let made = ["picture.jpg", "waveform.bin", "voices.wav", "background.wav", "voices16.wav", "speech.txt"];
        for f in made.iter().chain(&["proxy.new.mp4", "script.json"]) {
            std::fs::write(dir.join(f), b"x").unwrap();
        }
        std::fs::create_dir_all(dir.join("original")).unwrap();
        std::fs::write(dir.join("original").join("001.wav"), b"x").unwrap();
        std::fs::create_dir_all(dir.join("takes")).unwrap();
        store.swap_proxy("p5", &dir.join("proxy.new.mp4")).unwrap();
        assert!(!dir.join("original").exists() && dir.join("takes").exists(), "the original takes go, the recorded ones stay");
        for f in made {
            assert!(!dir.join(f).exists(), "{f}");
        }
        assert!(dir.join("proxy.mp4").exists() && dir.join("script.json").exists());
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn a_cut_project_keeps_its_parts() {
        let root = scratch("clip");
        let store = ProjectFolder::new(&root);
        let clip = Clip { source_ms: 60_000, parts: vec![(0, 5_000), (15_000, 40_000)] };
        let p = Project { id: "p3".into(), name: "Cut".into(), source: "a.mp4".into(), video: PathBuf::new(), length_ms: Some(30_000), edited_ms: 1, state: ProjectState::Ready, link: None, clip: Some(clip), origin: None, muted: vec![] };
        store.save(&p).unwrap();
        assert_eq!(store.list().unwrap(), vec![p]);
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn keeps_the_script_beside_the_project() {
        let root = scratch("script");
        let store = ProjectFolder::new(&root);
        assert_eq!(store.load_script("p1").unwrap(), Script::default(), "no script.json is an empty script");
        let s = Script {
            characters: vec![Character { id: Id::read("c"), name: "Zoë".into(), colour: "#4F8EF7".into() }],
            lines: vec![Line { id: Id::read("l"), character: Some(Id::read("c")), start_ms: 1, end_ms: 900, text: "Ahoy".into() }, Line { id: Id::read("m"), character: None, start_ms: 2, end_ms: 800, text: String::new() }],
        };
        store.save_script("p1", &s).unwrap();
        assert_eq!(store.load_script("p1").unwrap(), s);
        let json = std::fs::read_to_string(root.join("p1").join("script.json")).unwrap();
        assert!(json.contains("\"startMs\": 1") && json.contains("\"version\": 1"), "{json}");
        assert!(!root.join("p1").join("script.json.tmp").exists());
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn keeps_takes_and_their_recordings_beside_the_project() {
        let root = scratch("takes");
        let store = ProjectFolder::new(&root);
        assert_eq!(store.load_takes("p1").unwrap(), Takes::default(), "no takes.json is no takes");
        let l = Id::read("l");
        let t = Takes {
            takes: vec![Take { line: l, start_ms: 10_000, length_ms: 3_000, offset_ms: -100, kept: true, line_start_ms: 10_000, line_end_ms: 12_000, normalized: true }],
            later: vec![Id::read("m")],
        };
        store.save_takes("p1", &t).unwrap();
        assert_eq!(store.load_takes("p1").unwrap(), t);
        let json = std::fs::read_to_string(root.join("p1").join("takes.json")).unwrap();
        assert!(json.contains("\"offsetMs\": -100") && json.contains("\"version\": 1"), "{json}");
        let wav = root.join("p1").join("takes").join(format!("{l}.wav"));
        store.write_take_audio("p1", &l, b"RIFF1").unwrap();
        store.write_take_audio("p1", &l, b"RIFF2").unwrap();
        assert_eq!(std::fs::read(&wav).unwrap(), b"RIFF2");
        store.remove_take_audio("p1", &l).unwrap();
        assert!(!wav.exists());
        store.remove_take_audio("p1", &l).unwrap();
        let _ = std::fs::remove_dir_all(root);
    }

    /// AC3, AC4 (DUB-60): a project from before DUB-60 names its characters `v1`, `v2` and its lines `l1`, `l2`.
    #[test]
    fn an_older_projects_ids_read_as_uuids_and_its_takes_follow_them() {
        let root = scratch("older");
        let dir = root.join("p5");
        std::fs::create_dir_all(dir.join("takes")).unwrap();
        std::fs::write(dir.join("letsdubit.json"), r#"{"version":1,"id":"p5","name":"Old","source":"a.mp4","video":"","lengthMs":30000,"editedMs":1,"state":"ready","muted":["v2"]}"#).unwrap();
        std::fs::write(dir.join("script.json"), r##"{"version":1,"characters":[{"id":"v1","name":"Person 1","colour":"#9270ED"},{"id":"v2","name":"Person 2","colour":"#E6579F"}],"lines":[{"id":"l1","character":"v1","startMs":0,"endMs":1000,"text":"Hi"},{"id":"l2","character":"v2","startMs":2000,"endMs":3000,"text":"Yo"}]}"##).unwrap();
        std::fs::write(dir.join("takes.json"), r#"{"version":1,"takes":[{"line":"l1","startMs":0,"lengthMs":900,"offsetMs":0,"kept":true,"lineStartMs":0,"lineEndMs":1000}],"later":["l2"]}"#).unwrap();
        std::fs::write(dir.join("takes").join("l1.wav"), b"RIFF").unwrap();
        let store = ProjectFolder::new(&root);

        let s = store.load_script("p5").unwrap();
        let uuid = |id: Id| Id::parse(&id.to_string()) == Some(id) && !["v1", "v2", "l1", "l2"].contains(&id.to_string().as_str());
        assert!(s.characters.iter().map(|c| c.id).chain(s.lines.iter().map(|l| l.id)).all(uuid));
        assert_eq!(s.lines.iter().map(|l| l.character).collect::<Vec<_>>(), [Some(s.characters[0].id), Some(s.characters[1].id)], "each line keeps its character");
        assert_eq!(store.load_script("p5").unwrap(), s, "the same UUIDs every time");
        assert_eq!(store.list().unwrap()[0].muted, vec![s.characters[1].id], "Mute keeps Person 2");

        let t = store.load_takes("p5").unwrap();
        assert_eq!((t.takes[0].line, t.later.clone()), (s.lines[0].id, vec![s.lines[1].id]));
        assert_eq!(std::fs::read(store.take_path("p5", &s.lines[0].id).unwrap()).unwrap(), b"RIFF", "the recording moved to the line's UUID");
        assert!(!dir.join("takes").join("l1.wav").exists());
        assert_eq!(store.load_takes("p5").unwrap(), t, "read again, nothing changes");
        let _ = std::fs::remove_dir_all(root);
    }

    /// DUB-64: the recording as it was made is kept beside the one played, for Normalize loudness to go off again.
    #[test]
    fn keeps_each_recording_as_it_was_made_too() {
        let root = scratch("raw-takes");
        let store = ProjectFolder::new(&root);
        let l = Id::read("l");
        store.write_take_audio("p1", &l, b"RIFF-old").unwrap();
        assert_eq!(store.read_raw_take_audio("p1", &l).unwrap(), b"RIFF-old", "a take from before has only the one played");
        store.write_raw_take_audio("p1", &l, b"RIFF-raw").unwrap();
        store.write_take_audio("p1", &l, b"RIFF-loud").unwrap();
        assert_eq!(store.read_raw_take_audio("p1", &l).unwrap(), b"RIFF-raw");
        assert_eq!(std::fs::read(root.join("p1").join("takes").join(format!("{l}.wav"))).unwrap(), b"RIFF-loud");
        store.remove_take_audio("p1", &l).unwrap();
        assert!(store.read_raw_take_audio("p1", &l).is_err(), "both go");
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn skips_folders_that_are_not_projects() {
        let root = scratch("skip");
        std::fs::create_dir_all(root.join("junk")).unwrap();
        std::fs::write(root.join("junk").join("letsdubit.json"), "{ nope").unwrap();
        std::fs::create_dir_all(root.join("empty")).unwrap();
        assert!(ProjectFolder::new(&root).list().unwrap().is_empty());
        let _ = std::fs::remove_dir_all(root);
    }
}
