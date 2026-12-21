//! How loud speech is, and a take brought to the loudness of the voice it replaces (DUB-64, Jakub, 21 Dec: "make the
//! recording loudness match the original audio loudness").

/// Loudness is measured in steps this long.
const STEP_MS: u64 = 50;
/// Steps more than this much quieter than the speech's loud part are pauses and room noise, left out (-20 dB).
const PAUSE_BELOW: f32 = 0.01;
/// Quieter than this all through (-60 dBFS) is silence: nothing to measure.
const SILENCE: f32 = 0.001;
/// A take is turned up or down at most this many times (20 dB), so a take of silence isn't blown up into hiss.
pub const MAX_GAIN: f32 = 10.0;
/// The loudest sample a take is turned up to, so it never clips.
pub const PEAK: f32 = 0.97;

/// How loud the speech in `samples` is: the RMS of its 50 ms steps, leaving out the pauses between words (steps 20 dB
/// under the loud part). Pauses and silence before and after the words don't change it. None for silence.
pub fn speech(samples: &[f32], rate: u32) -> Option<f32> {
    let step = ((rate as u64 * STEP_MS / 1000) as usize).max(1);
    let mut powers: Vec<f32> = samples.chunks(step).map(|c| c.iter().map(|x| x * x).sum::<f32>() / c.len() as f32).collect();
    if powers.is_empty() {
        return None;
    }
    powers.sort_by(|a, b| a.total_cmp(b));
    // The loud part: not the loudest step, which a pop or a click can be.
    let loud = powers[(powers.len() - 1) * 95 / 100];
    if loud < SILENCE * SILENCE {
        return None;
    }
    let spoken: Vec<f32> = powers.into_iter().filter(|p| *p >= loud * PAUSE_BELOW).collect();
    Some((spoken.iter().sum::<f32>() / spoken.len() as f32).sqrt())
}

/// `samples` turned up or down to `target` (a [`speech`] level): at most [`MAX_GAIN`] either way and never past
/// [`PEAK`]. Silence is left as it is.
pub fn matched(samples: &[f32], rate: u32, target: f32) -> Vec<f32> {
    let Some(now) = speech(samples, rate) else { return samples.to_vec() };
    let peak = samples.iter().fold(0f32, |m, x| m.max(x.abs()));
    let gain = (target / now).clamp(1.0 / MAX_GAIN, MAX_GAIN).min(PEAK / peak.max(f32::MIN_POSITIVE));
    samples.iter().map(|x| x * gain).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    const RATE: u32 = 16_000;

    fn tone(amp: f32, ms: u64) -> Vec<f32> {
        (0..RATE as u64 * ms / 1000).map(|i| amp * (i as f32 * 0.07).sin()).collect()
    }

    fn silence(ms: u64) -> Vec<f32> {
        vec![0.0; (RATE as u64 * ms / 1000) as usize]
    }

    fn db(a: f32, b: f32) -> f32 {
        20.0 * (a / b).log10()
    }

    #[test]
    fn silence_before_and_after_the_words_doesnt_make_them_quieter() {
        let words = tone(0.3, 1000);
        let padded: Vec<f32> = [silence(2000), words.clone(), silence(3000)].concat();
        let (a, b) = (speech(&words, RATE).unwrap(), speech(&padded, RATE).unwrap());
        assert!(db(a, b).abs() < 0.5, "{a} vs {b}");
        assert_eq!(speech(&silence(1000), RATE), None);
        assert_eq!(speech(&[], RATE), None);
    }

    #[test]
    fn a_quiet_take_is_turned_up_to_the_voice_it_replaces() {
        let original = speech(&tone(0.3, 1000), RATE).unwrap();
        let take: Vec<f32> = [silence(500), tone(0.05, 1000), silence(500)].concat();
        let got = speech(&matched(&take, RATE, original), RATE).unwrap();
        assert!(db(got, original).abs() < 0.5, "{} dB off", db(got, original));
        // And a loud one down.
        let got = speech(&matched(&tone(0.9, 1000), RATE, original), RATE).unwrap();
        assert!(db(got, original).abs() < 0.5, "{} dB off", db(got, original));
    }

    #[test]
    fn a_take_is_never_turned_up_past_clipping_or_more_than_20_db() {
        let target = speech(&tone(0.6, 1000), RATE).unwrap();
        // One loud pop in a quiet take: turned up only until the pop is at the top.
        let mut take = tone(0.1, 1000);
        take[100] = 0.8;
        let out = matched(&take, RATE, target);
        assert!(out.iter().all(|x| x.abs() <= PEAK + 1e-6));
        // Very quiet room noise isn't turned up a thousand times.
        let hiss = tone(0.002, 1000);
        let out = matched(&hiss, RATE, target);
        assert!(db(speech(&out, RATE).unwrap(), speech(&hiss, RATE).unwrap()) <= 20.01);
        // Silence stays silence.
        assert_eq!(matched(&silence(100), RATE, target), silence(100));
    }
}
