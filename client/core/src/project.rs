//! Projects: a video the host imported, with its playback copy (the proxy).

use crate::ports::{Clock, Media, ProjectStore, Random};
use crate::profile::new_install_id;
use std::io;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ProjectState {
    /// Copying the video in and making the playback copy.
    Copying,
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
}

#[derive(Debug)]
pub enum ImportError {
    MediaMissing,
    Io(io::Error),
}

/// "C:/videos/space-pirates-ep4.mkv" gives "space-pirates-ep4".
pub fn name_from_file(path: &Path) -> String {
    path.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default()
}

/// Saves a new project that is still copying, so it can be listed at once.
pub fn start_import(
    store: &impl ProjectStore,
    media: &impl Media,
    clock: &impl Clock,
    random: &mut impl Random,
    source: &Path,
) -> Result<Project, ImportError> {
    if !media.available() {
        return Err(ImportError::MediaMissing);
    }
    let p = Project {
        id: new_install_id(random),
        name: name_from_file(source),
        source: source.into(),
        video: PathBuf::new(),
        length_ms: None,
        edited_ms: clock.now_ms(),
        state: ProjectState::Copying,
    };
    store.save(&p).map_err(ImportError::Io)?;
    Ok(p)
}

/// Copies the video in and makes the playback copy (slow: run it off the UI).
pub fn finish_import(
    store: &impl ProjectStore,
    media: &impl Media,
    clock: &impl Clock,
    mut p: Project,
    progress: &mut dyn FnMut(u8),
) -> io::Result<Project> {
    p.state = ProjectState::Copying;
    store.save(&p)?;
    let done = match store.copy_in(&p.id, &p.source) {
        Err(_) => None,
        Ok(video) => {
            p.video = video;
            match media.length_ms(&p.video) {
                None => None,
                Some(len) => {
                    p.length_ms = Some(len);
                    media.make_proxy(&p.video, &store.proxy_path(&p.id), len, progress).ok()
                }
            }
        }
    };
    p.state = if done.is_some() { ProjectState::Ready } else { ProjectState::Unreadable };
    p.edited_ms = clock.now_ms();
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
    let p = store.list().map_err(RetryError::Io)?.into_iter().find(|p| p.id == id).ok_or(RetryError::Gone)?;
    Ok(Project { state: ProjectState::Copying, ..p })
}

/// Every project, newest edit first. A copy no one is running was cut off.
pub fn list_projects(store: &impl ProjectStore, running: &[String]) -> io::Result<Vec<Project>> {
    let mut list = store.list()?;
    for p in &mut list {
        if p.state == ProjectState::Copying && !running.contains(&p.id) {
            p.state = ProjectState::Unfinished;
        }
    }
    list.sort_by(|a, b| b.edited_ms.cmp(&a.edited_ms));
    Ok(list)
}

pub fn remove_project(store: &impl ProjectStore, id: &str) -> io::Result<()> {
    store.remove(id)
}
