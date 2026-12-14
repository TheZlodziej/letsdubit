//! DUB-6: importing a video into a project, with fake disk and video tools.

use dubparty_core::ports::{Clock, Media, ProjectStore, Random};
use dubparty_core::project::{check_project_name, finish_import, rename_project, ProjectNameError, RenameError, list_projects, name_from_file, remove_project, retry_import, start_import, ImportError, Project, ProjectState, RetryError};
use std::cell::RefCell;
use std::collections::BTreeMap;
use std::io;
use std::path::{Path, PathBuf};

#[derive(Default)]
struct Disk {
    projects: RefCell<BTreeMap<String, Project>>,
    files: RefCell<Vec<PathBuf>>,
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
        self.files.borrow_mut().retain(|f| !f.starts_with(id));
        Ok(())
    }
    fn copy_in(&self, id: &str, source: &Path) -> io::Result<PathBuf> {
        if source.to_str() == Some("missing.mp4") {
            return Err(io::Error::new(io::ErrorKind::NotFound, "gone"));
        }
        let to = Path::new(id).join(format!("original.{}", source.extension().unwrap().to_str().unwrap()));
        self.files.borrow_mut().push(to.clone());
        Ok(to)
    }
    fn proxy_path(&self, id: &str) -> PathBuf {
        Path::new(id).join("proxy.mp4")
    }
}

struct Ffmpeg {
    here: bool,
    made: RefCell<Vec<(PathBuf, PathBuf)>>,
}

impl Media for Ffmpeg {
    fn available(&self) -> bool {
        self.here
    }
    fn length_ms(&self, video: &Path) -> Option<u64> {
        (video.extension().is_some_and(|e| e != "txt")).then_some(1_300_000)
    }
    fn make_proxy(&self, video: &Path, out: &Path, length_ms: u64, progress: &mut dyn FnMut(u8)) -> io::Result<()> {
        assert_eq!(length_ms, 1_300_000);
        for p in [0, 40, 100] {
            progress(p);
        }
        self.made.borrow_mut().push((video.into(), out.into()));
        Ok(())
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

fn ffmpeg() -> Ffmpeg {
    Ffmpeg { here: true, made: RefCell::default() }
}

#[test]
fn a_project_is_named_after_the_file() {
    assert_eq!(name_from_file(Path::new("C:/videos/space-pirates-ep4.mkv")), "space-pirates-ep4");
    assert_eq!(name_from_file(Path::new("/home/ola/Nature doc.final.mp4")), "Nature doc.final");
}

/// AC1, AC2: the row appears at once, then the copy finishes with a length.
#[test]
fn importing_shows_the_row_at_once_then_finishes_it() {
    let (disk, media) = (Disk::default(), ffmpeg());
    let p = start_import(&disk, &media, &At(1_000), &mut Same(7), Path::new("C:/videos/space-pirates-ep4.mkv"), None).unwrap();
    assert_eq!((p.name.as_str(), p.state, p.length_ms, p.edited_ms), ("space-pirates-ep4", ProjectState::Copying, None, 1_000));
    assert_eq!(disk.list().unwrap(), vec![p.clone()]);

    let mut seen = vec![];
    let done = finish_import(&disk, &media, &At(9_000), p.clone(), &mut |n| seen.push(n)).unwrap();
    assert_eq!(seen, vec![0, 40, 100]);
    assert_eq!((done.state, done.length_ms, done.edited_ms), (ProjectState::Ready, Some(1_300_000), 9_000));
    assert_eq!(done.video, Path::new(&p.id).join("original.mkv"));
    assert_eq!(media.made.borrow()[0], (Path::new(&p.id).join("original.mkv"), Path::new(&p.id).join("proxy.mp4")));
    assert_eq!(disk.list().unwrap(), vec![done]);
}

/// AC4: an unreadable file says so and can be removed without leftovers.
#[test]
fn a_file_that_is_not_a_video_is_marked_unreadable_and_can_be_removed() {
    let (disk, media) = (Disk::default(), ffmpeg());
    let p = start_import(&disk, &media, &At(1), &mut Same(1), Path::new("C:/docs/notes.txt"), None).unwrap();
    let done = finish_import(&disk, &media, &At(2), p, &mut |_| {}).unwrap();
    assert_eq!(done.state, ProjectState::Unreadable);
    assert!(media.made.borrow().is_empty());
    remove_project(&disk, &done.id).unwrap();
    assert!(disk.list().unwrap().is_empty());
    assert!(disk.files.borrow().is_empty());
}

/// AC5: no FFmpeg, no project.
#[test]
fn without_ffmpeg_nothing_is_added() {
    let disk = Disk::default();
    let media = Ffmpeg { here: false, made: RefCell::default() };
    let got = start_import(&disk, &media, &At(1), &mut Same(1), Path::new("a.mp4"), None);
    assert!(matches!(got, Err(ImportError::MediaMissing)));
    assert!(disk.list().unwrap().is_empty());
}

/// AC3, AC6: newest first; a copy that was cut off shows as unfinished, and can be finished.
#[test]
fn listing_puts_the_newest_first_and_marks_cut_off_copies() {
    let (disk, media) = (Disk::default(), ffmpeg());
    let old = start_import(&disk, &media, &At(100), &mut Same(1), Path::new("old.mp4"), None).unwrap();
    let old = finish_import(&disk, &media, &At(200), old, &mut |_| {}).unwrap();
    let cut = start_import(&disk, &media, &At(300), &mut Same(2), Path::new("cut.mp4"), None).unwrap();
    let running = start_import(&disk, &media, &At(400), &mut Same(3), Path::new("running.mp4"), None).unwrap();

    let list = list_projects(&disk, std::slice::from_ref(&running.id)).unwrap();
    let names: Vec<_> = list.iter().map(|p| (p.name.as_str(), p.state)).collect();
    assert_eq!(names, vec![("running", ProjectState::Copying), ("cut", ProjectState::Unfinished), ("old", ProjectState::Ready)]);

    let unfinished = list[1].clone();
    let done = finish_import(&disk, &media, &At(500), unfinished, &mut |_| {}).unwrap();
    assert_eq!((done.id, done.state), (cut.id, ProjectState::Ready));
    assert_eq!(old.state, ProjectState::Ready);
}

/// Regression (Jakub's build): Try again kept showing "Playback copy
/// unfinished" while the copy ran, and a second press started a second copy.
#[test]
fn trying_again_shows_copying_and_runs_one_copy_at_a_time() {
    let (disk, media) = (Disk::default(), ffmpeg());
    let cut = start_import(&disk, &media, &At(1), &mut Same(1), Path::new("cut.mp4"), None).unwrap();
    let again = retry_import(&disk, &media, &[], &cut.id).unwrap();
    assert_eq!((again.id.as_str(), again.state), (cut.id.as_str(), ProjectState::Copying));
    assert!(matches!(retry_import(&disk, &media, std::slice::from_ref(&cut.id), &cut.id), Err(RetryError::Running)));
    assert!(matches!(retry_import(&disk, &media, &[], "nope"), Err(RetryError::Gone)));
}

/// A source file that vanished before the copy: unreadable, not a crash.
#[test]
fn a_source_that_is_gone_is_unreadable() {
    let (disk, media) = (Disk::default(), ffmpeg());
    let p = start_import(&disk, &media, &At(1), &mut Same(1), Path::new("missing.mp4"), None).unwrap();
    assert_eq!(finish_import(&disk, &media, &At(2), p, &mut |_| {}).unwrap().state, ProjectState::Unreadable);
}

#[test]
fn ids_are_uuids() {
    let (disk, media) = (Disk::default(), ffmpeg());
    let p = start_import(&disk, &media, &At(1), &mut Same(0xab), Path::new("a.mp4"), None).unwrap();
    assert_eq!(p.id, "abababab-abab-4bab-abab-abababababab");
}

/// Jakub: "I'm not able to edit project's name."
#[test]
fn a_project_can_be_named_at_import_and_renamed_later() {
    let (disk, media) = (Disk::default(), ffmpeg());
    let p = start_import(&disk, &media, &At(1), &mut Same(1), Path::new("ep4.mkv"), Some("  Space Pirates  ")).unwrap();
    assert_eq!(p.name, "Space Pirates");
    assert!(matches!(start_import(&disk, &media, &At(1), &mut Same(2), Path::new("a.mkv"), Some("  ")), Err(ImportError::Name(ProjectNameError::Empty))));

    // Renamed while the copy runs: the finished copy keeps the new name.
    let renamed = rename_project(&disk, &At(5), &p.id, "Space Pirates, ep. 4").unwrap();
    assert_eq!((renamed.name.as_str(), renamed.edited_ms), ("Space Pirates, ep. 4", 5));
    let done = finish_import(&disk, &media, &At(9), p, &mut |_| {}).unwrap();
    assert_eq!(done.name, "Space Pirates, ep. 4");
    assert_eq!(list_projects(&disk, &[]).unwrap()[0].name, "Space Pirates, ep. 4");

    assert!(matches!(rename_project(&disk, &At(6), "nope", "x"), Err(RenameError::Gone)));
    assert!(matches!(rename_project(&disk, &At(6), &done.id, "a\tb"), Err(RenameError::Name(ProjectNameError::Control))));
}

#[test]
fn project_names_are_one_line_of_80_characters_at_most() {
    assert_eq!(check_project_name(" Pilot "), Ok("Pilot".into()));
    assert_eq!(check_project_name(""), Err(ProjectNameError::Empty));
    assert_eq!(check_project_name(&"a".repeat(80)), Ok("a".repeat(80)));
    assert_eq!(check_project_name(&"a".repeat(81)), Err(ProjectNameError::TooLong));
    assert_eq!(check_project_name("two\nlines"), Err(ProjectNameError::Control));
}
