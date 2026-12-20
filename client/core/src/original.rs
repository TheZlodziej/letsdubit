//! The original voices as takes (DUB-56): where each character really speaks, and which of two
//! voices split out of an overlap is whose. The model work is `ports::Separator`.

use crate::export::{Plan, Split};
use crate::ports::{Media, ProjectStore, Separator, Speakers};
use crate::script::{Line, Script};
use std::io;
use std::path::{Path, PathBuf};

/// Each found line's speech: (line id, from, to), before the line was made longer to dub.
pub type Speech = Vec<(String, u64, u64)>;

/// Made files, next to the playback copy; dropped when the video is cut.
pub const SPEECH_FILE: &str = "speech.txt";
pub const VOICES_FILE: &str = "voices.wav";
pub const BACKGROUND_FILE: &str = "background.wav";
/// The voices at 16 kHz mono, for the two-speaker split and voice prints.
pub const VOICES16_FILE: &str = "voices16.wav";

/// How much more alike the kept character one voice must be than the other (cosine similarity).
pub const PICK_MARGIN: f32 = 0.1;
/// A voice this much quieter than the other is nobody speaking.
pub const QUIET: f32 = 0.1;
/// How alike a lone voice must be to the kept character to be theirs (sherpa-onnx's default).
pub const SAME_VOICE: f32 = 0.5;

/// One line per span: `id<TAB>from<TAB>to`.
pub fn to_text(_speech: &Speech) -> String {
    todo!("DUB-56")
}

/// Lines that don't read as a span are skipped.
pub fn from_text(_text: &str) -> Speech {
    todo!("DUB-56")
}

/// The lines' times as they were found, before `detect::pad`.
pub fn found(_script: &Script) -> Speech {
    todo!("DUB-56")
}

/// Where the line's character speaks: its found span, kept inside the line. The whole line when it has none, and
/// out to an edge the host moved more than the padding past it.
pub fn span(_line: &Line, _speech: &Speech) -> (u64, u64) {
    todo!("DUB-56")
}

/// Where only this character speaks, for their voice print: their spans minus everyone else's, in order.
pub fn alone(_script: &Script, _speech: &Speech, _character: &str) -> Vec<(u64, u64)> {
    todo!("DUB-56")
}

/// One of the two voices split out of an overlap: how loud it is (RMS) and its voice print.
pub struct Voice<'a> {
    pub loud: f32,
    pub print: &'a [f32],
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Pick {
    A,
    B,
    /// Only the other character speaks here: nothing to lay back in.
    Neither,
    /// Can't tell: leave both voices in.
    Unsure,
}

/// Which of two split voices is the kept character's.
pub fn pick(_keep: &[f32], _a: &Voice, _b: &Voice) -> Pick {
    todo!("DUB-56")
}

/// The voices and the background of the project's sound, made once: `VOICES_FILE`, `BACKGROUND_FILE`, `VOICES16_FILE`.
pub fn split(_store: &impl ProjectStore, _media: &impl Media, _separator: &impl Separator, _id: &str, _progress: &mut dyn FnMut(u8)) -> io::Result<()> {
    todo!("DUB-56")
}

/// What `patches` gives Export.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct Patches {
    /// The kept character's voice in each overlap (16 kHz WAV) and where it goes, like a take.
    pub laid: Vec<(PathBuf, u64)>,
    /// `plan.ducks` minus the overlaps that couldn't be told apart: where the voices are silent.
    pub cuts: Vec<(u64, u64)>,
}

/// Splits each of the plan's overlaps into two speakers (files go in `dir`) and picks the kept character's.
pub fn patches(
    _voices16: &Path,
    _dir: &Path,
    _script: &Script,
    _speech: &Speech,
    _plan: &Plan,
    _separator: &impl Separator,
    _speakers: &impl Speakers,
    _progress: &mut dyn FnMut(u8),
) -> io::Result<Patches> {
    let _: Option<&Split> = None;
    todo!("DUB-56")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::script::Character;

    fn line(id: &str, ch: &str, s: u64, e: u64) -> Line {
        Line { id: id.into(), character: Some(ch.into()), start_ms: s, end_ms: e, text: "x".into() }
    }
    fn script(lines: Vec<Line>) -> Script {
        let c = |id: &str| Character { id: id.into(), name: id.into(), colour: "#A98BFF".into() };
        Script { characters: vec![c("v"), c("b")], lines }
    }

    #[test]
    fn spans_are_written_and_read_back() {
        let s: Speech = vec![("1".into(), 1_000, 2_000), ("l 2".into(), 0, 15)];
        assert_eq!(to_text(&s), "1\t1000\t2000\nl 2\t0\t15\n");
        assert_eq!(from_text(&to_text(&s)), s);
        assert_eq!(from_text("1\t5\t9\nrubbish\n2\tx\t3\n\n"), vec![("1".to_string(), 5, 9)]);
    }

    #[test]
    fn found_spans_are_the_lines_before_padding() {
        let s = script(vec![line("1", "v", 1_000, 2_000), line("2", "b", 2_300, 3_000)]);
        assert_eq!(found(&s), vec![("1".to_string(), 1_000, 2_000), ("2".to_string(), 2_300, 3_000)]);
    }

    /// The coordinator's note, 20 Dec 15:37: found lines are 1 s longer each side, and that second reached into the
    /// other character's voice.
    #[test]
    fn a_padded_line_speaks_only_in_its_found_span() {
        let speech: Speech = vec![("1".into(), 1_000, 2_000)];
        assert_eq!(span(&line("1", "v", 0, 3_000), &speech), (1_000, 2_000));
    }

    #[test]
    fn a_line_without_a_found_span_speaks_from_start_to_end() {
        assert_eq!(span(&line("9", "v", 500, 900), &vec![("1".into(), 1_000, 2_000)]), (500, 900));
    }

    #[test]
    fn the_span_follows_edges_the_host_moved() {
        let speech: Speech = vec![("1".into(), 5_000, 6_000)];
        assert_eq!(span(&line("1", "v", 5_400, 5_800), &speech), (5_400, 5_800), "made shorter: inside the line");
        assert_eq!(span(&line("1", "v", 3_000, 7_000), &speech), (3_000, 6_000), "start moved more than the padding out");
        assert_eq!(span(&line("1", "v", 4_000, 7_500), &speech), (5_000, 7_500), "end moved more than the padding out");
        assert_eq!(span(&line("1", "v", 8_000, 9_000), &speech), (8_000, 9_000), "moved off it: the whole line");
    }

    #[test]
    fn a_character_is_alone_where_nobody_else_speaks() {
        let s = script(vec![line("1", "v", 0, 3_000), line("2", "b", 1_500, 4_500), line("3", "v", 6_000, 7_000), line("4", "b", 8_000, 9_000)]);
        let speech: Speech = vec![("1".into(), 1_000, 2_000), ("2".into(), 1_800, 3_500)];
        assert_eq!(alone(&s, &speech, "v"), vec![(1_000, 1_800), (6_000, 7_000)]);
        assert_eq!(alone(&s, &speech, "b"), vec![(2_000, 3_500), (8_000, 9_000)]);
        assert_eq!(alone(&s, &speech, "nobody"), vec![]);
    }

    #[test]
    fn the_voice_more_like_the_kept_character_is_picked() {
        let keep = [1.0, 0.0];
        let like = Voice { loud: 0.2, print: &[0.9, 0.1] };
        let unlike = Voice { loud: 0.2, print: &[0.1, 0.9] };
        assert_eq!(pick(&keep, &like, &unlike), Pick::A);
        assert_eq!(pick(&keep, &unlike, &like), Pick::B);
    }

    #[test]
    fn voices_too_alike_are_left_alone() {
        let keep = [1.0, 0.0];
        let a = Voice { loud: 0.2, print: &[0.8, 0.6] };
        let b = Voice { loud: 0.2, print: &[0.78, 0.63] };
        assert_eq!(pick(&keep, &a, &b), Pick::Unsure);
    }

    #[test]
    fn one_voice_and_silence_is_theirs_or_nobodys() {
        let keep = [1.0, 0.0];
        let quiet = Voice { loud: 0.001, print: &[0.0, 1.0] };
        assert_eq!(pick(&keep, &Voice { loud: 0.2, print: &[0.9, 0.1] }, &quiet), Pick::A);
        assert_eq!(pick(&keep, &quiet, &Voice { loud: 0.2, print: &[0.9, 0.1] }), Pick::B);
        assert_eq!(pick(&keep, &Voice { loud: 0.2, print: &[0.1, 0.9] }, &quiet), Pick::Neither, "only the dubbed character speaks");
    }
}
