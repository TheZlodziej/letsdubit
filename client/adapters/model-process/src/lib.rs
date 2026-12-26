//! The speech models in a process of their own (DUB-153). Speaker diarization can't be stopped halfway, and a model
//! that still ran while the app quit crashed it: ONNX Runtime was taken down under its own threads. The system can end
//! a process at any moment, so Stop does, and the app never has a model running in it.
//!
//! The app has a [`ModelProcess`], which starts the program it's given; that program calls [`serve`]. Each asks and
//! answers with one line of JSON, through the process's standard input and output.

use letsdubit_core::detect::{Turn, Word};
use letsdubit_core::ports::{Language, Progress, Separator, Speakers, SpeechToText, TwoVoices};
use letsdubit_core::work::news;
use serde::{Deserialize, Serialize};
use std::io::{self, BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::{mpsc, Mutex};
use std::time::Duration;

#[derive(Serialize, Deserialize)]
enum Ask {
    Languages,
    Words { wav: PathBuf, language: Option<String> },
    Turns { wav: PathBuf },
    Print { wav: PathBuf, spans: Vec<(u64, u64)> },
    Prints { wav: PathBuf, turns: Vec<(u64, u64, u32)> },
    Voices { sound: PathBuf, voices: PathBuf, background: PathBuf },
    /// `both`, `a` and `b` of each.
    Speakers { overlaps: Vec<(PathBuf, PathBuf, PathBuf)> },
}

/// A voice print, as the bits of its numbers: JSON has no NaN.
type Bits = Vec<u32>;

#[derive(Serialize, Deserialize)]
enum Answer {
    Percent(u8),
    Languages(Vec<(String, String)>),
    Words(Vec<(u64, u64, String)>),
    Turns(Vec<(u64, u64, u32)>),
    Print(Bits),
    Prints(Vec<Option<Bits>>),
    Done,
    /// The system's number for the error, when it has one (a full disk is told by it), and its text.
    Failed(Option<i32>, String),
}

fn bits(print: Vec<f32>) -> Bits {
    print.into_iter().map(f32::to_bits).collect()
}

fn print(bits: Bits) -> Vec<f32> {
    bits.into_iter().map(f32::from_bits).collect()
}

/// Answers the app until it's gone: the program a [`ModelProcess`] starts does nothing else.
pub fn serve(stt: &impl SpeechToText, speakers: &impl Speakers, separator: &impl Separator) {
    let (tx, asks) = mpsc::channel();
    std::thread::spawn(move || {
        for line in io::stdin().lock().lines().map_while(Result::ok) {
            if let Ok(ask) = serde_json::from_str(&line) {
                let _ = tx.send(ask);
            }
        }
        // The app closed, or crashed: nobody waits for the answer.
        end_now();
    });
    for ask in asks {
        let mut new = news();
        let answer = answer(ask, stt, speakers, separator, &mut |n| {
            if new(n) {
                say(&Answer::Percent(n));
            }
            true
        });
        say(&answer.unwrap_or_else(|e| Answer::Failed(e.raw_os_error(), e.to_string())));
    }
}

fn say(answer: &Answer) {
    let mut out = io::stdout().lock();
    let line = serde_json::to_string(answer).unwrap_or_default();
    let _ = writeln!(out, "{line}").and_then(|()| out.flush());
}

/// Ends this process without taking anything down first, as a model may be running.
fn end_now() -> ! {
    unsafe extern "C" {
        fn _exit(code: i32) -> !;
    }
    // SAFETY: it's in the C library of every system the app runs on, and may be called at any time.
    unsafe { _exit(0) }
}

fn answer(ask: Ask, stt: &impl SpeechToText, speakers: &impl Speakers, separator: &impl Separator, progress: Progress) -> io::Result<Answer> {
    Ok(match ask {
        Ask::Languages => Answer::Languages(stt.languages().into_iter().map(|l| (l.code, l.name)).collect()),
        Ask::Words { wav, language } => Answer::Words(stt.words(&wav, language.as_deref(), progress)?.into_iter().map(|w| (w.start_ms, w.end_ms, w.text)).collect()),
        Ask::Turns { wav } => Answer::Turns(speakers.turns(&wav, progress)?.into_iter().map(|t| (t.start_ms, t.end_ms, t.speaker)).collect()),
        Ask::Print { wav, spans } => Answer::Print(bits(speakers.print(&wav, &spans)?)),
        Ask::Prints { wav, turns } => {
            let turns: Vec<Turn> = turns.into_iter().map(|(start_ms, end_ms, speaker)| Turn { start_ms, end_ms, speaker }).collect();
            Answer::Prints(speakers.prints(&wav, &turns, progress)?.into_iter().map(|p| p.map(bits)).collect())
        }
        Ask::Voices { sound, voices, background } => {
            separator.voices(&sound, &voices, &background, progress)?;
            Answer::Done
        }
        Ask::Speakers { overlaps } => {
            let overlaps: Vec<TwoVoices> = overlaps.into_iter().map(|(both, a, b)| TwoVoices { both, a, b }).collect();
            separator.speakers(&overlaps, progress)?;
            Answer::Done
        }
    })
}

/// The process while it runs. Dropping it ends it.
struct Running {
    child: Child,
    asks: ChildStdin,
    answers: mpsc::Receiver<Answer>,
}

impl Drop for Running {
    fn drop(&mut self) {
        let _ = self.child.kill();
        // Gone before anything else starts: it holds memory and processors, and maybe a file.
        let _ = self.child.wait();
    }
}

/// Every model port, answered by another process. It starts when it's first asked something, keeps the models it
/// loaded for the next, and ends with this, with a Stop, or with the app.
pub struct ModelProcess {
    program: PathBuf,
    args: Vec<String>,
    running: Mutex<Option<Running>>,
}

impl ModelProcess {
    /// `program` with `args` calls [`serve`].
    pub fn new(program: impl Into<PathBuf>, args: impl IntoIterator<Item = String>) -> Self {
        Self { program: program.into(), args: args.into_iter().collect(), running: Mutex::new(None) }
    }

    fn start(&self) -> io::Result<Running> {
        let mut child = Command::new(&self.program).args(&self.args).stdin(Stdio::piped()).stdout(Stdio::piped()).spawn()?;
        let (asks, said) = (child.stdin.take().expect("piped"), child.stdout.take().expect("piped"));
        let (tx, answers) = mpsc::channel();
        std::thread::spawn(move || {
            // Anything else is a library writing to the console.
            for answer in BufReader::new(said).lines().map_while(Result::ok).filter_map(|l| serde_json::from_str(&l).ok()) {
                if tx.send(answer).is_err() {
                    return;
                }
            }
        });
        Ok(Running { child, asks, answers })
    }

    /// Asks, and hears the percent about ten times a second, also while it's the same: Stop is asked with it.
    fn ask(&self, ask: &Ask, progress: Progress) -> io::Result<Answer> {
        let broke = || io::Error::other("the speech models stopped working");
        let mut kept = self.running.lock().unwrap_or_else(|e| e.into_inner());
        // Put back only once it has answered: a Stop or a crash ends it.
        let mut running = kept.take().map_or_else(|| self.start(), Ok)?;
        writeln!(running.asks, "{}", serde_json::to_string(ask)?).map_err(|_| broke())?;
        let mut percent = 0;
        loop {
            if !progress(percent) {
                return Err(io::ErrorKind::Interrupted.into());
            }
            let answer = match running.answers.recv_timeout(Duration::from_millis(100)) {
                Ok(Answer::Percent(n)) => {
                    percent = n;
                    continue;
                }
                Ok(Answer::Failed(Some(number), _)) => Err(io::Error::from_raw_os_error(number)),
                Ok(Answer::Failed(None, why)) => Err(io::Error::other(why)),
                Ok(answer) => Ok(answer),
                Err(mpsc::RecvTimeoutError::Timeout) => continue,
                Err(mpsc::RecvTimeoutError::Disconnected) => return Err(broke()),
            };
            *kept = Some(running);
            return answer;
        }
    }
}

fn another() -> io::Error {
    io::Error::other("the speech models gave another answer than was asked for")
}

impl SpeechToText for ModelProcess {
    fn languages(&self) -> Vec<Language> {
        match self.ask(&Ask::Languages, &mut |_| true) {
            Ok(Answer::Languages(all)) => all.into_iter().map(|(code, name)| Language { code, name }).collect(),
            _ => vec![],
        }
    }

    fn words(&self, wav: &Path, language: Option<&str>, progress: Progress) -> io::Result<Vec<Word>> {
        match self.ask(&Ask::Words { wav: wav.into(), language: language.map(Into::into) }, progress)? {
            Answer::Words(all) => Ok(all.into_iter().map(|(start_ms, end_ms, text)| Word { start_ms, end_ms, text }).collect()),
            _ => Err(another()),
        }
    }
}

impl Speakers for ModelProcess {
    fn turns(&self, wav: &Path, progress: Progress) -> io::Result<Vec<Turn>> {
        match self.ask(&Ask::Turns { wav: wav.into() }, progress)? {
            Answer::Turns(all) => Ok(all.into_iter().map(|(start_ms, end_ms, speaker)| Turn { start_ms, end_ms, speaker }).collect()),
            _ => Err(another()),
        }
    }

    fn print(&self, wav: &Path, spans: &[(u64, u64)]) -> io::Result<Vec<f32>> {
        match self.ask(&Ask::Print { wav: wav.into(), spans: spans.into() }, &mut |_| true)? {
            Answer::Print(p) => Ok(print(p)),
            _ => Err(another()),
        }
    }

    fn prints(&self, wav: &Path, turns: &[Turn], progress: Progress) -> io::Result<Vec<Option<Vec<f32>>>> {
        let turns = turns.iter().map(|t| (t.start_ms, t.end_ms, t.speaker)).collect();
        match self.ask(&Ask::Prints { wav: wav.into(), turns }, progress)? {
            Answer::Prints(all) => Ok(all.into_iter().map(|p| p.map(print)).collect()),
            _ => Err(another()),
        }
    }
}

impl Separator for ModelProcess {
    fn voices(&self, sound: &Path, voices: &Path, background: &Path, progress: Progress) -> io::Result<()> {
        self.ask(&Ask::Voices { sound: sound.into(), voices: voices.into(), background: background.into() }, progress).map(|_| ())
    }

    fn speakers(&self, overlaps: &[TwoVoices], progress: Progress) -> io::Result<()> {
        let overlaps = overlaps.iter().map(|o| (o.both.clone(), o.a.clone(), o.b.clone())).collect();
        self.ask(&Ask::Speakers { overlaps }, progress).map(|_| ())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Instant;

    /// Models that do what the name of the sound says.
    struct Fake;

    impl SpeechToText for Fake {
        fn languages(&self) -> Vec<Language> {
            vec![Language { code: "pl".into(), name: "Polish".into() }]
        }
        fn words(&self, wav: &Path, language: Option<&str>, _: Progress) -> io::Result<Vec<Word>> {
            // A library that writes to the console.
            println!("loading {}", wav.display());
            Ok(vec![Word { start_ms: 1, end_ms: 2, text: format!("zażółć \"{}\"\n", language.unwrap_or("auto")) }])
        }
    }

    impl Speakers for Fake {
        fn turns(&self, wav: &Path, progress: Progress) -> io::Result<Vec<Turn>> {
            if wav.ends_with("crash") {
                std::process::abort();
            }
            // Works on it for a minute, whatever it's told: each beat makes the file longer.
            for _ in 0..if wav.ends_with("long") { 3_000 } else { 0 } {
                std::fs::OpenOptions::new().create(true).append(true).open(wav)?.write_all(b".")?;
                std::thread::sleep(Duration::from_millis(20));
            }
            for n in [0, 0, 50, 100] {
                progress(n);
            }
            Ok(vec![Turn { start_ms: 3, end_ms: 4, speaker: 5 }])
        }
        fn print(&self, _: &Path, spans: &[(u64, u64)]) -> io::Result<Vec<f32>> {
            Ok(vec![0.1, spans[0].1 as f32, f32::NAN])
        }
        fn prints(&self, _: &Path, turns: &[Turn], _: Progress) -> io::Result<Vec<Option<Vec<f32>>>> {
            Ok(turns.iter().map(|t| (t.speaker > 0).then(|| vec![t.speaker as f32])).collect())
        }
    }

    impl Separator for Fake {
        fn voices(&self, sound: &Path, voices: &Path, background: &Path, _: Progress) -> io::Result<()> {
            std::fs::copy(sound, voices).and_then(|_| std::fs::copy(sound, background)).map(|_| ())
        }
        fn speakers(&self, _: &[TwoVoices], _: Progress) -> io::Result<()> {
            Err(io::Error::other("out of memory"))
        }
    }

    const SIDE: [&str; 4] = ["--ignored", "--exact", "tests::the_models_side", "--nocapture"];

    /// What the process runs here: this same test program, with only this in it.
    #[test]
    #[ignore = "the other tests start it"]
    fn the_models_side() {
        println!();
        serve(&Fake, &Fake, &Fake);
    }

    fn models() -> ModelProcess {
        ModelProcess::new(std::env::current_exe().unwrap(), SIDE.map(String::from))
    }

    fn folder(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("letsdubit-models-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn beats(file: &Path) -> u64 {
        std::fs::metadata(file).map_or(0, |m| m.len())
    }

    fn wait_for_beats(file: &Path) {
        let start = Instant::now();
        while beats(file) < 5 {
            assert!(start.elapsed() < Duration::from_secs(20), "the model never began");
            std::thread::sleep(Duration::from_millis(10));
        }
    }

    fn still(file: &Path) -> bool {
        let before = beats(file);
        std::thread::sleep(Duration::from_millis(400));
        beats(file) == before
    }

    #[test]
    fn what_the_models_say_comes_back_as_they_said_it() {
        let (dir, m) = (folder("say"), models());
        assert_eq!(m.languages(), [Language { code: "pl".into(), name: "Polish".into() }]);
        assert_eq!(m.words(Path::new("a"), Some("pl"), &mut |_| true).unwrap(), [Word { start_ms: 1, end_ms: 2, text: "zażółć \"pl\"\n".into() }]);
        let mut seen = vec![];
        let turn = |speaker| Turn { start_ms: 3, end_ms: 4, speaker };
        assert_eq!(m.turns(Path::new("a"), &mut |n| { seen.push(n); true }).unwrap(), [turn(5)]);
        seen.dedup();
        assert_eq!(seen, [0, 50, 100]);
        let print = m.print(Path::new("a"), &[(1, 7)]).unwrap();
        assert_eq!((print[0], print[1], print[2].is_nan()), (0.1, 7.0, true));
        assert_eq!(m.prints(Path::new("a"), &[turn(0), turn(2)], &mut |_| true).unwrap(), [None, Some(vec![2.0])]);
        let file = |name: &str| dir.join(name);
        std::fs::write(file("sound"), "la").unwrap();
        m.voices(&file("sound"), &file("voices"), &file("background"), &mut |_| true).unwrap();
        assert_eq!(std::fs::read_to_string(file("background")).unwrap(), "la");
        // Errors too: with the system's number, which says a disk is full, or with the model's own words.
        assert_eq!(m.voices(&file("gone"), &file("voices"), &file("background"), &mut |_| true).unwrap_err().kind(), io::ErrorKind::NotFound);
        assert_eq!(m.speakers(&[], &mut |_| true).unwrap_err().to_string(), "out of memory");
        let _ = std::fs::remove_dir_all(dir);
    }

    /// Finding 84, on the Mac: the row said Stopped, and the model went on for 24 s.
    #[test]
    fn a_stop_ends_the_models_work_and_the_next_starts_afresh() {
        let (dir, m) = (folder("stop"), models());
        let long = dir.join("long");
        assert_eq!(m.turns(&long, &mut |_| beats(&long) < 5).unwrap_err().kind(), io::ErrorKind::Interrupted);
        assert!(still(&long), "the model still works after Stop");
        assert_eq!(m.turns(Path::new("a"), &mut |_| true).unwrap().len(), 1);
        let _ = std::fs::remove_dir_all(dir);
    }

    /// The app may close, or crash, while a model works.
    #[test]
    fn the_models_end_with_the_app() {
        let dir = folder("quit");
        let long = dir.join("long");
        let mut child = Command::new(std::env::current_exe().unwrap()).args(SIDE).stdin(Stdio::piped()).stdout(Stdio::null()).spawn().unwrap();
        let mut app = child.stdin.take().unwrap();
        writeln!(app, "{}", serde_json::to_string(&Ask::Turns { wav: long.clone() }).unwrap()).unwrap();
        wait_for_beats(&long);
        // What the system does when the app is gone. Nobody ends the process.
        drop(app);
        let start = Instant::now();
        while child.try_wait().unwrap().is_none() {
            assert!(start.elapsed() < Duration::from_secs(5), "the models outlived the app");
            std::thread::sleep(Duration::from_millis(20));
        }
        assert!(child.wait().unwrap().success(), "it ended by itself, without a crash");
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn a_model_that_crashes_is_an_error_and_not_the_end_of_the_app() {
        let m = models();
        assert_eq!(m.turns(Path::new("crash"), &mut |_| true).unwrap_err().to_string(), "the speech models stopped working");
        assert_eq!(m.turns(Path::new("a"), &mut |_| true).unwrap().len(), 1);
    }
}
