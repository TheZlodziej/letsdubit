//! Moving the projects to another folder (Jakub, 19 Dec 22:13): a rename on the same drive, a copy to another one.
//! The originals stay until `finish`, so a failure or a crash never loses a project.

use crate::FILE;
use std::fs;
use std::io::{self, Read, Write};
use std::path::{Path, PathBuf};

/// Copies are made in here (in the new folder) and put in place together, so half a project is never listed.
const PART: &str = ".letsdubit-moving";

/// Projects now in the new folder: `finish` once the app uses it, or `undo`.
#[derive(Debug, Default)]
pub struct Moved {
    /// Where each was and where it is.
    dirs: Vec<(PathBuf, PathBuf)>,
    /// The originals are still there.
    copied: bool,
}

impl Moved {
    /// Where each folder was and where it is now (DUB-59: the Library's list follows them).
    pub fn dirs(&self) -> &[(PathBuf, PathBuf)] {
        &self.dirs
    }

    /// Deletes the originals of copied projects. False when some couldn't be deleted.
    pub fn finish(self) -> bool {
        // Every one is tried, also after one that failed.
        !self.copied || self.dirs.iter().filter(|(old, _)| fs::remove_dir_all(old).is_err()).count() == 0
    }

    /// Puts everything back as it was.
    pub fn undo(self) {
        for (old, new) in &self.dirs {
            let _ = if self.copied { fs::remove_dir_all(new) } else { fs::rename(new, old) };
        }
    }
}

/// Moves every project in `from` to `to`; `progress` hears the percent. Other files stay where they are.
/// `go_on` is asked all through a copy: on false it ends with `Interrupted`, and nothing has changed (DUB-68).
pub fn move_projects(from: &Path, to: &Path, progress: &mut dyn FnMut(u8), go_on: &dyn Fn() -> bool) -> io::Result<Moved> {
    move_with(from, to, &|a, b| fs::rename(a, b), progress, go_on)
}

/// Moves each of `folders` into `to`, keeping its name; one already in `to` stays (DUB-59: the dubbed videos). Two can have the
/// same name, from different folders: the second one becomes "name (2)" (DUB-217).
pub fn move_folders(folders: Vec<PathBuf>, to: &Path, progress: &mut dyn FnMut(u8), go_on: &dyn Fn() -> bool) -> io::Result<Moved> {
    move_dirs(folders, to, true, &|a, b| fs::rename(a, b), progress, go_on)
}

fn move_with(from: &Path, to: &Path, rename: &dyn Fn(&Path, &Path) -> io::Result<()>, progress: &mut dyn FnMut(u8), go_on: &dyn Fn() -> bool) -> io::Result<Moved> {
    move_dirs(projects_in(from)?, to, false, rename, progress, go_on)
}

/// `numbered`: one whose name is taken in `to` gets a number, instead of nothing being moved.
fn move_dirs(folders: Vec<PathBuf>, to: &Path, numbered: bool, rename: &dyn Fn(&Path, &Path) -> io::Result<()>, progress: &mut dyn FnMut(u8), go_on: &dyn Fn() -> bool) -> io::Result<Moved> {
    if folders.iter().any(|p| to.starts_with(p)) {
        return Err(io::Error::new(io::ErrorKind::InvalidInput, "@folder_inside"));
    }
    fs::create_dir_all(to)?;
    let here = fs::canonicalize(to)?;
    let already = |p: &Path| p.parent().and_then(|f| fs::canonicalize(f).ok()).is_some_and(|f| f == here);
    let mut dirs: Vec<(PathBuf, PathBuf)> = Vec::new();
    for old in folders.into_iter().filter(|p| !already(p)) {
        let Some(name) = old.file_name().map(|n| n.to_string_lossy().into_owned()) else { continue };
        let mut new = to.join(old.file_name().unwrap_or_default());
        // Windows and macOS take "Pilot" and "pilot" for the same folder.
        let taken = |new: &Path| new.exists() || dirs.iter().any(|(_, d)| d.to_string_lossy().to_lowercase() == new.to_string_lossy().to_lowercase());
        for n in (2..).take_while(|_| numbered) {
            if !taken(&new) {
                break;
            }
            new = to.join(format!("{name} ({n})"));
        }
        dirs.push((old, new));
    }
    if dirs.is_empty() {
        return Ok(Moved::default());
    }
    if dirs.iter().any(|(_, new)| new.exists()) {
        return Err(io::Error::new(io::ErrorKind::AlreadyExists, "@folder_has_some"));
    }
    let mut moved = Moved::default();
    for (old, new) in &dirs {
        if rename(old, new).is_err() {
            // Another drive, or a file in use: all back, then copy.
            moved.undo();
            return copy_all(to, dirs, progress, go_on);
        }
        moved.dirs.push((old.clone(), new.clone()));
    }
    Ok(moved)
}

fn projects_in(folder: &Path) -> io::Result<Vec<PathBuf>> {
    match fs::read_dir(folder) {
        Ok(e) => Ok(e.flatten().map(|e| e.path()).filter(|p| p.join(FILE).is_file()).collect()),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(vec![]),
        Err(e) => Err(e),
    }
}

fn copy_all(to: &Path, dirs: Vec<(PathBuf, PathBuf)>, progress: &mut dyn FnMut(u8), go_on: &dyn Fn() -> bool) -> io::Result<Moved> {
    let part = to.join(PART);
    // Left by a move the app was closed in.
    let _ = fs::remove_dir_all(&part);
    let mut moved = Moved { dirs: vec![], copied: true };
    let mut all = || -> io::Result<()> {
        let total = dirs.iter().map(|(old, _)| size(old)).sum::<io::Result<u64>>()?.max(1);
        let (mut done, mut said) = (0, None);
        let mut add = |n: u64| {
            done += n;
            let percent = (done * 100 / total).min(100) as u8;
            if said != Some(percent) {
                said = Some(percent);
                progress(percent);
            }
        };
        for (i, (old, _)) in dirs.iter().enumerate() {
            copy_dir(old, &part.join(i.to_string()), go_on, &mut add)?;
        }
        for (i, (old, new)) in dirs.iter().enumerate() {
            fs::rename(part.join(i.to_string()), new)?;
            moved.dirs.push((old.clone(), new.clone()));
        }
        Ok(())
    };
    let result = all();
    let _ = fs::remove_dir_all(&part);
    match result {
        Ok(()) => Ok(moved),
        Err(e) => {
            moved.undo();
            Err(e)
        }
    }
}

fn size(dir: &Path) -> io::Result<u64> {
    let mut sum = 0;
    for e in fs::read_dir(dir)? {
        let e = e?;
        sum += if e.file_type()?.is_dir() { size(&e.path())? } else { e.metadata()?.len() };
    }
    Ok(sum)
}

fn copy_dir(from: &Path, to: &Path, go_on: &dyn Fn() -> bool, add: &mut dyn FnMut(u64)) -> io::Result<()> {
    fs::create_dir_all(to)?;
    for e in fs::read_dir(from)? {
        let e = e?;
        let target = to.join(e.file_name());
        if e.file_type()?.is_dir() {
            copy_dir(&e.path(), &target, go_on, add)?;
        } else {
            copy_file(&e.path(), &target, &mut || go_on(), add)?;
        }
    }
    Ok(())
}

/// Copies a file a piece at a time; `add` hears how many bytes. When `go_on` says no it ends with `Interrupted`,
/// leaving what was written for the caller to delete.
pub(crate) fn copy_file(from: &Path, to: &Path, go_on: &mut dyn FnMut() -> bool, add: &mut dyn FnMut(u64)) -> io::Result<()> {
    let mut buf = vec![0; 1 << 20];
    let (mut read, mut write) = (fs::File::open(from)?, fs::File::create(to)?);
    loop {
        if !go_on() {
            return Err(io::ErrorKind::Interrupted.into());
        }
        let n = read.read(&mut buf)?;
        if n == 0 {
            break;
        }
        write.write_all(&buf[..n])?;
        add(n as u64);
    }
    // On the disk before the original goes.
    write.sync_all()
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A folder with two projects and a file of the user's own, and a folder to move to.
    fn scratch(name: &str) -> (PathBuf, PathBuf, PathBuf) {
        let d = std::env::temp_dir().join(format!("letsdubit-move-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        let from = d.join("old");
        for id in ["p1", "p2"] {
            fs::create_dir_all(from.join(id).join("takes")).unwrap();
            fs::write(from.join(id).join("letsdubit.json"), id).unwrap();
            fs::write(from.join(id).join("proxy.mp4"), vec![7; 3_000_000]).unwrap();
            fs::write(from.join(id).join("takes").join("l1.wav"), b"take").unwrap();
        }
        fs::write(from.join("notes.txt"), b"mine").unwrap();
        let to = d.join("new");
        (d, from, to)
    }

    fn other_drive(_: &Path, _: &Path) -> io::Result<()> {
        Err(io::ErrorKind::CrossesDevices.into())
    }

    fn all_in(dir: &Path) -> bool {
        ["p1", "p2"].iter().all(|id| {
            fs::read_to_string(dir.join(id).join("letsdubit.json")).is_ok_and(|s| s == *id)
                && fs::metadata(dir.join(id).join("proxy.mp4")).is_ok_and(|m| m.len() == 3_000_000)
                && fs::read(dir.join(id).join("takes").join("l1.wav")).is_ok_and(|b| b == b"take")
        })
    }

    fn names(dir: &Path) -> Vec<String> {
        let mut n: Vec<String> = fs::read_dir(dir).unwrap().flatten().map(|e| e.file_name().to_string_lossy().into_owned()).collect();
        n.sort();
        n
    }

    #[test]
    fn on_the_same_drive_the_projects_move_and_other_files_stay() {
        let (d, from, to) = scratch("same");
        let moved = move_projects(&from, &to, &mut |_| {}, &|| true).unwrap();
        assert!(all_in(&to));
        assert!(moved.finish());
        assert_eq!(names(&from), vec!["notes.txt"]);
        assert_eq!(names(&to), vec!["p1", "p2"]);
        let _ = fs::remove_dir_all(d);
    }

    #[test]
    fn to_another_drive_they_are_copied_and_the_originals_go_only_at_the_end() {
        let (d, from, to) = scratch("other");
        let mut heard = vec![];
        let moved = move_with(&from, &to, &other_drive, &mut |p| heard.push(p), &|| true).unwrap();
        assert!(all_in(&from), "still there until finish");
        assert!(all_in(&to));
        assert_eq!(names(&to), vec!["p1", "p2"]);
        assert!(heard.windows(2).all(|w| w[0] < w[1]), "{heard:?}");
        assert!(heard.len() > 3, "within a big file too: {heard:?}");
        assert_eq!(heard.last(), Some(&100));
        assert!(moved.finish());
        assert_eq!(names(&from), vec!["notes.txt"]);
        let _ = fs::remove_dir_all(d);
    }

    #[test]
    fn undo_puts_them_back() {
        for (name, copy) in [("undo-same", false), ("undo-other", true)] {
            let (d, from, to) = scratch(name);
            let moved = if copy { move_with(&from, &to, &other_drive, &mut |_| {}, &|| true) } else { move_projects(&from, &to, &mut |_| {}, &|| true) }.unwrap();
            assert!(all_in(&to));
            moved.undo();
            assert!(all_in(&from));
            assert!(names(&to).is_empty());
            let _ = fs::remove_dir_all(d);
        }
    }

    #[test]
    fn a_rename_that_fails_half_way_still_moves_everything() {
        let (d, from, to) = scratch("half");
        let moved = move_with(&from, &to, &|a, b| if a.ends_with("p2") { Err(io::ErrorKind::PermissionDenied.into()) } else { fs::rename(a, b) }, &mut |_| {}, &|| true).unwrap();
        assert!(all_in(&to));
        assert!(moved.finish());
        assert_eq!(names(&from), vec!["notes.txt"]);
        let _ = fs::remove_dir_all(d);
    }

    #[test]
    fn refuses_to_write_over_a_project_or_into_one() {
        let (d, from, to) = scratch("refuse");
        fs::create_dir_all(to.join("p2")).unwrap();
        fs::write(to.join("p2").join("letsdubit.json"), b"another").unwrap();
        assert!(move_projects(&from, &to, &mut |_| {}, &|| true).is_err());
        assert!(move_projects(&from, &from.join("p1").join("inside"), &mut |_| {}, &|| true).is_err());
        assert!(all_in(&from));
        assert_eq!(names(&to), vec!["p2"]);
        assert_eq!(fs::read(to.join("p2").join("letsdubit.json")).unwrap(), b"another");
        let _ = fs::remove_dir_all(d);
    }

    #[test]
    fn any_folders_from_anywhere_move_and_one_already_there_stays() {
        let (d, from, to) = scratch("folders");
        let elsewhere = d.join("elsewhere").join("p3");
        fs::create_dir_all(&elsewhere).unwrap();
        fs::write(elsewhere.join("video.mp4"), b"v3").unwrap();
        fs::create_dir_all(to.join("p4")).unwrap();
        let moved = move_folders(vec![from.join("p1"), elsewhere.clone(), to.join("p4")], &to, &mut |_| {}, &|| true).unwrap();
        assert_eq!(moved.dirs(), &[(from.join("p1"), to.join("p1")), (elsewhere.clone(), to.join("p3"))]);
        assert!(moved.finish());
        assert_eq!(names(&to), vec!["p1", "p3", "p4"]);
        assert_eq!(names(&from), vec!["notes.txt", "p2"]);
        assert_eq!(fs::read(to.join("p3").join("video.mp4")).unwrap(), b"v3");
        let _ = fs::remove_dir_all(d);
    }

    /// DUB-217 (B114): "there are some in that folder already", and none were moved.
    #[test]
    fn two_folders_with_the_same_name_both_move() {
        let (d, from, to) = scratch("twins");
        let twin = d.join("elsewhere").join("p1");
        fs::create_dir_all(&twin).unwrap();
        fs::write(twin.join("video.mp4"), b"twin").unwrap();
        fs::create_dir_all(to.join("p2")).unwrap();
        for copy in [false, true] {
            let rename = |a: &Path, b: &Path| if copy { other_drive(a, b) } else { fs::rename(a, b) };
            let moved = move_dirs(vec![from.join("p1"), twin.clone(), from.join("p2")], &to, true, &rename, &mut |_| {}, &|| true).unwrap();
            assert_eq!(moved.dirs().iter().map(|(_, new)| new.clone()).collect::<Vec<_>>(), [to.join("p1"), to.join("p1 (2)"), to.join("p2 (2)")]);
            assert_eq!(fs::read(to.join("p1 (2)").join("video.mp4")).unwrap(), b"twin");
            assert_eq!(names(&to.join("p2")), Vec::<String>::new(), "what was there stays");
            moved.undo();
            assert!(all_in(&from) && twin.join("video.mp4").is_file());
        }
        let _ = fs::remove_dir_all(d);
    }

    #[test]
    fn the_same_folder_again_changes_nothing() {
        let (d, from, _) = scratch("again");
        assert!(move_projects(&from, &from, &mut |_| {}, &|| true).unwrap().finish());
        assert!(all_in(&from));
        let _ = fs::remove_dir_all(d);
    }

    /// DUB-68 (Jakub, 21 Dec 19:48: "allow stopping when copying files"): asked within a big file too.
    #[test]
    fn stopping_the_copy_leaves_the_originals_and_nothing_else() {
        let (d, from, to) = scratch("stop");
        let asked = std::cell::Cell::new(0);
        let e = move_with(&from, &to, &other_drive, &mut |_| {}, &|| { asked.set(asked.get() + 1); asked.get() < 3 }).unwrap_err();
        assert_eq!((e.kind(), asked.get()), (io::ErrorKind::Interrupted, 3));
        assert!(all_in(&from));
        assert!(names(&to).is_empty());
        let _ = fs::remove_dir_all(d);
    }
}
