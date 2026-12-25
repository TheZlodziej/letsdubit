//! One running copy of the app for each data folder (DUB-124): two copies would work on the same projects without
//! knowing of each other. The first holds a lock in the folder and listens on this computer only; a later one hands
//! it the files it was opened with.

use letsdubit_core::ports::Random;
use std::fs::File;
use std::io::{self, Read, Write};
use std::net::{Ipv4Addr, Shutdown, TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

const LOCK: &str = "open.lock";
/// Where the first copy listens: `<port> <word>`. Only who can read this file can talk to it.
const ADDRESS: &str = "open.txt";
/// How long a later copy waits for a first one that is starting or closing.
const PATIENCE: Duration = Duration::from_secs(10);
/// How long either side waits for the other to say something.
const ANSWER: Duration = Duration::from_secs(2);
/// The most a later copy may send.
const MOST: u64 = 1 << 20;

/// This copy is the only one, until this is dropped or the app ends.
pub struct OnlyCopy {
    _lock: File,
    address: PathBuf,
    word: String,
    listener: TcpListener,
}

/// Makes this the only copy that uses the folder `data`. `None`: another one is, and it was handed `files`.
pub fn claim(data: &Path, files: &[String], random: &mut impl Random) -> io::Result<Option<OnlyCopy>> {
    claim_within(PATIENCE, data, files, random)
}

fn claim_within(patience: Duration, data: &Path, files: &[String], random: &mut impl Random) -> io::Result<Option<OnlyCopy>> {
    std::fs::create_dir_all(data)?;
    let address = data.join(ADDRESS);
    let lock = File::options().write(true).create(true).truncate(false).open(data.join(LOCK))?;
    let start = Instant::now();
    loop {
        match lock.try_lock() {
            Ok(()) => break,
            Err(std::fs::TryLockError::Error(e)) => return Err(e),
            Err(std::fs::TryLockError::WouldBlock) => {}
        }
        // It may be just starting, with no address yet, or closing, and then this one takes its place.
        let left = patience.saturating_sub(start.elapsed());
        if hand_over(&address, files, left.max(Duration::from_millis(100))).is_ok() || start.elapsed() >= patience {
            return Ok(None);
        }
        std::thread::sleep(Duration::from_millis(100));
    }
    let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0))?;
    let mut bytes = [0; 16];
    random.fill(&mut bytes);
    let word: String = bytes.iter().map(|b| format!("{b:02x}")).collect();
    // A new file: one that is there keeps its own rights.
    let _ = std::fs::remove_file(&address);
    private(&address)?.write_all(format!("{} {word}", listener.local_addr()?.port()).as_bytes())?;
    Ok(Some(OnlyCopy { _lock: lock, address, word, listener }))
}

/// Makes a file only this user can read (on Windows the user's folders are).
fn private(path: &Path) -> io::Result<File> {
    let mut o = File::options();
    o.write(true).create_new(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut o, 0o600);
    o.open(path)
}

/// `patience`: a first copy that is still starting answers late. Sent again, the files would open twice.
fn hand_over(address: &Path, files: &[String], patience: Duration) -> io::Result<()> {
    let text = std::fs::read_to_string(address)?;
    let (port, word) = text.split_once(' ').ok_or(io::ErrorKind::InvalidData)?;
    let port: u16 = port.parse().map_err(|_| io::ErrorKind::InvalidData)?;
    let mut to = TcpStream::connect_timeout(&(Ipv4Addr::LOCALHOST, port).into(), ANSWER)?;
    to.set_read_timeout(Some(patience))?;
    to.write_all(std::iter::once(word).chain(files.iter().map(String::as_str)).collect::<Vec<_>>().join("\0").as_bytes())?;
    to.shutdown(Shutdown::Write)?;
    let mut answer = [0; 2];
    to.read_exact(&mut answer)
}

impl OnlyCopy {
    /// Calls `opened` with the files of each later copy, which may be none, on a thread of its own.
    pub fn listen(&self, opened: impl Fn(Vec<String>) + Send + 'static) -> io::Result<()> {
        let (listener, word) = (self.listener.try_clone()?, self.word.clone());
        std::thread::spawn(move || {
            for from in listener.incoming().flatten() {
                if let Ok(files) = heard(from, &word) {
                    opened(files);
                }
            }
        });
        Ok(())
    }

    /// This copy is closing: one started now isn't handed over to it, but waits and takes its place.
    pub fn closing(&self) {
        let _ = std::fs::remove_file(&self.address);
    }
}

fn heard(mut from: TcpStream, word: &str) -> io::Result<Vec<String>> {
    from.set_read_timeout(Some(ANSWER))?;
    let mut said = String::new();
    (&from).take(MOST).read_to_string(&mut said)?;
    let mut said = said.split('\0').map(str::to_string);
    if said.next().as_deref() != Some(word) {
        return Err(io::ErrorKind::PermissionDenied.into());
    }
    from.write_all(b"ok")?;
    Ok(said.collect())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc;

    struct Count(u8);
    impl Random for Count {
        fn fill(&mut self, buf: &mut [u8]) {
            self.0 += 1;
            buf.fill(self.0);
        }
    }

    fn folder(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("letsdubit-one-copy-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        d
    }

    #[test]
    fn a_second_copy_hands_its_files_to_the_first_and_doesnt_start() {
        let data = folder("second");
        let first = claim(&data, &[], &mut Count(0)).unwrap().expect("the first starts");
        let (tx, rx) = mpsc::channel();
        first.listen(move |files| tx.send(files).unwrap()).unwrap();
        let files = ["/home/j/Zoë's dub.dubit".to_string(), "C:\\b.dubit".to_string()];
        assert!(claim(&data, &files, &mut Count(1)).unwrap().is_none());
        assert_eq!(rx.recv_timeout(ANSWER).unwrap(), files);
        assert!(claim(&data, &[], &mut Count(1)).unwrap().is_none());
        assert_eq!(rx.recv_timeout(ANSWER).unwrap(), Vec::<String>::new(), "started without a file: only comes to the front");
        let _ = std::fs::remove_dir_all(&data);
    }

    /// Jakub's test apps, each with a data folder of its own, are open side by side.
    #[test]
    fn copies_with_their_own_data_folders_run_side_by_side() {
        let (a, b) = (folder("side-a"), folder("side-b"));
        let one = claim(&a, &[], &mut Count(0)).unwrap();
        let two = claim(&b, &[], &mut Count(0)).unwrap();
        assert!(one.is_some() && two.is_some());
        let _ = (std::fs::remove_dir_all(&a), std::fs::remove_dir_all(&b));
    }

    /// An update starts the new version while the old one is still closing.
    #[test]
    fn a_copy_started_while_the_first_closes_takes_its_place() {
        let data = folder("next");
        let first = claim(&data, &[], &mut Count(0)).unwrap().unwrap();
        first.listen(|_| panic!("nothing is handed to a closing copy")).unwrap();
        first.closing();
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(300));
            drop(first);
        });
        assert!(claim(&data, &["a.dubit".into()], &mut Count(1)).unwrap().is_some());
        let _ = std::fs::remove_dir_all(&data);
    }

    #[test]
    fn two_never_run_even_when_the_first_doesnt_answer() {
        let data = folder("silent");
        // It never listens: the connection opens, but nobody says ok.
        let _first = claim(&data, &[], &mut Count(0)).unwrap().unwrap();
        assert!(claim_within(Duration::ZERO, &data, &[], &mut Count(1)).unwrap().is_none());
        let _ = std::fs::remove_dir_all(&data);
    }

    #[test]
    fn who_doesnt_know_the_word_is_not_heard() {
        let data = folder("word");
        let first = claim(&data, &[], &mut Count(0)).unwrap().unwrap();
        let (tx, rx) = mpsc::channel();
        first.listen(move |files| tx.send(files).unwrap()).unwrap();
        let port = first.listener.local_addr().unwrap().port();
        let mut to = TcpStream::connect((Ipv4Addr::LOCALHOST, port)).unwrap();
        to.write_all(b"guess\0/etc/passwd.dubit").unwrap();
        to.shutdown(Shutdown::Write).unwrap();
        assert!(rx.recv_timeout(Duration::from_millis(300)).is_err());
        #[cfg(unix)]
        assert_eq!(std::os::unix::fs::PermissionsExt::mode(&std::fs::metadata(data.join(ADDRESS)).unwrap().permissions()) & 0o077, 0);
        let _ = std::fs::remove_dir_all(&data);
    }
}
