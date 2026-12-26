//! Project files (DUB-52): a project's folder packed into one zip and back, a file at a time.

use crate::{ProjectFolder, Stored, FILE, PROJECT};
use letsdubit_core::ports::{ProjectFiles, ProjectStore};
use letsdubit_core::project::Project;
use letsdubit_core::zip::{read_each, read_first, ZipWriter};
use std::io;
use std::path::{Path, PathBuf};

/// Every file under `dir`, as names relative to it with `/`, sorted.
fn files_in(dir: &Path) -> io::Result<Vec<String>> {
    let mut out = vec![];
    let mut todo = vec![PathBuf::new()];
    while let Some(rel) = todo.pop() {
        for entry in std::fs::read_dir(dir.join(&rel))? {
            let entry = entry?;
            let path = rel.join(entry.file_name());
            if entry.file_type()?.is_dir() {
                todo.push(path);
            } else {
                out.push(path.iter().map(|p| p.to_string_lossy()).collect::<Vec<_>>().join("/"));
            }
        }
    }
    out.sort();
    Ok(out)
}

fn not_a_project(why: &str) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, why.to_string())
}

/// A project file's letsdubit.json. One with a length that can't be true is refused (DUB-160).
fn stored(json: &[u8]) -> io::Result<Stored> {
    let s: Stored = PROJECT.read(json)?;
    if crate::length_fits(&s) { Ok(s) } else { Err(io::Error::other("That project file is damaged: its video can't be longer than 24 hours")) }
}

impl ProjectFolder {
    fn unpack_into(&self, from: &Path, part: &Path, id: &str) -> io::Result<Project> {
        let mut zip = io::BufReader::new(std::fs::File::open(from)?);
        read_each(&mut zip, |name, data| {
            let to = part.join(name);
            std::fs::create_dir_all(to.parent().unwrap_or(part))?;
            io::copy(data, &mut io::BufWriter::new(std::fs::File::create(to)?))?;
            Ok(())
        })?;
        let text = std::fs::read(part.join(FILE)).map_err(|_| not_a_project("no letsdubit.json"))?;
        let mut s = stored(&text)?;
        // A project's video sits in its folder; anything else isn't one the app exported.
        if s.video.is_absolute() || s.video.components().any(|c| !matches!(c, std::path::Component::Normal(_))) {
            return Err(not_a_project("the video isn't in the project"));
        }
        // One whose script can't be read couldn't be opened once it's in.
        let folder = part.file_name().unwrap_or_default().to_string_lossy();
        self.load_script(&folder)?;
        // It remembers the project it was first exported from, so importing it again asks first.
        s.origin = Some(s.origin.take().unwrap_or(std::mem::take(&mut s.id)));
        s.id = id.into();
        std::fs::write(part.join(FILE), PROJECT.write(&s)?)?;
        crate::drop_old_sounds_in(part, std::time::SystemTime::now());
        Ok(s.into_project(&self.folder_of(id)))
    }
}

impl ProjectFiles for ProjectFolder {
    fn pack(&self, id: &str, to: &Path, keep: &dyn Fn(&str) -> bool) -> io::Result<()> {
        let dir = self.folder_of(crate::safe(id)?);
        let mut names = files_in(&dir)?;
        // letsdubit.json first: an import reads it alone to see whether the project is there already.
        names.sort_by_key(|n| n != FILE);
        // Written beside it and renamed, so a failed export never leaves half a file under its name.
        let tmp = to.with_extension("dubit.tmp");
        let written = (|| {
            let mut zip = ZipWriter::new(io::BufWriter::new(std::fs::File::create(&tmp)?));
            for name in names.iter().filter(|n| keep(n)) {
                zip.add(name, &mut io::BufReader::new(std::fs::File::open(dir.join(name))?))?;
            }
            zip.finish()?.into_inner().map_err(|e| e.into_error())?.sync_all()
        })();
        match written {
            Ok(()) => std::fs::rename(&tmp, to),
            Err(e) => {
                let _ = std::fs::remove_file(&tmp);
                Err(e)
            }
        }
    }

    fn peek(&self, from: &Path) -> io::Result<Project> {
        let (name, json) = read_first(&mut io::BufReader::new(std::fs::File::open(from)?), 1 << 20)?;
        if name != FILE {
            return Err(not_a_project("letsdubit.json isn't first"));
        }
        let s = stored(&json)?;
        Ok(s.into_project(Path::new("")))
    }

    fn unpack(&self, from: &Path, id: &str) -> io::Result<Project> {
        let id = crate::safe(id)?;
        // A folder starting with a dot isn't listed, so a half-unpacked project never shows.
        let part = self.root().join(format!(".{id}.importing"));
        let _ = std::fs::remove_dir_all(&part);
        std::fs::create_dir_all(&part)?;
        let done = self.unpack_into(from, &part, id).and_then(|p| std::fs::rename(&part, self.folder_of(id)).map(|_| p));
        if done.is_err() {
            let _ = std::fs::remove_dir_all(&part);
        }
        done
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use letsdubit_core::project::ProjectState;
    use letsdubit_core::project_file::packed;

    fn scratch(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("letsdubit-pf-files-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        d
    }

    fn a_project(store: &ProjectFolder, id: &str) -> Project {
        let dir = store.folder_of(id);
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("original.mkv"), vec![7u8; 100_000]).unwrap();
        std::fs::write(dir.join("proxy.mp4"), b"proxy").unwrap();
        std::fs::write(dir.join("picture.jpg"), b"jpg").unwrap();
        std::fs::write(dir.join("without-v.wav"), b"RIFF").unwrap();
        let p = Project { id: id.into(), name: "Zoë".into(), source: "C:/videos/z.mkv".into(), video: dir.join("original.mkv"), length_ms: Some(5), edited_ms: 9, state: ProjectState::Ready, link: None, clip: None, origin: None, muted: vec![], find: None };
        store.save(&p).unwrap();
        std::fs::create_dir_all(dir.join("original")).unwrap();
        std::fs::write(dir.join("original").join("001.wav"), b"RIFF").unwrap();
        p
    }

    #[test]
    fn a_packed_project_unpacks_as_a_new_one_with_its_files() {
        let root = scratch("round");
        let store = ProjectFolder::new(root.join("projects"));
        let p = a_project(&store, "p1");
        let file = root.join("Zoë.dubit");
        store.pack("p1", &file, &packed).unwrap();
        assert!(!root.join("Zoë.dubit.tmp").exists());
        let got = store.unpack(&file, "p2").unwrap();
        assert_eq!(got, Project { id: "p2".into(), video: store.folder_of("p2").join("original.mkv"), origin: Some("p1".into()), ..p.clone() });
        assert_eq!(store.peek(&file).unwrap().id, "p1", "letsdubit.json comes first, read alone");
        // Exported again from the copy, it still names the first project.
        store.pack("p2", &root.join("again.dubit"), &packed).unwrap();
        assert_eq!(store.unpack(&root.join("again.dubit"), "p3").unwrap().origin.as_deref(), Some("p1"));
        let dir = store.folder_of("p2");
        assert_eq!(std::fs::read(dir.join("original.mkv")).unwrap(), vec![7u8; 100_000]);
        assert_eq!(std::fs::read(dir.join("original").join("001.wav")).unwrap(), b"RIFF");
        assert!(!dir.join("picture.jpg").exists(), "made again when it's needed");
        // DUB-110: a file exported before still holds them.
        store.pack("p1", &root.join("old.dubit"), &|_| true).unwrap();
        store.unpack(&root.join("old.dubit"), "p4").unwrap();
        assert!(!store.folder_of("p4").join("without-v.wav").exists(), "nothing uses it");
        store.remove("p4").unwrap();
        let mut ids: Vec<_> = store.list().unwrap().into_iter().map(|p| p.id).collect();
        ids.sort();
        assert_eq!(ids, ["p1", "p2", "p3"], "its letsdubit.json has its new id");
        assert_eq!(store.list().unwrap().into_iter().find(|p| p.id == "p2").unwrap().origin.as_deref(), Some("p1"), "kept in letsdubit.json");
        let _ = std::fs::remove_dir_all(root);
    }

    /// DUB-160 (finding 146): one that said it lasts 1,000 hours turned the window white.
    #[test]
    fn a_project_file_with_a_length_that_cant_be_true_is_refused_and_leaves_nothing_behind() {
        let root = scratch("long");
        let store = ProjectFolder::new(root.join("projects"));
        let file = root.join("long.dubit");
        for (hours, taken) in [(1_000, false), (24, true)] {
            let p = a_project(&store, "p1");
            store.save(&Project { length_ms: Some(hours * 3_600_000), ..p }).unwrap();
            store.pack("p1", &file, &packed).unwrap();
            store.remove("p1").unwrap();
            let said = |r: io::Result<Project>| r.map(|_| ()).map_err(|e| e.to_string().contains("damaged"));
            let want = if taken { Ok(()) } else { Err(true) };
            assert_eq!((said(store.peek(&file)), said(store.unpack(&file, "p9"))), (want, want), "{hours} hours");
            assert_eq!(std::fs::read_dir(root.join("projects")).unwrap().count(), usize::from(taken));
        }
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn a_file_that_isnt_a_project_leaves_nothing_behind() {
        let root = scratch("bad");
        let store = ProjectFolder::new(root.join("projects"));
        std::fs::create_dir_all(&root).unwrap();
        let junk = root.join("junk.dubit");
        std::fs::write(&junk, b"this is not a zip at all, honestly").unwrap();
        assert_eq!(store.unpack(&junk, "p9").unwrap_err().kind(), io::ErrorKind::InvalidData);
        let no_json = root.join("nojson.dubit");
        std::fs::write(&no_json, letsdubit_core::zip::zip(&[("a.txt".into(), b"x".to_vec())])).unwrap();
        assert_eq!(store.unpack(&no_json, "p9").unwrap_err().kind(), io::ErrorKind::InvalidData);
        assert_eq!(std::fs::read_dir(root.join("projects")).unwrap().count(), 0, "nothing is left behind");
        let _ = std::fs::remove_dir_all(root);
    }

    /// DUB-74: the app says to update instead of adding a project it can't open.
    #[test]
    fn a_project_file_from_a_newer_app_is_refused_and_leaves_nothing_behind() {
        let root = scratch("newer");
        let store = ProjectFolder::new(root.join("projects"));
        a_project(&store, "p1");
        for f in ["script.json", FILE] {
            std::fs::write(store.folder_of("p1").join(f), r#"{"version":99}"#).unwrap();
            let file = root.join("newer.dubit");
            store.pack("p1", &file, &packed).unwrap();
            assert_eq!(store.unpack(&file, "p2").unwrap_err().kind(), io::ErrorKind::Unsupported, "{f}");
            assert!(!store.folder_of("p2").exists());
        }
        assert_eq!(store.peek(&root.join("newer.dubit")).unwrap_err().kind(), io::ErrorKind::Unsupported);
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn a_half_unpacked_project_is_not_listed() {
        let root = scratch("dot");
        let store = ProjectFolder::new(&root);
        let p = a_project(&store, "p1");
        std::fs::rename(store.folder_of("p1"), root.join(".p1.importing")).unwrap();
        assert!(store.list().unwrap().is_empty());
        std::fs::rename(root.join(".p1.importing"), store.folder_of("p1")).unwrap();
        assert_eq!(store.list().unwrap(), vec![p]);
        let _ = std::fs::remove_dir_all(root);
    }
}
