//! Each game in a temp folder of its own (DUB-79): `letsdubit-game-<uuid>/` with `game.json` (its project and takes),
//! `takes/<line>-<number>.wav`, the recordings as they were made in `takes/raw/`, and `without-<character>.wav`. The folder goes with the game.

use crate::read_id;
use letsdubit_core::id::Id;
use letsdubit_core::ports::TakeStore;
use letsdubit_core::take::{Take, Takes};
use letsdubit_versioned_json::{write_whole, Versions};
use serde::{Deserialize, Serialize};
use std::fs::File;
use letsdubit_protocol::chunk::Source;
use std::io::{self, Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

const PREFIX: &str = "letsdubit-game-";
/// Locked while the game is on, so another copy of the app doesn't take the folder for a leftover.
const LOCK: &str = "open.lock";
const GAME: Versions = Versions(&[]);
const STAGE: Versions = Versions(&[]);

#[derive(Serialize, Deserialize)]
struct StoredGame {
    project: String,
    takes: Vec<StoredTake>,
    previous: Vec<StoredTake>,
    later: Vec<String>,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct StoredTake {
    line: String,
    number: u32,
    start_ms: u64,
    length_ms: u64,
    offset_ms: i64,
    kept: bool,
    line_start_ms: u64,
    line_end_ms: u64,
    normalized: bool,
}

impl StoredTake {
    fn of(t: &Take) -> Self {
        Self { line: t.line.to_string(), number: t.number, start_ms: t.start_ms, length_ms: t.length_ms, offset_ms: t.offset_ms, kept: t.kept, line_start_ms: t.line_start_ms, line_end_ms: t.line_end_ms, normalized: t.normalized }
    }

    fn take(&self) -> io::Result<Take> {
        Ok(Take { line: read_id(&self.line)?, number: self.number, start_ms: self.start_ms, length_ms: self.length_ms, offset_ms: self.offset_ms, kept: self.kept, line_start_ms: self.line_start_ms, line_end_ms: self.line_end_ms, normalized: self.normalized })
    }
}

/// Makes a folder only this user can read: the temp folder can be everyone's (on Windows it is the user's own).
fn make_private(dir: &Path) -> io::Result<()> {
    #[cfg(unix)]
    return std::os::unix::fs::DirBuilderExt::mode(&mut std::fs::DirBuilder::new(), 0o700).create(dir);
    #[cfg(not(unix))]
    std::fs::create_dir(dir)
}

fn id_of(dir: &Path) -> Option<Id> {
    Id::parse(dir.file_name()?.to_str()?.strip_prefix(PREFIX)?)
}

/// A game's folder. It is deleted when this is dropped.
pub struct GameFolder {
    dir: PathBuf,
    project: String,
    lock: Option<File>,
    /// The folder stays when this is dropped.
    kept: bool,
}

/// How far a game is that is played alone.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Stage {
    /// Its Result is open, not Record.
    pub ended: bool,
    /// As its takes are now.
    pub exported: bool,
}

impl GameFolder {
    /// Makes the folder of a new game of `project` in `temp`.
    pub fn start(temp: &Path, id: &Id, project: &str) -> io::Result<Self> {
        let dir = temp.join(format!("{PREFIX}{id}"));
        make_private(&dir)?;
        // From here on a failure drops it, which deletes the folder.
        let mut game = Self { dir, project: project.into(), lock: None, kept: false };
        let lock = File::create(game.dir.join(LOCK))?;
        lock.lock()?;
        game.lock = Some(lock);
        game.save_takes(&Takes::default())?;
        Ok(game)
    }

    /// Goes on with the game a crash left in `temp`, unless another copy of the app has it (DUB-148).
    pub fn resume(temp: &Path, id: &Id) -> io::Result<Self> {
        let dir = temp.join(format!("{PREFIX}{id}"));
        // Not a link to a folder elsewhere.
        if !std::fs::symlink_metadata(&dir)?.is_dir() {
            return Err(io::ErrorKind::NotADirectory.into());
        }
        let lock = File::create(dir.join(LOCK))?;
        lock.try_lock()?;
        let project = GAME.load::<StoredGame>(&dir.join("game.json"))?.ok_or(io::ErrorKind::NotFound)?.project;
        Ok(Self { dir, project, lock: Some(lock), kept: false })
    }

    /// Lets go of the folder without deleting it.
    pub fn leave(mut self) {
        self.lock = None;
        self.kept = true;
    }

    pub fn has_stage(&self) -> bool {
        self.dir.join("stage.json").exists()
    }

    /// How far the game is, for after a crash (DUB-151).
    pub fn stage(&self) -> Stage {
        STAGE.load(&self.dir.join("stage.json")).ok().flatten().unwrap_or_default()
    }

    pub fn set_stage(&self, stage: Stage) -> io::Result<()> {
        STAGE.save(&self.dir.join("stage.json"), &stage)
    }

    /// The id its folder is named with.
    pub fn id(&self) -> Option<Id> {
        id_of(&self.dir)
    }

    pub fn folder(&self) -> &Path {
        &self.dir
    }

    /// The project played.
    pub fn project(&self) -> &str {
        &self.project
    }

    /// Where a line's take with this number is kept.
    pub fn take_path(&self, line: &Id, number: u32) -> PathBuf {
        self.dir.join("takes").join(format!("{line}-{number}.wav"))
    }

    /// Where the sound without this character's voice is kept, to dub them over (DUB-110).
    pub fn without_path(&self, character: &Id) -> PathBuf {
        self.dir.join(format!("without-{character}.wav"))
    }

    /// The recording as it was made, before its loudness was matched (DUB-64).
    fn raw_take_path(&self, line: &Id, number: u32) -> PathBuf {
        self.dir.join("takes").join("raw").join(format!("{line}-{number}.wav"))
    }
}

/// A file in a game's folder, sent to the players a piece at a time (DUB-119). It's deleted when this is dropped; the
/// game's folder stays until then.
pub struct GameFile {
    file: Option<Mutex<File>>,
    path: PathBuf,
    size: u64,
    _game: Arc<GameFolder>,
}

impl GameFile {
    /// Makes a new file in the game's folder and has `write` fill it.
    pub fn write(game: Arc<GameFolder>, write: impl FnOnce(&mut File) -> io::Result<()>) -> io::Result<Self> {
        let (mut file, path) = (1..)
            .map(|n| game.dir.join(format!("sent-{n}")))
            .find_map(|path| match File::options().read(true).write(true).create_new(true).open(&path) {
                Err(e) if e.kind() == io::ErrorKind::AlreadyExists => None,
                made => Some(made.map(|f| (f, path))),
            })
            .expect("the numbers don't end")?;
        let written = write(&mut file).and_then(|()| file.metadata());
        // Made here, so a file that couldn't be written whole is deleted too.
        let mut made = Self { file: Some(Mutex::new(file)), path, size: 0, _game: game };
        made.size = written?.len();
        Ok(made)
    }
}

impl Source for GameFile {
    fn size(&self) -> u64 {
        self.size
    }

    fn read(&self, at: u64, len: usize) -> io::Result<Vec<u8>> {
        let mut file = self.file.as_ref().ok_or(io::ErrorKind::NotFound)?.lock().unwrap_or_else(|e| e.into_inner());
        file.seek(SeekFrom::Start(at))?;
        let mut part = vec![0; len];
        file.read_exact(&mut part)?;
        Ok(part)
    }
}

impl Drop for GameFile {
    fn drop(&mut self) {
        // Windows can't delete a file that is open.
        self.file = None;
        let _ = std::fs::remove_file(&self.path);
    }
}

impl Drop for GameFolder {
    fn drop(&mut self) {
        // Windows can't delete a file that is open.
        self.lock = None;
        // What can't be deleted now is a leftover for the next start.
        if !self.kept {
            let _ = std::fs::remove_dir_all(&self.dir);
        }
    }
}

/// The free room, in bytes, on the disk `folder` is on (DUB-148).
pub fn free_room(folder: &Path) -> io::Result<u64> {
    fs4::available_space(folder)
}

/// The games a crash left in `temp` whose takes aren't exported yet, the last one first (DUB-151). The folders of others
/// are deleted; not `party`'s, whose party may still be open (DUB-148).
pub fn left_games(temp: &Path, party: Option<Id>) -> Vec<Id> {
    let Ok(entries) = std::fs::read_dir(temp) else { return vec![] };
    let mut left = Vec::new();
    for entry in entries.flatten() {
        let Some(id) = id_of(&entry.path()).filter(|id| Some(*id) != party) else { continue };
        // Not a link to a folder elsewhere.
        if !entry.file_type().is_ok_and(|t| t.is_dir()) {
            continue;
        }
        let Ok(lock) = File::create(entry.path().join(LOCK)) else { continue };
        if lock.try_lock().is_err() {
            continue;
        }
        drop(lock);
        match GameFolder::resume(temp, &id) {
            Ok(game) if !game.stage().exported && game.load_takes().is_ok_and(|t| !t.takes.is_empty()) => {
                left.push((entry.path().join("game.json").metadata().and_then(|m| m.modified()).ok(), id));
                game.leave();
            }
            // Dropped, it's deleted.
            Ok(_) => {}
            Err(_) => {
                let _ = std::fs::remove_dir_all(entry.path());
            }
        }
    }
    left.sort_by(|a, b| b.cmp(a));
    left.into_iter().map(|(_, id)| id).collect()
}

impl TakeStore for GameFolder {
    fn load_takes(&self) -> io::Result<Takes> {
        let Some(s) = GAME.load::<StoredGame>(&self.dir.join("game.json"))? else { return Ok(Takes::default()) };
        Ok(Takes {
            takes: s.takes.iter().map(StoredTake::take).collect::<io::Result<_>>()?,
            previous: s.previous.iter().map(StoredTake::take).collect::<io::Result<_>>()?,
            later: s.later.iter().map(|l| read_id(l)).collect::<io::Result<_>>()?,
        })
    }

    fn save_takes(&self, takes: &Takes) -> io::Result<()> {
        let s = StoredGame {
            project: self.project.clone(),
            takes: takes.takes.iter().map(StoredTake::of).collect(),
            previous: takes.previous.iter().map(StoredTake::of).collect(),
            later: takes.later.iter().map(Id::to_string).collect(),
        };
        GAME.save(&self.dir.join("game.json"), &s)
    }

    fn write_take_audio(&self, line: &Id, number: u32, wav: &[u8]) -> io::Result<()> {
        write_whole(&self.take_path(line, number), wav)
    }

    fn write_raw_take_audio(&self, line: &Id, number: u32, wav: &[u8]) -> io::Result<()> {
        write_whole(&self.raw_take_path(line, number), wav)
    }

    fn read_raw_take_audio(&self, line: &Id, number: u32) -> io::Result<Vec<u8>> {
        std::fs::read(self.raw_take_path(line, number))
    }

    fn remove_take_audio(&self, line: &Id, number: u32) -> io::Result<()> {
        for path in [self.take_path(line, number), self.raw_take_path(line, number)] {
            match std::fs::remove_file(path) {
                Err(e) if e.kind() == io::ErrorKind::NotFound => {}
                r => r?,
            }
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scratch(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("letsdubit-games-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    fn id(n: u32) -> Id {
        Id::parse(&format!("00000000-0000-4000-8000-{n:012}")).unwrap()
    }

    // DUB-119: what goes to the players is read from the disk, not held in memory.
    #[test]
    fn a_file_to_send_is_deleted_with_what_reads_it() {
        use std::io::Write;
        let temp = scratch("sent");
        let game = Arc::new(GameFolder::start(&temp, &id(1), "p1").unwrap());
        let dir = game.folder().to_path_buf();
        let one = GameFile::write(game.clone(), |f| f.write_all(b"0123456789")).unwrap();
        let two = GameFile::write(game.clone(), |f| f.write_all(b"ab")).unwrap();
        assert_eq!((one.size(), one.read(3, 4).unwrap(), two.read(0, 2).unwrap()), (10, b"3456".to_vec(), b"ab".to_vec()));
        assert!(one.read(8, 4).is_err());
        let files = || std::fs::read_dir(&dir).map(|d| d.flatten().filter(|e| e.file_name().to_string_lossy().starts_with("sent-")).count()).unwrap_or(0);
        assert!(GameFile::write(game.clone(), |_| Err(io::Error::other("the disk is full"))).is_err());
        assert_eq!(files(), 2, "half a file isn't left");
        drop(two);
        assert_eq!(files(), 1);
        drop(game);
        assert!(dir.exists(), "the folder stays for the file");
        drop(one);
        assert!(!dir.exists());
        let _ = std::fs::remove_dir_all(temp);
    }

    /// Jakub, 22 Dec 04:04: "I'd rather each game had it's own uuid and the game's file and metadata would be stored in
    /// there. It should be stored in temp and removed once the game ends."
    #[test]
    fn a_game_keeps_its_takes_in_a_folder_named_with_its_id_until_it_ends() {
        let temp = scratch("keeps");
        let game = GameFolder::start(&temp, &id(1), "p1").unwrap();
        let dir = temp.join(format!("letsdubit-game-{}", id(1)));
        assert_eq!((game.folder(), game.project()), (dir.as_path(), "p1"));
        assert_eq!(game.load_takes().unwrap(), Takes::default(), "a game starts clean");
        let l = id(7);
        let t = Takes {
            takes: vec![Take { line: l, number: 2, start_ms: 10_000, length_ms: 3_000, offset_ms: -100, kept: true, line_start_ms: 10_000, line_end_ms: 12_000, normalized: true }],
            previous: vec![Take { line: l, number: 1, start_ms: 10_100, length_ms: 2_000, offset_ms: 200, kept: false, line_start_ms: 10_000, line_end_ms: 12_000, normalized: false }],
            later: vec![id(8)],
        };
        game.save_takes(&t).unwrap();
        assert_eq!(game.load_takes().unwrap(), t);
        let json = std::fs::read_to_string(dir.join("game.json")).unwrap();
        assert!(json.contains("\"project\": \"p1\"") && json.contains("\"offsetMs\": -100") && json.contains("\"version\": 1"), "{json}");
        game.write_raw_take_audio(&l, 2, b"RIFF-raw").unwrap();
        game.write_take_audio(&l, 2, b"RIFF1").unwrap();
        // DUB-93: the previous take's recording stays beside it.
        game.write_take_audio(&l, 1, b"RIFF-before").unwrap();
        game.write_take_audio(&l, 2, b"RIFF2").unwrap();
        assert_eq!(game.take_path(&l, 2), dir.join("takes").join(format!("{l}-2.wav")));
        assert_eq!(std::fs::read(game.take_path(&l, 2)).unwrap(), b"RIFF2");
        // DUB-64: the recording as it was made stays beside it, for Normalize loudness to go off again.
        assert_eq!(game.read_raw_take_audio(&l, 2).unwrap(), b"RIFF-raw");
        game.remove_take_audio(&l, 2).unwrap();
        assert!(!game.take_path(&l, 2).exists() && game.read_raw_take_audio(&l, 2).is_err(), "both go");
        assert_eq!(std::fs::read(game.take_path(&l, 1)).unwrap(), b"RIFF-before");
        game.remove_take_audio(&l, 2).unwrap();
        drop(game);
        assert!(!dir.exists(), "the folder goes with the game");
        let _ = std::fs::remove_dir_all(temp);
    }

    /// Jakub, 25 Dec: "it didnt remember my character assignment or didnt resume the game so what's the point of it?"
    #[test]
    fn a_game_a_crash_left_is_gone_on_with() {
        let temp = scratch("resume");
        let game = GameFolder::start(&temp, &id(1), "p1").unwrap();
        assert!(GameFolder::resume(&temp, &id(1)).is_err(), "another copy of the app has it");
        let take = Take { line: id(7), number: 1, start_ms: 0, length_ms: 1_000, offset_ms: 0, kept: true, line_start_ms: 0, line_end_ms: 1_000, normalized: false };
        let takes = Takes { takes: vec![take], ..Takes::default() };
        game.save_takes(&takes).unwrap();
        game.write_take_audio(&id(7), 1, b"RIFF").unwrap();
        let dir = game.folder().to_path_buf();
        // The app crashes: the system lets go of the lock, and nothing is deleted.
        let mut game = std::mem::ManuallyDrop::new(game);
        game.lock = None;
        let game = GameFolder::resume(&temp, &id(1)).unwrap();
        assert_eq!((game.id(), game.project(), game.load_takes().unwrap()), (Some(id(1)), "p1", takes));
        assert_eq!(std::fs::read(game.take_path(&id(7), 1)).unwrap(), b"RIFF");
        drop(game);
        assert!(!dir.exists(), "it goes when it's over, as any other");
        assert!(GameFolder::resume(&temp, &id(1)).is_err());
        let _ = std::fs::remove_dir_all(temp);
    }

    /// Jakub, 25 Dec: "yes local and singleplayers should survive too."
    #[test]
    fn games_with_takes_that_arent_exported_survive_a_crash() {
        let temp = scratch("left");
        let take = Take { line: id(7), number: 1, start_ms: 0, length_ms: 1_000, offset_ms: 0, kept: false, line_start_ms: 0, line_end_ms: 1_000, normalized: false };
        let crashed = |n: u32, takes: bool, stage: Option<Stage>| {
            let game = GameFolder::start(&temp, &id(n), "p1").unwrap();
            if takes {
                game.save_takes(&Takes { takes: vec![take.clone()], ..Takes::default() }).unwrap();
            }
            if let Some(s) = stage {
                game.set_stage(s).unwrap();
            }
            let when = std::time::SystemTime::UNIX_EPOCH + std::time::Duration::from_secs(1_000 * u64::from(n));
            File::options().write(true).open(game.folder().join("game.json")).unwrap().set_modified(when).unwrap();
            game.leave();
        };
        let ended = Stage { ended: true, exported: false };
        crashed(1, true, None);
        crashed(2, true, Some(ended));
        crashed(3, true, Some(Stage { ended: true, exported: true }));
        crashed(4, false, None);
        assert_eq!(left_games(&temp, None), vec![id(2), id(1)], "the last one first");
        // Nobody answered: they are there at the next start too.
        assert_eq!(left_games(&temp, Some(id(1))), vec![id(2)]);
        assert!(!temp.join(format!("letsdubit-game-{}", id(3))).exists() && !temp.join(format!("letsdubit-game-{}", id(4))).exists());
        let game = GameFolder::resume(&temp, &id(2)).unwrap();
        assert_eq!(game.stage(), ended);
        // One that is played isn't left.
        assert_eq!(left_games(&temp, None), vec![id(1)]);
        drop(game);
        assert_eq!(left_games(&temp, None), vec![id(1)]);
        let _ = std::fs::remove_dir_all(temp);
    }

    #[cfg(unix)]
    #[test]
    fn only_the_user_can_open_a_games_folder() {
        use std::os::unix::fs::PermissionsExt;
        let temp = scratch("mode");
        let game = GameFolder::start(&temp, &id(1), "p1").unwrap();
        assert_eq!(std::fs::metadata(game.folder()).unwrap().permissions().mode() & 0o777, 0o700);
        drop(game);
        let _ = std::fs::remove_dir_all(temp);
    }

    /// The app crashed during a game; and another copy of the app has a game open.
    #[test]
    fn leftover_games_are_deleted_but_not_open_ones_or_anything_else() {
        let temp = scratch("leftovers");
        let open = GameFolder::start(&temp, &id(1), "p1").unwrap();
        let left = temp.join(format!("letsdubit-game-{}", id(2)));
        std::fs::create_dir_all(left.join("takes")).unwrap();
        std::fs::write(left.join(LOCK), b"").unwrap();
        std::fs::write(left.join("takes").join("a.wav"), b"RIFF").unwrap();
        let others = [temp.join("letsdubit-game-notes"), temp.join(id(3).to_string())];
        for o in &others {
            std::fs::create_dir_all(o).unwrap();
        }
        // DUB-148: the game of a party that may still be open stays.
        assert_eq!(left_games(&temp, Some(id(2))), vec![]);
        assert!(left.exists());
        assert_eq!(left_games(&temp, None), vec![]);
        assert!(!left.exists());
        assert!(open.folder().join("game.json").exists());
        assert!(others.iter().all(|o| o.exists()));
        drop(open);
        let _ = std::fs::remove_dir_all(temp);
    }
}
