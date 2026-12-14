//! The speech model (downloaded once) and finding lines in a project's video.

use crate::detect;
use crate::ports::{Clock, Downloader, Media, ProjectStore, Speakers, SpeechToText};
use crate::project::{Project, ProjectState};
use crate::script::Script;
use std::io;
use std::path::{Path, PathBuf};

/// One file of the speech model, kept at `path` inside the models folder.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ModelFile {
    pub path: &'static str,
    pub url: &'static str,
    pub bytes: u64,
    /// Set when `url` is an archive that holds `path`.
    pub archive: bool,
}

/// Whisper large-v3-turbo (Jakub picked the accurate one), pyannote segmentation and a CAM++ voice print.
pub const MODEL: [ModelFile; 3] = [
    ModelFile {
        path: "ggml-large-v3-turbo-q5_0.bin",
        url: "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin",
        bytes: 574_041_195,
        archive: false,
    },
    ModelFile {
        path: "sherpa-onnx-pyannote-segmentation-3-0/model.onnx",
        url: "https://github.com/k2-fsa/sherpa-onnx/releases/download/speaker-segmentation-models/sherpa-onnx-pyannote-segmentation-3-0.tar.bz2",
        bytes: 6_958_444,
        archive: true,
    },
    ModelFile {
        path: "3dspeaker_speech_campplus_sv_en_voxceleb_16k.onnx",
        url: "https://github.com/k2-fsa/sherpa-onnx/releases/download/speaker-recongition-models/3dspeaker_speech_campplus_sv_en_voxceleb_16k.onnx",
        bytes: 29_596_979,
        archive: false,
    },
];

pub fn model_bytes() -> u64 {
    MODEL.iter().map(|f| f.bytes).sum()
}

/// The model files not yet in `dir`.
pub fn missing(dir: &Path) -> Vec<ModelFile> {
    MODEL.iter().copied().filter(|f| !dir.join(f.path).is_file()).collect()
}

/// Downloads whatever is missing. `progress` gets 0–100 over all of it; a file
/// only lands under its name once it's whole, so a stopped download starts again.
pub fn download_model(dl: &impl Downloader, dir: &Path, progress: &mut dyn FnMut(u8) -> bool) -> io::Result<()> {
    let todo = missing(dir);
    let total: u64 = todo.iter().map(|f| f.bytes).sum::<u64>().max(1);
    let mut before = 0;
    for f in todo {
        let out = dir.join(f.path);
        let part = dir.join(format!("{}.part", f.url.rsplit('/').next().unwrap_or("download")));
        std::fs::create_dir_all(out.parent().unwrap_or(dir))?;
        dl.fetch(f.url, &part, &mut |done, _| progress(((before + done.min(f.bytes)) * 100 / total) as u8))?;
        if f.archive {
            dl.unpack(&part, dir)?;
            let _ = std::fs::remove_file(&part);
            if !out.is_file() {
                return Err(io::Error::new(io::ErrorKind::InvalidData, format!("{} was not in the download", f.path)));
            }
        } else {
            std::fs::rename(&part, &out)?;
        }
        before += f.bytes;
    }
    progress(100);
    Ok(())
}

/// What the host tells Find lines.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Hints {
    /// Exactly this many characters; `None` detects them.
    pub characters: Option<u32>,
    /// A language code like "en"; `None` detects it.
    pub language: Option<String>,
}

/// The steps of Find lines, in order (canvas: Finding characters).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Step {
    Sound,
    Words,
    Voices,
    Group,
}

#[derive(Debug)]
pub enum DetectError {
    /// The playback copy isn't made yet.
    NotReady,
    /// The speech model isn't downloaded.
    NoModel,
    Stopped,
    Io(io::Error),
}

fn stopped(e: io::Error) -> DetectError {
    if e.kind() == io::ErrorKind::Interrupted { DetectError::Stopped } else { DetectError::Io(e) }
}

/// Runs right after the playback copy is made: finds the characters and lines
/// in the video and saves them. The project is `Finding` meanwhile and `Ready`
/// after, even when nobody speaks. If it fails or is stopped, the project is
/// `Unfinished` (Retry makes it again).
pub fn find_and_save(
    store: &impl ProjectStore,
    media: &impl Media,
    stt: &impl SpeechToText,
    voices: &impl Speakers,
    clock: &impl Clock,
    models: &Path,
    mut p: Project,
    hints: &Hints,
    progress: &mut dyn FnMut(Step, u8) -> bool,
) -> Result<Project, DetectError> {
    let length = match (p.state, p.length_ms) {
        (ProjectState::Ready, Some(l)) => l,
        _ => return Err(DetectError::NotReady),
    };
    if !missing(models).is_empty() {
        return Err(DetectError::NoModel);
    }
    p.state = ProjectState::Finding;
    store.save(&p).map_err(DetectError::Io)?;
    let found = find(store, media, stt, voices, &p.id, length, hints, progress)
        .and_then(|s| store.save_script(&p.id, &s).map_err(DetectError::Io));
    p.state = if found.is_ok() { ProjectState::Ready } else { ProjectState::Unfinished };
    p.edited_ms = clock.now_ms();
    store.save(&p).map_err(DetectError::Io)?;
    found.map(|_| p)
}

fn find(
    store: &impl ProjectStore,
    media: &impl Media,
    stt: &impl SpeechToText,
    voices: &impl Speakers,
    id: &str,
    length: u64,
    hints: &Hints,
    progress: &mut dyn FnMut(Step, u8) -> bool,
) -> Result<Script, DetectError> {
    if !progress(Step::Sound, 0) {
        return Err(DetectError::Stopped);
    }
    let wav: PathBuf = store.cache_path(id, "speech.wav");
    if !wav.exists() {
        media.speech(&store.proxy_path(id), &wav).map_err(DetectError::Io)?;
    }
    let words = stt.words(&wav, hints.language.as_deref(), &mut |n| progress(Step::Words, n)).map_err(stopped)?;
    let turns = voices.turns(&wav, hints.characters, &mut |n| progress(Step::Voices, n)).map_err(stopped)?;
    if !progress(Step::Group, 0) {
        return Err(DetectError::Stopped);
    }
    let s = detect::script(&words, &turns, length);
    progress(Step::Group, 100);
    Ok(s)
}

/// The paths the adapters need, inside the models folder.
pub fn whisper_model(models: &Path) -> PathBuf {
    models.join(MODEL[0].path)
}
pub fn segmentation_model(models: &Path) -> PathBuf {
    models.join(MODEL[1].path)
}
pub fn voice_model(models: &Path) -> PathBuf {
    models.join(MODEL[2].path)
}
