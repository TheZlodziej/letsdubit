//! Interfaces the core needs. Each library sits behind one of these,
//! implemented in its own folder under `client/adapters/`.

use crate::game::GameMessage;
use crate::id::Id;
use crate::profile::Profile;
use crate::project::Project;
use letsdubit_protocol::{ClientFrame, RelayFrame};
use std::future::Future;
use std::io;
use std::path::{Path, PathBuf};

/// Keeps the profile between launches.
pub trait ProfileStore {
    fn load(&self) -> io::Result<Option<Profile>>;
    fn save(&self, profile: &Profile) -> io::Result<()>;
}

/// Unpredictable bytes (computer IDs).
pub trait Random {
    fn fill(&mut self, buf: &mut [u8]);
}

/// Opens a connection to the relay: ws://, wss://, or local:// for a Local party's server (`profile::local_server`),
/// which is always encrypted, with the certificate the host made itself: nobody can vouch for it, so it isn't checked
/// (DUB-164). One that can't encrypt is an error of kind `Unsupported`.
pub trait RelayConnector: Send + Sync + 'static {
    type Sender: FrameSender;
    type Receiver: FrameReceiver;
    fn connect(&self, url: &str) -> impl Future<Output = io::Result<(Self::Sender, Self::Receiver)>> + Send;
}

pub trait FrameSender: Send + 'static {
    fn send(&mut self, frame: ClientFrame) -> impl Future<Output = io::Result<()>> + Send;
    fn close(&mut self) -> impl Future<Output = ()> + Send;
}

pub trait FrameReceiver: Send + 'static {
    /// The next frame, or `None` once the connection is gone.
    fn recv(&mut self) -> impl Future<Output = Option<RelayFrame>> + Send;
}

/// Turns game messages into bytes and back (JSON on every platform).
pub trait Codec {
    fn encode(&self, message: &GameMessage) -> Vec<u8>;
    /// `None` for bytes that are not a message this version knows.
    fn decode(&self, bytes: &[u8]) -> Option<GameMessage>;
}

/// Keeps the clips a player was sent (DUB-10).
/// What the host sent after exporting: the whole export as a zip to download
/// (Jakub, 17 Dec 22:14), and the dubbed video from it, if it has one, to watch.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ResultBundle {
    pub name: String,
    pub zip: Vec<u8>,
    pub video: Vec<u8>,
    pub srt: String,
    pub vtt: String,
}

/// Keeps what the host sent after exporting (DUB-14).
pub trait ResultStore {
    fn save(&self, result: &ResultBundle) -> io::Result<()>;
    /// The party's project, as the project file named `name`, once all of it came (DUB-55).
    fn save_project(&self, name: &str, file: &[u8]) -> io::Result<()>;
}

pub trait ClipStore {
    /// `character` is the line's character by name, as the player's roles name it: what the clip is listed under.
    /// `voice` is how loud the character is in it (`GameMessage::Clip`).
    fn save(&self, line: &crate::game::LineInfo, character: &str, lead_ms: u64, voice: &[u8], bytes: &[u8]) -> io::Result<()>;
    /// Its character went to someone else (DUB-38). A line with no clip is fine.
    fn remove(&self, line: &Id) -> io::Result<()>;
}

/// Keeps the takes players send the host, as kept takes of the party's game (DUB-12).
pub trait TakeSink {
    /// `normalize`: the player wants it as loud as the voice it replaces (DUB-64).
    fn take(&self, line: &Id, start_ms: u64, wav: &[u8], normalize: bool) -> io::Result<()>;
}

/// Keeps one game's takes: which line has one, and the recordings (DUB-11). They go when the game ends (DUB-79).
/// A recording belongs to a line's take with that `Take::number` (DUB-93).
pub trait TakeStore {
    /// No takes saved yet is an empty `Takes`.
    fn load_takes(&self) -> io::Result<crate::take::Takes>;
    fn save_takes(&self, takes: &crate::take::Takes) -> io::Result<()>;
    /// Puts a take's recording (16-bit mono WAV) in place of the one it had: the one played and exported.
    fn write_take_audio(&self, line: &Id, number: u32, wav: &[u8]) -> io::Result<()>;
    /// The recording as it was made, before its loudness was matched (DUB-64).
    fn write_raw_take_audio(&self, line: &Id, number: u32, wav: &[u8]) -> io::Result<()>;
    /// The recording as it was made.
    fn read_raw_take_audio(&self, line: &Id, number: u32) -> io::Result<Vec<u8>>;
    /// Both recordings of the take.
    fn remove_take_audio(&self, line: &Id, number: u32) -> io::Result<()>;
}

/// Keeps projects, one folder each.
pub trait ProjectStore {
    fn list(&self) -> io::Result<Vec<Project>>;
    /// One project; `None` when it's gone.
    fn get(&self, id: &str) -> io::Result<Option<Project>> {
        Ok(self.list()?.into_iter().find(|p| p.id == id))
    }
    fn save(&self, project: &Project) -> io::Result<()>;
    /// The projects whose own file is damaged, so `list` leaves them out: what is still known of each, with no name
    /// when that is lost (DUB-145).
    fn damaged(&self) -> io::Result<Vec<Project>> {
        Ok(vec![])
    }
    /// Deletes the project and every file in its folder.
    fn remove(&self, id: &str) -> io::Result<()>;
    /// Copies the picked video into the project's folder; returns where it went. Asks `go_on` as it copies: on false
    /// it ends with `Interrupted` and leaves no file (DUB-68).
    fn copy_in(&self, id: &str, source: &Path, go_on: &mut dyn FnMut() -> bool) -> io::Result<PathBuf>;
    fn proxy_path(&self, id: &str) -> PathBuf;
    /// Puts a newly made playback copy (written to `made`) in place of the old one, and drops
    /// what was made from the old one (picture, waveform).
    fn swap_proxy(&self, id: &str, made: &Path) -> io::Result<()>;
    /// Where a file the app can always make again (picture, waveform) goes.
    fn cache_path(&self, id: &str, name: &str) -> PathBuf;
    /// The project's characters and lines; empty when none were saved.
    fn load_script(&self, id: &str) -> io::Result<crate::script::Script>;
    fn save_script(&self, id: &str, script: &crate::script::Script) -> io::Result<()>;
}

/// Packs a project's folder into one file and back (DUB-52, `.dubit`).
pub trait ProjectFiles {
    /// Writes the files of project `id`'s folder that `keep` (given names relative to it,
    /// with `/`) says yes to into a project file at `to`.
    fn pack(&self, id: &str, to: &Path, keep: &dyn Fn(&str) -> bool) -> io::Result<()>;
    /// Unpacks the project file at `from` as project `id`, and gives the project it holds,
    /// with paths in its new folder. Fails with `InvalidData` when it isn't a project file;
    /// on any failure nothing is left behind.
    fn unpack(&self, from: &Path, id: &str) -> io::Result<Project>;
    /// The project a project file holds, as it was saved (its id, and its `origin` if it was
    /// imported before), read without unpacking the rest. `InvalidData` when it isn't one.
    fn peek(&self, from: &Path) -> io::Result<Project>;
}

/// Reads and converts videos (FFmpeg).
pub trait Media {
    fn available(&self) -> bool;
    /// `None` when the file is not a video it can read, or has no picture.
    fn length_ms(&self, video: &Path) -> Option<u64>;
    /// Whether it's a file it can read with sound and no picture.
    fn only_sound(&self, _file: &Path) -> bool {
        false
    }
    /// Writes the playback copy of `parts` of the video (ms spans, in order, played one after
    /// another; the whole video is one part), calling `progress` with 0 to 100. Stopped or failed, it leaves no file.
    fn make_proxy(&self, video: &Path, out: &Path, parts: &[crate::clip::Span], progress: Progress) -> io::Result<()>;
    /// Writes one frame, at `at_ms`, as a small JPEG.
    fn picture(&self, video: &Path, at_ms: u64, out: &Path) -> io::Result<()>;
    /// Writes how loud the sound is: one byte (0 to 255) per 1/`per_second` s.
    fn waveform(&self, video: &Path, per_second: u32, out: &Path) -> io::Result<()>;
    /// The sound as 16 kHz mono WAV, for speech-to-text and telling voices apart.
    fn speech(&self, video: &Path, out: &Path) -> io::Result<()>;
    /// [`speech`](Self::speech) of `from_ms` to `to_ms` of the video.
    fn speech_between(&self, _video: &Path, _from_ms: u64, _to_ms: u64, _out: &Path) -> io::Result<()> {
        Err(io::Error::other("can't read a part of the sound"))
    }
    /// A small MP4 of `from_ms` to `to_ms` of the video, to send to a player (DUB-10).
    fn clip(&self, _video: &Path, _out: &Path, _from_ms: u64, _to_ms: u64) -> io::Result<()> {
        Err(io::Error::other("this media tool makes no clips"))
    }
    /// Any sound file as a small one to send with a clip (DUB-202).
    fn small_sound(&self, _sound: &Path, _out: &Path) -> io::Result<()> {
        Err(io::Error::other("this media tool makes no small sounds"))
    }
    /// The dubbed video (DUB-13): `video`'s picture, its sound turned down in each of `ducks` (from, to, gain in dB;
    /// silent at minus infinity), and each take (WAV) laid down at its time. Stopped, it's `Interrupted` and leaves no file.
    fn mix(&self, _video: &Path, _takes: &[(PathBuf, i64)], _ducks: &[(u64, u64, f32)], _out: &Path, _progress: Progress) -> io::Result<()> {
        Err(io::Error::other("can't mix"))
    }
    /// The video's sound as a 44.1 kHz stereo WAV, to split into voices and background (DUB-56).
    fn sound(&self, _video: &Path, _out: &Path) -> io::Result<()> {
        Err(io::Error::other("can't read the sound"))
    }
    /// Any sound file as 16 kHz mono WAV.
    fn speech_of(&self, _sound: &Path, _out: &Path) -> io::Result<()> {
        Err(io::Error::other("can't read the sound"))
    }
    /// The dubbed video from split sound (DUB-56): `video`'s picture, the background whole, the voices silent in each
    /// of `cuts`, and each take (WAV) laid down at its time. Stopped as in `mix`.
    fn mix_split(&self, _video: &Path, _background: &Path, _voices: &Path, _cuts: &[(u64, u64)], _takes: &[(PathBuf, i64)], _out: &Path, _progress: Progress) -> io::Result<()> {
        Err(io::Error::other("can't mix"))
    }
}

/// What a video link is, before downloading it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LinkInfo {
    pub title: String,
    pub length_ms: u64,
    /// A picture of it, as an https URL.
    pub picture: Option<String>,
    /// The picture heights it can be downloaded at (1080, 720, …), highest first.
    pub heights: Vec<u32>,
    /// Small pictures of all of it (DUB-149); `None` when it has none.
    pub frames: Option<Frames>,
}

/// Pictures of a linked video, one every `every_ms`, `columns` by `rows` of them on each sheet. The last sheet can be
/// smaller.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Frames {
    pub width: u32,
    pub height: u32,
    pub columns: u32,
    pub rows: u32,
    pub every_ms: u64,
    /// Their https URLs, in order.
    pub sheets: Vec<String>,
}

/// Downloads videos from links (yt-dlp). Links are checked by `youtube::parse_link` first.
pub trait VideoSource {
    fn look(&self, url: &str) -> io::Result<LinkInfo>;
    /// Downloads `from_ms` to `to_ms` (`None` = the start, the end) into `out` as MP4.
    /// Downloads From to To, at most `max_height` high (`None`: the best it has).
    fn fetch(&self, url: &str, from_ms: Option<u64>, to_ms: Option<u64>, max_height: Option<u32>, out: &Path, progress: Progress) -> io::Result<()>;
}

/// Progress callbacks return `false` to stop; the work then ends with `ErrorKind::Interrupted`.
pub type Progress<'a> = &'a mut dyn FnMut(u8) -> bool;

/// A language a speech model knows: its code, as `SpeechToText::words` takes it, and its English name.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Language {
    pub code: String,
    pub name: String,
}

/// Writes down what is said, word by word (whisper.cpp).
pub trait SpeechToText {
    /// Every language the model knows (DUB-135).
    fn languages(&self) -> Vec<Language>;
    /// `language` is a code like "en"; `None` detects it.
    fn words(&self, wav: &Path, language: Option<&str>, progress: Progress) -> io::Result<Vec<crate::detect::Word>>;
}

/// Tells the voices apart (speaker diarization).
pub trait Speakers {
    fn turns(&self, wav: &Path, progress: Progress) -> io::Result<Vec<crate::detect::Turn>>;
    /// One voice print for what is said in `spans` (ms) of a 16 kHz mono WAV (DUB-56).
    fn print(&self, _wav: &Path, _spans: &[(u64, u64)]) -> io::Result<Vec<f32>> {
        Err(io::Error::other("can't make voice prints"))
    }
    /// One voice print for each turn; `None` where one can't be made (DUB-61).
    fn prints(&self, wav: &Path, turns: &[crate::detect::Turn], _progress: Progress) -> io::Result<Vec<Option<Vec<f32>>>> {
        Ok(turns.iter().map(|t| self.print(wav, &[(t.start_ms, t.end_ms)]).ok()).collect())
    }
}

/// Takes sound apart (DUB-56).
pub trait Separator {
    /// Splits a WAV into the voices and everything else, calling `progress` with 0 to 100.
    fn voices(&self, sound: &Path, voices: &Path, background: &Path, progress: Progress) -> io::Result<()>;
    /// Splits each 16 kHz mono WAV of two people talking at once into one WAV each, written whole or not at all,
    /// calling `progress` with 0 to 100. All of them in one call, so that several can be worked on at once (DUB-111).
    fn speakers(&self, overlaps: &[TwoVoices], progress: Progress) -> io::Result<()>;
}

/// A sound of two people talking at once, and where each one's voice goes.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TwoVoices {
    pub both: PathBuf,
    pub a: PathBuf,
    pub b: PathBuf,
}

/// Fetches files from the internet.
pub trait Downloader {
    /// Downloads `url` into `out`; `progress(done, total)` returns `false` to stop.
    fn fetch(&self, url: &str, out: &Path, progress: &mut dyn FnMut(u64, u64) -> bool) -> io::Result<()>;
    /// Unpacks a .tar.bz2 archive into `dir`.
    fn unpack(&self, archive: &Path, dir: &Path) -> io::Result<()>;
}

/// The current time, as milliseconds since 1970.
pub trait Clock {
    fn now_ms(&self) -> u64;
}
