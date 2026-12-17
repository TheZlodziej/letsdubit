//! Sounds with sherpa-onnx audio tagging (CED, trained on AudioSet): laughs, sighs and the like
//! (DUB-30). Nothing of sherpa-onnx leaves this file: the app sees which sound is heard when.

use letsdubit_core::detect::{Sound, SoundKind};
use letsdubit_core::ports::{Progress, Sounds};
use letsdubit_core::wav::read_mono16;
use letsdubit_core::work::watched;
use sherpa_onnx::{AudioTagging, AudioTaggingConfig};
use std::io;
use std::path::{Path, PathBuf};

pub struct Tagger {
    model: PathBuf,
}

impl Tagger {
    /// `model` is CED's model.int8.onnx, with class_labels_indices.csv next to it.
    pub fn new(model: impl Into<PathBuf>) -> Self {
        Self { model: model.into() }
    }
}

const RATE: u32 = 16_000;
/// Each window is a second long, and one starts every half second.
const WINDOW: usize = RATE as usize;
const HOP: usize = WINDOW / 2;
/// How sure the model must be that it hears the sound.
const SURE: f32 = 0.3;

impl Sounds for Tagger {
    fn sounds(&self, wav: &Path, progress: Progress) -> io::Result<Vec<Sound>> {
        let (samples, rate) = read_mono16(wav)?;
        if rate != RATE {
            return Err(io::Error::new(io::ErrorKind::InvalidData, format!("the sound is {rate} Hz, not {RATE}")));
        }
        let mut c = AudioTaggingConfig::default();
        c.model.ced = Some(self.model.display().to_string());
        c.labels = self.model.parent().map(|d| d.join("class_labels_indices.csv").display().to_string());
        c.model.num_threads = std::thread::available_parallelism().map_or(2, |n| n.get()).min(4) as i32;
        c.top_k = 10;
        watched(
            move |watch| {
                let t = AudioTagging::create(&c).ok_or_else(|| io::Error::other("can't load the sound model"))?;
                let starts: Vec<usize> = (0..samples.len().max(1)).step_by(HOP).collect();
                let mut found = vec![];
                for (i, &at) in starts.iter().enumerate() {
                    if watch.stopped() {
                        return Err(io::ErrorKind::Interrupted.into());
                    }
                    let end = (at + WINDOW).min(samples.len());
                    if end <= at {
                        break;
                    }
                    let s = t.create_stream();
                    s.accept_waveform(RATE as i32, &samples[at..end]);
                    for e in t.compute(&s, c.top_k) {
                        if e.prob >= SURE
                            && let Some(kind) = SoundKind::from_label(&e.name)
                        {
                            found.push(Sound { start_ms: ms(at), end_ms: ms(end), kind });
                        }
                    }
                    watch.set((i * 99 / starts.len()) as u8);
                }
                watch.set(100);
                Ok(found)
            },
            progress,
        )
    }
}

fn ms(sample: usize) -> u64 {
    sample as u64 * 1000 / RATE as u64
}
