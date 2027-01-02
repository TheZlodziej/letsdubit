//! Projects: a video the host imported, with its playback copy (the proxy).

use crate::id::Id;
use crate::clip::{check_parts, move_lines, playback_ms, Clip, ClipError, Span};
use crate::ports::{Clock, Media, ProjectStore, Random, VideoSource};
use crate::profile::new_install_id;
use crate::speech::Hints;
use letsdubit_protocol::{clean_name, name_char};
use std::io;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ProjectState {
    /// Downloading the part of a linked video (DUB-16).
    Downloading,
    /// Copying the video in and making the playback copy.
    Copying,
    /// Finding characters and lines in the video (DUB-7); the editor waits for it.
    Finding,
    Ready,
    /// The file is not a video FFmpeg can read.
    Unreadable,
    /// The app closed while copying.
    Unfinished,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Project {
    pub id: String,
    pub name: String,
    /// The file the host picked.
    pub source: PathBuf,
    /// The copy in the project's folder (empty until copied).
    pub video: PathBuf,
    pub length_ms: Option<u64>,
    pub edited_ms: u64,
    pub state: ProjectState,
    /// Where it was downloaded from, for a project made from a link.
    pub link: Option<Link>,
    /// The parts of the video kept (DUB-17); `None` keeps all of it.
    pub clip: Option<Clip>,
    /// For a project imported from a project file (DUB-52): the id of the project it was
    /// first exported from, so importing it again can ask first.
    pub origin: Option<String>,
    /// The characters left out of the dubbed video, by id (DUB-56).
    pub muted: Vec<Id>,
    /// How to find its lines, as picked in New project or Regenerate: Try again does the same (DUB-124), Regenerate starts with it.
    pub find: Option<Hints>,
}

/// A video link (as `youtube::parse_link` gives it) and the part kept.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Link {
    pub url: String,
    pub from_ms: Option<u64>,
    pub to_ms: Option<u64>,
    /// The quality picked: at most this many pixels high (`None`: the best it has).
    pub max_height: Option<u32>,
}

#[derive(Debug)]
pub enum ImportError {
    MediaMissing,
    Name(ProjectNameError),
    Io(io::Error),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ProjectNameError {
    Empty,
    TooLong,
    /// Something that isn't allowed in a name (DUB-196): see `name_char`.
    Character,
}

pub const PROJECT_NAME_MAX: usize = 80;

/// A project name as typed: trimmed, 1 to 80 characters, of letters, numbers and simple marks (DUB-196).
pub fn check_project_name(raw: &str) -> Result<String, ProjectNameError> {
    let name = raw.trim();
    if name.is_empty() {
        Err(ProjectNameError::Empty)
    } else if name.chars().count() > PROJECT_NAME_MAX {
        Err(ProjectNameError::TooLong)
    } else if !name.chars().all(name_char) {
        Err(ProjectNameError::Character)
    } else {
        Ok(name.to_string())
    }
}

#[derive(Debug)]
pub enum RenameError {
    Name(ProjectNameError),
    Gone,
    Io(io::Error),
}

/// Renames a project (any state; a copy in progress keeps the new name).
pub fn rename_project(store: &impl ProjectStore, clock: &impl Clock, id: &str, raw: &str) -> Result<Project, RenameError> {
    let name = check_project_name(raw).map_err(RenameError::Name)?;
    let mut p = store.get(id).map_err(RenameError::Io)?.ok_or(RenameError::Gone)?;
    p.name = name;
    p.edited_ms = clock.now_ms();
    store.save(&p).map_err(RenameError::Io)?;
    Ok(p)
}

/// "C:/videos/space-pirates-ep4.mkv" gives "space-pirates-ep4". It passes `check_project_name`.
pub fn name_from_file(path: &Path) -> String {
    let name = fit_name(&path.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default());
    if name.is_empty() { "Project".into() } else { name }
}

/// Any text made into a project name: what isn't allowed left out, and a long one cut to 80 characters, ending with "…".
/// It may be empty.
fn fit_name(raw: &str) -> String {
    let one = clean_name(raw, usize::MAX);
    if one.chars().count() <= PROJECT_NAME_MAX {
        one
    } else {
        let cut: String = one.chars().take(PROJECT_NAME_MAX - 1).collect();
        format!("{}…", cut.trim_end())
    }
}

/// `start_import` keeping only `part` (From, To) of the video; the rest is cut when it's copied.
pub fn start_import_part(
    store: &impl ProjectStore,
    media: &impl Media,
    clock: &impl Clock,
    random: &mut impl Random,
    source: &Path,
    name: Option<&str>,
    part: Option<Span>,
) -> Result<Project, ImportError> {
    let mut p = start_import(store, media, clock, random, source, name)?;
    if let Some(part) = part {
        p.clip = Some(Clip { source_ms: 0, parts: vec![part] });
        store.save(&p).map_err(ImportError::Io)?;
    }
    Ok(p)
}

/// Saves a new project that is still copying, so it can be listed at once.
pub fn start_import(
    store: &impl ProjectStore,
    media: &impl Media,
    clock: &impl Clock,
    random: &mut impl Random,
    source: &Path,
    name: Option<&str>,
) -> Result<Project, ImportError> {
    let name = match name {
        Some(raw) => check_project_name(raw).map_err(ImportError::Name)?,
        None => name_from_file(source),
    };
    if !media.available() {
        return Err(ImportError::MediaMissing);
    }
    let p = Project {
        id: new_install_id(random),
        name,
        source: source.into(),
        video: PathBuf::new(),
        length_ms: None,
        edited_ms: clock.now_ms(),
        state: ProjectState::Copying,
        link: None,
        clip: None, origin: None, muted: vec![], find: None,
    };
    store.save(&p).map_err(ImportError::Io)?;
    Ok(p)
}

/// The file a linked video is downloaded to, before it's copied in like a picked file.
pub const DOWNLOAD_FILE: &str = "download.mp4";

/// Saves a new project from a link that is still downloading, so it can be listed at once.
/// `name` is the one typed, or the video's title.
pub fn start_link_import(
    store: &impl ProjectStore,
    media: &impl Media,
    clock: &impl Clock,
    random: &mut impl Random,
    link: Link,
    name: &str,
) -> Result<Project, ImportError> {
    let name = check_project_name(name).map_err(ImportError::Name)?;
    if !media.available() {
        return Err(ImportError::MediaMissing);
    }
    let id = new_install_id(random);
    let p = Project {
        source: store.cache_path(&id, DOWNLOAD_FILE),
        id,
        name,
        video: PathBuf::new(),
        length_ms: None,
        edited_ms: clock.now_ms(),
        state: ProjectState::Downloading,
        link: Some(link),
        clip: None, origin: None, muted: vec![], find: None,
    };
    store.save(&p).map_err(ImportError::Io)?;
    Ok(p)
}

/// Whether the project's video must be downloaded (again) before it can be copied in.
pub fn needs_download(p: &Project) -> bool {
    p.link.is_some() && !p.video.exists() && !p.source.exists()
}

/// Downloads a linked project's part (slow: run it off the UI). Gives the project ready for
/// `finish_import`, or saves it as Unfinished when the download fails or is stopped.
pub fn download_link(store: &impl ProjectStore, source: &impl VideoSource, clock: &impl Clock, mut p: Project, progress: crate::ports::Progress) -> io::Result<Project> {
    let link = p.link.clone().ok_or_else(|| io::Error::new(io::ErrorKind::InvalidInput, "not a linked project"))?;
    p.state = ProjectState::Downloading;
    keep_saved_name(store, &mut p)?;
    store.save(&p)?;
    let got = source.fetch(&link.url, link.from_ms, link.to_ms, link.max_height, &p.source, progress);
    keep_saved_name(store, &mut p)?;
    match got {
        Ok(()) => Ok(Project { state: ProjectState::Copying, ..p }),
        Err(e) => {
            let _ = std::fs::remove_file(&p.source);
            p.state = ProjectState::Unfinished;
            p.edited_ms = clock.now_ms();
            store.save(&p)?;
            Err(e)
        }
    }
}

/// Copies the video in and makes the playback copy (slow: run it off the UI). Stopped by `progress`, the project is
/// Unfinished, to try again or delete (DUB-68). With `then` more follows (its lines, its voices): on the disk it's still
/// Finding, until `import_done`.
pub fn finish_import(
    store: &impl ProjectStore,
    media: &impl Media,
    clock: &impl Clock,
    mut p: Project,
    then: Then,
    progress: crate::ports::Progress,
) -> io::Result<Project> {
    p.state = ProjectState::Copying;
    keep_saved_name(store, &mut p)?;
    store.save(&p)?;
    // Try again after the copy was made (cut off while finding lines): the picked file may be
    // gone, and a download is deleted once copied in, so keep the copy the project has.
    let copied = !p.video.as_os_str().is_empty() && media.length_ms(&p.video).is_some();
    let video = if copied { Ok(p.video.clone()) } else { store.copy_in(&p.id, &p.source, &mut || progress(0)) };
    let made = match video {
        Err(e) => Err(e.kind()),
        Ok(video) => {
            p.video = video;
            match media.length_ms(&p.video).filter(|ms| *ms <= LONGEST_MS) {
                None => Err(io::ErrorKind::InvalidData),
                Some(len) => {
                    // The part picked at import, when it fits the video; else all of it.
                    let whole = vec![(0, len)];
                    let parts = p.clip.as_ref().and_then(|c| check_parts(&c.parts, len).ok()).unwrap_or_else(|| whole.clone());
                    p.clip = (parts != whole).then(|| Clip { source_ms: len, parts: parts.clone() });
                    p.length_ms = Some(playback_ms(&parts));
                    media.make_proxy(&p.video, &store.proxy_path(&p.id), &parts, progress).map_err(|e| e.kind())
                }
            }
        }
    };
    p.state = match made {
        Ok(()) => ProjectState::Ready,
        // A full disk says nothing of the video: it goes on once there's room (DUB-222).
        Err(io::ErrorKind::Interrupted | io::ErrorKind::StorageFull | io::ErrorKind::QuotaExceeded) => ProjectState::Unfinished,
        Err(_) => ProjectState::Unreadable,
    };
    // A download is only needed until it's copied in.
    if made.is_ok() && p.link.is_some() {
        let _ = std::fs::remove_file(&p.source);
    }
    p.edited_ms = clock.now_ms();
    keep_saved_name(store, &mut p)?;
    then.save(store, &p)?;
    match made {
        Err(full @ (io::ErrorKind::StorageFull | io::ErrorKind::QuotaExceeded)) => Err(full.into()),
        _ => Ok(p),
    }
}

/// What follows a step of making a project.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Then {
    /// Nothing: it's ready.
    Done,
    /// Another step. If the app closes before `import_done`, the project is Unfinished the next time, not a Ready one
    /// without its lines or voices (finding 85).
    More,
}

impl Then {
    pub(crate) fn save(self, store: &impl ProjectStore, p: &Project) -> io::Result<()> {
        match (self, p.state) {
            (Then::More, ProjectState::Ready) => store.save(&Project { state: ProjectState::Finding, ..p.clone() }),
            _ => store.save(p),
        }
    }
}

/// Every step of making the project is over, or was stopped after its lines were found.
pub fn import_done(store: &impl ProjectStore, mut p: Project) -> io::Result<Project> {
    keep_saved_name(store, &mut p)?;
    store.save(&p)?;
    Ok(p)
}

#[derive(Debug)]
pub enum RetryError {
    MediaMissing,
    /// Its copy is already being made.
    Running,
    Gone,
    Io(io::Error),
}

/// The project to copy again, marked as copying (hand it to `finish_import`).
pub fn retry_import(store: &impl ProjectStore, media: &impl Media, running: &[String], id: &str) -> Result<Project, RetryError> {
    if !media.available() {
        return Err(RetryError::MediaMissing);
    }
    if running.iter().any(|r| r == id) {
        return Err(RetryError::Running);
    }
    let p = store.get(id).map_err(RetryError::Io)?.ok_or(RetryError::Gone)?;
    Ok(Project { state: ProjectState::Copying, ..p })
}

/// The name may have been changed (Rename) since `p` was read.
fn keep_saved_name(store: &impl ProjectStore, p: &mut Project) -> io::Result<()> {
    if let Some(saved) = store.get(&p.id)? {
        p.name = saved.name;
    }
    Ok(())
}

/// Writes the damaged file of a project again (DUB-145), from what is left of it and from its videos: the project was
/// hidden, with everything in it still on the disk.
pub fn mend_projects(store: &impl ProjectStore, media: &impl Media) -> io::Result<()> {
    if !media.available() {
        return Ok(());
    }
    for mut p in store.damaged()? {
        p.name = check_project_name(&p.name).or_else(|_| check_project_name(&fit_name(&p.name))).unwrap_or_else(|_| "Recovered project".into());
        p.length_ms = media.length_ms(&store.proxy_path(&p.id)).filter(|ms| *ms <= LONGEST_MS);
        if p.length_ms.is_none() {
            p.state = ProjectState::Unfinished;
        }
        // Cut, but which parts were kept is lost.
        if let (None, Some(played), Some(source_ms)) = (&p.clip, p.length_ms, media.length_ms(&p.video)) {
            p.clip = (played + 1000 < source_ms).then(|| Clip { source_ms, parts: vec![(0, played)] });
        }
        store.save(&p)?;
    }
    Ok(())
}

/// Every project, newest edit first. A copy no one is running was cut off.
pub fn list_projects(store: &impl ProjectStore, running: &[String]) -> io::Result<Vec<Project>> {
    let mut list = store.list()?;
    for p in &mut list {
        if matches!(p.state, ProjectState::Downloading | ProjectState::Copying | ProjectState::Finding) && !running.contains(&p.id) {
            p.state = ProjectState::Unfinished;
        }
    }
    list.sort_by(|a, b| b.edited_ms.cmp(&a.edited_ms));
    Ok(list)
}

pub fn remove_project(store: &impl ProjectStore, id: &str) -> io::Result<()> {
    store.remove(id)
}

/// The sound's loudness, kept in the project.
pub const WAVEFORM_FILE: &str = "waveform.bin";
/// Loudness bytes per second of video in `waveform.bin`.
pub const WAVEFORM_PER_SECOND: u32 = 50;

fn cached(store: &impl ProjectStore, id: &str, name: &str, make: impl FnOnce(&Path, &Path) -> io::Result<()>) -> io::Result<PathBuf> {
    let out = store.cache_path(id, name);
    if !out.exists() {
        let proxy = store.proxy_path(id);
        if !proxy.exists() {
            return Err(io::Error::new(io::ErrorKind::NotFound, "@copy_missing"));
        }
        make(&proxy, &out)?;
    }
    Ok(out)
}

/// A frame from the start of the video, made once (1 s in, past fade-ins, unless the video is shorter).
pub fn project_picture(store: &impl ProjectStore, media: &impl Media, p: &Project) -> io::Result<PathBuf> {
    let at = if p.length_ms.unwrap_or(0) > 2000 { 1000 } else { 0 };
    cached(store, &p.id, "picture.jpg", |v, out| media.picture(v, at, out))
}

/// The longest a project's video can be. A damaged file can say it lasts months, and a timeline that long closed the
/// window (DUB-160).
pub const LONGEST_MS: u64 = 24 * 3_600_000;

/// Why a file can't become a project.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum NotAVideo {
    /// Nothing can be read: FFmpeg isn't there.
    MediaMissing,
    Unreadable,
    OnlySound,
    TooLong,
}

/// A look at a video before it becomes a project: its length and a picture
/// written to `out`.
pub fn preview_video(media: &impl Media, video: &Path, out: &Path) -> Result<(u64, bool), NotAVideo> {
    let length = media.length_ms(video).ok_or_else(|| if !media.available() { NotAVideo::MediaMissing } else if media.only_sound(video) { NotAVideo::OnlySound } else { NotAVideo::Unreadable })?;
    if length > LONGEST_MS {
        return Err(NotAVideo::TooLong);
    }
    let at = if length > 2000 { 1000 } else { 0 };
    Ok((length, media.picture(video, at, out).is_ok()))
}

/// The sound's loudness, made once: `WAVEFORM_PER_SECOND` bytes per second.
pub fn project_waveform(store: &impl ProjectStore, media: &impl Media, id: &str) -> io::Result<PathBuf> {
    cached(store, id, WAVEFORM_FILE, |v, out| media.waveform(v, WAVEFORM_PER_SECOND, out))
}

#[derive(Debug)]
pub enum RecutError {
    Parts(ClipError),
    /// The copy of the whole video isn't in the project's folder.
    VideoMissing,
    Gone,
    Io(io::Error),
}

/// Makes the playback copy again from `parts` of the whole video (slow: run it off the UI),
/// moves the lines with the video and saves both. A failure or a stop keeps the old copy and lines.
pub fn recut(
    store: &impl ProjectStore,
    media: &impl Media,
    clock: &impl Clock,
    id: &str,
    parts: &[Span],
    progress: crate::ports::Progress,
) -> Result<Project, RecutError> {
    let mut p = store.get(id).map_err(RecutError::Io)?.ok_or(RecutError::Gone)?;
    let source_ms = media.length_ms(&p.video).ok_or(RecutError::VideoMissing)?;
    let whole = vec![(0, source_ms)];
    let old = p.clip.as_ref().map_or_else(|| whole.clone(), |c| c.parts.clone());
    let new = check_parts(parts, source_ms).map_err(RecutError::Parts)?;
    let proxy = store.proxy_path(id);
    let tmp = proxy.with_extension("new.mp4");
    media.make_proxy(&p.video, &tmp, &new, progress).map_err(RecutError::Io)?;
    let script = store.load_script(id).map_err(RecutError::Io)?;
    // Voices that can't be kept are made again from the video: no reason to fail the cut.
    let kept = crate::kept::keep(store, media, id, &tmp, &old, &new);
    let before = p.clone();
    p.clip = (new != whole).then(|| Clip { source_ms, parts: new.clone() });
    p.length_ms = Some(playback_ms(&new));
    p.edited_ms = clock.now_ms();
    // The video is swapped last, as the old one can't be put back: whatever fails, it and its lines still fit (DUB-214).
    let saved = store.save_script(id, &move_lines(&script, &old, &new)).and_then(|()| store.save(&p)).and_then(|()| store.swap_proxy(id, &tmp));
    if let Err(e) = saved {
        let _ = store.save_script(id, &script);
        let _ = store.save(&before);
        let _ = std::fs::remove_file(&tmp);
        return Err(RecutError::Io(e));
    }
    if let Ok(kept) = kept {
        let _ = kept.put_back(store, id);
    }
    Ok(p)
}
