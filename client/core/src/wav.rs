//! Reads the 16-bit mono WAV that `Media::speech` writes, as samples from -1 to 1.

use std::io;

fn bad(why: &str) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, format!("not a 16-bit mono WAV: {why}"))
}

fn u16_at(b: &[u8], i: usize) -> u16 {
    u16::from_le_bytes([b[i], b[i + 1]])
}

fn u32_at(b: &[u8], i: usize) -> u32 {
    u32::from_le_bytes([b[i], b[i + 1], b[i + 2], b[i + 3]])
}

/// The samples and how many there are each second.
pub fn mono16(bytes: &[u8]) -> io::Result<(Vec<f32>, u32)> {
    let (mut channels, rate) = pcm16(bytes)?;
    if channels.len() != 1 {
        return Err(bad("not PCM, mono, 16-bit"));
    }
    Ok((channels.remove(0), rate))
}

/// Each channel's samples of a 16-bit PCM WAV, and how many there are each second (DUB-56: the sound to split is stereo).
pub fn pcm16(bytes: &[u8]) -> io::Result<(Vec<Vec<f32>>, u32)> {
    if bytes.len() < 12 || &bytes[0..4] != b"RIFF" || &bytes[8..12] != b"WAVE" {
        return Err(bad("no RIFF header"));
    }
    let (mut format, mut at) = (None, 12);
    while at + 8 <= bytes.len() {
        let id = &bytes[at..at + 4];
        let len = u32_at(bytes, at + 4) as usize;
        let body = at + 8;
        let end = (body + len).min(bytes.len());
        if id == b"fmt " {
            let count = if end - body < 16 { 0 } else { u16_at(bytes, body + 2) as usize };
            if count == 0 || u16_at(bytes, body) != 1 || u16_at(bytes, body + 14) != 16 {
                return Err(bad("not PCM, mono, 16-bit"));
            }
            format = Some((count, u32_at(bytes, body + 4)));
        } else if id == b"data" {
            let (count, rate) = format.ok_or_else(|| bad("data before fmt"))?;
            let mut channels = vec![Vec::with_capacity((end - body) / 2 / count); count];
            for (i, c) in bytes[body..end].chunks_exact(2).enumerate() {
                channels[i % count].push(i16::from_le_bytes([c[0], c[1]]) as f32 / 32768.0);
            }
            let whole = channels[count - 1].len();
            channels.iter_mut().for_each(|c| c.truncate(whole));
            return Ok((channels, rate));
        }
        at = body + len + (len & 1);
    }
    Err(bad("no data"))
}

/// Writes samples from -1 to 1 as a 16-bit mono WAV (DUB-11 takes).
pub fn encode_mono16(samples: &[f32], rate: u32) -> Vec<u8> {
    encode_pcm16(&[samples], rate)
}

/// Writes channels of samples from -1 to 1 (as long as the shortest) as a 16-bit WAV.
pub fn encode_pcm16(channels: &[&[f32]], rate: u32) -> Vec<u8> {
    let count = channels.len() as u16;
    let frames = channels.iter().map(|c| c.len()).min().unwrap_or(0);
    let data = (frames * channels.len() * 2) as u32;
    let mut b = Vec::with_capacity(44 + data as usize);
    b.extend(b"RIFF");
    b.extend((36 + data).to_le_bytes());
    b.extend(b"WAVEfmt ");
    b.extend(16u32.to_le_bytes());
    b.extend(1u16.to_le_bytes()); // PCM
    b.extend(count.to_le_bytes());
    b.extend(rate.to_le_bytes());
    b.extend((rate * 2 * count as u32).to_le_bytes());
    b.extend((2 * count).to_le_bytes());
    b.extend(16u16.to_le_bytes());
    b.extend(b"data");
    b.extend(data.to_le_bytes());
    for i in 0..frames {
        for c in channels {
            b.extend(((c[i].clamp(-1.0, 1.0) * 32767.0).round() as i16).to_le_bytes());
        }
    }
    b
}

/// Reads a file with [`mono16`].
pub fn read_mono16(path: &std::path::Path) -> io::Result<(Vec<f32>, u32)> {
    mono16(&std::fs::read(path)?)
}

/// Loudness, `per_second` bytes a second: the loudest sample of each step, 0 to 255 (DUB-26: your take's waveform).
pub fn peaks(samples: &[f32], rate: u32, per_second: u32) -> Vec<u8> {
    let step = rate as f64 / per_second.max(1) as f64;
    let n = (samples.len() as f64 / step).ceil() as usize;
    (0..n)
        .map(|i| {
            let (a, b) = (((i as f64) * step).round() as usize, (((i + 1) as f64) * step).round().min(samples.len() as f64) as usize);
            let top = samples[a.min(b)..b].iter().fold(0f32, |m, s| m.max(s.abs()));
            (top.min(1.0) * 255.0).round() as u8
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stereo_is_written_and_read_back_channel_by_channel() {
        let (l, r) = ([0.5, -0.5, 0.25], [0.0, 0.125, -1.0]);
        let (got, rate) = pcm16(&encode_pcm16(&[&l, &r], 44_100)).unwrap();
        assert_eq!(rate, 44_100);
        for (want, got) in [l, r].iter().zip(&got) {
            assert!(want.iter().zip(got).all(|(a, b)| (a - b).abs() < 0.001), "{got:?}");
        }
        assert!(mono16(&encode_pcm16(&[&l, &r], 44_100)).is_err(), "two channels aren't mono");
    }

    fn wav(channels: u16, bits: u16, samples: &[i16]) -> Vec<u8> {
        let data: Vec<u8> = samples.iter().flat_map(|s| s.to_le_bytes()).collect();
        let mut b = b"RIFF".to_vec();
        b.extend((36 + data.len() as u32).to_le_bytes());
        b.extend(b"WAVEfmt ");
        b.extend(16u32.to_le_bytes());
        b.extend(1u16.to_le_bytes());
        b.extend(channels.to_le_bytes());
        b.extend(16_000u32.to_le_bytes());
        b.extend(32_000u32.to_le_bytes());
        b.extend(2u16.to_le_bytes());
        b.extend(bits.to_le_bytes());
        // A chunk FFmpeg adds, which the reader skips.
        b.extend(b"LIST");
        b.extend(3u32.to_le_bytes());
        b.extend([1, 2, 3, 0]);
        b.extend(b"data");
        b.extend((data.len() as u32).to_le_bytes());
        b.extend(data);
        b
    }

    #[test]
    fn reads_samples_and_rate_past_other_chunks() {
        let (s, rate) = mono16(&wav(1, 16, &[0, 16384, -32768])).unwrap();
        assert_eq!(rate, 16_000);
        assert_eq!(s, vec![0.0, 0.5, -1.0]);
    }

    #[test]
    fn refuses_stereo_and_other_formats() {
        assert!(mono16(&wav(2, 16, &[0, 0])).is_err());
        assert!(mono16(&wav(1, 8, &[0])).is_err());
        assert!(mono16(b"RIFF....WAVX").is_err());
        assert!(mono16(b"").is_err());
    }

    #[test]
    fn peaks_are_the_loudest_sample_of_each_step() {
        let mut s = vec![0f32; 48_000];
        s[24_000..].fill(-0.5);
        let p = peaks(&s, 48_000, 50);
        assert_eq!(p.len(), 50);
        assert_eq!(p[0], 0);
        assert_eq!(p[49], 128);
        assert!(peaks(&[], 48_000, 50).is_empty());
    }
}
