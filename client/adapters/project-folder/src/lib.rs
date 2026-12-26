//! Projects on disk: `<projects folder>/<id>/` holding `letsdubit.json`,
//! `original.<ext>`, `proxy.mp4` and `script.json`. A game's takes are in a folder of their own (`games`).
//! A folder whose name starts with a dot is a project file being unpacked (DUB-52), not a project.

mod clips;
mod games;
mod moving;
mod project_files;
pub use clips::{ClipFolder, ResultFolder};
pub use games::{free_room, left_games, GameFile, GameFolder, Stage};
pub use moving::{move_folders, move_projects, Moved};

use letsdubit_core::id::Id;
use letsdubit_core::original::{BACKGROUND_FILE, SOUND16_FILE, SPEECH_FILE, TAKES_DIR, VOICES16_FILE, VOICES_FILE};
use letsdubit_core::ports::ProjectStore;
use letsdubit_core::clip::Clip;
use letsdubit_core::project_file::old_sound;
use letsdubit_core::project::{Link, Project, ProjectState, LONGEST_MS};
use letsdubit_core::script::{Character, Line, Script};
use letsdubit_core::speech::{Changes, Hints};
use letsdubit_versioned_json::{whole_field, Versions};
use serde::{Deserialize, Serialize};
use std::io;
use std::path::{Path, PathBuf};
use std::time::SystemTime;

const FILE: &str = "letsdubit.json";

const PROJECT: Versions = Versions(&[]);
const SCRIPT: Versions = Versions(&[]);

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
    /// How to find its lines, as picked in New project (DUB-124).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    find: Option<StoredFind>,
}

impl Stored {
    /// The project kept in `dir`.
    fn into_project(self, dir: &Path) -> Project {
        let video = if self.video.as_os_str().is_empty() { PathBuf::new() } else { dir.join(&self.video) };
        Project { id: self.id, name: self.name, source: self.source, video, length_ms: self.length_ms, edited_ms: self.edited_ms, state: state_from(&self.state),
            link: self.link.map(|l| Link { url: l.url, from_ms: l.from_ms, to_ms: l.to_ms, max_height: l.max_height }),
            clip: self.clip.map(|c| Clip { source_ms: c.source_ms, parts: c.parts.into_iter().map(|[a, b]| (a, b)).collect() }), origin: self.origin, muted: self.muted.iter().filter_map(|c| Id::parse(c)).collect(),
            find: self.find.map(|f| Hints { characters: f.characters, language: f.language, skip: f.skip, changes: f.changes.into() }) }
    }
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct StoredClip {
    source_ms: u64,
    /// [from, to] in ms of the whole video.
    parts: Vec<[u64; 2]>,
}

#[derive(Serialize, Deserialize)]
struct StoredFind {
    characters: Option<u32>,
    language: Option<String>,
    skip: bool,
    #[serde(flatten)]
    changes: StoredChanges,
}

/// The Advanced settings that were changed (DUB-142); the rest is left out.
#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct StoredChanges {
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

impl From<StoredChanges> for Changes {
    fn from(c: StoredChanges) -> Self {
        Self { one_person: c.one_person, person_ms: c.person_ms, pause_ms: c.pause_ms, line_ms: c.line_ms, line_letters: c.line_letters }
    }
}

impl From<&Changes> for StoredChanges {
    fn from(c: &Changes) -> Self {
        Self { one_person: c.one_person, person_ms: c.person_ms, pause_ms: c.pause_ms, line_ms: c.line_ms, line_letters: c.line_letters }
    }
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

/// The id of a character or line in a project's files.
fn read_id(text: &str) -> io::Result<Id> {
    Id::parse(text).ok_or_else(|| io::Error::new(io::ErrorKind::InvalidData, format!("{text:?} isn't an id")))
}

/// Whether its length can be true ([`LONGEST_MS`]); anything longer is damage.
fn length_fits(s: &Stored) -> bool {
    s.length_ms.is_none_or(|ms| ms <= LONGEST_MS)
}

/// `dir`'s letsdubit.json; `None` when there is none, `InvalidData` when it's damaged.
fn stored_in(dir: &Path) -> io::Result<Option<Stored>> {
    match PROJECT.load::<Stored>(&dir.join(FILE))? {
        Some(s) if !length_fits(&s) => Err(io::Error::new(io::ErrorKind::InvalidData, "its video can't be that long")),
        s => Ok(s),
    }
}

/// The project kept in `dir`; a folder without a readable letsdubit.json is not a project.
fn project_in(dir: &Path) -> Option<Project> {
    Some(stored_in(dir).ok()??.into_project(dir))
}

/// What is still known of the project in `dir`, whose letsdubit.json is damaged.
fn rest_of(dir: &Path, id: String) -> io::Result<Project> {
    let file = dir.join(FILE);
    let edited = std::fs::metadata(&file)?.modified()?;
    let left = std::fs::read(&file)?;
    let video = std::fs::read_dir(dir)?.flatten().map(|e| e.file_name()).find(|n| n.to_string_lossy().starts_with("original."));
    let s = Stored {
        id,
        name: whole_field(&left, "name").unwrap_or_default(),
        source: whole_field(&left, "source").unwrap_or_default(),
        video: video.unwrap_or_default().into(),
        length_ms: None,
        edited_ms: edited.duration_since(SystemTime::UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64),
        state: whole_field(&left, "state").unwrap_or_else(|| state_name(ProjectState::Ready).into()),
        link: whole_field(&left, "link"),
        clip: whole_field(&left, "clip"),
        origin: whole_field(&left, "origin"),
        muted: whole_field(&left, "muted").unwrap_or_default(),
        find: whole_field(&left, "find"),
    };
    Ok(s.into_project(dir))
}

/// Never let an id walk out of its folder.
fn safe(id: &str) -> io::Result<&str> {
    if id.is_empty() || id.contains(['/', '\\']) || id.contains("..") {
        return Err(io::Error::new(io::ErrorKind::InvalidInput, "bad id"));
    }
    Ok(id)
}

impl ProjectFolder {
    /// Deletes the takes a project kept before each game had its own folder (DUB-79).
    pub fn drop_old_takes(&self, project: &str) -> io::Result<()> {
        let dir = self.dir(safe(project)?);
        let gone = |r: io::Result<()>| r.or_else(|e| if e.kind() == io::ErrorKind::NotFound { Ok(()) } else { Err(e) });
        gone(std::fs::remove_file(dir.join("takes.json")))?;
        gone(std::fs::remove_dir_all(dir.join("takes")))
    }
}

impl ProjectFolder {
    /// Deletes the sounds without one character's voice that projects kept before they went with the game (DUB-110), and
    /// half-made ones the app was closed on (DUB-127).
    pub fn drop_old_sounds(&self) {
        let now = SystemTime::now();
        let Ok(entries) = std::fs::read_dir(&self.root) else { return };
        for dir in entries.flatten().map(|e| e.path()).filter(|dir| project_in(dir).is_some()) {
            drop_old_sounds_in(&dir, now);
        }
    }
}

/// One that can't be deleted now goes at the next start.
fn drop_old_sounds_in(dir: &Path, now: SystemTime) {
    let Ok(entries) = std::fs::read_dir(dir) else { return };
    // One made since the app started is being worked on.
    let left = |e: &std::fs::DirEntry| e.metadata().and_then(|m| m.modified()).is_ok_and(|at| at < now);
    for e in entries.flatten().filter(|e| e.file_name().to_str().is_some_and(|n| old_sound(n) || (n.ends_with(".part.wav") && left(e)))) {
        let _ = std::fs::remove_file(e.path());
    }
}

impl ProjectStore for ProjectFolder {
    fn load_script(&self, id: &str) -> io::Result<Script> {
        let Some(s) = SCRIPT.load::<StoredScript>(&self.dir(id).join("script.json"))? else { return Ok(Script::default()) };
        Ok(Script {
            characters: s.characters.into_iter().map(|c| Ok(Character { id: read_id(&c.id)?, name: c.name, colour: c.colour })).collect::<io::Result<_>>()?,
            lines: s.lines.into_iter().map(|l| Ok(Line { id: read_id(&l.id)?, character: l.character.as_deref().map(read_id).transpose()?, start_ms: l.start_ms, end_ms: l.end_ms, text: l.text })).collect::<io::Result<_>>()?,
        })
    }

    fn save_script(&self, id: &str, script: &Script) -> io::Result<()> {
        let s = StoredScript {
            characters: script.characters.iter().map(|c| StoredCharacter { id: c.id.to_string(), name: c.name.clone(), colour: c.colour.clone() }).collect(),
            lines: script.lines.iter().map(|l| StoredLine { id: l.id.to_string(), character: l.character.map(|c| c.to_string()), start_ms: l.start_ms, end_ms: l.end_ms, text: l.text.clone() }).collect(),
        };
        SCRIPT.save(&self.dir(id).join("script.json"), &s)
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
            out.extend(project_in(&entry.path()));
        }
        Ok(out)
    }

    /// Only in folders named with an id, as projects are: an export in Library has a letsdubit.json of its own.
    fn damaged(&self) -> io::Result<Vec<Project>> {
        let Ok(entries) = std::fs::read_dir(&self.root) else { return Ok(vec![]) };
        let ids = entries.flatten().filter_map(|e| e.file_name().into_string().ok()).filter(|n| Id::parse(n).is_some());
        let damaged = ids.filter(|id| stored_in(&self.dir(id)).is_err_and(|e| e.kind() == io::ErrorKind::InvalidData));
        damaged.map(|id| rest_of(&self.dir(&id), id)).collect()
    }

    /// Its own file alone, not every project's.
    fn get(&self, id: &str) -> io::Result<Option<Project>> {
        Ok(project_in(&self.dir(safe(id)?)))
    }

    fn save(&self, p: &Project) -> io::Result<()> {
        let dir = self.dir(&p.id);
        let video = p.video.strip_prefix(&dir).map(Path::to_path_buf).unwrap_or_else(|_| p.video.clone());
        let s = Stored {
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
            find: p.find.as_ref().map(|f| StoredFind { characters: f.characters, language: f.language.clone(), skip: f.skip, changes: (&f.changes).into() }),
        };
        PROJECT.save(&dir.join(FILE), &s)
    }

    fn remove(&self, id: &str) -> io::Result<()> {
        match std::fs::remove_dir_all(self.dir(safe(id)?)) {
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
        // The clips for players show the old video (DUB-122).
        let _ = std::fs::remove_dir_all(self.cache_path(id, clips::MADE_DIR));
        Ok(())
    }

    fn cache_path(&self, id: &str, name: &str) -> PathBuf {
        self.dir(id).join(name)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A UUID ending in `n`.
    fn id(n: &str) -> Id {
        Id::parse(&format!("3f2b8c1e-9a4d-4e7f-b2c6-{n:0>12}")).unwrap()
    }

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
        let p = Project { id: "p1".into(), name: "Zoë".into(), source: src, video, length_ms: Some(5), edited_ms: 9, state: ProjectState::Ready, link: None, clip: None, origin: None, muted: vec![], find: None };
        store.save(&p).unwrap();
        assert_eq!(store.list().unwrap(), vec![p.clone()]);
        assert_eq!(store.get("p1").unwrap(), Some(p));
        assert_eq!(store.get("p2").unwrap(), None);
        assert!(store.get("../p1").is_err());
        let json = std::fs::read_to_string(root.join("p1").join("letsdubit.json")).unwrap();
        assert!(json.contains("\"video\": \"original.mkv\""), "{json}");
        assert_eq!(store.proxy_path("p1"), root.join("p1").join("proxy.mp4"));
        store.remove("p1").unwrap();
        assert!(!root.join("p1").exists());
        assert!(store.remove("../x").is_err());
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn a_linked_project_keeps_its_link_and_part() {
        let root = scratch("link");
        let store = ProjectFolder::new(&root);
        let link = Link { url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ".into(), from_ms: Some(1000), to_ms: None, max_height: Some(480) };
        let p = Project { id: "p2".into(), name: "Clip".into(), source: store.cache_path("p2", "download.mp4"), video: PathBuf::new(), length_ms: None, edited_ms: 1, state: ProjectState::Downloading, link: Some(link), clip: None, origin: None, muted: vec![], find: None };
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
        let mut p = Project { id: "p4".into(), name: "Quiet".into(), source: "a.mp4".into(), video: PathBuf::new(), length_ms: Some(30_000), edited_ms: 1, state: ProjectState::Ready, link: None, clip: None, origin: None, muted: vec![id("2")], find: None };
        store.save(&p).unwrap();
        assert_eq!(store.list().unwrap(), vec![p.clone()]);
        p.muted.clear();
        store.save(&p).unwrap();
        assert!(!std::fs::read_to_string(root.join("p4").join("letsdubit.json")).unwrap().contains("muted"));
        let _ = std::fs::remove_dir_all(root);
    }

    /// DUB-124: Try again finds the lines as picked in New project, also after a restart. Older projects have no choices.
    #[test]
    fn how_to_find_the_lines_is_kept_with_the_project() {
        let root = scratch("find");
        let store = ProjectFolder::new(&root);
        let mut p = Project { id: "p5".into(), name: "Dub".into(), source: "a.mp4".into(), video: PathBuf::new(), length_ms: None, edited_ms: 1, state: ProjectState::Unfinished, link: None, clip: None, origin: None, muted: vec![], find: None };
        store.save(&p).unwrap();
        assert!(!std::fs::read_to_string(root.join("p5").join("letsdubit.json")).unwrap().contains("find"));
        for find in [None, Some(Hints { characters: Some(3), language: Some("pl".into()), ..Hints::default() }), Some(Hints { skip: true, ..Hints::default() }),
            Some(Hints { changes: Changes { one_person: Some(70), person_ms: Some(500), pause_ms: Some(1500), line_ms: Some(9000), line_letters: Some(120) }, ..Hints::default() })] {
            p.find = find;
            store.save(&p).unwrap();
            assert_eq!(store.list().unwrap(), vec![p.clone()]);
        }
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
        std::fs::create_dir_all(dir.join("clips")).unwrap();
        std::fs::write(dir.join("clips").join("1.mp4"), b"x").unwrap();
        store.swap_proxy("p5", &dir.join("proxy.new.mp4")).unwrap();
        assert!(!dir.join("original").exists(), "the original takes go");
        assert!(!dir.join("clips").exists(), "and the clips made for players (DUB-122)");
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
        let p = Project { id: "p3".into(), name: "Cut".into(), source: "a.mp4".into(), video: PathBuf::new(), length_ms: Some(30_000), edited_ms: 1, state: ProjectState::Ready, link: None, clip: Some(clip), origin: None, muted: vec![], find: None };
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
            characters: vec![Character { id: id("3"), name: "Zoë".into(), colour: "#4F8EF7".into() }],
            lines: vec![Line { id: id("1"), character: Some(id("3")), start_ms: 1, end_ms: 900, text: "Ahoy".into() }, Line { id: id("2"), character: None, start_ms: 2, end_ms: 800, text: String::new() }],
        };
        store.save_script("p1", &s).unwrap();
        assert_eq!(store.load_script("p1").unwrap(), s);
        let json = std::fs::read_to_string(root.join("p1").join("script.json")).unwrap();
        assert!(json.contains("\"startMs\": 1") && json.contains("\"version\": 1"), "{json}");
        assert!(!root.join("p1").join("script.json.tmp").exists());
        let _ = std::fs::remove_dir_all(root);
    }

    /// DUB-79: starting a game still clears the takes the project had from before.
    #[test]
    fn old_takes_go_and_the_rest_of_the_project_stays() {
        let root = scratch("old-takes");
        let store = ProjectFolder::new(&root);
        let dir = root.join("p1");
        std::fs::create_dir_all(dir.join("takes").join("raw")).unwrap();
        for f in ["takes.json", "takes/a.wav", "takes/raw/a.wav", "script.json"] {
            std::fs::write(dir.join(f), b"x").unwrap();
        }
        store.drop_old_takes("p1").unwrap();
        assert!(!dir.join("takes.json").exists() && !dir.join("takes").exists() && dir.join("script.json").exists());
        store.drop_old_takes("p1").unwrap();
        assert!(store.drop_old_takes("../p1").is_err());
        let _ = std::fs::remove_dir_all(root);
    }

    /// Ids are UUIDs: a project with others is left as it is, never read as something else and saved over.
    #[test]
    fn ids_that_arent_uuids_cant_be_read_and_the_files_stay() {
        let root = scratch("not-uuids");
        let dir = root.join("p5");
        std::fs::create_dir_all(&dir).unwrap();
        let script = r##"{"version":1,"characters":[{"id":"v1","name":"Person 1","colour":"#9270ED"}],"lines":[]}"##;
        std::fs::write(dir.join("script.json"), script).unwrap();
        let store = ProjectFolder::new(&root);
        assert_eq!(store.load_script("p5").unwrap_err().kind(), io::ErrorKind::InvalidData);
        assert_eq!(std::fs::read_to_string(dir.join("script.json")).unwrap(), script);
        let _ = std::fs::remove_dir_all(root);
    }

    /// DUB-74: a file from a newer app is left for that app.
    #[test]
    fn files_from_a_newer_app_arent_read_and_stay() {
        let root = scratch("newer");
        let dir = root.join("p1");
        std::fs::create_dir_all(&dir).unwrap();
        let newer = r#"{"version":99,"characters":[],"lines":[]}"#;
        for f in ["letsdubit.json", "script.json"] {
            std::fs::write(dir.join(f), newer).unwrap();
        }
        let store = ProjectFolder::new(&root);
        assert!(store.list().unwrap().is_empty());
        assert_eq!(store.load_script("p1").unwrap_err().kind(), io::ErrorKind::Unsupported);
        for f in ["letsdubit.json", "script.json"] {
            assert_eq!(std::fs::read_to_string(dir.join(f)).unwrap(), newer);
        }
        let _ = std::fs::remove_dir_all(root);
    }

    /// DUB-145: it was hidden, with its videos still on the disk.
    #[test]
    fn a_project_with_a_damaged_file_is_found_with_what_is_left_of_it() {
        let root = scratch("damaged");
        let store = ProjectFolder::new(&root);
        let project = |id: Id| Project { id: id.to_string(), name: "Zoë".into(), source: "a.mkv".into(), video: root.join(id.to_string()).join("original.mkv"), length_ms: Some(5), edited_ms: 9, state: ProjectState::Ready, link: None, clip: Some(Clip { source_ms: 60_000, parts: vec![(0, 5_000)] }), origin: None, muted: vec![id], find: Some(Hints::default()) };
        let [cut, empty, fine] = ["1", "2", "3"].map(|n| project(id(n)));
        for p in [&cut, &empty, &fine] {
            store.save(p).unwrap();
            std::fs::write(&p.video, b"x").unwrap();
        }
        let file = |p: &Project| root.join(&p.id).join(FILE);
        let text = std::fs::read_to_string(file(&cut)).unwrap();
        std::fs::write(file(&cut), &text[..text.find("\"muted\"").unwrap()]).unwrap();
        std::fs::write(file(&empty), [0; 400]).unwrap();
        // An export, and one from a newer app.
        for (name, json) in [("Pilot 2026-12-17", r#"{"version":1,"project":"Pilot"}"#), (&id("4").to_string(), r#"{"version":99}"#)] {
            std::fs::create_dir_all(root.join(name)).unwrap();
            std::fs::write(root.join(name).join(FILE), json).unwrap();
        }
        let mut found = store.damaged().unwrap();
        found.sort_by(|a, b| a.id.cmp(&b.id));
        let at = |p: &Project| found.iter().find(|f| f.id == p.id).unwrap().edited_ms;
        assert_eq!(found, [
            Project { length_ms: None, edited_ms: at(&cut), muted: vec![], find: None, ..cut.clone() },
            Project { name: String::new(), source: PathBuf::new(), length_ms: None, edited_ms: at(&empty), clip: None, muted: vec![], find: None, ..empty.clone() },
        ]);
        assert_eq!(store.list().unwrap(), [fine]);
        for p in &found {
            store.save(p).unwrap();
        }
        assert_eq!((store.list().unwrap().len(), store.damaged().unwrap().len()), (3, 0));
        let _ = std::fs::remove_dir_all(root);
    }

    /// DUB-160 (finding 146): its length is read from its videos again, as with other damage.
    #[test]
    fn a_project_with_a_length_that_cant_be_true_is_damaged() {
        let root = scratch("long");
        let store = ProjectFolder::new(&root);
        let p = Project { id: id("1").to_string(), name: "Zoë".into(), source: "a.mkv".into(), video: PathBuf::new(), length_ms: Some(1_000 * 3_600_000), edited_ms: 9, state: ProjectState::Ready, link: None, clip: None, origin: None, muted: vec![], find: None };
        store.save(&p).unwrap();
        assert!(store.list().unwrap().is_empty());
        let found = store.damaged().unwrap();
        assert_eq!((found.len(), found[0].name.as_str(), found[0].length_ms), (1, "Zoë", None));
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

    /// Jakub, 24 Dec: "the project grows up in size a lot. Are you sure [...] the old ones are deleted?" Every
    /// character opened in Record left a sound as long as the video in the project, for good.
    #[test]
    fn sounds_without_a_character_are_deleted_from_projects_and_nothing_else() {
        let root = scratch("old-sounds");
        let store = ProjectFolder::new(&root);
        let used = ["letsdubit.json", "script.json", "original.mp4", "proxy.mp4", "voices.wav", "background.wav", "voices16.wav", "speech.wav", "original/001.wav"];
        for p in ["p1", "p2"] {
            std::fs::create_dir_all(root.join(p).join("original")).unwrap();
            store.save(&Project { id: p.into(), name: "Saul".into(), source: "a.mp4".into(), video: PathBuf::new(), length_ms: Some(1), edited_ms: 1, state: ProjectState::Ready, link: None, clip: None, origin: None, muted: vec![], find: None }).unwrap();
            for f in used.iter().skip(1).chain(&["without-3f2b8c1e.wav", "without-3f2b8c1e.voices.wav"]) {
                std::fs::write(root.join(p).join(f), b"x").unwrap();
            }
        }
        // Half-made ones the app was closed on (DUB-127); one made since it started is being worked on.
        let half = |name: &str| root.join("p1").join(name);
        let now = SystemTime::now();
        for (name, at) in [("bed.part.wav", now - std::time::Duration::from_secs(60)), ("voices.part.wav", now + std::time::Duration::from_secs(60))] {
            std::fs::write(half(name), b"x").unwrap();
            std::fs::File::options().write(true).open(half(name)).unwrap().set_modified(at).unwrap();
        }
        // Not a project: not the app's to clean.
        std::fs::create_dir_all(root.join("mine")).unwrap();
        std::fs::write(root.join("mine").join("without-drums.wav"), b"x").unwrap();
        store.drop_old_sounds();
        assert!(!half("bed.part.wav").exists() && half("voices.part.wav").exists());
        std::fs::remove_file(half("voices.part.wav")).unwrap();
        for p in ["p1", "p2"] {
            assert!(used.iter().all(|f| root.join(p).join(f).exists()), "{p}");
            assert_eq!(std::fs::read_dir(root.join(p)).unwrap().count(), used.len(), "{p}");
        }
        assert!(root.join("mine").join("without-drums.wav").exists());
        let _ = std::fs::remove_dir_all(root);
    }
}
