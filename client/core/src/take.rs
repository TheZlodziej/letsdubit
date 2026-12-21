//! Takes: one recording per line, which the host keeps, redoes or leaves for later (DUB-11).

use crate::ports::TakeStore;
use crate::script::Script;
use std::io;

/// The most a take can be moved either way.
pub const OFFSET_MAX_MS: i64 = 2_000;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Take {
    pub line: String,
    /// Where in the video the recording began.
    pub start_ms: u64,
    pub length_ms: u64,
    /// How far the host moved it; positive is later.
    pub offset_ms: i64,
    pub kept: bool,
    /// The line's times when it was recorded, to notice when it moves.
    pub line_start_ms: u64,
    pub line_end_ms: u64,
    /// Turned up or down to the loudness of the voice it replaces (DUB-64: Normalize loudness).
    pub normalized: bool,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Takes {
    pub takes: Vec<Take>,
    /// Lines left for later.
    pub later: Vec<String>,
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
    pub line: String,
    pub state: LineState,
    pub take: Option<Take>,
}

#[derive(Debug)]
pub enum TakeError {
    NoSuchLine,
    NoTake,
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
            let later = takes.later.iter().any(|x| *x == l.id);
            let state = match &take {
                Some(t) if t.line_start_ms != l.start_ms || t.line_end_ms != l.end_ms => LineState::Moved,
                Some(t) if t.kept => LineState::Kept,
                _ if later => LineState::Later,
                Some(_) => LineState::Recorded,
                None => LineState::Todo,
            };
            LineTake { line: l.id.clone(), state, take }
        })
        .collect()
}

/// Loads the takes, dropping those (and the flags) of lines that are gone.
fn load(store: &impl TakeStore, project: &str, script: &Script) -> io::Result<Takes> {
    let mut takes = store.load_takes(project)?;
    let has = |id: &str| script.lines.iter().any(|l| l.id == id);
    let gone: Vec<String> = takes.takes.iter().filter(|t| !has(&t.line)).map(|t| t.line.clone()).collect();
    let flags = takes.later.len();
    takes.later.retain(|id| has(id));
    if !gone.is_empty() || flags != takes.later.len() {
        takes.takes.retain(|t| has(&t.line));
        for id in &gone {
            store.remove_take_audio(project, id)?;
        }
        store.save_takes(project, &takes)?;
    }
    Ok(takes)
}

fn with_take(store: &impl TakeStore, project: &str, script: &Script, line: &str, change: impl FnOnce(&mut Take)) -> Result<Vec<LineTake>, TakeError> {
    let mut takes = load(store, project, script)?;
    let t = takes.takes.iter_mut().find(|t| t.line == line).ok_or(TakeError::NoTake)?;
    change(t);
    store.save_takes(project, &takes)?;
    Ok(view(&takes, script))
}

/// Every line in time order with its take; drops the takes of lines that are gone.
pub fn line_takes(store: &impl TakeStore, project: &str, script: &Script) -> io::Result<Vec<LineTake>> {
    Ok(view(&load(store, project, script)?, script))
}

/// Saves a new recording for the line in place of its old one, not kept yet. With `normalize` and `level`, how loud
/// the line's original voice is (`original::loudness`), the take is turned up or down to it (DUB-64); the recording
/// as it was made is kept too, for Normalize loudness to be turned off again.
#[allow(clippy::too_many_arguments)]
pub fn save_take(store: &impl TakeStore, project: &str, script: &Script, line: &str, start_ms: u64, samples: &[f32], rate: u32, level: Option<f32>, normalize: bool) -> Result<Vec<LineTake>, TakeError> {
    let l = script.lines.iter().find(|l| l.id == line).ok_or(TakeError::NoSuchLine)?;
    let mut takes = load(store, project, script)?;
    let raw = crate::wav::encode_mono16(samples, rate);
    store.write_raw_take_audio(project, line, &raw)?;
    let normalized = normalize && level.is_some();
    match level.filter(|_| normalize) {
        Some(target) => store.write_take_audio(project, line, &crate::wav::encode_mono16(&crate::level::matched(samples, rate, target), rate))?,
        None => store.write_take_audio(project, line, &raw)?,
    }
    let length_ms = if rate == 0 { 0 } else { samples.len() as u64 * 1000 / rate as u64 };
    let take = Take { line: line.into(), start_ms, length_ms, offset_ms: 0, kept: false, line_start_ms: l.start_ms, line_end_ms: l.end_ms, normalized };
    match takes.takes.iter_mut().find(|t| t.line == line) {
        Some(t) => *t = take,
        None => takes.takes.push(take),
    }
    store.save_takes(project, &takes)?;
    Ok(view(&takes, script))
}

/// Turns Normalize loudness on or off for the line's take (DUB-64): the take is made again from the recording as it
/// was made, turned to `level` when on. On with nothing to go by (no `level`) leaves it as recorded.
pub fn normalize_take(store: &impl TakeStore, project: &str, script: &Script, line: &str, on: bool, level: Option<f32>) -> Result<Vec<LineTake>, TakeError> {
    let mut takes = load(store, project, script)?;
    let t = takes.takes.iter_mut().find(|t| t.line == line).ok_or(TakeError::NoTake)?;
    let (samples, rate) = crate::wav::mono16(&store.read_raw_take_audio(project, line)?)?;
    let samples = match level.filter(|_| on) {
        Some(target) => crate::level::matched(&samples, rate, target),
        None => samples,
    };
    store.write_take_audio(project, line, &crate::wav::encode_mono16(&samples, rate))?;
    t.normalized = on && level.is_some();
    store.save_takes(project, &takes)?;
    Ok(view(&takes, script))
}

/// Keeps the line's take and takes its left-for-later flag away.
pub fn keep_take(store: &impl TakeStore, project: &str, script: &Script, line: &str) -> Result<Vec<LineTake>, TakeError> {
    let mut takes = load(store, project, script)?;
    let t = takes.takes.iter_mut().find(|t| t.line == line).ok_or(TakeError::NoTake)?;
    t.kept = true;
    takes.later.retain(|x| x != line);
    store.save_takes(project, &takes)?;
    Ok(view(&takes, script))
}

/// Moves the line's take, at most `OFFSET_MAX_MS` either way.
pub fn move_take(store: &impl TakeStore, project: &str, script: &Script, line: &str, offset_ms: i64) -> Result<Vec<LineTake>, TakeError> {
    with_take(store, project, script, line, |t| t.offset_ms = offset_ms.clamp(-OFFSET_MAX_MS, OFFSET_MAX_MS))
}

/// Flags the line as left for later, or takes the flag away.
pub fn leave_for_later(store: &impl TakeStore, project: &str, script: &Script, line: &str, on: bool) -> Result<Vec<LineTake>, TakeError> {
    if !script.lines.iter().any(|l| l.id == line) {
        return Err(TakeError::NoSuchLine);
    }
    let mut takes = load(store, project, script)?;
    takes.later.retain(|x| x != line);
    if on {
        takes.later.push(line.into());
    }
    store.save_takes(project, &takes)?;
    Ok(view(&takes, script))
}

/// Starts the project's dubbing over: every recording and left-for-later flag goes (DUB-29).
pub fn start_over(store: &impl TakeStore, project: &str) -> io::Result<()> {
    let old = store.load_takes(project)?;
    for t in &old.takes {
        store.remove_take_audio(project, &t.line)?;
    }
    store.save_takes(project, &Takes::default())
}
