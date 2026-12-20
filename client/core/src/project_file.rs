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
/// written stays out.
pub fn packed(name: &str) -> bool {
    !matches!(name, "picture.jpg" | "waveform.bin") && name != DOWNLOAD_FILE && !name.ends_with(".tmp")
}

/// The file name a project is exported as: its name with what Windows, macOS or Linux
/// won't take in a file name left out, and `.dubit`.
pub fn file_name(project: &str) -> String {
    let clean: String = project.chars().map(|c| if c.is_control() || "<>:\"/\\|?*".contains(c) { ' ' } else { c }).collect();
    let words = clean.split_whitespace().collect::<Vec<_>>().join(" ");
    let stem = words.trim_end_matches(['.', ' ']);
    format!("{}.{EXTENSION}", if stem.is_empty() { "Project" } else { stem })
}

#[derive(Debug)]
pub enum ProjectFileError {
    /// There is no such project.
    Gone,
    /// Its video is still copied or its lines still found.
    NotReady,
    /// The file isn't a project file (or is damaged).
    NotAProjectFile,
    Io(io::Error),
}

/// Writes project `id` to `to` as a project file. Only a ready project can be exported.
pub fn export_project(store: &impl ProjectStore, files: &impl ProjectFiles, id: &str, to: &Path) -> Result<(), ProjectFileError> {
    let p = store.list().map_err(ProjectFileError::Io)?.into_iter().find(|p| p.id == id).ok_or(ProjectFileError::Gone)?;
    if p.state != ProjectState::Ready {
        return Err(ProjectFileError::NotReady);
    }
    files.pack(id, to, &packed).map_err(ProjectFileError::Io)
}

/// Makes a new project from the project file at `from`. It always gets a new id, so the
/// project it came from is never overwritten; its Edited time is now.
pub fn import_project(store: &impl ProjectStore, files: &impl ProjectFiles, clock: &impl Clock, random: &mut impl Random, from: &Path) -> Result<Project, ProjectFileError> {
    let id = new_install_id(random);
    let mut p = files.unpack(from, &id).map_err(|e| match e.kind() {
        io::ErrorKind::InvalidData => ProjectFileError::NotAProjectFile,
        _ => ProjectFileError::Io(e),
    })?;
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
