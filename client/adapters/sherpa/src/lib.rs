//! Speakers with sherpa-onnx offline speaker diarization. Nothing of
//! sherpa-onnx leaves this crate: the app sees who speaks when.

mod music;
mod ort;
mod separation;

pub use separation::Separation;

use letsdubit_core::detect::Turn;
use letsdubit_core::ports::{Progress, Speakers};
use letsdubit_core::wav::read_mono16;
use letsdubit_core::work::watched;
use sherpa_onnx::{OfflineSpeakerDiarization, OfflineSpeakerDiarizationConfig, SpeakerEmbeddingExtractor, SpeakerEmbeddingExtractorConfig};
use std::io;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::OnceLock;
use std::time::Duration;

pub struct Diarization {
    segmentation: PathBuf,
    voice: PathBuf,
    /// The voice print model, loaded for the first `print` and kept for the rest.
    loaded: OnceLock<SpeakerEmbeddingExtractor>,
}

impl Diarization {
    /// `segmentation` is pyannote's model.onnx; `voice` makes the voice prints.
    pub fn new(segmentation: impl Into<PathBuf>, voice: impl Into<PathBuf>) -> Self {
        Self { segmentation: segmentation.into(), voice: voice.into(), loaded: OnceLock::new() }
    }
}

/// How alike two voice prints must be to count as one voice. sherpa-onnx's default. `detect` only goes by where the
/// voice changes, not by whose it is (DUB-133).
const SAME_VOICE: f32 = 0.5;

/// The models are small: threads mostly wait for each other. 90 s of sound on 16 processors took 28 s with
/// 1 thread, 21 s with 2, 30 s with 4 and 111 s with 16, always with the same answer.
fn threads(processors: usize) -> i32 {
    processors.min(2) as i32
}

impl Diarization {
    fn extractor(&self) -> io::Result<SpeakerEmbeddingExtractor> {
        let config = SpeakerEmbeddingExtractorConfig { model: Some(self.voice.display().to_string()), num_threads: 1, ..Default::default() };
        SpeakerEmbeddingExtractor::create(&config).ok_or_else(|| io::Error::other("can't load the voice models"))
    }
}

/// One voice print for what is said in `spans` (ms).
fn print_of(extractor: &SpeakerEmbeddingExtractor, (samples, rate): &(Vec<f32>, u32), spans: &[(u64, u64)]) -> io::Result<Vec<f32>> {
    let at = |ms: u64| ((ms * *rate as u64 / 1000) as usize).min(samples.len());
    let said: Vec<f32> = spans.iter().flat_map(|&(a, b)| samples[at(a)..at(b).max(at(a))].iter().copied()).collect();
    let no = || io::Error::other("can't make a voice print");
    let stream = extractor.create_stream().ok_or_else(no)?;
    stream.accept_waveform(*rate as i32, &said);
    stream.input_finished();
    if !extractor.is_ready(&stream) {
        return Err(io::Error::new(io::ErrorKind::InvalidData, "too little is said for a voice print"));
    }
    extractor.compute(&stream).ok_or_else(no)
}

impl Speakers for Diarization {
    fn turns(&self, wav: &Path, progress: Progress) -> io::Result<Vec<Turn>> {
        let (samples, rate) = read_mono16(wav)?;
        let mut c = OfflineSpeakerDiarizationConfig::default();
        c.segmentation.pyannote.model = Some(self.segmentation.display().to_string());
        c.embedding.model = Some(self.voice.display().to_string());
        let threads = threads(std::thread::available_parallelism().map_or(2, |n| n.get()));
        c.segmentation.num_threads = threads;
        c.embedding.num_threads = threads;
        c.clustering.num_clusters = -1;
        c.clustering.threshold = SAME_VOICE;
        watched(
            move |watch| {
                let d = OfflineSpeakerDiarization::create(&c).ok_or_else(|| io::Error::other("can't load the voice models"))?;
                if d.sample_rate() as u32 != rate {
                    return Err(io::Error::new(io::ErrorKind::InvalidData, format!("the sound is {rate} Hz, not {}", d.sample_rate())));
                }
                // sherpa-onnx can't stop halfway: only ending the process it runs in does (DUB-153).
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

    fn print(&self, wav: &Path, spans: &[(u64, u64)]) -> io::Result<Vec<f32>> {
        let extractor = match self.loaded.get() {
            Some(e) => e,
            None => {
                let e = self.extractor()?;
                self.loaded.get_or_init(|| e)
            }
        };
        print_of(extractor, &read_mono16(wav)?, spans)
    }

    // The sound is read once, and a few threads with a model each share the turns.
    fn prints(&self, wav: &Path, turns: &[Turn], progress: Progress) -> io::Result<Vec<Option<Vec<f32>>>> {
        let sound = read_mono16(wav)?;
        let at_once = std::thread::available_parallelism().map_or(1, |n| n.get() / 2).clamp(1, 4).min(turns.len().max(1));
        let (next, stop) = (AtomicUsize::new(0), AtomicBool::new(false));
        let mut made = vec![None; turns.len()];
        let parts: io::Result<Vec<Vec<_>>> = std::thread::scope(|s| {
            let work = || -> io::Result<Vec<(usize, Option<Vec<f32>>)>> {
                let extractor = self.extractor()?;
                let mut out = Vec::new();
                while !stop.load(Ordering::Relaxed)
                    && let i = next.fetch_add(1, Ordering::Relaxed)
                    && let Some(t) = turns.get(i)
                {
                    out.push((i, print_of(&extractor, &sound, &[(t.start_ms, t.end_ms)]).ok()));
                }
                Ok(out)
            };
            let running: Vec<_> = (0..at_once).map(|_| s.spawn(work)).collect();
            while running.iter().any(|t| !t.is_finished()) {
                if !progress((next.load(Ordering::Relaxed).min(turns.len()) * 100 / turns.len().max(1)) as u8) {
                    stop.store(true, Ordering::Relaxed);
                    break;
                }
                std::thread::sleep(Duration::from_millis(20));
            }
            running.into_iter().map(|t| t.join().unwrap_or_else(|_| Err(io::Error::other("can't make a voice print")))).collect()
        });
        let parts = parts?;
        if stop.into_inner() {
            return Err(io::ErrorKind::Interrupted.into());
        }
        for (i, p) in parts.into_iter().flatten() {
            made[i] = p;
        }
        Ok(made)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 19 Dec, a 17:40 video: with a thread for each of 16 processors the voices took over 25 minutes, 13 of them at 0%.
    /// DUB-56, with the real models: set `LETSDUBIT_SPLIT_TEST` to a folder holding `UVR-MDX-NET-Voc_FT.onnx`,
    /// `mossformer2_ss_16k.onnx`, the CAM++ voice print model, `a.wav`, `a2.wav` (one person, twice), `b.wav`
    /// (someone else), all 16 kHz mono and 5 s or more, and `music.wav` (16-bit, 44.1 kHz).
    /// `LETSDUBIT_GPU_TEST` names an ONNX Runtime library with Core ML, to use the Mac's GPU. Skipped without it: CI has no models.
    #[test]
    fn real_models_split_voices_from_music_and_two_speakers_from_each_other() {
        use letsdubit_core::ports::{Separator, TwoVoices};
        use letsdubit_core::wav::{encode_mono16, encode_pcm16, pcm16};
        let Some(dir) = std::env::var_os("LETSDUBIT_SPLIT_TEST").map(PathBuf::from) else {
            eprintln!("LETSDUBIT_SPLIT_TEST isn't set: skipped");
            return;
        };
        let out = std::env::temp_dir().join(format!("letsdubit-sherpa-split-{}", std::process::id()));
        std::fs::create_dir_all(&out).unwrap();
        let separation = Separation::new(dir.join("UVR-MDX-NET-Voc_FT.onnx"), dir.join("mossformer2_ss_16k.onnx"), std::env::var_os("LETSDUBIT_GPU_TEST").map(PathBuf::from));
        let prints = Diarization::new("", dir.join("3dspeaker_speech_campplus_sv_en_voxceleb_16k.onnx"));
        let alike = |x: &[f32], y: &[f32]| {
            let n = x.len().min(y.len());
            let dot = |p: &[f32], q: &[f32]| p[..n].iter().zip(&q[..n]).map(|(a, b)| a * b).sum::<f32>();
            dot(x, y) / (dot(x, x) * dot(y, y)).sqrt().max(1e-9)
        };
        let voice = |name: &str| read_mono16(&dir.join(name)).unwrap().0[..5 * 16_000].to_vec();
        let (a, b) = (voice("a.wav"), voice("b.wav"));

        // Two people at once come out as one voice each, and a print tells whose is whose.
        let mix: Vec<f32> = a.iter().zip(&b).map(|(x, y)| x + y).collect();
        let (both, first, second) = (out.join("both.wav"), out.join("first.wav"), out.join("second.wav"));
        std::fs::write(&both, encode_mono16(&mix, 16_000)).unwrap();
        separation.speakers(&[TwoVoices { both, a: first.clone(), b: second.clone() }], &mut |_| true).unwrap();
        let (one, two) = (read_mono16(&first).unwrap().0, read_mono16(&second).unwrap().0);
        assert_eq!((one.len(), two.len()), (mix.len(), mix.len()));
        let (is_a, is_b) = if alike(&one, &a) > alike(&two, &a) { (&one, &two) } else { (&two, &one) };
        assert!(alike(is_a, &a) > 0.9 && alike(is_b, &b) > 0.9, "each is one of the two: {} {}", alike(is_a, &a), alike(is_b, &b));
        assert!(alike(is_a, &b).abs() < 0.2 && alike(is_b, &a).abs() < 0.2, "with little of the other");
        let level = |x: &[f32]| (x.iter().map(|v| v * v).sum::<f32>() / x.len() as f32).sqrt();
        assert!((level(is_a) / level(&a) - 1.0).abs() < 0.2, "as loud as it went in: {} vs {}", level(is_a), level(&a));
        let whole = [(0, 5_000)];
        let a_again = prints.print(&dir.join("a2.wav"), &whole).unwrap();
        let (print_a, print_b) = (prints.print(if std::ptr::eq(is_a, &one) { &first } else { &second }, &whole).unwrap(), prints.print(if std::ptr::eq(is_b, &one) { &first } else { &second }, &whole).unwrap());
        assert!(alike(&a_again, &print_a) > alike(&a_again, &print_b) + 0.2, "{} vs {}", alike(&a_again, &print_a), alike(&a_again, &print_b));

        // A voice over music: the voice in one file, the music in the other.
        let (music, music_rate) = pcm16(&std::fs::read(dir.join("music.wav")).unwrap()).unwrap();
        let loud: Vec<f32> = (0..5 * music_rate as usize).map(|i| a[i * 16_000 / music_rate as usize]).collect();
        let bed: Vec<f32> = music[0].iter().cycle().take(loud.len()).map(|x| x * 0.5).collect();
        let film: Vec<f32> = loud.iter().zip(&bed).map(|(x, y)| x + y).collect();
        let (sound, voices, background) = (out.join("sound.wav"), out.join("voices.wav"), out.join("background.wav"));
        std::fs::write(&sound, encode_pcm16(&[&film, &film], music_rate)).unwrap();
        let mut seen = Vec::new();
        separation.voices(&sound, &voices, &background, &mut |n| {
            seen.push(n);
            true
        }).unwrap();
        assert_eq!(seen.last(), Some(&100));
        let (v, v_rate) = pcm16(&std::fs::read(&voices).unwrap()).unwrap();
        let (g, _) = pcm16(&std::fs::read(&background).unwrap()).unwrap();
        assert_eq!((v.len(), v_rate, v[0].len()), (2, music_rate, film.len()), "stereo, as long as it went in");
        assert!(alike(&v[0], &loud) > 0.8 && alike(&g[0], &bed) > 0.8, "voice {} music {}", alike(&v[0], &loud), alike(&g[0], &bed));
        assert!(alike(&v[0], &bed).abs() < 0.3 && alike(&g[0], &loud).abs() < 0.3, "little of the other in each");
        let _ = std::fs::remove_dir_all(&out);
    }

    #[test]
    fn more_processors_do_not_mean_more_threads() {
        assert_eq!(threads(16), 2);
        assert_eq!(threads(1), 1);
    }
}
