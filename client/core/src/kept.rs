//! The original voices kept over a cut (DUB-111): what still plays of the split sound, of the overlaps split into two
//! speakers and of where the lines are spoken moves along with the video, so nothing is split again.
//!
//! In a playback copy cut before DUB-113 each part starts a few hundredths of a second later than its time says, and
//! later with every join, so its sound can be elsewhere than in a new copy. Each part's sound is looked for in the new
//! copy and the voices go exactly there.

use crate::clip::{moved, Span};
use crate::original::{self, BACKGROUND_FILE, CONTEXT_MS, SPEECH_FILE, TAKES_DIR, VOICES16_FILE, VOICES_FILE};
use crate::ports::{Media, ProjectStore};
use crate::wav::{encode_mono16, read_mono16, read_pcm16, write_pcm16};
use std::io;
use std::path::{Path, PathBuf};

/// Where they wait, in the project, until the new copy is in place.
const WAITING_DIR: &str = "kept.part";
/// How far from its time a part is looked for.
const LATE_MS: u64 = 400;
/// How much of a part it's recognised by.
const HEARD_MS: u64 = 1_000;
/// How alike the same sound must be in both copies. Tried on six parts of Jakub's Saul clip: 0.997 and up.
const SAME: f32 = 0.95;
/// Nothing is heard below this level (-80 dB).
const SILENT: f32 = 1e-4;

/// A stretch of the old playback and where it plays now, in ms.
struct Piece {
    old: u64,
    new: u64,
    len: u64,
    /// How much later than `new` it really plays.
    late: f64,
}

/// What a cut keeps, waiting for the new playback copy.
pub struct Kept {
    dir: PathBuf,
}

/// Prepares what the cut from `old` to `new` parts keeps. Call it while the old copy is still in place; `made` is the
/// new one. The split sound is kept only when all of the new video was in the old one.
pub fn keep(store: &impl ProjectStore, media: &impl Media, id: &str, made: &Path, old: &[Span], new: &[Span]) -> io::Result<Kept> {
    let dir = store.cache_path(id, WAITING_DIR);
    let _ = std::fs::remove_dir_all(&dir);
    let kept = Kept { dir };
    let speech = original::load(store, id);
    let split = original::is_split(store, id);
    if speech.is_empty() && !split {
        return Ok(kept);
    }
    std::fs::create_dir_all(kept.dir.join(TAKES_DIR))?;
    let moved_speech = speech.into_iter().filter_map(|(line, a, b)| moved((a, b), old, new).map(|(a, b)| (line, a, b))).collect();
    let text = if original::is_heard(store, id) { original::heard_text(&moved_speech) } else { original::to_text(&moved_speech) };
    std::fs::write(kept.dir.join(SPEECH_FILE), text)?;
    if split && let Some(mut pieces) = pieces(old, new) {
        let (before, after) = (kept.dir.join("before.wav"), kept.dir.join("after.wav"));
        media.speech(&store.proxy_path(id), &before)?;
        media.speech(made, &after)?;
        let ((heard, rate), (now, _)) = (read_mono16(&before)?, read_mono16(&after)?);
        for sound in [before, after] {
            std::fs::remove_file(sound)?;
        }
        if find(&mut pieces, &heard, &now, rate) {
            let length = now.len() as f64 / rate as f64;
            for name in [BACKGROUND_FILE, VOICES16_FILE, VOICES_FILE] {
                let (channels, rate) = read_pcm16(&store.cache_path(id, name))?;
                let frames = (length * rate as f64).round() as usize;
                let cut: Vec<Vec<f32>> = channels.iter().map(|c| laid(&pieces, c, rate, frames)).collect();
                write_pcm16(&kept.dir.join(name), &cut, rate)?;
            }
            keep_overlaps(&store.cache_path(id, TAKES_DIR), &kept.dir.join(TAKES_DIR), &pieces, old, new)?;
        }
    }
    Ok(kept)
}

impl Kept {
    /// Puts it in the project, once the new playback copy is there and the old files are gone.
    pub fn put_back(self, store: &impl ProjectStore, id: &str) -> io::Result<()> {
        // The voices last: without them the sound doesn't count as split.
        for name in [SPEECH_FILE, TAKES_DIR, BACKGROUND_FILE, VOICES16_FILE, VOICES_FILE] {
            let from = self.dir.join(name);
            if from.exists() {
                std::fs::rename(from, store.cache_path(id, name))?;
            }
        }
        Ok(())
    }
}

impl Drop for Kept {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.dir);
    }
}

/// The new parts as pieces of the old playback; `None` when one brings back video that was cut out.
fn pieces(old: &[Span], new: &[Span]) -> Option<Vec<Piece>> {
    let mut at = 0;
    new.iter()
        .map(|&(a, b)| {
            let mut before = 0;
            let start = old.iter().find_map(|&(s, e)| {
                let here = (s <= a && b <= e).then(|| before + (a - s));
                before += e - s;
                here
            })?;
            let piece = Piece { old: start, new: at, len: b - a, late: 0.0 };
            at += b - a;
            Some(piece)
        })
        .collect()
}

/// Finds how late each piece really plays; false when one isn't found.
fn find(pieces: &mut [Piece], old: &[f32], new: &[f32], rate: u32) -> bool {
    let at = |ms: u64| (ms * rate as u64 / 1000) as usize;
    let mut late = 0;
    for p in pieces {
        // The loudest stretch of it, away from its ends.
        let len = at(HEARD_MS.min(p.len / 2));
        let (from, to) = (at(p.old + p.len / 4), at(p.old + p.len * 3 / 4).min(old.len()));
        let level = |k: usize| old[k..k + len].iter().map(|x| x * x).sum::<f32>();
        let starts = (from..(to + 1).saturating_sub(len)).step_by(len / 2);
        let Some(k) = starts.max_by(|a, b| level(*a).total_cmp(&level(*b))) else { return false };
        let heard = &old[k..k + len];
        let power = level(k);
        if (power / len as f32).sqrt() >= SILENT {
            let expected = (at(p.new) + k - at(p.old)) as isize;
            let far = at(LATE_MS) as isize;
            let alike = |d: isize| {
                let Some(there) = usize::try_from(expected + d).ok().and_then(|s| new.get(s..s + len)) else { return 0.0 };
                let (mut dot, mut other) = (0.0f32, 0.0f32);
                for (x, y) in heard.iter().zip(there) {
                    dot += x * y;
                    other += y * y;
                }
                if other > 0.0 { dot / (power * other).sqrt() } else { 0.0 }
            };
            let (best, how) = (-far..=far).map(|d| (d, alike(d))).max_by(|a, b| a.1.total_cmp(&b.1)).expect("some");
            if how < SAME {
                return false;
            }
            late = best;
        }
        // A silent piece is as late as the one before.
        p.late = late as f64 * 1000.0 / rate as f64;
    }
    true
}

/// `sound` of the old playback as it plays now, `frames` long; silence where nothing of it plays.
fn laid(pieces: &[Piece], sound: &[f32], rate: u32, frames: usize) -> Vec<f32> {
    let at = |ms: f64| (ms * rate as f64 / 1000.0).round() as isize;
    let mut out = vec![0.0; frames];
    for (n, p) in pieces.iter().enumerate() {
        let start = at(p.new as f64 + p.late).max(0);
        let end = pieces.get(n + 1).map_or(frames as isize, |next| at(next.new as f64 + next.late)).min(frames as isize);
        let from = at(p.old as f64) - at(p.new as f64 + p.late);
        // Not past what was cut: a piece really plays up to its next whole picture, but no more.
        let most = start + at(p.len as f64 + LATE_MS as f64);
        for k in start..end.min(most) {
            out[k as usize] = usize::try_from(k + from).ok().and_then(|i| sound.get(i)).copied().unwrap_or(0.0);
        }
    }
    out
}

/// The two voices of each overlap that still plays whole, under the name its new time gives it.
fn keep_overlaps(from: &Path, to: &Path, pieces: &[Piece], old: &[Span], new: &[Span]) -> io::Result<()> {
    let Ok(files) = std::fs::read_dir(from) else { return Ok(()) };
    for file in files.flatten().map(|f| f.path()) {
        let Some((wide, voice)) = file.file_name().and_then(|n| original::split_name(&n.to_string_lossy())) else { continue };
        // Cut short at the start of the video, its own start can't be told from the name.
        if wide.0 == 0 {
            continue;
        }
        let (a, b) = (wide.0 + CONTEXT_MS, wide.1 - CONTEXT_MS);
        let Some(now) = moved((a, b), old, new).filter(|now| now.1 - now.0 == b - a) else { continue };
        let Some(piece) = pieces.iter().find(|p| p.old <= a && b <= p.old + p.len) else { continue };
        let (samples, rate) = read_mono16(&file)?;
        let there = (now.0.saturating_sub(CONTEXT_MS), now.1 + CONTEXT_MS);
        let frames = ((there.1 - there.0) * rate as u64 / 1000) as usize;
        // Where in the file the new one starts.
        let skip = (a as f64 - now.0 as f64 + there.0 as f64 - piece.late - wide.0 as f64) * rate as f64 / 1000.0;
        let kept: Vec<f32> = (0..frames as isize).map(|k| usize::try_from(k + skip.round() as isize).ok().and_then(|i| samples.get(i)).copied().unwrap_or(0.0)).collect();
        std::fs::write(to.join(original::split_file(there, voice)), encode_mono16(&kept, rate))?;
    }
    Ok(())
}
