//! Sound taken apart (DUB-56): the voices from everything else with UVR MDX-Net, and two people talking at once into
//! one voice each with MossFormer2, both on ONNX Runtime. The first runs on the GPU on a Mac (DUB-111); the second is
//! 6 times slower there than on the processor (Jakub's M2 Pro, 24 Dec), so it stays off it.

use crate::music;
use crate::ort::{On, Session};
use letsdubit_core::ports::{Progress, Separator, TwoVoices};
use letsdubit_core::wav::{encode_mono16, read_mono16, read_pcm16, write_pcm16};
use std::io;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::mpsc;
use std::time::Duration;

/// The two-speaker model hears this much at once: 2 s at 16 kHz, the window its authors decode with.
const WINDOW: usize = 32_000;
/// Each window starts this far after the one before, so they share half a second.
const STRIDE: usize = 24_000;
const RATE: u32 = 16_000;

/// How many windows are split at once, each by a model of its own with its share of the threads. One model with every
/// thread took 5.6 s a window on an M2 Pro, two with half of the fast cores each 3.4 s, four 3.9 s (24 Dec). Each
/// needs 1.6 GB.
const AT_ONCE: usize = 2;

pub struct Separation {
    uvr: PathBuf,
    speakers: PathBuf,
    /// The ONNX Runtime with Core ML that ships with the Mac app.
    gpu: Option<PathBuf>,
}

impl Separation {
    /// `uvr` is a UVR MDX-Net model; `speakers` is `mossformer2_ss_16k.onnx` (tools/export-mossformer2.py); `gpu` is
    /// an ONNX Runtime library with Core ML, for the Mac's GPU.
    pub fn new(uvr: impl Into<PathBuf>, speakers: impl Into<PathBuf>, gpu: Option<PathBuf>) -> Self {
        Self { uvr: uvr.into(), speakers: speakers.into(), gpu }
    }

    fn music_model(&self, on: On) -> io::Result<Session> {
        Session::load(&self.uvr, "input", "output", Some(c"batch_size"), on)
    }
}

/// The processor's cores, on a Mac only the fast ones: with the slow ones too, every step waits for them.
fn threads() -> usize {
    fast_cores().unwrap_or_else(|| std::thread::available_parallelism().map_or(2, |n| n.get()))
}

#[cfg(target_os = "macos")]
fn fast_cores() -> Option<usize> {
    use std::ffi::{c_char, c_int, c_void};
    unsafe extern "C" {
        fn sysctlbyname(name: *const c_char, old: *mut c_void, old_len: *mut usize, new: *mut c_void, new_len: usize) -> c_int;
    }
    let (mut n, mut len): (i32, usize) = (0, size_of::<i32>());
    // SAFETY: the value is an int and `len` says so. Intel Macs don't have it and answer an error.
    let answer = unsafe { sysctlbyname(c"hw.perflevel0.logicalcpu".as_ptr(), (&mut n as *mut i32).cast(), &mut len, std::ptr::null_mut(), 0) };
    (answer == 0 && n > 0).then_some(n as usize)
}

#[cfg(not(target_os = "macos"))]
fn fast_cores() -> Option<usize> {
    None
}

/// `mix` with silence after it, so that whole windows cover it.
fn padded(mix: &[f32]) -> Vec<f32> {
    let steps = mix.len().saturating_sub(WINDOW).div_ceil(STRIDE);
    let mut out = mix.to_vec();
    out.resize(WINDOW + steps * STRIDE, 0.0);
    out
}

/// Runs `split` on every window of every mix, `at_once` windows at a time, each worker with a splitter `make` gives it,
/// and hands each mix's answers to `done` as soon as it has them all.
fn split_all<S: FnMut(&mut [f32]) -> io::Result<Vec<f32>>>(
    mixes: &[Vec<f32>],
    at_once: usize,
    make: impl Fn() -> io::Result<S> + Sync,
    mut done: impl FnMut(usize, Vec<Vec<f32>>) -> io::Result<()>,
    progress: Progress,
) -> io::Result<()> {
    let windows: Vec<(usize, usize)> = mixes.iter().enumerate().flat_map(|(m, mix)| (0..=(mix.len() - WINDOW) / STRIDE).map(move |step| (m, step))).collect();
    let mut answers: Vec<Vec<Option<Vec<f32>>>> = mixes.iter().map(|mix| vec![None; (mix.len() - WINDOW) / STRIDE + 1]).collect();
    let (next, stop) = (AtomicUsize::new(0), AtomicBool::new(false));
    std::thread::scope(|scope| {
        let (send, receive) = mpsc::channel();
        for _ in 0..at_once.min(windows.len()) {
            let (send, windows, next, stop, make) = (send.clone(), &windows, &next, &stop, &make);
            scope.spawn(move || {
                let mut split = match make() {
                    Ok(s) => s,
                    Err(e) => return drop(send.send(Err(e))),
                };
                while !stop.load(Ordering::Relaxed)
                    && let Some(&(m, step)) = windows.get(next.fetch_add(1, Ordering::Relaxed))
                {
                    let at = step * STRIDE;
                    let answer = split(&mut mixes[m][at..at + WINDOW].to_vec()).map(|a| (m, step, a));
                    if send.send(answer).is_err() {
                        return;
                    }
                }
            });
        }
        drop(send);
        let mut had = 0;
        let percent = |had: usize| (had * 100 / windows.len().max(1)) as u8;
        let mut take = |(m, step, answer): (usize, usize, Vec<f32>)| {
            answers[m][step] = Some(answer);
            if answers[m].iter().all(Option::is_some) {
                done(m, std::mem::take(&mut answers[m]).into_iter().flatten().collect())?;
            }
            Ok(())
        };
        // Stop is asked for while a window is worked on too (DUB-149).
        let result = loop {
            if !progress(percent(had)) {
                break Err(io::ErrorKind::Interrupted.into());
            }
            match receive.recv_timeout(Duration::from_millis(100)) {
                Ok(answer) => {
                    if let Err(e) = answer.and_then(&mut take) {
                        break Err(e);
                    }
                    had += 1;
                }
                Err(mpsc::RecvTimeoutError::Timeout) => {}
                Err(mpsc::RecvTimeoutError::Disconnected) => break Ok(()),
            }
        };
        // After a failure or a stop the others end after the window they're at.
        stop.store(true, Ordering::Relaxed);
        result
    })
}

/// The two speakers of each window joined: every window's order is matched to the one before by the half second
/// they share, and each window is scaled so that its two voices add up to what went in.
fn join(padded: &[f32], windows: &[Vec<f32>]) -> io::Result<[Vec<f32>; 2]> {
    let mut out = [vec![0.0; padded.len()], vec![0.0; padded.len()]];
    let shared = WINDOW - STRIDE;
    let mut before: Option<[Vec<f32>; 2]> = None;
    for (step, both) in windows.iter().enumerate() {
        let at = step * STRIDE;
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
    Ok(out)
}

impl Separator for Separation {
    fn voices(&self, sound: &Path, voices: &Path, background: &Path, progress: Progress) -> io::Result<()> {
        let (mut channels, rate) = read_pcm16(sound)?;
        if rate != music::RATE {
            return Err(io::Error::new(io::ErrorKind::InvalidData, format!("the sound is {rate} Hz, not {}", music::RATE)));
        }
        channels.truncate(2);
        if channels.len() == 1 {
            channels.push(channels[0].clone());
        }
        let mut sound = <[_; 2]>::try_from(channels).map_err(|_| io::Error::other("the sound has no channels"))?;
        // Whatever goes wrong with the GPU, the processor does the work instead.
        let mut gpu = self.gpu.as_deref().and_then(|library| self.music_model(On::Gpu(library)).ok());
        let mut processor = None;
        let run = |x: &mut [f32]| {
            if let Some(model) = &gpu {
                match model.run(x, &music::SHAPE, music::SIZE) {
                    Ok(answer) if answer.iter().all(|v| v.is_finite()) => return Ok(answer),
                    _ => gpu = None,
                }
            }
            if processor.is_none() {
                processor = Some(self.music_model(On::Processor(threads()))?);
            }
            processor.as_ref().expect("loaded above").run(x, &music::SHAPE, music::SIZE)
        };
        let apart = music::voices(&sound, run, &mut |n| progress(n.min(99)))?;
        write_pcm16(voices, &apart, rate)?;
        for (all, voice) in sound.iter_mut().zip(&apart) {
            all.iter_mut().zip(voice).for_each(|(x, v)| *x -= v);
        }
        write_pcm16(background, &sound, rate)?;
        progress(100);
        Ok(())
    }

    fn speakers(&self, overlaps: &[TwoVoices], progress: Progress) -> io::Result<()> {
        let mut lengths = Vec::new();
        let mut mixes = Vec::new();
        for o in overlaps {
            let (mix, rate) = read_mono16(&o.both)?;
            if rate != RATE {
                return Err(io::Error::new(io::ErrorKind::InvalidData, format!("the sound is {rate} Hz, not {RATE}")));
            }
            lengths.push(mix.len());
            mixes.push(padded(&mix));
        }
        let at_once = AT_ONCE.min(threads());
        let make = || {
            let model = Session::load(&self.speakers, "mix", "speakers", None, On::Processor(threads() / at_once))?;
            Ok(move |window: &mut [f32]| model.run(window, &[1, WINDOW as i64], 2 * WINDOW))
        };
        let save = |samples: &[f32], to: &Path| {
            let part = to.with_extension("part.wav");
            std::fs::write(&part, encode_mono16(samples, RATE))?;
            std::fs::rename(part, to)
        };
        split_all(&mixes, at_once, make, |m, windows| {
            let [first, second] = join(&mixes[m], &windows)?;
            save(&first[..lengths[m]], &overlaps[m].a)?;
            save(&second[..lengths[m]], &overlaps[m].b)
        }, progress)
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
        let long = padded(&mix);
        let windows: Vec<Vec<f32>> = (0..3).map(|n| fake(&mut flip, &long[n * STRIDE..n * STRIDE + WINDOW])).collect();
        assert_eq!(long.len(), 2 * STRIDE + WINDOW, "three windows cover it");
        let [a, b] = join(&long, &windows).unwrap();
        let (positive, negative) = if a[0] > 0.0 { (&a, &b) } else { (&b, &a) };
        for (i, x) in mix.iter().enumerate() {
            assert!((positive[i] - x.max(0.0)).abs() < 1e-4 && (negative[i] - x.min(0.0)).abs() < 1e-4, "at {i}: {} {}", positive[i], negative[i]);
        }
    }

    #[test]
    fn a_span_shorter_than_a_window_is_one_window() {
        assert_eq!(padded(&[0.25; 9_600]).len(), WINDOW);
        assert_eq!(padded(&[0.25; WINDOW]).len(), WINDOW);
    }

    #[test]
    fn two_windows_are_split_at_once_and_each_mix_gets_its_own_in_order() {
        // Mixes of 3, 1 and 2 windows; each window answers with its first sample.
        let mixes: Vec<Vec<f32>> = [3, 1, 2].iter().enumerate().map(|(m, n)| (0..WINDOW + (n - 1) * STRIDE).map(|i| (m * 10 + i / STRIDE) as f32).collect()).collect();
        // Nobody answers until two are at it.
        let together = std::sync::Barrier::new(2);
        let made = AtomicUsize::new(0);
        let make = || {
            made.fetch_add(1, Ordering::Relaxed);
            Ok(|w: &mut [f32]| {
                together.wait();
                Ok(vec![w[0]])
            })
        };
        let (mut got, mut seen) = (vec![Vec::new(); 3], Vec::new());
        split_all(&mixes, 2, make, |m, answers| {
            got[m] = answers.concat();
            Ok(())
        }, &mut |n| {
            seen.push(n);
            true
        }).unwrap();
        // Asked for a Stop meanwhile, too.
        seen.dedup();
        assert_eq!(got, [vec![0.0, 1.0, 2.0], vec![10.0], vec![20.0, 21.0]]);
        assert_eq!((made.into_inner(), seen), (2, vec![0, 16, 33, 50, 66, 83, 100]));
    }

    #[test]
    fn a_window_that_fails_ends_the_split_with_its_error() {
        let mixes = vec![vec![0.0; WINDOW + 5 * STRIDE]];
        let make = || Ok(|_: &mut [f32]| Err(io::Error::other("out of memory")));
        let e = split_all(&mixes, 2, make, |_, _| panic!("nothing is whole"), &mut |_| true).unwrap_err();
        assert_eq!(e.to_string(), "out of memory");
    }

    /// Finding 84: nothing asked for a Stop while the voices were split.
    #[test]
    fn a_stop_ends_the_split_after_the_windows_its_at() {
        let mixes = vec![vec![0.0; WINDOW + 50 * STRIDE]];
        let runs = AtomicUsize::new(0);
        let make = || {
            Ok(|_: &mut [f32]| {
                runs.fetch_add(1, Ordering::Relaxed);
                std::thread::sleep(Duration::from_millis(300));
                Ok(vec![])
            })
        };
        let e = split_all(&mixes, 2, make, |_, _| panic!("nothing is whole"), &mut |_| runs.load(Ordering::Relaxed) == 0).unwrap_err();
        assert_eq!((e.kind(), runs.into_inner() <= 2), (io::ErrorKind::Interrupted, true));
    }
}
