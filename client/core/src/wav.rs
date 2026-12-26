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
    b.extend(header(count, rate, data));
    for i in 0..frames {
        for c in channels {
            b.extend(sample(c[i]));
        }
    }
    b
}

fn sample(x: f32) -> [u8; 2] {
    ((x.clamp(-1.0, 1.0) * 32767.0).round() as i16).to_le_bytes()
}

/// What a 16-bit WAV starts with, before `data` bytes of samples.
fn header(count: u16, rate: u32, data: u32) -> Vec<u8> {
    let mut b = Vec::with_capacity(44);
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
    b
}

/// A 16-bit WAV file read a part at a time: a long video's whole sound takes gigabytes (DUB-191).
pub struct WavReader {
    file: std::fs::File,
    /// Where the samples start in the file.
    samples: u64,
    channels: usize,
    pub rate: u32,
    /// How many samples each channel has.
    pub frames: usize,
}

impl WavReader {
    pub fn open(path: &std::path::Path) -> io::Result<Self> {
        use std::io::{Read, Seek, SeekFrom};
        let mut file = std::fs::File::open(path)?;
        let size = file.metadata()?.len();
        let mut head = [0u8; 12];
        file.read_exact(&mut head).map_err(|_| bad("no RIFF header"))?;
        if &head[0..4] != b"RIFF" || &head[8..12] != b"WAVE" {
            return Err(bad("no RIFF header"));
        }
        let mut format = None;
        loop {
            let mut chunk = [0u8; 8];
            file.read_exact(&mut chunk).map_err(|_| bad("no data"))?;
            let len = u32_at(&chunk, 4) as u64;
            let body = file.stream_position()?;
            if &chunk[0..4] == b"fmt " {
                let mut b = [0u8; 16];
                file.read_exact(&mut b).map_err(|_| bad("not PCM, 16-bit"))?;
                let channels = u16_at(&b, 2) as usize;
                if len < 16 || channels == 0 || u16_at(&b, 0) != 1 || u16_at(&b, 14) != 16 {
                    return Err(bad("not PCM, 16-bit"));
                }
                format = Some((channels, u32_at(&b, 4)));
            } else if &chunk[0..4] == b"data" {
                let (channels, rate) = format.ok_or_else(|| bad("data before fmt"))?;
                let frames = len.min(size.saturating_sub(body)) as usize / 2 / channels;
                return Ok(Self { file, samples: body, channels, rate, frames });
            }
            file.seek(SeekFrom::Start(body + len + (len & 1)))?;
        }
    }

    pub fn channels(&self) -> usize {
        self.channels
    }

    /// Each channel's samples `from..to`, as many of them as there are.
    pub fn read(&mut self, from: usize, to: usize) -> io::Result<Vec<Vec<f32>>> {
        use std::io::{Read, Seek, SeekFrom};
        let to = to.min(self.frames);
        let from = from.min(to);
        let frame = 2 * self.channels;
        self.file.seek(SeekFrom::Start(self.samples + (from * frame) as u64))?;
        let mut bytes = vec![0; (to - from) * frame];
        self.file.read_exact(&mut bytes)?;
        let of = |c: usize| bytes.chunks_exact(frame).map(|b| i16::from_le_bytes([b[2 * c], b[2 * c + 1]]) as f32 / 32768.0).collect();
        Ok((0..self.channels).map(of).collect())
    }
}

/// Writes a 16-bit WAV file a part at a time, the same as [`write_pcm16`] with all of them.
pub struct WavWriter(io::BufWriter<std::fs::File>);

impl WavWriter {
    /// `frames`: how many samples each channel gets in all.
    pub fn create(path: &std::path::Path, channels: usize, rate: u32, frames: usize) -> io::Result<Self> {
        use std::io::Write;
        let mut file = io::BufWriter::new(std::fs::File::create(path)?);
        file.write_all(&header(channels as u16, rate, (frames * channels * 2) as u32))?;
        Ok(Self(file))
    }

    pub fn write(&mut self, channels: &[Vec<f32>]) -> io::Result<()> {
        use std::io::Write;
        for i in 0..channels[0].len() {
            for c in channels {
                self.0.write_all(&sample(c[i]))?;
            }
        }
        Ok(())
    }

    /// Without this an error of the last part would go unseen.
    pub fn finish(mut self) -> io::Result<()> {
        use std::io::Write;
        self.0.flush()
    }
}

/// Writes a file with [`encode_pcm16`].
pub fn write_pcm16(path: &std::path::Path, channels: &[Vec<f32>], rate: u32) -> io::Result<()> {
    std::fs::write(path, encode_pcm16(&channels.iter().map(Vec::as_slice).collect::<Vec<_>>(), rate))
}

/// Reads a file with [`pcm16`].
pub fn read_pcm16(path: &std::path::Path) -> io::Result<(Vec<Vec<f32>>, u32)> {
    pcm16(&std::fs::read(path)?)
}

/// Whether every sample of a 16-bit WAV file is zero. False for a file that can't be read.
pub fn is_silent(path: &std::path::Path) -> bool {
    use std::io::{BufReader, Read, Seek, SeekFrom};
    let silent = || -> io::Result<bool> {
        let mut f = BufReader::new(std::fs::File::open(path)?);
        let mut head = [0u8; 12];
        f.read_exact(&mut head)?;
        if &head[0..4] != b"RIFF" || &head[8..12] != b"WAVE" {
            return Err(bad("no RIFF header"));
        }
        loop {
            let mut chunk = [0u8; 8];
            f.read_exact(&mut chunk)?;
            let len = u32_at(&chunk, 4) as u64;
            if &chunk[0..4] != b"data" {
                f.seek(SeekFrom::Current((len + (len & 1)) as i64))?;
                continue;
            }
            let (mut left, mut part) = (len, [0u8; 1 << 16]);
            while left > 0 {
                let n = f.read(&mut part[..left.min(1 << 16) as usize])?;
                if n == 0 {
                    break;
                }
                if part[..n].iter().any(|b| *b != 0) {
                    return Ok(false);
                }
                left -= n as u64;
            }
            return Ok(true);
        }
    };
    silent().unwrap_or(false)
}

/// The channels as one: the mean of their samples.
pub fn mixed_down(channels: &[Vec<f32>]) -> Vec<f32> {
    let frames = channels.iter().map(Vec::len).min().unwrap_or(0);
    let n = channels.len().max(1) as f32;
    (0..frames).map(|i| channels.iter().map(|c| c[i]).sum::<f32>() / n).collect()
}

/// Reads a file with [`mono16`].
pub fn read_mono16(path: &std::path::Path) -> io::Result<(Vec<f32>, u32)> {
    mono16(&std::fs::read(path)?)
}

/// The part of a 16-bit mono WAV file from `from_ms` to `to_ms`, read without reading the rest (DUB-64: one line's
/// sound out of the whole video's).
pub fn read_mono16_span(path: &std::path::Path, from_ms: u64, to_ms: u64) -> io::Result<(Vec<f32>, u32)> {
    let mut wav = WavReader::open(path)?;
    if wav.channels != 1 {
        return Err(bad("not PCM, mono, 16-bit"));
    }
    let at = |ms: u64| (ms * wav.rate as u64 / 1000) as usize;
    let (from, to) = (at(from_ms), at(to_ms));
    Ok((wav.read(from, to)?.remove(0), wav.rate))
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

    #[test]
    fn a_span_of_a_file_is_read_alone() {
        let samples: Vec<f32> = (0..1000).map(|i| i as f32 / 2000.0).collect();
        let path = std::env::temp_dir().join(format!("letsdubit-wav-span-{}.wav", std::process::id()));
        std::fs::write(&path, encode_mono16(&samples, 1000)).unwrap();
        let (got, rate) = read_mono16_span(&path, 100, 300).unwrap();
        assert_eq!(rate, 1000);
        assert_eq!(got.len(), 200);
        assert!(got.iter().zip(&samples[100..300]).all(|(a, b)| (a - b).abs() < 0.001));
        assert_eq!(read_mono16_span(&path, 900, 5000).unwrap().0.len(), 100, "past the end stops at the end");
        std::fs::remove_file(path).unwrap();
    }

    #[test]
    fn a_file_read_and_written_in_parts_is_the_same() {
        let (l, r): (Vec<f32>, Vec<f32>) = (0..1000).map(|i| (i as f32 / 1000.0, 1.0 - i as f32 / 400.0)).unzip();
        let path = std::env::temp_dir().join(format!("letsdubit-wav-parts-{}.wav", std::process::id()));
        let mut out = WavWriter::create(&path, 2, 44_100, 1000).unwrap();
        for part in [0..1, 1..700, 700..1000] {
            out.write(&[l[part.clone()].to_vec(), r[part].to_vec()]).unwrap();
        }
        out.finish().unwrap();
        let whole = encode_pcm16(&[&l, &r], 44_100);
        assert!(std::fs::read(&path).unwrap() == whole);
        let (all, _) = pcm16(&whole).unwrap();
        let mut wav = WavReader::open(&path).unwrap();
        assert_eq!((wav.rate, wav.frames), (44_100, 1000));
        assert_eq!(wav.read(300, 500).unwrap(), [&all[0][300..500], &all[1][300..500]]);
        assert_eq!(wav.read(990, 5000).unwrap()[1], all[1][990..]);
        assert_eq!(wav.read(2000, 3000).unwrap(), [[], []] as [[f32; 0]; 2]);
        // Cut short, as by a full disk; and other chunks before the samples.
        std::fs::write(&path, &whole[..whole.len() - 6]).unwrap();
        assert_eq!(WavReader::open(&path).unwrap().frames, 998);
        std::fs::write(&path, self::wav(1, 16, &[0, 16384, -32768])).unwrap();
        assert_eq!(WavReader::open(&path).unwrap().read(0, 9).unwrap(), [[0.0, 0.5, -1.0]]);
        std::fs::write(&path, self::wav(1, 8, &[0])).unwrap();
        assert!(WavReader::open(&path).is_err());
        std::fs::remove_file(path).unwrap();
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
