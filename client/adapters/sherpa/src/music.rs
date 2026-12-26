//! The voices apart from the music (DUB-111): a UVR MDX-Net model sees 5.9 s of stereo sound at a time as a
//! spectrogram and answers with the spectrogram of the voices. The same sums as sherpa-onnx's own source separation,
//! which can't use a Mac's GPU.

use letsdubit_core::ports::Progress;
use rustfft::num_complex::Complex;
use rustfft::{Fft, FftPlanner};
use std::io;
use std::sync::Arc;

pub const RATE: u32 = 44_100;
const FFT: usize = 6_144;
const HOP: usize = 1_024;
const BINS: usize = 3_072;
const FRAMES: usize = 256;
/// What the model hears at once.
const WINDOW: usize = HOP * (FRAMES - 1);
/// The model is unsure at the ends of a window, so this much of each is thrown away and the windows overlap by it.
const TRIM: usize = FFT / 2;
/// What each window adds to the voices.
const STEP: usize = WINDOW - 2 * TRIM;
/// The model's input and output: left real, left imaginary, right real, right imaginary; each `BINS` rows of `FRAMES`.
pub const SHAPE: [i64; 4] = [1, 4, BINS as i64, FRAMES as i64];
pub const SIZE: usize = 4 * BINS * FRAMES;

struct Spectrogram {
    forward: Arc<dyn Fft<f32>>,
    back: Arc<dyn Fft<f32>>,
    hann: Vec<f32>,
}

/// Where row `bin`, column `frame` of part `part` is in the model's input and output.
fn at(part: usize, bin: usize, frame: usize) -> usize {
    (part * BINS + bin) * FRAMES + frame
}

impl Spectrogram {
    fn new() -> Self {
        let mut planner = FftPlanner::new();
        let hann = (0..FFT).map(|i| 0.5 - 0.5 * (std::f32::consts::TAU * i as f32 / FFT as f32).cos()).collect();
        Self { forward: planner.plan_fft_forward(FFT), back: planner.plan_fft_inverse(FFT), hann }
    }

    /// `sound` holds `WINDOW` samples, left as the real and right as the imaginary part: one transform does both.
    fn of(&self, sound: &[Complex<f32>]) -> Vec<f32> {
        let mut out = vec![0.0; SIZE];
        let mut buf = vec![Complex::default(); FFT];
        let last = WINDOW as isize - 1;
        for frame in 0..FRAMES {
            for (i, (x, w)) in buf.iter_mut().zip(&self.hann).enumerate() {
                // Past an end the sound is mirrored.
                let k = ((frame * HOP + i) as isize - TRIM as isize).abs();
                *x = sound[if k > last { 2 * last - k } else { k } as usize] * w;
            }
            self.forward.process(&mut buf);
            for bin in 0..BINS {
                let (z, mirror) = (buf[bin], buf[(FFT - bin) % FFT].conj());
                let (left, right) = ((z + mirror) * 0.5, (z - mirror) * Complex::new(0.0, -0.5));
                for (part, v) in [left.re, left.im, right.re, right.im].into_iter().enumerate() {
                    out[at(part, bin, frame)] = v;
                }
            }
        }
        out
    }

    /// The sound of a spectrogram, as `of` takes it.
    fn sound(&self, spectrogram: &[f32]) -> Vec<Complex<f32>> {
        let mut out = vec![Complex::default(); WINDOW + 2 * TRIM];
        let mut weight = vec![0.0f32; out.len()];
        let mut buf = vec![Complex::default(); FFT];
        let i = Complex::new(0.0, 1.0);
        for frame in 0..FRAMES {
            buf[BINS] = Complex::default();
            for bin in 0..BINS {
                let v = |part| spectrogram[at(part, bin, frame)];
                if bin == 0 {
                    buf[0] = Complex::new(v(0), v(2));
                    continue;
                }
                let (left, right) = (Complex::new(v(0), v(1)), Complex::new(v(2), v(3)));
                buf[bin] = left + i * right;
                buf[FFT - bin] = left.conj() + i * right.conj();
            }
            self.back.process(&mut buf);
            for (k, (x, w)) in buf.iter().zip(&self.hann).enumerate() {
                out[frame * HOP + k] += x * (w / FFT as f32);
                weight[frame * HOP + k] += w * w;
            }
        }
        out.iter().zip(&weight).skip(TRIM).take(WINDOW).map(|(x, w)| if *w > 0.0 { x / w } else { *x }).collect()
    }
}

/// The voices of a stereo sound at `RATE`, window by window through `model`; the rest is the sound without them.
/// `progress` hears 0 to 100, and false from it stops.
pub fn voices(sound: &[Vec<f32>; 2], mut model: impl FnMut(&mut [f32]) -> io::Result<Vec<f32>>, progress: Progress) -> io::Result<[Vec<f32>; 2]> {
    let [left, right] = sound;
    let frames = left.len().min(right.len());
    let spectrogram = Spectrogram::new();
    let mut out = [Vec::with_capacity(frames), Vec::with_capacity(frames)];
    let windows = frames.div_ceil(STEP);
    for n in 0..windows {
        let start = n * STEP;
        // Silence before the start and after the end.
        let heard: Vec<Complex<f32>> = (start..start + WINDOW)
            .map(|k| k.checked_sub(TRIM).filter(|k| *k < frames).map_or(Complex::default(), |k| Complex::new(left[k], right[k])))
            .collect();
        let answer = model(&mut spectrogram.of(&heard))?;
        if answer.len() != SIZE {
            return Err(io::Error::other("the voice split model answered with another length"));
        }
        let kept = STEP.min(frames - start);
        for x in &spectrogram.sound(&answer)[TRIM..TRIM + kept] {
            out[0].push(x.re);
            out[1].push(x.im);
        }
        if !progress(((n + 1) * 100 / windows) as u8) {
            return Err(io::ErrorKind::Interrupted.into());
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 14 s: more than two windows, different left and right.
    fn sound() -> [Vec<f32>; 2] {
        let tone = |hz: f32| (0..14 * RATE as usize).map(move |i| 0.3 * (std::f32::consts::TAU * hz * i as f32 / RATE as f32).sin());
        [tone(220.0).collect(), tone(1_000.0).zip(tone(3_100.0)).map(|(a, b)| a + b).collect()]
    }

    #[test]
    fn what_the_model_keeps_comes_back_as_it_went_in_at_every_join() {
        let sound = sound();
        let mut seen = Vec::new();
        let all = voices(&sound, |x| Ok(x.to_vec()), &mut |n| {
            seen.push(n);
            true
        }).unwrap();
        assert_eq!(seen, [33, 66, 100]);
        for (got, want) in all.iter().zip(&sound) {
            assert_eq!(got.len(), want.len());
            let off = got.iter().zip(want).map(|(a, b)| (a - b).abs()).fold(0.0, f32::max);
            assert!(off < 1e-3, "off by {off}");
        }
    }

    #[test]
    fn a_stop_ends_it_after_the_window_its_at() {
        let mut runs = 0;
        let got = voices(&sound(), |x| {
            runs += 1;
            Ok(x.to_vec())
        }, &mut |_| false);
        assert_eq!((got.unwrap_err().kind(), runs), (io::ErrorKind::Interrupted, 1));
    }

    #[test]
    fn left_and_right_reach_the_model_apart() {
        let sound = sound();
        let only_left = voices(&sound, |x| Ok(x.iter().enumerate().map(|(i, v)| if i < SIZE / 2 { *v } else { 0.0 }).collect()), &mut |_| true).unwrap();
        assert!(only_left[0].iter().zip(&sound[0]).all(|(a, b)| (a - b).abs() < 1e-3));
        assert!(only_left[1].iter().all(|x| x.abs() < 1e-3));
        // 1 kHz is bin 139 of the right side, in every column.
        voices(&sound, |x| {
            let loud = |bin: usize| x[at(2, bin, 100)].hypot(x[at(3, bin, 100)]);
            assert!(loud(139) > 100.0 && loud(139) > 100.0 * loud(300), "{} {}", loud(139), loud(300));
            Ok(x.to_vec())
        }, &mut |_| true).unwrap();
    }
}
