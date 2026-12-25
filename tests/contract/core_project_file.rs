//! DUB-52: projects exported as `.dubit` project files and imported back, with a fake disk.

use letsdubit_core::ports::{Clock, ProjectFiles, ProjectStore, Random};
use letsdubit_core::project::{Project, ProjectState};
use letsdubit_core::project_file::{export_project, file_name, import_project, origin_of, packed, ProjectFileError};
use letsdubit_core::script::Script;
use std::cell::RefCell;
use std::collections::BTreeMap;
use std::io;
use std::path::{Path, PathBuf};

#[derive(Default)]
struct Disk {
    projects: RefCell<BTreeMap<String, Project>>,
    /// What each project file holds: the project in it.
    files: RefCell<BTreeMap<PathBuf, Project>>,
    /// The names `pack` was asked to keep, from a folder with these files.
    kept: RefCell<Vec<String>>,
}

impl ProjectStore for Disk {
    fn list(&self) -> io::Result<Vec<Project>> {
        Ok(self.projects.borrow().values().cloned().collect())
    }
    fn save(&self, p: &Project) -> io::Result<()> {
        self.projects.borrow_mut().insert(p.id.clone(), p.clone());
        Ok(())
    }
    fn remove(&self, id: &str) -> io::Result<()> {
        self.projects.borrow_mut().remove(id);
        Ok(())
    }
    fn copy_in(&self, _: &str, _: &Path, _: &mut dyn FnMut() -> bool) -> io::Result<PathBuf> {
        unreachable!()
    }
    fn proxy_path(&self, id: &str) -> PathBuf {
        Path::new(id).join("proxy.mp4")
    }
    fn swap_proxy(&self, _: &str, _: &Path) -> io::Result<()> {
        unreachable!()
    }
    fn cache_path(&self, id: &str, name: &str) -> PathBuf {
        Path::new(id).join(name)
    }
    fn load_script(&self, _: &str) -> io::Result<Script> {
        Ok(Script::default())
    }
    fn save_script(&self, _: &str, _: &Script) -> io::Result<()> {
        Ok(())
    }
}

const FOLDER: [&str; 9] = ["letsdubit.json", "original.mkv", "proxy.mp4", "script.json", "takes.json", "takes/l1.wav", "picture.jpg", "waveform.bin", "script.json.tmp"];

impl ProjectFiles for Disk {
    fn pack(&self, id: &str, to: &Path, keep: &dyn Fn(&str) -> bool) -> io::Result<()> {
        *self.kept.borrow_mut() = FOLDER.iter().filter(|n| keep(n)).map(|n| n.to_string()).collect();
        let p = self.projects.borrow()[id].clone();
        self.files.borrow_mut().insert(to.into(), p);
        Ok(())
    }
    fn unpack(&self, from: &Path, id: &str) -> io::Result<Project> {
        let p = self.files.borrow().get(from).cloned().ok_or_else(|| io::Error::new(io::ErrorKind::InvalidData, "not a zip"))?;
        let p = Project { video: Path::new(id).join("original.mkv"), origin: Some(p.origin.clone().unwrap_or(p.id.clone())), ..p };
        // The unpacked folder is a project already.
        self.projects.borrow_mut().insert(id.into(), p.clone());
        Ok(p)
    }
    fn peek(&self, from: &Path) -> io::Result<Project> {
        self.files.borrow().get(from).cloned().ok_or_else(|| io::Error::new(io::ErrorKind::InvalidData, "not a zip"))
    }
}

struct At(u64);
impl Clock for At {
    fn now_ms(&self) -> u64 {
        self.0
    }
}

struct Same(u8);
impl Random for Same {
    fn fill(&mut self, buf: &mut [u8]) {
        buf.fill(self.0);
    }
}

fn project(id: &str, state: ProjectState) -> Project {
    Project { id: id.into(), name: "Space Pirates".into(), source: "C:/videos/pirates.mkv".into(), video: Path::new(id).join("original.mkv"), length_ms: Some(60_000), edited_ms: 5, state, link: None, clip: None, origin: None, muted: vec![], find: None }
}

#[test]
fn a_project_file_holds_the_folder_without_what_is_made_again_or_half_written() {
    let disk = Disk::default();
    disk.save(&project("p1", ProjectState::Ready)).unwrap();
    export_project(&disk, &disk, "p1", Path::new("out/Space Pirates.dubit")).unwrap();
    assert_eq!(*disk.kept.borrow(), ["letsdubit.json", "original.mkv", "proxy.mp4", "script.json"], "takes from before DUB-79 stay out");
    assert!(!packed("download.mp4"));
    // DUB-56: the split sound and each line's original voice are the project's; a half-made split isn't.
    for name in ["voices.wav", "background.wav", "voices16.wav", "speech.txt", "original/001.wav", "original/index.txt"] {
        assert!(packed(name), "{name}");
    }
    assert!(!packed("voices.part.wav"));
    // DUB-110: older versions left these in projects; nothing uses them.
    assert!(!packed("without-3f2b8c1e-9a4d-4e7f-b2c6-1d0e5a9f8b7c.wav"));
}

#[test]
fn only_a_ready_project_is_exported() {
    let disk = Disk::default();
    for (id, state) in [("a", ProjectState::Copying), ("b", ProjectState::Finding), ("c", ProjectState::Downloading), ("d", ProjectState::Unfinished), ("e", ProjectState::Unreadable)] {
        disk.save(&project(id, state)).unwrap();
        assert!(matches!(export_project(&disk, &disk, id, Path::new("x.dubit")), Err(ProjectFileError::NotReady)), "{id}");
    }
    assert!(matches!(export_project(&disk, &disk, "gone", Path::new("x.dubit")), Err(ProjectFileError::Gone)));
    assert!(disk.files.borrow().is_empty());
}

#[test]
fn an_import_is_a_new_project_and_never_overwrites_the_one_it_came_from() {
    let disk = Disk::default();
    disk.save(&project("p1", ProjectState::Ready)).unwrap();
    let file = Path::new("Space Pirates.dubit");
    export_project(&disk, &disk, "p1", file).unwrap();
    let first = import_project(&disk, &disk, &At(99), &mut Same(1), file, true).unwrap();
    let second = import_project(&disk, &disk, &At(100), &mut Same(2), file, true).unwrap();
    assert_ne!(first.id, "p1");
    assert_ne!(first.id, second.id, "the same file twice is two projects");
    assert_eq!(first.name, "Space Pirates");
    assert_eq!(first.edited_ms, 99, "edited when imported");
    assert_eq!(first.video, Path::new(&first.id).join("original.mkv"), "its video is in its own folder");
    assert_eq!(first.state, ProjectState::Ready);
    let list = disk.list().unwrap();
    assert_eq!(list.len(), 3);
    assert_eq!(list.iter().find(|p| p.id == "p1").unwrap(), &project("p1", ProjectState::Ready));
    assert_eq!(list.iter().find(|p| p.id == first.id).unwrap(), &first, "saved under its new id");
}

#[test]
fn a_file_that_isnt_a_project_file_is_refused() {
    let disk = Disk::default();
    assert!(matches!(import_project(&disk, &disk, &At(1), &mut Same(1), Path::new("holiday.zip"), false), Err(ProjectFileError::NotAProjectFile)));
    assert!(disk.list().unwrap().is_empty());
}

#[test]
fn a_file_holding_a_project_that_isnt_ready_is_refused_and_removed() {
    let disk = Disk::default();
    disk.files.borrow_mut().insert("half.dubit".into(), project("p1", ProjectState::Copying));
    assert!(matches!(import_project(&disk, &disk, &At(1), &mut Same(1), Path::new("half.dubit"), false), Err(ProjectFileError::NotAProjectFile)));
    assert!(disk.list().unwrap().is_empty(), "nothing is left behind");
}

#[test]
fn the_file_is_named_after_the_project() {
    assert_eq!(file_name("Space Pirates"), "Space Pirates.dubit");
    assert_eq!(file_name("Who? What: <this>/that\\|*\"x\""), "Who What this that x.dubit");
    assert_eq!(file_name("Ends with dots..."), "Ends with dots.dubit");
    assert_eq!(file_name("Zoë's  tab\there"), "Zoë's tab here.dubit");
    assert_eq!(file_name("???"), "Project.dubit");
}

/// Jakub, 20 Dec 13:51: "prompt user that the project is already there. Ask him if he wants to import it again".
#[test]
fn importing_a_project_that_is_already_there_asks_first() {
    let disk = Disk::default();
    disk.save(&project("p1", ProjectState::Ready)).unwrap();
    let file = Path::new("Space Pirates.dubit");
    export_project(&disk, &disk, "p1", file).unwrap();
    // On the computer it came from: the project itself is there.
    assert!(matches!(import_project(&disk, &disk, &At(1), &mut Same(1), file, false), Err(ProjectFileError::AlreadyThere(n)) if n == "Space Pirates"));
    assert_eq!(disk.list().unwrap().len(), 1, "nothing imported until asked again");
    let copy = import_project(&disk, &disk, &At(2), &mut Same(1), file, true).unwrap();
    assert_eq!(origin_of(&copy), "p1");

    // On another computer: the first import goes ahead, the next one asks.
    let other = Disk::default();
    other.files.borrow_mut().insert(file.into(), project("p1", ProjectState::Ready));
    let first = import_project(&other, &other, &At(3), &mut Same(2), file, false).unwrap();
    other.save(&Project { name: "Renamed".into(), ..first }).unwrap();
    assert!(matches!(import_project(&other, &other, &At(4), &mut Same(3), file, false), Err(ProjectFileError::AlreadyThere(n)) if n == "Renamed"));

    // A copy exported again still names the first project.
    export_project(&disk, &disk, &copy.id, Path::new("copy.dubit")).unwrap();
    let moved = disk.files.borrow()[Path::new("copy.dubit")].clone();
    other.files.borrow_mut().insert("copy.dubit".into(), moved);
    assert!(matches!(import_project(&other, &other, &At(5), &mut Same(4), Path::new("copy.dubit"), false), Err(ProjectFileError::AlreadyThere(_))));
}

#[test]
fn a_project_removed_since_is_imported_without_asking() {
    let disk = Disk::default();
    disk.save(&project("p1", ProjectState::Ready)).unwrap();
    export_project(&disk, &disk, "p1", Path::new("x.dubit")).unwrap();
    disk.remove("p1").unwrap();
    assert!(import_project(&disk, &disk, &At(1), &mut Same(1), Path::new("x.dubit"), false).is_ok());
}
