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

/// Every line in time order with its take; drops the takes of lines that are gone.
pub fn line_takes(_store: &impl TakeStore, _project: &str, _script: &Script) -> io::Result<Vec<LineTake>> {
    todo!("DUB-11")
}

/// Saves a new recording for the line in place of its old one, not kept yet.
pub fn save_take(_store: &impl TakeStore, _project: &str, _script: &Script, _line: &str, _start_ms: u64, _samples: &[f32], _rate: u32) -> Result<Vec<LineTake>, TakeError> {
    todo!("DUB-11")
}

/// Keeps the line's take and takes its left-for-later flag away.
pub fn keep_take(_store: &impl TakeStore, _project: &str, _script: &Script, _line: &str) -> Result<Vec<LineTake>, TakeError> {
    todo!("DUB-11")
}

/// Moves the line's take, at most `OFFSET_MAX_MS` either way.
pub fn move_take(_store: &impl TakeStore, _project: &str, _script: &Script, _line: &str, _offset_ms: i64) -> Result<Vec<LineTake>, TakeError> {
    todo!("DUB-11")
}

/// Flags the line as left for later, or takes the flag away.
pub fn leave_for_later(_store: &impl TakeStore, _project: &str, _script: &Script, _line: &str, _on: bool) -> Result<Vec<LineTake>, TakeError> {
    todo!("DUB-11")
}
