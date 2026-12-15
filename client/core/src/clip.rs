//! Keeping only parts of a project's video (DUB-17). Parts are spans of the
//! whole video, in its own time; the playback copy plays them one after another.

use crate::script::{Script, LINE_MIN_MS};

/// From and To, in ms of the whole video.
pub type Span = (u64, u64);

/// The shortest part kept.
pub const PART_MIN_MS: u64 = 1000;

/// The parts of the whole video (`source_ms` long) the playback copy is made of.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Clip {
    pub source_ms: u64,
    pub parts: Vec<Span>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ClipError {
    /// No part left.
    Empty,
    /// A part starts past the end of the video.
    PastEnd,
    /// A part is shorter than `PART_MIN_MS`.
    TooShort,
}

/// The parts in order, inside the video; parts that overlap or touch become one.
pub fn check_parts(parts: &[Span], source_ms: u64) -> Result<Vec<Span>, ClipError> {
    let mut v: Vec<Span> = Vec::with_capacity(parts.len());
    for &(a, b) in parts {
        if a >= source_ms {
            return Err(ClipError::PastEnd);
        }
        let b = b.min(source_ms);
        if b < a + PART_MIN_MS {
            return Err(ClipError::TooShort);
        }
        v.push((a, b));
    }
    if v.is_empty() {
        return Err(ClipError::Empty);
    }
    v.sort();
    let mut out: Vec<Span> = vec![];
    for (a, b) in v {
        match out.last_mut() {
            Some(last) if a <= last.1 => last.1 = last.1.max(b),
            _ => out.push((a, b)),
        }
    }
    Ok(out)
}

/// How long the parts play for.
pub fn playback_ms(parts: &[Span]) -> u64 {
    parts.iter().map(|(a, b)| b - a).sum()
}

/// Where a moment of playback is in the whole video. An `end` exactly at the
/// join of two parts belongs to the earlier one.
pub fn to_source(parts: &[Span], t: u64, end: bool) -> u64 {
    let mut at = 0;
    for &(a, b) in parts {
        let len = b - a;
        if t < at + len || (end && t == at + len) {
            return a + (t - at);
        }
        at += len;
    }
    parts.last().map_or(t, |p| p.1)
}

/// Where a moment of the whole video plays, or `None` when it was cut out.
pub fn to_playback(parts: &[Span], s: u64) -> Option<u64> {
    let mut at = 0;
    for &(a, b) in parts {
        if (a..=b).contains(&s) {
            return Some(at + (s - a));
        }
        at += b - a;
    }
    None
}

/// The lines moved from the `old` playback to the `new` one. A line keeps the
/// first stretch of it that's still there, ending at a cut; lines in parts that
/// were cut out, or left shorter than `LINE_MIN_MS`, are removed.
pub fn move_lines(script: &Script, old: &[Span], new: &[Span]) -> Script {
    let mut lines = vec![];
    for l in &script.lines {
        let (sa, sb) = (to_source(old, l.start_ms, false), to_source(old, l.end_ms, true));
        let Some(&(pa, pb)) = new.iter().find(|&&(a, b)| b > sa && a < sb) else { continue };
        let (a, b) = (sa.max(pa), sb.min(pb));
        let (Some(start), Some(end)) = (to_playback(new, a), to_playback(new, b)) else { continue };
        if end >= start + LINE_MIN_MS {
            lines.push(crate::script::Line { start_ms: start, end_ms: end, ..l.clone() });
        }
    }
    Script { characters: script.characters.clone(), lines }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::script::Line;

    fn line(id: &str, a: u64, b: u64) -> Line {
        Line { id: id.into(), character: None, start_ms: a, end_ms: b, text: id.into() }
    }

    #[test]
    fn parts_are_put_in_order_joined_when_they_overlap_and_kept_inside_the_video() {
        assert_eq!(check_parts(&[(50_000, 70_000), (0, 10_000), (8_000, 12_000)], 60_000), Ok(vec![(0, 12_000), (50_000, 60_000)]));
        assert_eq!(check_parts(&[], 60_000), Err(ClipError::Empty));
        assert_eq!(check_parts(&[(60_000, 61_000)], 60_000), Err(ClipError::PastEnd));
        assert_eq!(check_parts(&[(1_000, 1_500)], 60_000), Err(ClipError::TooShort));
        assert_eq!(playback_ms(&[(0, 12_000), (50_000, 60_000)]), 22_000);
    }

    #[test]
    fn playback_time_and_whole_video_time_map_both_ways() {
        let parts = [(10_000, 20_000), (40_000, 50_000)];
        assert_eq!(to_source(&parts, 0, false), 10_000);
        assert_eq!(to_source(&parts, 10_000, false), 40_000);
        assert_eq!(to_source(&parts, 10_000, true), 20_000);
        assert_eq!(to_source(&parts, 15_000, false), 45_000);
        assert_eq!(to_playback(&parts, 45_000), Some(15_000));
        assert_eq!(to_playback(&parts, 30_000), None);
    }

    #[test]
    fn cutting_moves_lines_with_the_video_ends_them_at_a_cut_and_drops_cut_out_ones() {
        let s = Script { characters: vec![], lines: vec![line("a", 2_000, 4_000), line("b", 12_000, 18_000), line("c", 30_000, 32_000), line("d", 58_000, 59_000)] };
        // Keep 0-5 s and 15-40 s of a 60 s video.
        let got = move_lines(&s, &[(0, 60_000)], &[(0, 5_000), (15_000, 40_000)]);
        let t: Vec<_> = got.lines.iter().map(|l| (l.id.as_str(), l.start_ms, l.end_ms)).collect();
        assert_eq!(t, vec![("a", 2_000, 4_000), ("b", 5_000, 8_000), ("c", 20_000, 22_000)]);
        // Putting the whole video back moves them home (b keeps what was left of it).
        let back = move_lines(&got, &[(0, 5_000), (15_000, 40_000)], &[(0, 60_000)]);
        let t: Vec<_> = back.lines.iter().map(|l| (l.id.as_str(), l.start_ms, l.end_ms)).collect();
        assert_eq!(t, vec![("a", 2_000, 4_000), ("b", 15_000, 18_000), ("c", 30_000, 32_000)]);
    }
}
