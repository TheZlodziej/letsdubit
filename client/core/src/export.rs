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
    let mut kept: Vec<_> = takes
        .takes
        .iter()
        .filter(|t| t.kept)
        .filter_map(|t| script.lines.iter().find(|l| l.id == t.line).map(|l| (t, l)))
        .map(|(t, l)| (t, l, (t.start_ms as i64 + t.offset_ms).max(0) as u64))
        .collect();
    kept.sort_by_key(|k| k.2);
    let mut counts: Vec<(String, usize)> = Vec::new();
    let mut placed = Vec::new();
    for (t, l, at) in &kept {
        let ch = l.character.as_deref().unwrap_or("");
        let name = script
            .characters
            .iter()
            .find(|c| c.id == ch)
            .map(|c| c.name.clone())
            .unwrap_or_default();
        let dir = file_name(&match who(ch) {
            Some(p) => format!("{name}, {p}"),
            None => name,
        });
        let n = match counts.iter_mut().find(|(d, _)| *d == dir) {
            Some((_, n)) => {
                *n += 1;
                *n
            }
            None => {
                counts.push((dir.clone(), 1));
                1
            }
        };
        placed.push(Placed {
            line: t.line.clone(),
            at_ms: *at,
            length_ms: t.length_ms,
            dir,
            file: format!("{n:03}.wav"),
        });
    }
    let mut ducks: Vec<(u64, u64)> = Vec::new();
    for p in &placed {
        let (a, b) = (
            p.at_ms.saturating_sub(DUCK_PAD_MS),
            p.at_ms + p.length_ms + DUCK_PAD_MS,
        );
        match ducks.last_mut() {
            Some(last) if a <= last.1 => last.1 = last.1.max(b),
            _ => ducks.push((a, b)),
        }
    }
    let original_lines = script
        .lines
        .iter()
        .filter(|l| !placed.iter().any(|p| p.line == l.id))
        .count();
    Plan {
        takes: placed,
        ducks,
        original_lines,
    }
}

/// A name a file or folder can have: no `\ / : * ? " < > |`, no control characters, no dots or spaces at the end.
pub fn file_name(s: &str) -> String {
    let swapped: String = s
        .chars()
        .map(|c| {
            if "\\/:*?\"<>|".contains(c) || c.is_control() {
                ' '
            } else {
                c
            }
        })
        .collect();
    let joined = swapped.split_whitespace().collect::<Vec<_>>().join(" ");
    let out = joined.trim_end_matches(['.', ' ']).to_string();
    if out.is_empty() {
        "Untitled".into()
    } else {
        out
    }
}

/// `<project> <yyyy-mm-dd>` for the day `ms` (since 1970, UTC) falls on.
pub fn folder_name(project: &str, ms: u64) -> String {
    // Days to a civil date (Howard Hinnant's algorithm).
    let z = (ms / 86_400_000) as i64 + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + i64::from(m <= 2);
    format!("{} {y:04}-{m:02}-{d:02}", file_name(project))
}

fn time(ms: u64, sep: char) -> String {
    format!(
        "{:02}:{:02}:{:02}{sep}{:03}",
        ms / 3_600_000,
        ms / 60_000 % 60,
        ms / 1_000 % 60,
        ms % 1_000
    )
}

fn in_order(script: &Script) -> Vec<&crate::script::Line> {
    let mut lines: Vec<_> = script.lines.iter().collect();
    lines.sort_by_key(|l| l.start_ms);
    lines
}

/// The lines as SubRip subtitles.
pub fn srt(script: &Script) -> String {
    in_order(script)
        .iter()
        .enumerate()
        .map(|(i, l)| {
            format!(
                "{}\n{} --> {}\n{}\n\n",
                i + 1,
                time(l.start_ms, ','),
                time(l.end_ms, ','),
                l.text
            )
        })
        .collect()
}

/// The lines as WebVTT subtitles.
pub fn vtt(script: &Script) -> String {
    let cues: String = in_order(script)
        .iter()
        .map(|l| {
            format!(
                "{} --> {}\n{}\n\n",
                time(l.start_ms, '.'),
                time(l.end_ms, '.'),
                l.text
            )
        })
        .collect();
    format!("WEBVTT\n\n{cues}")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::script::{Character, Line};
    use crate::take::Take;

    fn script() -> Script {
        let c = |id: &str, name: &str| Character {
            id: id.into(),
            name: name.into(),
            colour: "#A98BFF".into(),
        };
        let l = |id: &str, ch: &str, s: u64, e: u64, t: &str| Line {
            id: id.into(),
            character: Some(ch.into()),
            start_ms: s,
            end_ms: e,
            text: t.into(),
        };
        Script {
            characters: vec![c("v", "Vela"), c("b", "Bolt/Two")],
            lines: vec![
                l("2", "b", 5_000, 6_500, "No."),
                l("1", "v", 1_000, 2_000, "Hi there"),
                l("3", "v", 3_723_400, 3_724_000, "Late"),
            ],
        }
    }
    fn take(line: &str, start: u64, len: u64, offset: i64, kept: bool) -> Take {
        Take {
            line: line.into(),
            start_ms: start,
            length_ms: len,
            offset_ms: offset,
            kept,
            line_start_ms: 0,
            line_end_ms: 0,
        }
    }
    fn who(id: &str) -> Option<String> {
        (id == "v").then(|| "Ola".to_string())
    }

    #[test]
    fn kept_takes_are_laid_down_where_they_were_moved_to() {
        let t = Takes {
            takes: vec![
                take("1", 900, 1_300, 50, true),
                take("2", 4_900, 1_800, -100, true),
                take("3", 3_723_000, 900, 0, false),
            ],
            later: vec![],
        };
        let p = plan(&script(), &t, &who);
        assert_eq!(
            p.takes
                .iter()
                .map(|x| (x.line.as_str(), x.at_ms, x.length_ms))
                .collect::<Vec<_>>(),
            vec![("1", 950, 1_300), ("2", 4_800, 1_800)]
        );
        assert_eq!(p.original_lines, 1);
    }

    #[test]
    fn the_original_is_turned_down_around_each_take_and_close_ones_merge() {
        let t = Takes {
            takes: vec![
                take("1", 1_000, 1_000, 0, true),
                take("2", 2_100, 500, 0, true),
            ],
            later: vec![],
        };
        assert_eq!(plan(&script(), &t, &who).ducks, vec![(900, 2_700)]);
        let t = Takes {
            takes: vec![
                take("1", 50, 1_000, 0, true),
                take("2", 5_000, 500, 0, true),
            ],
            later: vec![],
        };
        assert_eq!(
            plan(&script(), &t, &who).ducks,
            vec![(0, 1_150), (4_900, 5_600)]
        );
    }

    #[test]
    fn takes_of_lines_that_are_gone_are_left_out() {
        let t = Takes {
            takes: vec![take("9", 0, 500, 0, true)],
            later: vec![],
        };
        assert_eq!(
            plan(&script(), &t, &who),
            Plan {
                takes: vec![],
                ducks: vec![],
                original_lines: 3
            }
        );
    }

    #[test]
    fn voices_go_in_a_folder_per_character_and_player_numbered_in_time_order() {
        let t = Takes {
            takes: vec![
                take("3", 3_723_400, 500, 0, true),
                take("1", 1_000, 500, 0, true),
                take("2", 5_000, 500, 0, true),
            ],
            later: vec![],
        };
        let p = plan(&script(), &t, &who);
        let files: Vec<_> = p
            .takes
            .iter()
            .map(|x| format!("{}/{}", x.dir, x.file))
            .collect();
        assert_eq!(
            files,
            vec!["Vela, Ola/001.wav", "Bolt Two/001.wav", "Vela, Ola/002.wav"]
        );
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
        assert_eq!(
            folder_name("Space Pirates ep3", 1_797_465_600_000),
            "Space Pirates ep3 2026-12-17"
        );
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
