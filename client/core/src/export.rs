//! Export (DUB-13): what goes into the exported folder, worked out from the
//! script and the kept takes. The media work is `ports::Media::mix`.

use crate::script::Script;
use crate::take::Takes;

/// The original sound is turned down from this long before a take to this long after.
pub const DUCK_PAD_MS: u64 = 100;

/// A kept take laid down at its place in the video.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Placed {
    pub line: String,
    pub at_ms: u64,
    pub length_ms: u64,
    /// `voices/<dir>/<file>`.
    pub dir: String,
    pub file: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct Plan {
    /// In time order.
    pub takes: Vec<Placed>,
    /// Where the original sound is turned down, merged and in order.
    pub ducks: Vec<(u64, u64)>,
    /// Lines that keep the original voice (no kept take).
    pub original_lines: usize,
}

/// `who(character id)` names the person who played it.
pub fn plan(script: &Script, takes: &Takes, who: &dyn Fn(&str) -> Option<String>) -> Plan {
    let _ = (script, takes, who);
    unimplemented!()
}

/// A name a file or folder can have: no `\ / : * ? " < > |`, no control characters, no dots or spaces at the end.
pub fn file_name(s: &str) -> String {
    let _ = s;
    unimplemented!()
}

/// `<project> <yyyy-mm-dd>` for the day `ms` (since 1970, UTC) falls on.
pub fn folder_name(project: &str, ms: u64) -> String {
    let _ = (project, ms);
    unimplemented!()
}

/// The lines as SubRip subtitles.
pub fn srt(script: &Script) -> String {
    let _ = script;
    unimplemented!()
}

/// The lines as WebVTT subtitles.
pub fn vtt(script: &Script) -> String {
    let _ = script;
    unimplemented!()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::script::{Character, Line};
    use crate::take::Take;

    fn script() -> Script {
        let c = |id: &str, name: &str| Character { id: id.into(), name: name.into(), colour: "#A98BFF".into() };
        let l = |id: &str, ch: &str, s: u64, e: u64, t: &str| Line { id: id.into(), character: Some(ch.into()), start_ms: s, end_ms: e, text: t.into() };
        Script {
            characters: vec![c("v", "Vela"), c("b", "Bolt/Two")],
            lines: vec![l("2", "b", 5_000, 6_500, "No."), l("1", "v", 1_000, 2_000, "Hi there"), l("3", "v", 3_723_400, 3_724_000, "Late")],
        }
    }
    fn take(line: &str, start: u64, len: u64, offset: i64, kept: bool) -> Take {
        Take { line: line.into(), start_ms: start, length_ms: len, offset_ms: offset, kept, line_start_ms: 0, line_end_ms: 0 }
    }
    fn who(id: &str) -> Option<String> {
        (id == "v").then(|| "Ola".to_string())
    }

    #[test]
    fn kept_takes_are_laid_down_where_they_were_moved_to() {
        let t = Takes { takes: vec![take("1", 900, 1_300, 50, true), take("2", 4_900, 1_800, -100, true), take("3", 3_723_000, 900, 0, false)], later: vec![] };
        let p = plan(&script(), &t, &who);
        assert_eq!(p.takes.iter().map(|x| (x.line.as_str(), x.at_ms, x.length_ms)).collect::<Vec<_>>(), vec![("1", 950, 1_300), ("2", 4_800, 1_800)]);
        assert_eq!(p.original_lines, 1);
    }

    #[test]
    fn the_original_is_turned_down_around_each_take_and_close_ones_merge() {
        let t = Takes { takes: vec![take("1", 1_000, 1_000, 0, true), take("2", 2_100, 500, 0, true)], later: vec![] };
        assert_eq!(plan(&script(), &t, &who).ducks, vec![(900, 2_700)]);
        let t = Takes { takes: vec![take("1", 50, 1_000, 0, true), take("2", 5_000, 500, 0, true)], later: vec![] };
        assert_eq!(plan(&script(), &t, &who).ducks, vec![(0, 1_150), (4_900, 5_600)]);
    }

    #[test]
    fn takes_of_lines_that_are_gone_are_left_out() {
        let t = Takes { takes: vec![take("9", 0, 500, 0, true)], later: vec![] };
        assert_eq!(plan(&script(), &t, &who), Plan { takes: vec![], ducks: vec![], original_lines: 3 });
    }

    #[test]
    fn voices_go_in_a_folder_per_character_and_player_numbered_in_time_order() {
        let t = Takes { takes: vec![take("3", 3_723_400, 500, 0, true), take("1", 1_000, 500, 0, true), take("2", 5_000, 500, 0, true)], later: vec![] };
        let p = plan(&script(), &t, &who);
        let files: Vec<_> = p.takes.iter().map(|x| format!("{}/{}", x.dir, x.file)).collect();
        assert_eq!(files, vec!["Vela, Ola/001.wav", "Bolt Two/001.wav", "Vela, Ola/002.wav"]);
    }

    #[test]
    fn names_lose_what_a_file_name_cannot_hold() {
        assert_eq!(file_name("Space: Pirates? <3>"), "Space Pirates 3");
        assert_eq!(file_name("a/b\\c|d*e\"f"), "a b c d e f");
        assert_eq!(file_name("Ep. 3... "), "Ep. 3");
        assert_eq!(file_name("  "), "Untitled");
    }

    #[test]
    fn the_folder_is_named_after_the_project_and_the_day() {
        assert_eq!(folder_name("Space Pirates ep3", 1_797_465_600_000), "Space Pirates ep3 2026-12-17");
        assert_eq!(folder_name("x", 0), "x 1970-01-01");
        assert_eq!(folder_name("Leap", 951_782_400_000), "Leap 2000-02-29");
    }

    #[test]
    fn subtitles_list_the_lines_in_time_order() {
        assert_eq!(
            srt(&script()),
            "1\n00:00:01,000 --> 00:00:02,000\nHi there\n\n2\n00:00:05,000 --> 00:00:06,500\nNo.\n\n3\n01:02:03,400 --> 01:02:04,000\nLate\n\n"
        );
        assert_eq!(
            vtt(&script()),
            "WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nHi there\n\n00:00:05.000 --> 00:00:06.500\nNo.\n\n01:02:03.400 --> 01:02:04.000\nLate\n\n"
        );
    }
}
