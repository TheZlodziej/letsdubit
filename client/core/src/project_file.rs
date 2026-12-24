//! Project files (DUB-52): a project's folder as one zip named `<name>.dubit`, to move a
//! project to another computer or keep a copy.

use crate::ports::{Clock, ProjectFiles, ProjectStore, Random};
use crate::profile::new_install_id;
use crate::project::{Project, ProjectState, DOWNLOAD_FILE};
use std::io;
use std::path::Path;

/// The extension of project files, without the dot.
pub const EXTENSION: &str = "dubit";

/// Whether a file of the project's folder (relative, `/` between folders) goes in its project
/// file. What the app makes again when it's needed (picture, waveform) and what is half
/// written stays out, and so do takes and sounds from before they went with the game (DUB-79, DUB-110). The split sound and the original takes (DUB-56) go in: they take long to make.
pub fn packed(name: &str) -> bool {
    !matches!(name, "picture.jpg" | "waveform.bin" | "takes.json") && !name.starts_with("takes/") && !old_sound(name) && name != DOWNLOAD_FILE && !name.ends_with(".tmp") && !name.ends_with(".part.wav")
}

/// Whether a file of the project's folder is the sound without one character's voice, which older versions kept there
/// for every character recorded (DUB-110). Nothing reads them any more.
pub fn old_sound(name: &str) -> bool {
    name.starts_with("without-") && name.ends_with(".wav")
}

/// The file name a project is exported as: its name with what Windows, macOS or Linux
/// won't take in a file name left out, and `.dubit`.
pub fn file_name(project: &str) -> String {
    format!("{}.{EXTENSION}", crate::export::file_name_or(project, "Project"))
}

#[derive(Debug)]
pub enum ProjectFileError {
    /// There is no such project.
    Gone,
    /// Its video is still copied or its lines still found.
    NotReady,
    /// The file isn't a project file (or is damaged).
    NotAProjectFile,
    /// The project in the file is already in Projects, under this name (imported before, or
    /// the one it was exported from). Importing it `again` makes another copy.
    AlreadyThere(String),
    Io(io::Error),
}

/// Writes project `id` to `to` as a project file. Only a ready project can be exported.
pub fn export_project(store: &impl ProjectStore, files: &impl ProjectFiles, id: &str, to: &Path) -> Result<(), ProjectFileError> {
    let p = store.get(id).map_err(ProjectFileError::Io)?.ok_or(ProjectFileError::Gone)?;
    if p.state != ProjectState::Ready {
        return Err(ProjectFileError::NotReady);
    }
    files.pack(id, to, &packed).map_err(ProjectFileError::Io)
}

/// The id a project file's project goes by everywhere it's imported: the project it was first
/// exported from.
pub fn origin_of(p: &Project) -> &str {
    p.origin.as_deref().unwrap_or(&p.id)
}

/// Makes a new project from the project file at `from`. It always gets a new id, so the
/// project it came from is never overwritten; its Edited time is now. When that project is
/// already in Projects it says so, unless it's asked to import it `again` (Jakub, 20 Dec 13:51).
pub fn import_project(store: &impl ProjectStore, files: &impl ProjectFiles, clock: &impl Clock, random: &mut impl Random, from: &Path, again: bool) -> Result<Project, ProjectFileError> {
    let not_one = |e: io::Error| match e.kind() {
        io::ErrorKind::InvalidData => ProjectFileError::NotAProjectFile,
        _ => ProjectFileError::Io(e),
    };
    if !again {
        let held = files.peek(from).map_err(not_one)?;
        let origin = origin_of(&held);
        if let Some(there) = store.list().map_err(ProjectFileError::Io)?.into_iter().find(|p| p.id == origin || p.origin.as_deref() == Some(origin)) {
            return Err(ProjectFileError::AlreadyThere(there.name));
        }
    }
    let id = new_install_id(random);
    let mut p = files.unpack(from, &id).map_err(not_one)?;
    if p.state != ProjectState::Ready {
        let _ = store.remove(&id);
        return Err(ProjectFileError::NotAProjectFile);
    }
    p.id = id;
    p.edited_ms = clock.now_ms();
    if let Err(e) = store.save(&p) {
        let _ = store.remove(&p.id);
        return Err(ProjectFileError::Io(e));
    }
    Ok(p)
}
