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
    Ok(joined(v))
}

/// The spans in order, with those that touch or overlap joined.
pub fn joined(mut spans: Vec<Span>) -> Vec<Span> {
    spans.sort();
    let mut out: Vec<Span> = vec![];
    for (a, b) in spans {
        match out.last_mut() {
            Some(last) if a <= last.1 => last.1 = last.1.max(b),
            _ => out.push((a, b)),
        }
    }
    out
}

/// The first `limit_ms` of the spans, in the order given; the one that reaches it is cut short there.
pub fn first_ms(spans: &mut Vec<Span>, limit_ms: u64) {
    let mut left = limit_ms;
    spans.retain_mut(|s| {
        s.1 = s.1.min(s.0 + left);
        left -= s.1 - s.0;
        s.1 > s.0
    });
}

/// How long the parts play for.
pub fn playback_ms(parts: &[Span]) -> u64 {
    parts.iter().map(|(a, b)| b - a).sum()
}

/// The lines moved from the `old` playback to the `new` one. A line keeps the
/// first stretch of it (of `LINE_MIN_MS` or more) that still plays without a break,
/// ending at a cut; lines with none are removed. A line
/// that crosses a join of the old parts keeps going while that join is still there.
pub fn move_lines(script: &Script, old: &[Span], new: &[Span]) -> Script {
    let lines = script
        .lines
        .iter()
        .filter_map(|l| {
            let (start_ms, end_ms) = kept_stretch((l.start_ms, l.end_ms), old, new)?.0;
            Some(crate::script::Line { start_ms, end_ms, ..l.clone() })
        })
        .collect();
    Script { characters: script.characters.clone(), lines }
}

/// How much later a line's video plays in the `new` playback than in the `old` one; None for a line `move_lines` removes.
/// What was said over the line moves by this (DUB-213).
pub fn shift_of(line: Span, old: &[Span], new: &[Span]) -> Option<i64> {
    kept_stretch(line, old, new).map(|s| s.1)
}

/// What `move_lines` keeps of a line, and how much later that plays.
fn kept_stretch(line: Span, old: &[Span], new: &[Span]) -> Option<(Span, i64)> {
    stretches(line, old, new).into_iter().find(|((start, end), _)| *end >= start + LINE_MIN_MS)
}

/// Where a span of the `old` playback is in the `new` one: the first stretch of it that still plays without a break.
pub fn moved(span: Span, old: &[Span], new: &[Span]) -> Option<Span> {
    stretches(span, old, new).first().map(|s| s.0)
}

/// The stretches of a span of the `old` playback that still play without a break, where they are in the `new` one,
/// and how much later each plays there. The two sides of a part cut out now are two stretches, though they touch in the new playback: a line ends at the cut.
fn stretches((from, to): Span, old: &[Span], new: &[Span]) -> Vec<(Span, i64)> {
    // Its pieces in the whole video (one for each old part it plays in).
    let mut at = 0;
    let mut stretches: Vec<(Span, i64)> = vec![];
    // Where the last one ended in the old playback.
    let mut until = 0;
    for &(a, b) in old {
        let len = b - a;
        let (s, e) = (from.max(at), to.min(at + len));
        if s < e {
            let (sa, sb) = (a + (s - at), a + (e - at));
            // Each piece where it plays now, in order.
            let mut pt = 0;
            for &(na, nb) in new {
                let (x, y) = (sa.max(na), sb.min(nb));
                if x < y {
                    let piece = (pt + (x - na), pt + (y - na));
                    let was = at + (x - a);
                    match stretches.last_mut() {
                        Some((last, _)) if last.1 == piece.0 && until == was => last.1 = piece.1,
                        _ => stretches.push((piece, piece.0 as i64 - was as i64)),
                    }
                    until = was + (y - x);
                }
                pt += nb - na;
            }
        }
        at += len;
    }
    stretches
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::id::ids::named;
    use crate::script::Line;


    fn line(id: &str, a: u64, b: u64) -> Line {
        Line { id: named(id), character: None, start_ms: a, end_ms: b, text: id.into() }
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
    fn cutting_moves_lines_with_the_video_ends_them_at_a_cut_and_drops_cut_out_ones() {
        let s = Script { characters: vec![], lines: vec![line("a", 2_000, 4_000), line("b", 12_000, 18_000), line("c", 30_000, 32_000), line("d", 58_000, 59_000)] };
        // Keep 0-5 s and 15-40 s of a 60 s video.
        let got = move_lines(&s, &[(0, 60_000)], &[(0, 5_000), (15_000, 40_000)]);
        let t: Vec<_> = got.lines.iter().map(|l| (l.text.as_str(), l.start_ms, l.end_ms)).collect();
        assert_eq!(t, vec![("a", 2_000, 4_000), ("b", 5_000, 8_000), ("c", 20_000, 22_000)]);
        // Putting the whole video back moves them home (b keeps what was left of it).
        let back = move_lines(&got, &[(0, 5_000), (15_000, 40_000)], &[(0, 60_000)]);
        let t: Vec<_> = back.lines.iter().map(|l| (l.text.as_str(), l.start_ms, l.end_ms)).collect();
        assert_eq!(t, vec![("a", 2_000, 4_000), ("b", 15_000, 18_000), ("c", 30_000, 32_000)]);
    }

    /// DUB-18 #4 (review): a line crossing the join of an earlier cut was cut back to the
    /// join by any later cut, even one far away. Its piece over the join stays in one go.
    #[test]
    fn a_later_cut_keeps_lines_that_cross_an_earlier_join() {
        // Parts 0-4, 8-10 and 20-47 s: playback joins at 4 s and 6 s. Line 5.02-7 s crosses the 6 s join.
        let old = [(0, 4_000), (8_000, 10_000), (20_000, 47_000)];
        let s = Script { characters: vec![], lines: vec![line("x", 5_020, 7_000)] };
        // Cut 30-31 s of playback (44-45 s of the whole video).
        let got = move_lines(&s, &old, &[(0, 4_000), (8_000, 10_000), (20_000, 44_000), (45_000, 47_000)]);
        assert_eq!((got.lines[0].start_ms, got.lines[0].end_ms), (5_020, 7_000));
    }

    /// Finding 164: a cut inside a line ended it at the cut in the question, but what was left after the cut was joined to it.
    /// The same cases as `afterCuts` in tests/ui/line-editor-fixes.test.tsx.
    #[test]
    fn a_line_with_a_cut_inside_it_ends_at_the_cut() {
        let cut = |a, b| {
            let s = Script { characters: vec![], lines: vec![line("x", 5_000, 7_000)] };
            move_lines(&s, &[(0, 60_000)], &[(0, a), (b, 60_000)]).lines.first().map(|l| (l.start_ms, l.end_ms))
        };
        assert_eq!(cut(5_400, 6_600), Some((5_000, 5_400)));
        // Under 0.2 s is left before the cut: the line keeps what's after it.
        assert_eq!(cut(5_100, 6_100), Some((5_100, 6_000)));
        assert_eq!(cut(5_100, 6_900), None);
    }

    /// DUB-18 (review M3): putting cut video back between a line's pieces used to stretch the
    /// line over all of it; it keeps its first piece, ending where the restored video starts.
    #[test]
    fn widening_the_parts_does_not_stretch_a_line_over_restored_video() {
        let s = Script { characters: vec![], lines: vec![line("x", 8_000, 12_000)] };
        let got = move_lines(&s, &[(0, 10_000), (40_000, 60_000)], &[(0, 60_000)]);
        assert_eq!((got.lines[0].start_ms, got.lines[0].end_ms), (8_000, 10_000));
    }
}
