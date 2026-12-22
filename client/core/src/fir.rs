//! Filters over long sound, standard library only. A filter as long as the ones here is many times faster through a
//! fast Fourier transform, a block at a time, than sample by sample.

use std::f64::consts::PI;

/// A linear-phase band-pass (windowed sinc, Hann), odd length: applied centred it shifts nothing in time, so taking
/// it away leaves the rest of the sound exactly as it was.
pub fn band_pass(rate: u32, taps: usize, band: (f32, f32)) -> Vec<f32> {
    let half = (taps / 2) as isize;
    let (lo, hi) = (band.0 / rate as f32, (band.1 / rate as f32).min(0.5));
    let sinc = |f: f32, n: isize| if n == 0 { 2.0 * f } else { (2.0 * std::f32::consts::PI * f * n as f32).sin() / (std::f32::consts::PI * n as f32) };
    (-half..=half)
        .map(|n| {
            let w = 0.5 - 0.5 * (2.0 * std::f32::consts::PI * (n + half) as f32 / (taps - 1) as f32).cos();
            (sinc(hi, n) - sinc(lo, n)) * w
        })
        .collect()
}

/// A filter ready to run: the same both ways from its middle, like [`band_pass`] makes, and an odd length.
pub struct Fir {
    taps: usize,
    fft: Fft,
    /// The filter's own transform, already divided by the block's length.
    response: Vec<(f32, f32)>,
}

impl Fir {
    pub fn new(filter: &[f32]) -> Self {
        // Blocks 8 times the filter: longer ones cost more in the transform, shorter ones overlap too much.
        let size = (filter.len() * 8).next_power_of_two();
        let fft = Fft::new(size);
        let mut response = vec![(0.0, 0.0); size];
        for (r, x) in response.iter_mut().zip(filter) {
            r.0 = x / size as f32;
        }
        fft.forward(&mut response);
        Self { taps: filter.len(), fft, response }
    }

    /// `sound[from..to]` filtered, hearing what is around it; silence before the sound's start and after its end.
    pub fn run(&self, sound: &[f32], from: usize, to: usize) -> Vec<f32> {
        let half = self.taps / 2;
        let size = self.response.len();
        // Each block gives this many samples; the rest of it only leads into them.
        let step = size - (self.taps - 1);
        let at = |i: usize| i.checked_sub(half).and_then(|i| sound.get(i)).copied().unwrap_or(0.0);
        let mut out = Vec::with_capacity(to.saturating_sub(from) + 2 * step);
        let mut block = vec![(0.0, 0.0); size];
        while out.len() < to.saturating_sub(from) {
            // The filter is real, so two blocks go through at once: one as the real part, the next as the imaginary.
            let start = from + out.len();
            for (k, b) in block.iter_mut().enumerate() {
                *b = (at(start + k), at(start + step + k));
            }
            self.fft.forward(&mut block);
            for (b, r) in block.iter_mut().zip(&self.response) {
                *b = times(*b, *r);
            }
            self.fft.back(&mut block);
            let made = &block[self.taps - 1..];
            out.extend(made.iter().map(|b| b.0));
            out.extend(made.iter().map(|b| b.1));
        }
        out.truncate(to.saturating_sub(from));
        out
    }
}

fn times(a: (f32, f32), b: (f32, f32)) -> (f32, f32) {
    (a.0 * b.0 - a.1 * b.1, a.0 * b.1 + a.1 * b.0)
}

/// Fast Fourier transform (radix 2). `forward` leaves its result in bit-reversed order and `back` reads it that way:
/// multiplying two results doesn't care about the order, so neither has to sort.
struct Fft {
    /// `turns[k]` is e^(-2πik/size), for the first half of the circle.
    turns: Vec<(f32, f32)>,
}

impl Fft {
    fn new(size: usize) -> Self {
        let angle = |k: usize| -2.0 * PI * k as f64 / size as f64;
        Self { turns: (0..size / 2).map(|k| (angle(k).cos() as f32, angle(k).sin() as f32)).collect() }
    }

    fn forward(&self, x: &mut [(f32, f32)]) {
        let mut half = x.len() / 2;
        while half > 0 {
            let every = self.turns.len() / half;
            for group in x.chunks_exact_mut(2 * half) {
                let (a, b) = group.split_at_mut(half);
                for ((a, b), turn) in a.iter_mut().zip(b).zip(self.turns.iter().step_by(every)) {
                    let gap = (a.0 - b.0, a.1 - b.1);
                    *a = (a.0 + b.0, a.1 + b.1);
                    *b = times(gap, *turn);
                }
            }
            half /= 2;
        }
    }

    /// Undoes `forward`, times the length.
    fn back(&self, x: &mut [(f32, f32)]) {
        let mut half = 1;
        while half < x.len() {
            let every = self.turns.len() / half;
            for group in x.chunks_exact_mut(2 * half) {
                let (a, b) = group.split_at_mut(half);
                for ((a, b), turn) in a.iter_mut().zip(b).zip(self.turns.iter().step_by(every)) {
                    let turned = times(*b, (turn.0, -turn.1));
                    (*a, *b) = ((a.0 + turned.0, a.1 + turned.1), (a.0 - turned.0, a.1 - turned.1));
                }
            }
            half *= 2;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The filter done the plain way: every sample times every tap.
    fn plainly(sound: &[f32], filter: &[f32], from: usize, to: usize) -> Vec<f32> {
        let half = filter.len() / 2;
        (from..to)
            .map(|i| (0..filter.len()).filter_map(|k| Some(filter[k] * sound.get((i + k).checked_sub(half)?)?)).sum())
            .collect()
    }

    #[test]
    fn the_same_as_doing_it_sample_by_sample() {
        let mut x = 1u32;
        let sound: Vec<f32> = std::iter::repeat_with(|| {
            x ^= x << 13;
            x ^= x >> 17;
            x ^= x << 5;
            x as f32 / u32::MAX as f32 * 2.0 - 1.0
        })
        .take(30_000)
        .collect();
        for (taps, from, to) in [(1023, 0, 30_000), (255, 0, 7), (255, 11_111, 23_456), (1023, 29_990, 30_000), (255, 500, 500)] {
            let filter = band_pass(44_100, taps, (120.0, 10_000.0));
            let (fast, slow) = (Fir::new(&filter).run(&sound, from, to), plainly(&sound, &filter, from, to));
            assert_eq!(fast.len(), slow.len());
            let off = fast.iter().zip(&slow).map(|(a, b)| (a - b).abs()).fold(0.0, f32::max);
            // A sixth of the smallest step a 16-bit sound can hold.
            assert!(off < 5e-6, "{taps} taps, {from} to {to}: off by {off}");
        }
    }
}
