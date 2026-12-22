//! Sound taken apart (DUB-56): the voices from everything else with sherpa-onnx's source separation (UVR MDX-Net),
//! and two people talking at once into one voice each with MossFormer2 on the ONNX Runtime sherpa-onnx links.

use crate::ort::Session;
use letsdubit_core::ports::Separator;
use letsdubit_core::wav::{encode_mono16, read_mono16, read_pcm16, write_pcm16};
use std::cell::OnceCell;
use std::ffi::{c_char, c_void, CString};
use std::io;
use std::path::{Path, PathBuf};

// sherpa-onnx's C functions for source separation: in the library the crate links, not in the crate (2.0.4).
#[repr(C)]
struct SpleeterConfig {
    vocals: *const c_char,
    accompaniment: *const c_char,
}
#[repr(C)]
struct UvrConfig {
    model: *const c_char,
}
#[repr(C)]
struct ModelConfig {
    spleeter: SpleeterConfig,
    uvr: UvrConfig,
    num_threads: i32,
    debug: i32,
    provider: *const c_char,
}
#[repr(C)]
struct Config {
    model: ModelConfig,
}
#[repr(C)]
struct Stem {
    samples: *mut *mut f32,
    num_channels: i32,
    n: i32,
}
#[repr(C)]
struct Output {
    stems: *const Stem,
    num_stems: i32,
    sample_rate: i32,
}
type Callback = unsafe extern "C" fn(i32, i32, *mut c_void) -> i32;
unsafe extern "C" {
    fn SherpaOnnxCreateOfflineSourceSeparation(config: *const Config) -> *const c_void;
    fn SherpaOnnxDestroyOfflineSourceSeparation(ss: *const c_void);
    fn SherpaOnnxOfflineSourceSeparationProcessWithCallback(ss: *const c_void, samples: *const *const f32, channels: i32, n: i32, rate: i32, callback: Callback, arg: *mut c_void) -> *const Output;
    fn SherpaOnnxDestroySourceSeparationOutput(output: *const Output);
}

/// The two-speaker model hears this much at once: 2 s at 16 kHz, the window its authors decode with.
const WINDOW: usize = 32_000;
/// Each window starts this far after the one before, so they share half a second.
const STRIDE: usize = 24_000;
const RATE: u32 = 16_000;

pub struct Separation {
    uvr: PathBuf,
    speakers: PathBuf,
    /// The two-speaker model (232 MB), loaded for the first overlap and kept for the rest.
    loaded: OnceCell<Session>,
}

impl Separation {
    /// `uvr` is a UVR MDX-Net model; `speakers` is `mossformer2_ss_16k.onnx` (tools/export-mossformer2.py).
    pub fn new(uvr: impl Into<PathBuf>, speakers: impl Into<PathBuf>) -> Self {
        Self { uvr: uvr.into(), speakers: speakers.into(), loaded: OnceCell::new() }
    }
}

fn threads() -> usize {
    std::thread::available_parallelism().map_or(2, |n| n.get())
}

unsafe extern "C" fn report(done: i32, total: i32, arg: *mut c_void) -> i32 {
    // SAFETY: `arg` is the `&mut &mut dyn FnMut(u8)` that `voices` passes, alive for the whole call.
    let progress = unsafe { &mut *arg.cast::<&mut dyn FnMut(u8)>() };
    progress((done.max(0) as i64 * 99 / total.max(1) as i64) as u8);
    0
}

/// The two speakers of each window joined: every window's order is matched to the one before by the half second
/// they share, and each window is scaled so that its two voices add up to what went in.
fn join(mix: &[f32], mut window: impl FnMut(&mut [f32]) -> io::Result<Vec<f32>>) -> io::Result<[Vec<f32>; 2]> {
    let steps = mix.len().saturating_sub(WINDOW).div_ceil(STRIDE);
    let mut padded = mix.to_vec();
    padded.resize(WINDOW + steps * STRIDE, 0.0);
    let mut out = [vec![0.0; padded.len()], vec![0.0; padded.len()]];
    let shared = WINDOW - STRIDE;
    let mut before: Option<[Vec<f32>; 2]> = None;
    for step in 0..=steps {
        let at = step * STRIDE;
        let both = window(&mut padded[at..at + WINDOW])?;
        if both.len() != 2 * WINDOW {
            return Err(io::Error::other("the two-speaker model answered with another length"));
        }
        let (mut a, mut b) = (both[..WINDOW].to_vec(), both[WINDOW..].to_vec());
        let dot = |x: &[f32], y: &[f32]| x.iter().zip(y).map(|(p, q)| p * q).sum::<f32>();
        let sum: Vec<f32> = a.iter().zip(&b).map(|(x, y)| x + y).collect();
        let scale = if dot(&sum, &sum) > 0.0 { dot(&sum, &padded[at..at + WINDOW]) / dot(&sum, &sum) } else { 0.0 };
        a.iter_mut().chain(b.iter_mut()).for_each(|x| *x *= scale);
        if let Some([pa, pb]) = &before {
            let same = dot(&pa[STRIDE..], &a[..shared]) + dot(&pb[STRIDE..], &b[..shared]);
            let swapped = dot(&pa[STRIDE..], &b[..shared]) + dot(&pb[STRIDE..], &a[..shared]);
            if swapped > same {
                std::mem::swap(&mut a, &mut b);
            }
        }
        // Each window gives up half of what it shares with the one before.
        let skip = if step == 0 { 0 } else { shared / 2 };
        out[0][at + skip..at + WINDOW].copy_from_slice(&a[skip..]);
        out[1][at + skip..at + WINDOW].copy_from_slice(&b[skip..]);
        before = Some([a, b]);
    }
    out.iter_mut().for_each(|v| v.truncate(mix.len()));
    Ok(out)
}

impl Separator for Separation {
    fn voices(&self, sound: &Path, voices: &Path, background: &Path, progress: &mut dyn FnMut(u8)) -> io::Result<()> {
        let (mut channels, rate) = read_pcm16(sound)?;
        if channels.len() == 1 {
            channels.push(channels[0].clone());
        }
        let frames = channels[0].len();
        let text = |s: String| CString::new(s).map_err(io::Error::other);
        let (model, provider) = (text(self.uvr.display().to_string())?, text("cpu".into())?);
        let config = Config {
            model: ModelConfig {
                spleeter: SpleeterConfig { vocals: std::ptr::null(), accompaniment: std::ptr::null() },
                uvr: UvrConfig { model: model.as_ptr() },
                num_threads: threads() as i32,
                debug: 0,
                provider: provider.as_ptr(),
            },
        };
        let mut progress: &mut dyn FnMut(u8) = progress;
        // SAFETY: the structs match sherpa-onnx's c-api.h (v2.0.4); the strings and samples outlive the calls; the
        // output is copied before it's destroyed.
        let stems = unsafe {
            let ss = SherpaOnnxCreateOfflineSourceSeparation(&config);
            if ss.is_null() {
                return Err(io::Error::other("can't load the voice split model"));
            }
            let pointers = [channels[0].as_ptr(), channels[1].as_ptr()];
            let out = SherpaOnnxOfflineSourceSeparationProcessWithCallback(ss, pointers.as_ptr(), 2, frames as i32, rate as i32, report, (&mut progress as *mut &mut dyn FnMut(u8)).cast());
            SherpaOnnxDestroyOfflineSourceSeparation(ss);
            if out.is_null() {
                return Err(io::Error::other("can't split the voices from the music"));
            }
            let copied: Vec<(Vec<Vec<f32>>, i32)> = (0..(*out).num_stems.max(0) as usize)
                .map(|i| {
                    let stem = &*(*out).stems.add(i);
                    let channels = (0..stem.num_channels.max(0) as usize).map(|c| std::slice::from_raw_parts(*stem.samples.add(c), stem.n.max(0) as usize).to_vec()).collect();
                    (channels, (*out).sample_rate)
                })
                .collect();
            SherpaOnnxDestroySourceSeparationOutput(out);
            copied
        };
        // The first stem is the voices, the second the rest.
        let [(v, v_rate), (b, b_rate)] = <[_; 2]>::try_from(stems).map_err(|_| io::Error::other("the voice split model didn't give two sounds"))?;
        write_pcm16(voices, &v, v_rate as u32)?;
        write_pcm16(background, &b, b_rate as u32)?;
        progress(100);
        Ok(())
    }

    fn speakers(&self, wav: &Path, a: &Path, b: &Path) -> io::Result<()> {
        let (mix, rate) = read_mono16(wav)?;
        if rate != RATE {
            return Err(io::Error::new(io::ErrorKind::InvalidData, format!("the sound is {rate} Hz, not {RATE}")));
        }
        let session = match self.loaded.get() {
            Some(s) => s,
            None => {
                let s = Session::load(&self.speakers, "mix", "speakers", threads())?;
                self.loaded.get_or_init(|| s)
            }
        };
        let [first, second] = join(&mix, |window| session.run(window, &[1, WINDOW as i64], 2 * WINDOW))?;
        std::fs::write(a, encode_mono16(&first, RATE))?;
        std::fs::write(b, encode_mono16(&second, RATE))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A model that sends the first half of each window's level to one voice and the rest to the other, in an order
    /// that flips every window, at a scale of its own.
    fn fake(flip: &mut bool, window: &[f32]) -> Vec<f32> {
        let (high, low): (Vec<f32>, Vec<f32>) = window.iter().map(|x| (75.0 * x.max(0.0), 75.0 * x.min(0.0))).unzip();
        *flip = !*flip;
        if *flip { [low, high].concat() } else { [high, low].concat() }
    }

    #[test]
    fn windows_are_joined_in_one_order_at_the_level_that_went_in() {
        // 5 s: a voice of positive samples and one of negative samples, told apart whatever order a window has them in.
        let mix: Vec<f32> = (0..80_000).map(|i| if (i / 50) % 2 == 0 { 0.25 } else { -0.5 }).collect();
        let mut flip = false;
        let mut windows = 0;
        let [a, b] = join(&mix, |w| {
            windows += 1;
            Ok(fake(&mut flip, w))
        })
        .unwrap();
        assert_eq!(windows, 3);
        assert_eq!((a.len(), b.len()), (80_000, 80_000));
        let (positive, negative) = if a[0] > 0.0 { (&a, &b) } else { (&b, &a) };
        for (i, x) in mix.iter().enumerate() {
            assert!((positive[i] - x.max(0.0)).abs() < 1e-4 && (negative[i] - x.min(0.0)).abs() < 1e-4, "at {i}: {} {}", positive[i], negative[i]);
        }
    }

    #[test]
    fn a_span_shorter_than_a_window_is_one_window_and_keeps_its_length() {
        let mix = vec![0.25; 9_600];
        let mut flip = false;
        let mut windows = 0;
        let [a, b] = join(&mix, |w| {
            windows += 1;
            Ok(fake(&mut flip, w))
        })
        .unwrap();
        assert_eq!((windows, a.len(), b.len()), (1, 9_600, 9_600));
    }
}
