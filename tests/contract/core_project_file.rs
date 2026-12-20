//! DUB-52: projects exported as `.dubit` project files and imported back, with a fake disk.

use letsdubit_core::ports::{Clock, ProjectFiles, ProjectStore, Random};
use letsdubit_core::project::{Project, ProjectState};
use letsdubit_core::project_file::{export_project, file_name, import_project, packed, ProjectFileError};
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
    fn copy_in(&self, _: &str, _: &Path) -> io::Result<PathBuf> {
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
        // The unpacked folder is a project already, under the id it had.
        self.projects.borrow_mut().insert(id.into(), p.clone());
        Ok(Project { video: Path::new(id).join("original.mkv"), ..p })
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
    Project { id: id.into(), name: "Space Pirates".into(), source: "C:/videos/pirates.mkv".into(), video: Path::new(id).join("original.mkv"), length_ms: Some(60_000), edited_ms: 5, state, link: None, clip: None }
}

#[test]
fn a_project_file_holds_the_folder_without_what_is_made_again_or_half_written() {
    let disk = Disk::default();
    disk.save(&project("p1", ProjectState::Ready)).unwrap();
    export_project(&disk, &disk, "p1", Path::new("out/Space Pirates.dubit")).unwrap();
    assert_eq!(*disk.kept.borrow(), ["letsdubit.json", "original.mkv", "proxy.mp4", "script.json", "takes.json", "takes/l1.wav"]);
    assert!(!packed("download.mp4"));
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
    let first = import_project(&disk, &disk, &At(99), &mut Same(1), file).unwrap();
    let second = import_project(&disk, &disk, &At(100), &mut Same(2), file).unwrap();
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
    assert!(matches!(import_project(&disk, &disk, &At(1), &mut Same(1), Path::new("holiday.zip")), Err(ProjectFileError::NotAProjectFile)));
    assert!(disk.list().unwrap().is_empty());
}

#[test]
fn a_file_holding_a_project_that_isnt_ready_is_refused_and_removed() {
    let disk = Disk::default();
    disk.files.borrow_mut().insert("half.dubit".into(), project("p1", ProjectState::Copying));
    assert!(matches!(import_project(&disk, &disk, &At(1), &mut Same(1), Path::new("half.dubit")), Err(ProjectFileError::NotAProjectFile)));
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
