//! Moving the projects to another folder (Jakub, 19 Dec 22:13): a rename on the same drive, a copy to another one.
//! The originals stay until `finish`, so a failure or a crash never loses a project.

use std::io;
use std::path::{Path, PathBuf};

/// Projects now in the new folder: `finish` once the app uses it, or `undo`.
#[derive(Debug, Default)]
#[allow(dead_code)]
pub struct Moved {
    /// Where each was and where it is.
    dirs: Vec<(PathBuf, PathBuf)>,
    copied: bool,
}

impl Moved {
    /// Deletes the originals of copied projects. False when some couldn't be deleted.
    pub fn finish(self) -> bool {
        false
    }

    /// Puts everything back as it was.
    pub fn undo(self) {}
}

/// Moves every project in `from` to `to`; `progress` hears the percent. Other files stay where they are.
pub fn move_projects(from: &Path, to: &Path, progress: &mut dyn FnMut(u8)) -> io::Result<Moved> {
    move_with(from, to, &|a, b| std::fs::rename(a, b), progress)
}

fn move_with(_from: &Path, _to: &Path, _rename: &dyn Fn(&Path, &Path) -> io::Result<()>, _progress: &mut dyn FnMut(u8)) -> io::Result<Moved> {
    Ok(Moved::default())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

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
        let moved = move_projects(&from, &to, &mut |_| {}).unwrap();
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
        let moved = move_with(&from, &to, &other_drive, &mut |p| heard.push(p)).unwrap();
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
            let moved = if copy { move_with(&from, &to, &other_drive, &mut |_| {}) } else { move_projects(&from, &to, &mut |_| {}) }.unwrap();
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
        let moved = move_with(&from, &to, &|a, b| if a.ends_with("p2") { Err(io::ErrorKind::PermissionDenied.into()) } else { fs::rename(a, b) }, &mut |_| {}).unwrap();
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
        assert!(move_projects(&from, &to, &mut |_| {}).is_err());
        assert!(move_projects(&from, &from.join("p1").join("inside"), &mut |_| {}).is_err());
        assert!(all_in(&from));
        assert_eq!(names(&to), vec!["p2"]);
        assert_eq!(fs::read(to.join("p2").join("letsdubit.json")).unwrap(), b"another");
        let _ = fs::remove_dir_all(d);
    }

    #[test]
    fn the_same_folder_again_changes_nothing() {
        let (d, from, _) = scratch("again");
        assert!(move_projects(&from, &from, &mut |_| {}).unwrap().finish());
        assert!(all_in(&from));
        let _ = fs::remove_dir_all(d);
    }
}
