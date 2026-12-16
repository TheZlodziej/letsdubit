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

/// Removes the model from `dir` (each file, an unpacked archive's folder, and parts of a stopped
/// download), so it can be downloaded again. Other files in `dir` stay.
pub fn remove_model(dir: &Path) -> io::Result<()> {
    for f in MODEL {
        let path = dir.join(f.path);
        // An archive's file sits in a folder of its own, which goes with it.
        let gone = match (f.archive, path.parent()) {
            (true, Some(folder)) if folder != dir => std::fs::remove_dir_all(folder),
            _ => std::fs::remove_file(&path),
        };
        if let Err(e) = gone {
            if e.kind() != io::ErrorKind::NotFound {
                return Err(e);
            }
        }
        let _ = std::fs::remove_file(dir.join(format!("{}.part", f.url.rsplit('/').next().unwrap_or("download"))));
    }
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

#[cfg(test)]
mod remove_tests {
    use super::*;

    /// Jakub, 16 Dec: "You should be able to remove downloaded model from settings".
    #[test]
    fn removing_the_model_takes_its_files_and_folder_and_leaves_the_rest() {
        let dir = std::env::temp_dir().join(format!("dubparty-model-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        for f in MODEL {
            std::fs::create_dir_all(dir.join(f.path).parent().unwrap()).unwrap();
            std::fs::write(dir.join(f.path), b"x").unwrap();
        }
        std::fs::write(dir.join("ggml-large-v3-turbo-q5_0.bin.part"), b"x").unwrap();
        std::fs::write(dir.join("keep.txt"), b"x").unwrap();
        assert!(missing(&dir).is_empty());
        remove_model(&dir).unwrap();
        assert_eq!(missing(&dir).len(), MODEL.len());
        assert!(!dir.join("sherpa-onnx-pyannote-segmentation-3-0").exists());
        assert!(!dir.join("ggml-large-v3-turbo-q5_0.bin.part").exists());
        assert!(dir.join("keep.txt").exists());
        remove_model(&dir).unwrap();
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
