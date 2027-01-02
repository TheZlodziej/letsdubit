//! Takes: one recording per line, which the host keeps, redoes or leaves for later (DUB-11), and the ones before it to
//! go back to (DUB-93).

use crate::clip::{shift_of, Span};
use crate::id::Id;
use crate::ports::TakeStore;
use crate::script::Script;
use std::io;

/// The most a take can be moved either way.
pub const OFFSET_MAX_MS: i64 = 2_000;

/// How many takes a line keeps besides its current one (Jakub, 23 Dec: "You can actually store 5").
pub const PREVIOUS_MAX: usize = 5;

/// The room a second of a take is taken to need: 48 kHz, 16-bit mono, as recorded and with its loudness matched.
const BYTES_PER_SECOND: u64 = 2 * 2 * 48_000;

/// How much longer than its line a take is taken to be.
const AROUND_MS: u64 = 2_000;

/// How much longer than its line a take a player sends can be. The app's own go on for a second after it.
pub const SENT_LONGER_MS: u64 = 30_000;

/// How far from its line a take a player sends can begin. The app's own begin with it, moved by `OFFSET_MAX_MS` at most.
const SENT_AWAY_MS: u64 = 10_000;

/// The samples a second a microphone can have.
const SENT_RATES: std::ops::RangeInclusive<u32> = 8_000..=384_000;

/// The most bytes the recording of a take a player sends can have, for a line this long: 16-bit mono at 192 kHz.
pub fn sent_bytes_max(line_ms: u64) -> u64 {
    line_ms.saturating_add(SENT_LONGER_MS).saturating_mul(2 * 192)
}

/// What a game needs besides its takes, such as the file the players get.
const SPARE: u64 = 200_000_000;

/// The free room a game of this script needs, in bytes: two takes of every line (DUB-148).
pub fn room_needed(script: &Script) -> u64 {
    let ms: u64 = script.lines.iter().map(|l| l.end_ms.saturating_sub(l.start_ms) + AROUND_MS).sum();
    2 * ms * BYTES_PER_SECOND / 1000 + SPARE
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Take {
    pub line: Id,
    /// The line's first take is 1, the next 2 and so on; it names the take's recordings.
    pub number: u32,
    /// Where in the video the recording began.
    pub start_ms: u64,
    pub length_ms: u64,
    /// How far the host moved it; positive is later.
    pub offset_ms: i64,
    pub kept: bool,
    /// The line's times when it was recorded, to notice when it moves.
    pub line_start_ms: u64,
    pub line_end_ms: u64,
    /// Normalize loudness is on: turned to the loudness of the voice it replaces, if there is one (DUB-64).
    pub normalized: bool,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Takes {
    /// Each line's current take.
    pub takes: Vec<Take>,
    /// The takes to go back to, at most `PREVIOUS_MAX` a line.
    pub previous: Vec<Take>,
    /// Lines left for later.
    pub later: Vec<Id>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LineState {
    Todo,
    /// Recorded, not kept yet.
    Recorded,
    Kept,
    Later,
    /// Its take was recorded before the line's times changed.
    Moved,
}

/// A line of the script with its take, as the Record screen lists it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LineTake {
    pub line: Id,
    pub state: LineState,
    pub take: Option<Take>,
    /// The takes to go back to, newest first.
    pub previous: Vec<Take>,
}

#[derive(Debug)]
pub enum TakeError {
    NoSuchLine,
    NoTake,
    /// The recording has no samples: the microphone gave none.
    Empty,
    Io(io::Error),
}

impl From<io::Error> for TakeError {
    fn from(e: io::Error) -> Self {
        TakeError::Io(e)
    }
}

fn lines_in_order(script: &Script) -> Vec<&crate::script::Line> {
    let mut v: Vec<_> = script.lines.iter().collect();
    v.sort_by_key(|l| (l.start_ms, l.end_ms));
    v
}

fn view(takes: &Takes, script: &Script) -> Vec<LineTake> {
    lines_in_order(script)
        .into_iter()
        .map(|l| {
            let take = takes.takes.iter().find(|t| t.line == l.id).cloned();
            let later = takes.later.contains(&l.id);
            let state = match &take {
                Some(t) if t.line_start_ms != l.start_ms || t.line_end_ms != l.end_ms => LineState::Moved,
                Some(t) if t.kept => LineState::Kept,
                _ if later => LineState::Later,
                Some(_) => LineState::Recorded,
                None => LineState::Todo,
            };
            let mut previous: Vec<Take> = takes.previous.iter().filter(|t| t.line == l.id).cloned().collect();
            previous.sort_by_key(|t| std::cmp::Reverse(t.number));
            LineTake { line: l.id, state, take, previous }
        })
        .collect()
}

/// Loads the takes, dropping those (and the flags) of lines that are gone.
fn load(store: &impl TakeStore, script: &Script) -> io::Result<Takes> {
    let mut takes = store.load_takes()?;
    let has = |id: Id| script.lines.iter().any(|l| l.id == id);
    let gone: Vec<(Id, u32)> = takes.takes.iter().chain(&takes.previous).filter(|t| !has(t.line)).map(|t| (t.line, t.number)).collect();
    let flags = takes.later.len();
    takes.later.retain(|id| has(*id));
    if !gone.is_empty() || flags != takes.later.len() {
        takes.takes.retain(|t| has(t.line));
        takes.previous.retain(|t| has(t.line));
        for (id, number) in &gone {
            store.remove_take_audio(id, *number)?;
        }
        store.save_takes(&takes)?;
    }
    Ok(takes)
}

fn with_take(store: &impl TakeStore, script: &Script, line: Id, change: impl FnOnce(&mut Take)) -> Result<Vec<LineTake>, TakeError> {
    let mut takes = load(store, script)?;
    let t = takes.takes.iter_mut().find(|t| t.line == line).ok_or(TakeError::NoTake)?;
    change(t);
    store.save_takes(&takes)?;
    Ok(view(&takes, script))
}

/// Every line in time order with its take; drops the takes of lines that are gone.
pub fn line_takes(store: &impl TakeStore, script: &Script) -> io::Result<Vec<LineTake>> {
    Ok(view(&load(store, script)?, script))
}

/// Saves a new recording, unless it's empty (DUB-168), as the line's current take, not kept yet; the one it had becomes a previous one (DUB-93). With
/// `normalize` and `level`, how loud the line's original voice is (`original::loudness`), the take is turned up or down
/// to it (DUB-64); the recording as it was made is kept too, for Normalize loudness to be turned off again.
#[allow(clippy::too_many_arguments)]
pub fn save_take(store: &impl TakeStore, script: &Script, line: Id, start_ms: u64, samples: &[f32], rate: u32, level: Option<f32>, normalize: bool) -> Result<Vec<LineTake>, TakeError> {
    if samples.is_empty() {
        return Err(TakeError::Empty);
    }
    record(store, script, line, start_ms, samples, rate, level, normalize, PREVIOUS_MAX)
}

/// Keeps a take a player sent, in place of the one they sent before: their previous takes are on their side. One that no
/// app records, such as an empty one or one hours from its line, would spoil the export: it's refused (DUB-157).
#[allow(clippy::too_many_arguments)]
pub fn save_sent_take(store: &impl TakeStore, script: &Script, line: Id, start_ms: u64, samples: &[f32], rate: u32, level: Option<f32>, normalize: bool) -> Result<Vec<LineTake>, TakeError> {
    let l = script.lines.iter().find(|l| l.id == line).ok_or(TakeError::NoSuchLine)?;
    let near = l.start_ms.saturating_sub(SENT_AWAY_MS)..=l.end_ms + SENT_AWAY_MS;
    let longest = l.end_ms.saturating_sub(l.start_ms) + SENT_LONGER_MS;
    if samples.is_empty() || !SENT_RATES.contains(&rate) || !near.contains(&start_ms) || samples.len() as u64 * 1000 / u64::from(rate) > longest {
        return Err(io::Error::new(io::ErrorKind::InvalidData, "not a take of this line").into());
    }
    record(store, script, line, start_ms, samples, rate, level, normalize, 0)?;
    keep_take(store, script, line)
}

#[allow(clippy::too_many_arguments)]
fn record(store: &impl TakeStore, script: &Script, line: Id, start_ms: u64, samples: &[f32], rate: u32, level: Option<f32>, normalize: bool, previous_max: usize) -> Result<Vec<LineTake>, TakeError> {
    let l = script.lines.iter().find(|l| l.id == line).ok_or(TakeError::NoSuchLine)?;
    let mut takes = load(store, script)?;
    let number = takes.takes.iter().chain(&takes.previous).filter(|t| t.line == line).map(|t| t.number).max().unwrap_or(0) + 1;
    let raw = crate::wav::encode_mono16(samples, rate);
    store.write_raw_take_audio(&line, number, &raw)?;
    match level.filter(|_| normalize) {
        Some(target) => store.write_take_audio(&line, number, &crate::wav::encode_mono16(&crate::level::matched(samples, rate, target), rate))?,
        None => store.write_take_audio(&line, number, &raw)?,
    }
    let length_ms = if rate == 0 { 0 } else { samples.len() as u64 * 1000 / rate as u64 };
    let was = put(&mut takes, Take { line, number, start_ms, length_ms, offset_ms: 0, kept: false, line_start_ms: l.start_ms, line_end_ms: l.end_ms, normalized: normalize });
    let gone = trim(&mut takes, line, was, previous_max);
    // It's recorded now: a take on a line left for later counts as any other (DUB-123).
    takes.later.retain(|x| *x != line);
    store.save_takes(&takes)?;
    for number in gone {
        // The take is saved: a file that can't be deleted now goes with the game.
        let _ = store.remove_take_audio(&line, number);
    }
    Ok(view(&takes, script))
}

/// Makes `take` its line's current one. The one it had becomes a previous one; its number is returned.
fn put(takes: &mut Takes, take: Take) -> Option<u32> {
    let Some(now) = takes.takes.iter_mut().find(|t| t.line == take.line) else {
        takes.takes.push(take);
        return None;
    };
    let was = Take { kept: false, ..std::mem::replace(now, take) };
    let number = was.number;
    takes.previous.push(was);
    Some(number)
}

/// Leaves the line at most `max` previous takes and returns the numbers of those that went: the oldest, but `was`, the
/// take used until now, only when nothing else is left. A Retake by accident never loses it.
fn trim(takes: &mut Takes, line: Id, was: Option<u32>, max: usize) -> Vec<u32> {
    let mut numbers: Vec<u32> = takes.previous.iter().filter(|t| t.line == line).map(|t| t.number).collect();
    numbers.sort_by_key(|n| (Some(*n) == was, *n));
    numbers.truncate(numbers.len().saturating_sub(max));
    takes.previous.retain(|t| t.line != line || !numbers.contains(&t.number));
    numbers
}

/// Goes back to one of the line's previous takes (DUB-93): it's the current one again, as it was, and waits to be kept.
/// The current one becomes a previous one. Using the current one changes nothing.
pub fn use_take(store: &impl TakeStore, script: &Script, line: Id, number: u32) -> Result<Vec<LineTake>, TakeError> {
    let mut takes = load(store, script)?;
    if !takes.takes.iter().any(|t| t.line == line && t.number == number) {
        let i = takes.previous.iter().position(|t| t.line == line && t.number == number).ok_or(TakeError::NoTake)?;
        let take = takes.previous.remove(i);
        put(&mut takes, take);
        takes.later.retain(|x| *x != line);
        store.save_takes(&takes)?;
    }
    Ok(view(&takes, script))
}

/// Takes the line's take away for another try (DUB-185): the line is to do again, and the take becomes a previous one.
/// With no take nothing changes.
pub fn clear_take(store: &impl TakeStore, script: &Script, line: Id) -> Result<Vec<LineTake>, TakeError> {
    let mut takes = load(store, script)?;
    if let Some(i) = takes.takes.iter().position(|t| t.line == line) {
        let was = Take { kept: false, ..takes.takes.remove(i) };
        let number = was.number;
        takes.previous.push(was);
        takes.later.retain(|x| *x != line);
        let gone = trim(&mut takes, line, Some(number), PREVIOUS_MAX);
        store.save_takes(&takes)?;
        for number in gone {
            // As in `record`: a file that can't be deleted now goes with the game.
            let _ = store.remove_take_audio(&line, number);
        }
    }
    Ok(view(&takes, script))
}

/// Turns Normalize loudness on or off for the line's take (DUB-64): the take is made again from the recording as it
/// was made, turned to `level` when on. On with nothing to go by (no `level`) leaves it as
/// recorded, still on (DUB-97).
pub fn normalize_take(store: &impl TakeStore, script: &Script, line: Id, on: bool, level: Option<f32>) -> Result<Vec<LineTake>, TakeError> {
    let mut takes = load(store, script)?;
    let t = takes.takes.iter_mut().find(|t| t.line == line).ok_or(TakeError::NoTake)?;
    let (samples, rate) = crate::wav::mono16(&store.read_raw_take_audio(&line, t.number)?)?;
    let samples = match level.filter(|_| on) {
        Some(target) => crate::level::matched(&samples, rate, target),
        None => samples,
    };
    store.write_take_audio(&line, t.number, &crate::wav::encode_mono16(&samples, rate))?;
    t.normalized = on;
    store.save_takes(&takes)?;
    Ok(view(&takes, script))
}

/// Keeps the line's take and takes its left-for-later flag away.
pub fn keep_take(store: &impl TakeStore, script: &Script, line: Id) -> Result<Vec<LineTake>, TakeError> {
    let mut takes = load(store, script)?;
    let t = takes.takes.iter_mut().find(|t| t.line == line).ok_or(TakeError::NoTake)?;
    t.kept = true;
    takes.later.retain(|x| *x != line);
    store.save_takes(&takes)?;
    Ok(view(&takes, script))
}

/// Moves the line's take, at most `OFFSET_MAX_MS` either way.
pub fn move_take(store: &impl TakeStore, script: &Script, line: Id, offset_ms: i64) -> Result<Vec<LineTake>, TakeError> {
    with_take(store, script, line, |t| t.offset_ms = offset_ms.clamp(-OFFSET_MAX_MS, OFFSET_MAX_MS))
}

/// After a cut the takes, previous ones too, go with their lines (DUB-213): each by as much as its line's video moved.
/// `script` is from before the cut. Takes of lines that were cut out stay: `load` drops them.
pub fn cut_takes(store: &impl TakeStore, script: &Script, old: &[Span], new: &[Span]) -> io::Result<()> {
    let mut takes = store.load_takes()?;
    let was = takes.clone();
    for t in takes.takes.iter_mut().chain(&mut takes.previous) {
        let Some(l) = script.lines.iter().find(|l| l.id == t.line) else { continue };
        let Some(by) = shift_of((l.start_ms, l.end_ms), old, new) else { continue };
        let start = t.start_ms as i64 + by;
        t.start_ms = start.max(0) as u64;
        // One that now begins before the video does.
        t.offset_ms += start.min(0);
        // The times it was recorded at: a line moved by hand before the cut still says so.
        let moved = crate::clip::move_lines(&Script { characters: vec![], lines: vec![l.clone()] }, old, new);
        let (from, to) = moved.lines.first().map_or((l.start_ms, l.end_ms), |m| (m.start_ms, m.end_ms));
        t.line_start_ms = (t.line_start_ms as i64 + from as i64 - l.start_ms as i64).max(0) as u64;
        t.line_end_ms = (t.line_end_ms as i64 + to as i64 - l.end_ms as i64).max(0) as u64;
    }
    if takes != was { store.save_takes(&takes) } else { Ok(()) }
}

/// Flags the line as left for later, or takes the flag away.
pub fn leave_for_later(store: &impl TakeStore, script: &Script, line: Id, on: bool) -> Result<Vec<LineTake>, TakeError> {
    if !script.lines.iter().any(|l| l.id == line) {
        return Err(TakeError::NoSuchLine);
    }
    let mut takes = load(store, script)?;
    takes.later.retain(|x| *x != line);
    if on {
        takes.later.push(line);
    }
    store.save_takes(&takes)?;
    Ok(view(&takes, script))
}
