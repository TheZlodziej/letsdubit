//! The speech models (whisper.cpp, sherpa-onnx, ONNX Runtime) run in a process of their own (DUB-153): the app started
//! once more, only for them. Nothing else in the app loads one, so Stop ends their work at once and quitting is safe.

use letsdubit_core::ports::{Language, SpeechToText};
use letsdubit_core::speech::{segmentation_model, speakers_model, uvr_model, voice_model, whisper_model};
use letsdubit_model_process::{serve, ModelProcess};
use letsdubit_sherpa::{Diarization, Separation};
use letsdubit_whisper::Whisper;
use std::path::{Path, PathBuf};

/// The first argument of the app when it's started for the models; the models folder follows.
const ONLY_MODELS: &str = "--speech-models";

/// The models in the folder `models`, for one piece of work: their process ends with it.
pub fn models(models: &Path) -> std::io::Result<ModelProcess> {
    Ok(ModelProcess::new(std::env::current_exe()?, [ONLY_MODELS.into(), models.display().to_string()]))
}

/// Runs the models when the app was started for that, and says whether it was: then it opens no window.
pub fn ran() -> bool {
    let mut args = std::env::args_os().skip(1);
    let (Some(first), Some(dir)) = (args.next(), args.next()) else { return false };
    if first != ONLY_MODELS {
        return false;
    }
    let dir = PathBuf::from(dir);
    serve(
        &Whisper::new(whisper_model(&dir)),
        &Diarization::new(segmentation_model(&dir), voice_model(&dir)),
        &Separation::new(uvr_model(&dir), speakers_model(&dir), crate::gpu_runtime()),
    );
    true
}

/// The languages the speech model knows: a list in whisper.cpp, for which no model is loaded.
pub fn languages() -> Vec<Language> {
    Whisper::new("").languages()
}

#[cfg(test)]
mod tests {
    /// DUB-153: a model that ran in the app when it quit crashed it.
    #[test]
    fn no_model_is_loaded_in_the_app_itself() {
        for (name, source) in [("main.rs", include_str!("main.rs")), ("export.rs", include_str!("export.rs"))] {
            for model in ["use letsdubit_whisper", "use letsdubit_sherpa"] {
                assert!(!source.contains(model), "{name} loads a model: ask models::models() for it");
            }
        }
        let start = include_str!("main.rs").split("\nfn main() {").nth(1).unwrap().trim_start();
        assert!(start.starts_with("if models::ran() {"), "the models' process must not start the app");
    }
}
