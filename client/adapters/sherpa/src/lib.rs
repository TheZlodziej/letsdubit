//! Speakers with sherpa-onnx offline speaker diarization. Nothing of
//! sherpa-onnx leaves this crate: the app sees who speaks when.

use letsdubit_core::detect::Turn;
use letsdubit_core::ports::{Progress, Speakers};
use letsdubit_core::wav::read_mono16;
use letsdubit_core::work::watched;
use sherpa_onnx::{OfflineSpeakerDiarization, OfflineSpeakerDiarizationConfig};
use std::io;
use std::path::{Path, PathBuf};

pub struct Diarization {
    segmentation: PathBuf,
    voice: PathBuf,
}

impl Diarization {
    /// `segmentation` is pyannote's model.onnx; `voice` makes the voice prints.
    pub fn new(segmentation: impl Into<PathBuf>, voice: impl Into<PathBuf>) -> Self {
        Self { segmentation: segmentation.into(), voice: voice.into() }
    }
}

/// How alike two voice prints must be to count as one voice, when the host
/// doesn't say how many there are. sherpa-onnx's default.
const SAME_VOICE: f32 = 0.5;

/// The models are small: threads mostly wait for each other. 90 s of sound on 16 processors took 28 s with
/// 1 thread, 21 s with 2, 30 s with 4 and 111 s with 16, always with the same answer.
fn threads(processors: usize) -> i32 {
    processors.min(2) as i32
}

impl Speakers for Diarization {
    fn turns(&self, wav: &Path, count: Option<u32>, progress: Progress) -> io::Result<Vec<Turn>> {
        let (samples, rate) = read_mono16(wav)?;
        let mut c = OfflineSpeakerDiarizationConfig::default();
        c.segmentation.pyannote.model = Some(self.segmentation.display().to_string());
        c.embedding.model = Some(self.voice.display().to_string());
        let threads = threads(std::thread::available_parallelism().map_or(2, |n| n.get()));
        c.segmentation.num_threads = threads;
        c.embedding.num_threads = threads;
        c.clustering.num_clusters = count.map_or(-1, |n| n as i32);
        c.clustering.threshold = SAME_VOICE;
        watched(
            move |watch| {
                let d = OfflineSpeakerDiarization::create(&c).ok_or_else(|| io::Error::other("can't load the voice models"))?;
                if d.sample_rate() as u32 != rate {
                    return Err(io::Error::new(io::ErrorKind::InvalidData, format!("the sound is {rate} Hz, not {}", d.sample_rate())));
                }
                // sherpa-onnx can't stop halfway; Stop leaves it to finish on its own.
                let r = d
                    .process_with_callback(&samples, |done, total| watch.set((done.max(0) * 99 / total.max(1)) as u8))
                    .ok_or_else(|| io::Error::other("can't tell the voices apart"))?;
                watch.set(100);
                Ok(r.sort_by_start_time()
                    .into_iter()
                    .map(|s| Turn {
                        start_ms: (s.start.max(0.0) * 1000.0) as u64,
                        end_ms: (s.end.max(0.0) * 1000.0) as u64,
                        speaker: s.speaker.max(0) as u32,
                    })
                    .collect())
            },
            progress,
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 19 Dec, a 17:40 video: with a thread for each of 16 processors the voices took over 25 minutes, 13 of them at 0%.
    #[test]
    fn more_processors_do_not_mean_more_threads() {
        assert_eq!(threads(16), 2);
        assert_eq!(threads(1), 1);
    }
}
