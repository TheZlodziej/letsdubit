//! DUB-6: importing a video into a project, with fake disk and video tools.

#[path = "support/ids.rs"]
mod ids;
use ids::named;
use letsdubit_core::id::Id;
use letsdubit_core::ports::{Clock, LinkInfo, Media, Progress, ProjectStore, Random, VideoSource};
use letsdubit_core::clip::Clip;
use letsdubit_core::project::{check_project_name, finish_import, recut, start_import_part, NotAVideo, RecutError, rename_project, ProjectNameError, RenameError, list_projects, mend_projects, name_from_file, preview_video, download_link, needs_download, start_link_import, Link, remove_project, retry_import, start_import, ImportError, Project, ProjectState, RetryError, Then, import_done};
use letsdubit_core::script::{save_script, Character, Line, SaveScriptError, Script, ScriptError};
use std::cell::RefCell;
use std::collections::BTreeMap;
use std::io;
use std::path::{Path, PathBuf};

#[derive(Default)]
struct Disk {
    projects: RefCell<BTreeMap<String, Project>>,
    files: RefCell<Vec<PathBuf>>,
    scripts: RefCell<BTreeMap<String, Script>>,
    swapped: RefCell<Vec<String>>,
    damaged: Vec<Project>,
    /// What the disk refuses to do next, once.
    refuses: std::cell::Cell<&'static str>,
}

impl Disk {
    fn allows(&self, what: &str) -> io::Result<()> {
        if self.refuses.get() != what { return Ok(()) }
        self.refuses.set("");
        Err(io::Error::other("full"))
    }
}

impl ProjectStore for Disk {
    fn list(&self) -> io::Result<Vec<Project>> {
        Ok(self.projects.borrow().values().cloned().collect())
    }
    fn save(&self, p: &Project) -> io::Result<()> {
        self.allows("save")?;
        self.projects.borrow_mut().insert(p.id.clone(), p.clone());
        Ok(())
    }
    fn damaged(&self) -> io::Result<Vec<Project>> {
        Ok(self.damaged.clone())
    }
    fn remove(&self, id: &str) -> io::Result<()> {
        self.projects.borrow_mut().remove(id);
        self.files.borrow_mut().retain(|f| !f.starts_with(id));
        Ok(())
    }
    fn copy_in(&self, id: &str, source: &Path, go_on: &mut dyn FnMut() -> bool) -> io::Result<PathBuf> {
        if !go_on() {
            return Err(io::ErrorKind::Interrupted.into());
        }
        if self.refuses.get() == "copy_in" {
            self.refuses.set("");
            return Err(io::ErrorKind::StorageFull.into());
        }
        if source.to_str() == Some("missing.mp4") {
            return Err(io::Error::new(io::ErrorKind::NotFound, "gone"));
        }
        let to = Path::new(id).join(format!("original.{}", source.extension().unwrap().to_str().unwrap()));
        self.files.borrow_mut().push(to.clone());
        Ok(to)
    }
    fn swap_proxy(&self, id: &str, made: &Path) -> io::Result<()> {
        self.allows("swap_proxy")?;
        assert_eq!(made, self.proxy_path(id).with_extension("new.mp4"));
        self.swapped.borrow_mut().push(id.into());
        Ok(())
    }
    fn proxy_path(&self, id: &str) -> PathBuf {
        Path::new(id).join("proxy.mp4")
    }
    fn cache_path(&self, id: &str, name: &str) -> PathBuf {
        Path::new(id).join(name)
    }
    fn load_script(&self, id: &str) -> io::Result<Script> {
        Ok(self.scripts.borrow().get(id).cloned().unwrap_or_default())
    }
    fn save_script(&self, id: &str, s: &Script) -> io::Result<()> {
        self.allows("save_script")?;
        self.scripts.borrow_mut().insert(id.into(), s.clone());
        Ok(())
    }
}

struct Ffmpeg {
    here: bool,
    made: RefCell<Vec<(PathBuf, PathBuf)>>,
    parts: RefCell<Vec<Vec<(u64, u64)>>>,
}

impl Media for Ffmpeg {
    fn available(&self) -> bool {
        self.here
    }
    fn length_ms(&self, video: &Path) -> Option<u64> {
        (video.extension().is_some_and(|e| e != "txt")).then_some(if video.ends_with("endless.mkv") { 1_000 * 3_600_000 } else { 1_300_000 })
    }
    fn make_proxy(&self, video: &Path, out: &Path, parts: &[(u64, u64)], progress: Progress) -> io::Result<()> {
        assert!(parts.iter().all(|&(a, b)| a < b && b <= 1_300_000), "{parts:?}");
        for p in [0, 40, 100] {
            if !progress(p) {
                return Err(io::ErrorKind::Interrupted.into());
            }
        }
        self.made.borrow_mut().push((video.into(), out.into()));
        self.parts.borrow_mut().push(parts.to_vec());
        Ok(())
    }
    fn picture(&self, _: &Path, _: u64, _: &Path) -> io::Result<()> {
        Ok(())
    }
    fn waveform(&self, _: &Path, _: u32, _: &Path) -> io::Result<()> {
        Ok(())
    }    fn speech(&self, _: &Path, _: &Path) -> io::Result<()> {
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
    Ffmpeg { here: true, made: RefCell::default(), parts: RefCell::default() }
}

#[test]
fn a_project_is_named_after_the_file() {
    assert_eq!(name_from_file(Path::new("C:/videos/space-pirates-ep4.mkv")), "space-pirates-ep4");
    assert_eq!(name_from_file(Path::new("/home/ola/Nature doc.final.mp4")), "Nature doc.final");
    // DUB-18 #12 (review): a long file name made a name the project check refuses.
    let long = name_from_file(Path::new(&format!("C:/v/{}.mp4", "x".repeat(120))));
    assert!(check_project_name(&long).is_ok(), "{long}");
    // DUB-196: what isn't allowed in a name is left out. A Mac writes ó as o and a mark of its own.
    assert_eq!(name_from_file(Path::new("C:/v/\u{1f525} Zażo\u{301}łć  | <Pilot>.mp4")), "Zażo\u{301}łć Pilot");
    assert_eq!(name_from_file(Path::new("C:/v/\u{1f525}.mp4")), "Project");
}

/// AC1, AC2: the row appears at once, then the copy finishes with a length.
#[test]
fn importing_shows_the_row_at_once_then_finishes_it() {
    let (disk, media) = (Disk::default(), ffmpeg());
    let p = start_import(&disk, &media, &At(1_000), &mut Same(7), Path::new("C:/videos/space-pirates-ep4.mkv"), None).unwrap();
    assert_eq!((p.name.as_str(), p.state, p.length_ms, p.edited_ms), ("space-pirates-ep4", ProjectState::Copying, None, 1_000));
    assert_eq!(disk.list().unwrap(), vec![p.clone()]);

    let mut seen = vec![];
    let done = finish_import(&disk, &media, &At(9_000), p.clone(), Then::Done, &mut |n| { seen.push(n); true }).unwrap();
    seen.dedup();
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
    let done = finish_import(&disk, &media, &At(2), p, Then::Done, &mut |_| true).unwrap();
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
    let media = Ffmpeg { here: false, made: RefCell::default(), parts: RefCell::default() };
    let got = start_import(&disk, &media, &At(1), &mut Same(1), Path::new("a.mp4"), None);
    assert!(matches!(got, Err(ImportError::MediaMissing)));
    assert!(disk.list().unwrap().is_empty());
}

/// AC3, AC6: newest first; a copy that was cut off shows as unfinished, and can be finished.
#[test]
fn listing_puts_the_newest_first_and_marks_cut_off_copies() {
    let (disk, media) = (Disk::default(), ffmpeg());
    let old = start_import(&disk, &media, &At(100), &mut Same(1), Path::new("old.mp4"), None).unwrap();
    let old = finish_import(&disk, &media, &At(200), old, Then::Done, &mut |_| true).unwrap();
    let cut = start_import(&disk, &media, &At(300), &mut Same(2), Path::new("cut.mp4"), None).unwrap();
    let running = start_import(&disk, &media, &At(400), &mut Same(3), Path::new("running.mp4"), None).unwrap();

    let list = list_projects(&disk, std::slice::from_ref(&running.id)).unwrap();
    let names: Vec<_> = list.iter().map(|p| (p.name.as_str(), p.state)).collect();
    assert_eq!(names, vec![("running", ProjectState::Copying), ("cut", ProjectState::Unfinished), ("old", ProjectState::Ready)]);

    let unfinished = list[1].clone();
    let done = finish_import(&disk, &media, &At(500), unfinished, Then::Done, &mut |_| true).unwrap();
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
    assert_eq!(finish_import(&disk, &media, &At(2), p, Then::Done, &mut |_| true).unwrap().state, ProjectState::Unreadable);
}

/// DUB-222 (U55): a full disk said "This video can't be read", without Try again.
#[test]
fn a_full_disk_leaves_the_project_to_try_again() {
    let (disk, media) = (Disk::default(), ffmpeg());
    let p = start_import(&disk, &media, &At(1), &mut Same(1), Path::new("big.mp4"), None).unwrap();
    disk.refuses.set("copy_in");
    let e = finish_import(&disk, &media, &At(2), p.clone(), Then::Done, &mut |_| true).unwrap_err();
    assert_eq!(e.kind(), io::ErrorKind::StorageFull, "the screens hear why");
    assert_eq!(disk.list().unwrap()[0].state, ProjectState::Unfinished);
    let again = retry_import(&disk, &media, &[], &p.id).unwrap();
    assert_eq!(finish_import(&disk, &media, &At(3), again, Then::Done, &mut |_| true).unwrap().state, ProjectState::Ready);
}

/// DUB-18 #1 (review): a project cut off while finding lines already has its copy of the
/// video; Try again used to copy from the picked file (or the deleted download) again and
/// marked the project "Can't read this video".
#[test]
fn trying_again_uses_the_copy_already_in_the_project() {
    let (disk, media) = (Disk::default(), ffmpeg());
    let p = start_import(&disk, &media, &At(1), &mut Same(1), Path::new("moved.mp4"), None).unwrap();
    let done = finish_import(&disk, &media, &At(2), p, Then::Done, &mut |_| true).unwrap();
    // The picked file was moved away after the import, and the app closed while finding lines.
    disk.save(&Project { source: "missing.mp4".into(), state: ProjectState::Finding, ..done.clone() }).unwrap();
    let again = retry_import(&disk, &media, &[], &done.id).unwrap();
    let redone = finish_import(&disk, &media, &At(3), again, Then::Done, &mut |_| true).unwrap();
    assert_eq!((redone.state, redone.video), (ProjectState::Ready, done.video));
    // A YouTube project: its download is deleted once copied in.
    let tube = Tube::default();
    let l = start_link_import(&disk, &media, &At(1), &mut Same(2), link("https://www.youtube.com/watch?v=dQw4w9WgXcQ"), "Rick").unwrap();
    let got = download_link(&disk, &tube, &At(2), l, &mut |_| true).unwrap();
    let done = finish_import(&disk, &media, &At(3), got, Then::Done, &mut |_| true).unwrap();
    disk.save(&Project { source: "missing.mp4".into(), state: ProjectState::Finding, ..done.clone() }).unwrap();
    let again = retry_import(&disk, &media, &[], &done.id).unwrap();
    assert_eq!(finish_import(&disk, &media, &At(4), again, Then::Done, &mut |_| true).unwrap().state, ProjectState::Ready);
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
    let done = finish_import(&disk, &media, &At(9), p, Then::Done, &mut |_| true).unwrap();
    assert_eq!(done.name, "Space Pirates, ep. 4");
    assert_eq!(list_projects(&disk, &[]).unwrap()[0].name, "Space Pirates, ep. 4");

    assert!(matches!(rename_project(&disk, &At(6), "nope", "x"), Err(RenameError::Gone)));
    assert!(matches!(rename_project(&disk, &At(6), &done.id, "a\tb"), Err(RenameError::Name(ProjectNameError::Character))));
}

#[test]
fn project_names_are_one_line_of_80_characters_at_most() {
    assert_eq!(check_project_name(" Pilot "), Ok("Pilot".into()));
    assert_eq!(check_project_name(""), Err(ProjectNameError::Empty));
    assert_eq!(check_project_name(&"a".repeat(80)), Ok("a".repeat(80)));
    assert_eq!(check_project_name(&"a".repeat(81)), Err(ProjectNameError::TooLong));
    assert_eq!(check_project_name("two\nlines"), Err(ProjectNameError::Character));
    // DUB-196: letters of any language and simple marks, no emoji nor characters nobody sees.
    assert_eq!(check_project_name("Zażółć: gęślą, jaźń (2/3)!"), Ok("Zażółć: gęślą, jaźń (2/3)!".into()));
    assert_eq!(check_project_name("Pilot \u{1f525}"), Err(ProjectNameError::Character));
    assert_eq!(check_project_name("Pi\u{200b}lot"), Err(ProjectNameError::Character));
}

// DUB-8: the host's characters and lines are saved with the project.
#[test]
fn a_script_is_checked_saved_and_marks_the_project_edited() {
    let disk = Disk::default();
    let p = Project { id: "p".into(), name: "Pilot".into(), source: "a.mp4".into(), video: "p/original.mp4".into(), length_ms: Some(20_000), edited_ms: 1, state: ProjectState::Ready, link: None, clip: None, origin: None, muted: vec![], find: None };
    disk.save(&p).unwrap();
    let cap = Character { id: named("c1"), name: "Captain".into(), colour: "#4F8EF7".into() };
    let at = |id: &str, a, b| Line { id: named(id), character: Some(named("c1")), start_ms: a, end_ms: b, text: "Ahoy".into() };
    let script = Script { characters: vec![cap], lines: vec![at("2", 5000, 6000), at("1", 1000, 2000)] };

    let saved = save_script(&disk, &At(99), "p", &script).unwrap();
    assert_eq!(saved.lines[0].id, named("1"));
    assert_eq!(disk.load_script("p").unwrap(), saved);
    assert_eq!(disk.list().unwrap()[0].edited_ms, 99);

    let late = Script { lines: vec![at("3", 19_000, 21_000)], ..script.clone() };
    assert!(matches!(save_script(&disk, &At(100), "p", &late), Err(SaveScriptError::Script(ScriptError::PastEnd(0)))));
    assert_eq!(disk.load_script("p").unwrap(), saved, "a refused script leaves the saved one");
    assert!(matches!(save_script(&disk, &At(100), "gone", &script), Err(SaveScriptError::Gone)));
    disk.save(&Project { id: "q".into(), state: ProjectState::Copying, length_ms: None, ..p }).unwrap();
    assert!(matches!(save_script(&disk, &At(100), "q", &script), Err(SaveScriptError::NotReady)));
}

#[test]
fn a_video_is_previewed_before_it_becomes_a_project_and_other_files_are_refused() {
    let m = ffmpeg();
    assert_eq!(preview_video(&m, Path::new("C:/v/ep4.mkv"), Path::new("C:/tmp/p.jpg")), Ok((1_300_000, true)));
    assert_eq!(preview_video(&m, Path::new("C:/v/notes.txt"), Path::new("C:/tmp/p.jpg")), Err(NotAVideo::Unreadable));
    assert_eq!(preview_video(&m, Path::new("C:/v/endless.mkv"), Path::new("C:/tmp/p.jpg")), Err(NotAVideo::TooLong), "DUB-160: a damaged one that says 1,000 hours");
    // DUB-222 (U75): the video was blamed for it.
    let none = Ffmpeg { here: false, ..ffmpeg() };
    assert_eq!(preview_video(&none, Path::new("C:/v/notes.txt"), Path::new("C:/tmp/p.jpg")), Err(NotAVideo::MediaMissing));
}

/// yt-dlp, faked: records what it was asked for; "fail" in the link makes it fail.
#[derive(Default)]
struct Tube {
    asked: RefCell<Vec<(String, Option<u64>, Option<u64>, Option<u32>, PathBuf)>>,
}
impl VideoSource for Tube {
    fn look(&self, _: &str) -> io::Result<LinkInfo> {
        Ok(LinkInfo { title: "Rick".into(), length_ms: 212_000, picture: None, heights: vec![1080, 720], frames: None })
    }
    fn fetch(&self, url: &str, from: Option<u64>, to: Option<u64>, max_height: Option<u32>, out: &Path, progress: Progress) -> io::Result<()> {
        self.asked.borrow_mut().push((url.into(), from, to, max_height, out.into()));
        for n in [0, 50, 100] {
            if !progress(n) {
                return Err(io::Error::new(io::ErrorKind::Interrupted, "stopped"));
            }
        }
        if url.contains("fail") { Err(io::Error::other("HTTP 403")) } else { Ok(()) }
    }
}

fn link(url: &str) -> Link {
    Link { url: url.into(), from_ms: Some(60_000), to_ms: Some(90_000), max_height: Some(720) }
}

/// DUB-16: a link project is listed at once as Downloading, downloads just its part, then is copied in like a file.
#[test]
fn a_link_downloads_its_part_then_imports_like_a_file() {
    let (disk, media, tube) = (Disk::default(), ffmpeg(), Tube::default());
    let p = start_link_import(&disk, &media, &At(1_000), &mut Same(7), link("https://www.youtube.com/watch?v=dQw4w9WgXcQ"), " Rick ").unwrap();
    assert_eq!((p.name.as_str(), p.state), ("Rick", ProjectState::Downloading));
    assert_eq!(p.source, Path::new(&p.id).join("download.mp4"));
    assert!(needs_download(&p));
    assert_eq!(list_projects(&disk, &[p.id.clone()]).unwrap()[0].state, ProjectState::Downloading);
    assert_eq!(list_projects(&disk, &[]).unwrap()[0].state, ProjectState::Unfinished, "cut off when the app closed");

    let mut seen = vec![];
    let got = download_link(&disk, &tube, &At(2_000), p.clone(), &mut |n| { seen.push(n); true }).unwrap();
    assert_eq!(seen, vec![0, 50, 100]);
    assert_eq!(tube.asked.borrow()[0], ("https://www.youtube.com/watch?v=dQw4w9WgXcQ".into(), Some(60_000), Some(90_000), Some(720), p.source.clone()), "the quality picked is downloaded (Jakub, 16 Dec)");
    assert_eq!(got.state, ProjectState::Copying);
    let done = finish_import(&disk, &media, &At(3_000), got, Then::Done, &mut |_| true).unwrap();
    assert_eq!((done.state, done.video.clone()), (ProjectState::Ready, Path::new(&p.id).join("original.mp4")));
    assert_eq!(disk.list().unwrap()[0].link, Some(link("https://www.youtube.com/watch?v=dQw4w9WgXcQ")));
}

#[test]
fn a_failed_or_stopped_download_leaves_the_project_unfinished_to_try_again() {
    let (disk, media, tube) = (Disk::default(), ffmpeg(), Tube::default());
    let p = start_link_import(&disk, &media, &At(1_000), &mut Same(7), link("https://www.youtube.com/watch?v=fail0000000"), "Clip").unwrap();
    let e = download_link(&disk, &tube, &At(5_000), p.clone(), &mut |_| true).unwrap_err();
    assert_eq!(e.to_string(), "HTTP 403");
    assert_eq!((disk.list().unwrap()[0].state, disk.list().unwrap()[0].edited_ms), (ProjectState::Unfinished, 5_000));
    let p2 = start_link_import(&disk, &media, &At(1_000), &mut Same(8), link("https://www.youtube.com/watch?v=dQw4w9WgXcQ"), "Clip").unwrap();
    let e = download_link(&disk, &tube, &At(5_000), p2, &mut |n| n < 50).unwrap_err();
    assert_eq!(e.kind(), io::ErrorKind::Interrupted);
    assert!(start_link_import(&disk, &media, &At(1_000), &mut Same(9), link("x"), "  ").is_err(), "a name is needed");
    let file = Project { link: None, ..p };
    assert!(!needs_download(&file), "a picked file is never downloaded");
}

/// DUB-17: a file imported with From and To keeps just that part in its playback copy.
#[test]
fn a_file_imported_with_from_and_to_plays_just_that_part() {
    let (disk, media) = (Disk::default(), ffmpeg());
    let p = start_import_part(&disk, &media, &At(1), &mut Same(1), Path::new("a.mp4"), None, Some((60_000, 90_000))).unwrap();
    let done = finish_import(&disk, &media, &At(2), p, Then::Done, &mut |_| true).unwrap();
    assert_eq!(media.parts.borrow()[0], vec![(60_000, 90_000)]);
    assert_eq!(done.length_ms, Some(30_000));
    assert_eq!(done.clip, Some(Clip { source_ms: 1_300_000, parts: vec![(60_000, 90_000)] }));
    // Without a part, the whole video, and no clip kept.
    let whole = start_import_part(&disk, &media, &At(1), &mut Same(2), Path::new("b.mp4"), None, None).unwrap();
    let whole = finish_import(&disk, &media, &At(2), whole, Then::Done, &mut |_| true).unwrap();
    assert_eq!((media.parts.borrow()[1].clone(), whole.clip, whole.length_ms), (vec![(0, 1_300_000)], None, Some(1_300_000)));
}

/// DUB-17: the clip can be changed later; the lines move with the video and the old copy is replaced.
#[test]
fn recut_makes_a_new_copy_of_the_parts_and_moves_the_lines() {
    let (disk, media) = (Disk::default(), ffmpeg());
    let p = start_import(&disk, &media, &At(1), &mut Same(1), Path::new("a.mp4"), None).unwrap();
    let p = finish_import(&disk, &media, &At(2), p, Then::Done, &mut |_| true).unwrap();
    let l = |id: &str, a: u64, b: u64| Line { id: named(id), character: None, start_ms: a, end_ms: b, text: id.into() };
    disk.save_script(&p.id, &Script { characters: vec![], lines: vec![l("a", 2_000, 4_000), l("b", 12_000, 18_000), l("c", 30_000, 32_000)] }).unwrap();
    let mut seen = vec![];
    let cut = recut(&disk, &media, &At(9), &p.id, &[(15_000, 40_000), (0, 5_000)], &mut |n| { seen.push(n); true }).unwrap();
    assert_eq!(seen, vec![0, 40, 100]);
    assert_eq!(media.parts.borrow().last().unwrap(), &vec![(0, 5_000), (15_000, 40_000)]);
    assert_eq!(*disk.swapped.borrow(), vec![p.id.clone()]);
    assert_eq!((cut.length_ms, cut.edited_ms), (Some(30_000), 9));
    let lines: Vec<_> = disk.load_script(&p.id).unwrap().lines.into_iter().map(|l| (l.id, l.start_ms, l.end_ms)).collect();
    assert_eq!(lines, vec![(named("a"), 2_000, 4_000), (named("b"), 5_000, 8_000), (named("c"), 20_000, 22_000)]);
    // Back to the whole video: no clip.
    let back = recut(&disk, &media, &At(10), &p.id, &[(0, 1_300_000)], &mut |_| true).unwrap();
    assert_eq!((back.clip, back.length_ms), (None, Some(1_300_000)));
    assert!(matches!(recut(&disk, &media, &At(10), &p.id, &[(0, 500)], &mut |_| true), Err(RecutError::Parts(_))));
    assert!(matches!(recut(&disk, &media, &At(10), "nope", &[(0, 5_000)], &mut |_| true), Err(RecutError::Gone)));
}

/// DUB-68 (Jakub, 21 Dec 19:48: "allow stopping when copying files"): stopped while the video is copied in.
#[test]
fn stopping_the_copy_leaves_the_project_unfinished_to_try_again() {
    let (disk, media) = (Disk::default(), ffmpeg());
    let p = start_import(&disk, &media, &At(1), &mut Same(1), Path::new("a.mp4"), None).unwrap();
    let stopped = finish_import(&disk, &media, &At(2), p, Then::Done, &mut |_| false).unwrap();
    assert_eq!((stopped.state, stopped.edited_ms), (ProjectState::Unfinished, 2));
    assert_eq!(disk.list().unwrap(), vec![stopped.clone()]);
    assert!(disk.files.borrow().is_empty());
    let again = retry_import(&disk, &media, &[], &stopped.id).unwrap();
    assert_eq!(finish_import(&disk, &media, &At(3), again, Then::Done, &mut |_| true).unwrap().state, ProjectState::Ready);
}

/// DUB-68: stopped while the playback copy is made; the video already copied in is used by Try again, with its part.
#[test]
fn stopping_the_playback_copy_keeps_the_copied_video() {
    let (disk, media) = (Disk::default(), ffmpeg());
    let p = start_import_part(&disk, &media, &At(1), &mut Same(1), Path::new("a.mp4"), None, Some((60_000, 90_000))).unwrap();
    let stopped = finish_import(&disk, &media, &At(2), p, Then::Done, &mut |n| n < 40).unwrap();
    assert_eq!(stopped.state, ProjectState::Unfinished);
    assert_eq!(stopped.video, Path::new(&stopped.id).join("original.mp4"));
    let again = retry_import(&disk, &media, &[], &stopped.id).unwrap();
    let done = finish_import(&disk, &media, &At(3), again, Then::Done, &mut |_| true).unwrap();
    assert_eq!((done.state, done.length_ms), (ProjectState::Ready, Some(30_000)));
    assert_eq!(disk.files.borrow().len(), 1, "copied in once");
}

/// DUB-68: a stopped cut keeps the old video, lines and clip.
#[test]
fn stopping_a_cut_changes_nothing() {
    let (disk, media) = (Disk::default(), ffmpeg());
    let p = start_import(&disk, &media, &At(1), &mut Same(1), Path::new("a.mp4"), None).unwrap();
    let p = finish_import(&disk, &media, &At(2), p, Then::Done, &mut |_| true).unwrap();
    let e = recut(&disk, &media, &At(9), &p.id, &[(0, 5_000)], &mut |n| n < 40).unwrap_err();
    assert!(matches!(e, RecutError::Io(e) if e.kind() == io::ErrorKind::Interrupted));
    assert_eq!(disk.list().unwrap(), vec![p]);
    assert!(disk.swapped.borrow().is_empty());
}

/// DUB-214, B34: whichever step of saving a cut the disk refuses, the old video, lines and length all stay.
#[test]
fn a_cut_that_cant_be_saved_keeps_the_old_video_and_lines() {
    for step in ["save_script", "save", "swap_proxy"] {
        let (disk, media) = (Disk::default(), ffmpeg());
        let p = start_import(&disk, &media, &At(1), &mut Same(1), Path::new("a.mp4"), None).unwrap();
        let p = finish_import(&disk, &media, &At(2), p, Then::Done, &mut |_| true).unwrap();
        let old = Script { characters: vec![], lines: vec![Line { id: named("a"), character: None, start_ms: 12_000, end_ms: 18_000, text: "a".into() }] };
        disk.save_script(&p.id, &old).unwrap();
        disk.refuses.set(step);
        let e = recut(&disk, &media, &At(9), &p.id, &[(10_000, 40_000)], &mut |_| true).unwrap_err();
        assert!(matches!(e, RecutError::Io(_)), "{step}");
        assert_eq!(disk.load_script(&p.id).unwrap(), old, "{step}");
        assert_eq!(disk.list().unwrap(), vec![p], "{step}");
        assert!(disk.swapped.borrow().is_empty(), "{step}");
    }
}

/// DUB-145: a project whose own file is damaged is back in Projects, with what its videos say.
#[test]
fn a_damaged_project_is_put_back_from_its_videos() {
    /// The copy of the video is a minute long, the playback copy 20 s; one of them can't be played.
    struct Lengths;
    impl Media for Lengths {
        fn available(&self) -> bool { true }
        fn length_ms(&self, v: &Path) -> Option<u64> {
            if v.starts_with("half") && v.ends_with("proxy.mp4") { return None }
            Some(if v.ends_with("proxy.mp4") && !v.starts_with("whole") { 20_000 } else { 60_000 })
        }
        fn make_proxy(&self, _: &Path, _: &Path, _: &[(u64, u64)], _: Progress) -> io::Result<()> { unreachable!() }
        fn picture(&self, _: &Path, _: u64, _: &Path) -> io::Result<()> { unreachable!() }
        fn waveform(&self, _: &Path, _: u32, _: &Path) -> io::Result<()> { unreachable!() }
        fn speech(&self, _: &Path, _: &Path) -> io::Result<()> { unreachable!() }
    }
    let left = |id: &str, name: &str, clip: Option<Clip>| Project { id: id.into(), name: name.into(), source: PathBuf::new(), video: Path::new(id).join("original.mkv"), length_ms: None, edited_ms: 7, state: ProjectState::Ready, link: None, clip, origin: None, muted: vec![], find: None };
    let known = Clip { source_ms: 60_000, parts: vec![(5_000, 25_000)] };
    let disk = Disk { damaged: vec![left("whole", "", None), left("cut", "Pilot", None), left("known", "Pilot", Some(known.clone())), left("half", "Pilot", None)], ..Disk::default() };
    mend_projects(&disk, &Lengths).unwrap();
    let is = |id: &str| disk.projects.borrow().get(id).map(|p| (p.name.clone(), p.state, p.length_ms, p.clip.clone())).unwrap();
    assert_eq!(is("whole"), ("Recovered project".into(), ProjectState::Ready, Some(60_000), None));
    assert_eq!(is("cut"), ("Pilot".into(), ProjectState::Ready, Some(20_000), Some(Clip { source_ms: 60_000, parts: vec![(0, 20_000)] })), "which parts is lost, that it's cut isn't");
    assert_eq!(is("known"), ("Pilot".into(), ProjectState::Ready, Some(20_000), Some(known)));
    assert_eq!(is("half"), ("Pilot".into(), ProjectState::Unfinished, None, None), "Try again makes it");
}

/// Finding 85: the app closed while a project's lines were found or its voices made, and it was "Voices out of date" the
/// next time.
#[test]
fn a_project_cut_off_before_its_voices_were_made_is_unfinished_to_try_again() {
    let (disk, media) = (Disk::default(), ffmpeg());
    let p = start_import(&disk, &media, &At(1), &mut Same(1), Path::new("a.mp4"), None).unwrap();
    let copied = finish_import(&disk, &media, &At(2), p, Then::More, &mut |_| true).unwrap();
    assert_eq!(copied.state, ProjectState::Ready, "the next step starts from it");
    let state = |running: &[String]| list_projects(&disk, running).unwrap()[0].state;
    assert_eq!(state(&[copied.id.clone()]), ProjectState::Finding);
    assert_eq!(state(&[]), ProjectState::Unfinished, "the app was closed");
    let again = retry_import(&disk, &media, &[], &copied.id).unwrap();
    let copied = finish_import(&disk, &media, &At(3), again, Then::More, &mut |_| true).unwrap();
    import_done(&disk, copied).unwrap();
    assert_eq!(state(&[]), ProjectState::Ready);
}
