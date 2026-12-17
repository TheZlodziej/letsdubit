//! DUB-23: the app had another name before, and kept its data in folders
//! named after it (OLD_ID). On launch, an old folder is renamed to the new name, so
//! the profile, projects and settings come along.

use std::io;
use std::path::Path;

pub const OLD_ID: &str = "app.dubparty.desktop";
pub const ID: &str = "app.letsdubit.desktop";

/// Renames `<parent>/OLD_ID` to `<parent>/ID` when only the old one exists, and
/// points a `projects-folder.txt` that was inside the old folder at the new one.
/// Says whether it moved anything.
pub fn carry_over(parent: &Path) -> io::Result<bool> {
    let (old, new) = (parent.join(OLD_ID), parent.join(ID));
    if !old.is_dir() || new.exists() {
        return Ok(false);
    }
    std::fs::rename(&old, &new)?;
    let setting = new.join("projects-folder.txt");
    if let Ok(text) = std::fs::read_to_string(&setting) {
        if let Ok(rest) = Path::new(text.trim()).strip_prefix(&old) {
            std::fs::write(&setting, new.join(rest).display().to_string())?;
        }
    }
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scratch(name: &str) -> std::path::PathBuf {
        let d = std::env::temp_dir().join(format!("letsdubit-carry-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn moves_the_old_folder_and_its_projects_folder_setting() {
        let p = scratch("move");
        let old = p.join(OLD_ID);
        std::fs::create_dir_all(old.join("projects").join("a")).unwrap();
        std::fs::write(old.join("profile.json"), "{}").unwrap();
        std::fs::write(
            old.join("projects-folder.txt"),
            old.join("projects").display().to_string(),
        )
        .unwrap();
        assert!(carry_over(&p).unwrap());
        let new = p.join(ID);
        assert!(!old.exists());
        assert!(new.join("profile.json").exists() && new.join("projects").join("a").exists());
        assert_eq!(
            std::fs::read_to_string(new.join("projects-folder.txt")).unwrap(),
            new.join("projects").display().to_string()
        );
        let _ = std::fs::remove_dir_all(p);
    }

    #[test]
    fn leaves_a_projects_folder_elsewhere_alone() {
        let p = scratch("elsewhere");
        std::fs::create_dir_all(p.join(OLD_ID)).unwrap();
        std::fs::write(p.join(OLD_ID).join("projects-folder.txt"), "D:\\Dubs").unwrap();
        assert!(carry_over(&p).unwrap());
        assert_eq!(
            std::fs::read_to_string(p.join(ID).join("projects-folder.txt")).unwrap(),
            "D:\\Dubs"
        );
        let _ = std::fs::remove_dir_all(p);
    }

    #[test]
    fn never_overwrites_a_new_folder_and_does_nothing_without_an_old_one() {
        let p = scratch("both");
        assert!(!carry_over(&p).unwrap());
        std::fs::create_dir_all(p.join(OLD_ID)).unwrap();
        std::fs::create_dir_all(p.join(ID)).unwrap();
        std::fs::write(p.join(ID).join("profile.json"), "new").unwrap();
        assert!(!carry_over(&p).unwrap());
        assert!(p.join(OLD_ID).exists());
        assert_eq!(
            std::fs::read_to_string(p.join(ID).join("profile.json")).unwrap(),
            "new"
        );
        let _ = std::fs::remove_dir_all(p);
    }
}
