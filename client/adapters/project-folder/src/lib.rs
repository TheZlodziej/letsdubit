//! Projects on disk: `<projects folder>/<id>/` holding `dubparty.json`,
//! `original.<ext>` and `proxy.mp4`.

use dubparty_core::ports::ProjectStore;
use dubparty_core::project::{Project, ProjectState};
use serde::{Deserialize, Serialize};
use std::io;
use std::path::{Path, PathBuf};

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

/// explorer's "/select," argument. It only takes backslashes, and a folder
/// given as "C:/x/projects" (as DUBPARTY_DATA_DIR may be) opened Documents.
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
}

fn state_name(s: ProjectState) -> &'static str {
    match s {
        ProjectState::Copying => "copying",
        ProjectState::Ready => "ready",
        ProjectState::Unreadable => "unreadable",
        ProjectState::Unfinished => "unfinished",
    }
}

fn state_from(s: &str) -> ProjectState {
    match s {
        "ready" => ProjectState::Ready,
        "unreadable" => ProjectState::Unreadable,
        "copying" => ProjectState::Copying,
        _ => ProjectState::Unfinished,
    }
}

impl ProjectStore for ProjectFolder {
    fn list(&self) -> io::Result<Vec<Project>> {
        let entries = match std::fs::read_dir(&self.root) {
            Ok(e) => e,
            Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(vec![]),
            Err(e) => return Err(e),
        };
        let mut out = vec![];
        for entry in entries.flatten() {
            let dir = entry.path();
            // Folders without a readable dubparty.json are not projects.
            let Ok(text) = std::fs::read_to_string(dir.join("dubparty.json")) else { continue };
            let Ok(s) = serde_json::from_str::<Stored>(&text) else { continue };
            let video = if s.video.as_os_str().is_empty() { PathBuf::new() } else { dir.join(&s.video) };
            out.push(Project { id: s.id, name: s.name, source: s.source, video, length_ms: s.length_ms, edited_ms: s.edited_ms, state: state_from(&s.state) });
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
        };
        let text = serde_json::to_string_pretty(&s).map_err(io::Error::other)?;
        // Write then rename, so a crash never leaves half a file.
        let tmp = dir.join("dubparty.json.tmp");
        std::fs::write(&tmp, text)?;
        std::fs::rename(tmp, dir.join("dubparty.json"))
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

    fn copy_in(&self, id: &str, source: &Path) -> io::Result<PathBuf> {
        let ext = source.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_else(|| "video".into());
        let to = self.dir(id).join(format!("original.{ext}"));
        std::fs::create_dir_all(self.dir(id))?;
        std::fs::copy(source, &to)?;
        Ok(to)
    }

    fn proxy_path(&self, id: &str) -> PathBuf {
        self.dir(id).join("proxy.mp4")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scratch(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("dubparty-pf-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        d
    }

    #[cfg(windows)]
    #[test]
    fn reveal_gives_explorer_backslashes() {
        assert_eq!(select_arg(Path::new("C:/data/projects\\abc")), "/select,\"C:\\data\\projects\\abc\"");
    }

    #[test]
    fn saves_lists_copies_and_removes() {
        let root = scratch("round");
        let store = ProjectFolder::new(&root);
        assert!(store.list().unwrap().is_empty());
        let src = root.join("in.MKV");
        std::fs::create_dir_all(&root).unwrap();
        std::fs::write(&src, b"video").unwrap();
        let video = store.copy_in("p1", &src).unwrap();
        assert_eq!(video, root.join("p1").join("original.mkv"));
        let p = Project { id: "p1".into(), name: "Zoë".into(), source: src, video, length_ms: Some(5), edited_ms: 9, state: ProjectState::Ready };
        store.save(&p).unwrap();
        assert_eq!(store.list().unwrap(), vec![p.clone()]);
        let json = std::fs::read_to_string(root.join("p1").join("dubparty.json")).unwrap();
        assert!(json.contains("\"video\": \"original.mkv\""), "{json}");
        assert_eq!(store.proxy_path("p1"), root.join("p1").join("proxy.mp4"));
        store.remove("p1").unwrap();
        assert!(!root.join("p1").exists());
        assert!(store.remove("../x").is_err());
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn skips_folders_that_are_not_projects() {
        let root = scratch("skip");
        std::fs::create_dir_all(root.join("junk")).unwrap();
        std::fs::write(root.join("junk").join("dubparty.json"), "{ nope").unwrap();
        std::fs::create_dir_all(root.join("empty")).unwrap();
        assert!(ProjectFolder::new(&root).list().unwrap().is_empty());
        let _ = std::fs::remove_dir_all(root);
    }
}
