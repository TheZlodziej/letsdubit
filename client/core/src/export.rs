//! Export (DUB-13): what goes into the exported folder, worked out from the
//! script and the kept takes. The media work is `ports::Media::mix`.

use crate::clip::joined;
use crate::id::Id;
use crate::original::{span, Speech};
use crate::script::Script;
use crate::take::Takes;

/// The original sound is turned down from this long before a take to this long after.
pub const DUCK_PAD_MS: u64 = 100;

/// Where a character nobody dubbed speaks under a take, the original is turned down this much at most
/// (Jakub, 18 Dec 03:56), unless it's muted: that is silent under every take (20 Dec 04:41).
pub const SHARED_DB: f32 = 15.0;

/// Who a character nobody plays is voiced by, as the lobby says it.
pub const ORIGINAL_VOICE: &str = "Original voice";

/// A kept take laid down at its place in the video.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Placed {
    pub line: Id,
    /// Which of the line's takes it is (`Take::number`); 0 for the original voice.
    pub number: u32,
    /// Below 0 for a take moved to before the video's start: what comes before it isn't heard (DUB-128).
    pub at_ms: i64,
    pub length_ms: u64,
    /// `voices/<dir>/<file>`.
    pub dir: String,
    pub file: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct Plan {
    /// In time order.
    pub takes: Vec<Placed>,
    /// Where the original voices are turned down (cut, when they're split from the background): around the speech
    /// of every line with a kept take and of muted characters, merged and in order.
    pub ducks: Vec<(u64, u64)>,
    /// The parts of `ducks` that are a muted character's: silent whatever the level (DUB-56).
    pub silent: Vec<(u64, u64)>,
    /// The parts of `ducks` where a line that keeps the original voice is spoken, merged and in order.
    pub shared: Vec<(u64, u64)>,
    /// The original voice of each line that keeps it, as a take (DUB-56): laid down at its speech, in time order,
    /// under `<Character>, Original voice`. They're in the project once its voices are split.
    pub originals: Vec<Placed>,
    /// Lines that keep the original voice (no kept take).
    pub original_lines: usize,
}

/// How many lines someone was to dub keep the original voice: those of a character nobody has keep it on purpose (DUB-220).
pub fn lines_without_take(script: &Script, plan: &Plan, who: &dyn Fn(&Id) -> Option<String>) -> usize {
    let dubbed = |c: &Id| who(c).is_some() || script.lines.iter().any(|l| l.character == Some(*c) && plan.takes.iter().any(|t| t.line == l.id));
    plan.originals.iter().filter(|o| script.lines.iter().any(|l| l.id == o.line && l.character.as_ref().is_some_and(dubbed))).count()
}

/// `who(character id)` names the person who played it. `speech` is where each line is really spoken
/// (`original::span`); `muted` are the characters whose original voice is left out (DUB-56). A kept take is always in:
/// muting is only ever about the original voice (Jakub, 20 Dec 23:09: "not sure if im ... muting the voicelines someone
/// recorded").
pub fn plan(script: &Script, takes: &Takes, who: &dyn Fn(&Id) -> Option<String>, speech: &Speech, muted: &[Id]) -> Plan {
    let name_of = |l: &crate::script::Line| script.characters.iter().find(|c| Some(c.id) == l.character).map(|c| c.name.as_str()).unwrap_or_default();
    let mut kept: Vec<_> = takes
        .takes
        .iter()
        .filter(|t| t.kept)
        .filter_map(|t| script.lines.iter().find(|l| l.id == t.line).map(|l| (t, l)))
        .map(|(t, l)| (t, l, t.start_ms as i64 + t.offset_ms))
        .collect();
    kept.sort_by_key(|k| k.2);
    let mut counts: Vec<(String, usize)> = Vec::new();
    let mut placed = Vec::new();
    for (t, l, at) in &kept {
        let name = name_of(l);
        let dir = file_name(&match l.character.as_ref().and_then(who) {
            Some(p) => format!("{name}, {p}"),
            None => name.to_string(),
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
        placed.push(Placed { line: t.line, number: t.number, at_ms: *at, length_ms: t.length_ms, dir, file: format!("{n:03}.wav") });
    }
    let is_muted = |l: &crate::script::Line| l.character.as_ref().is_some_and(|c| muted.contains(c));
    let around = |l: &crate::script::Line| {
        let (a, b) = span(l, speech);
        (a.saturating_sub(DUCK_PAD_MS), b + DUCK_PAD_MS)
    };
    let cut = |l: &&crate::script::Line| is_muted(l) || placed.iter().any(|p| p.line == l.id);
    let ducks = joined(script.lines.iter().filter(cut).map(around).collect());
    let silent = joined(script.lines.iter().filter(|l| is_muted(l)).map(around).collect());
    let mut stays: Vec<_> = script.lines.iter().filter(|l| !cut(l)).collect();
    stays.sort_by_key(|l| span(l, speech));
    let mut shared = Vec::new();
    for &(a, b) in &ducks {
        shared.extend(stays.iter().map(|l| span(l, speech)).map(|(s, e)| (s.max(a), e.min(b))).filter(|(s, e)| s < e));
    }
    let mut originals = Vec::new();
    for l in &stays {
        let name = name_of(l);
        let dir = file_name(&format!("{name}, {ORIGINAL_VOICE}"));
        let n = originals.iter().filter(|o: &&Placed| o.dir == dir).count() + 1;
        let (at_ms, to) = span(l, speech);
        originals.push(Placed { line: l.id, number: 0, at_ms: at_ms as i64, length_ms: to - at_ms, dir, file: format!("{n:03}.wav") });
    }
    Plan { takes: placed, ducks, silent, shared: joined(shared), originals, original_lines: stays.len() }
}

/// How loud the original is under the takes: (from, to, gain in dB; minus infinity is silent). Where a line that keeps
/// the original voice is spoken it is turned down `SHARED_DB` at most, unless it's muted.
pub fn under_takes(plan: &Plan, gain_db: f32) -> Vec<(u64, u64, f32)> {
    let soft = if gain_db.is_finite() { gain_db.max(-SHARED_DB) } else { gain_db };
    let inside = |spans: &[(u64, u64)], a: u64, b: u64| spans.iter().any(|&(s, e)| s <= a && b <= e);
    let mut out: Vec<(u64, u64, f32)> = Vec::new();
    for &(a, b) in &plan.ducks {
        let mut edges: Vec<u64> = plan.shared.iter().chain(&plan.silent).flat_map(|&(s, e)| [s, e]).filter(|x| a < *x && *x < b).collect();
        edges.extend([a, b]);
        edges.sort();
        edges.dedup();
        for w in edges.windows(2) {
            let g = if inside(&plan.silent, w[0], w[1]) {
                f32::NEG_INFINITY
            } else if inside(&plan.shared, w[0], w[1]) {
                soft
            } else {
                gain_db
            };
            match out.last_mut() {
                Some(last) if last.1 == w[0] && last.2 == g => last.1 = w[1],
                _ => out.push((w[0], w[1], g)),
            }
        }
    }
    out
}

/// A name a file or folder can have: no `\ / : * ? " < > |`, no control characters, no dots or spaces at the end.
pub fn file_name(s: &str) -> String {
    file_name_or(s, "Untitled")
}

/// [`file_name`], with what to call it when nothing is left.
pub fn file_name_or(s: &str, none: &str) -> String {
    let swapped: String = s.chars().map(|c| if "\\/:*?\"<>|".contains(c) || c.is_control() { ' ' } else { c }).collect();
    let words = swapped.split_whitespace().collect::<Vec<_>>().join(" ");
    let out = words.trim_end_matches(['.', ' ']);
    if out.is_empty() { none } else { out }.to_string()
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
    // The time too (Jakub, 17 Dec 23:54); "-" because a file name can't hold ":".
    let mins = (ms % 86_400_000) / 60_000;
    format!("{} {y:04}-{m:02}-{d:02} {:02}-{:02}", file_name(project), mins / 60, mins % 60)
}

fn time(ms: u64, sep: char) -> String {
    format!("{:02}:{:02}:{:02}{sep}{:03}", ms / 3_600_000, ms / 60_000 % 60, ms / 1_000 % 60, ms % 1_000)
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
        .map(|(i, l)| format!("{}\n{} --> {}\n{}\n\n", i + 1, time(l.start_ms, ','), time(l.end_ms, ','), l.text))
        .collect()
}

/// The lines as WebVTT subtitles.
pub fn vtt(script: &Script) -> String {
    let cues: String = in_order(script).iter().map(|l| format!("{} --> {}\n{}\n\n", time(l.start_ms, '.'), time(l.end_ms, '.'), l.text)).collect();
    format!("WEBVTT\n\n{cues}")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::id::ids::named;
    use crate::script::{Character, Line};
    use crate::take::Take;

    fn script() -> Script {
        let c = |id: &str, name: &str| Character { id: named(id), name: name.into(), colour: "#A98BFF".into() };
        let l = |id: &str, ch: &str, s: u64, e: u64, t: &str| Line { id: named(id), character: Some(named(ch)), start_ms: s, end_ms: e, text: t.into() };
        Script {
            characters: vec![c("v", "Vela"), c("b", "Bolt/Two")],
            lines: vec![l("2", "b", 5_000, 6_500, "No."), l("1", "v", 1_000, 2_000, "Hi there"), l("3", "v", 3_723_400, 3_724_000, "Late")],
        }
    }
    fn take(line: &str, start: u64, len: u64, offset: i64, kept: bool) -> Take {
        Take { line: named(line), number: 1, start_ms: start, length_ms: len, offset_ms: offset, kept, line_start_ms: 0, line_end_ms: 0, normalized: false }
    }
    fn who(id: &Id) -> Option<String> {
        (*id == named("v")).then(|| "Ola".to_string())
    }

    /// DUB-220 (J34): Result warned about lines left in the original voice on purpose.
    #[test]
    fn only_lines_someone_was_to_dub_lack_a_take() {
        let missing = |t: Vec<Take>| { let s = script(); lines_without_take(&s, &plan(&s, &Takes { takes: t, ..Default::default() }, &who, &vec![], &[]), &who) };
        assert_eq!(missing(vec![]), 2, "Bolt's line keeps its voice");
        assert_eq!(missing(vec![take("1", 900, 1_300, 50, true)]), 1);
    }

    #[test]
    fn kept_takes_are_laid_down_where_they_were_moved_to() {
        let t = Takes { takes: vec![take("1", 900, 1_300, 50, true), take("2", 4_900, 1_800, -100, true), take("3", 3_723_000, 900, 0, false)], ..Default::default() };
        let p = plan(&script(), &t, &who, &vec![], &[]);
        assert_eq!(p.takes.iter().map(|x| (x.line, x.at_ms, x.length_ms)).collect::<Vec<_>>(), vec![(named("1"), 950, 1_300), (named("2"), 4_800, 1_800)]);
        assert_eq!(p.original_lines, 1);
    }

    /// DUB-128, Jakub, 25 Dec: "when i change start of my take it does't do anything".
    #[test]
    fn a_take_at_the_videos_start_moved_earlier_is_laid_down_earlier() {
        let t = Takes { takes: vec![take("1", 100, 1_300, -400, true)], ..Default::default() };
        assert_eq!(plan(&script(), &t, &who, &vec![], &[]).takes[0].at_ms, -300);
    }

    #[test]
    /// Changed by DUB-56 (20 Dec 15:37): around what the line's character says in the original, not around the take,
    /// which is as long as the padded line and reached into the next voice.
    fn the_original_is_turned_down_around_the_speech_of_each_dubbed_line_and_close_ones_merge() {
        let t = Takes { takes: vec![take("1", 0, 3_000, 0, true), take("2", 4_000, 3_500, 0, true)], ..Default::default() };
        assert_eq!(plan(&script(), &t, &who, &vec![], &[]).ducks, vec![(900, 2_100), (4_900, 6_600)], "no found speech: the whole line");
        let speech: Speech = vec![(named("1"), 1_200, 1_700), (named("2"), 5_500, 6_000)];
        // Half-second spans are taken as SPAN_MIN_MS (DUB-57).
        assert_eq!(plan(&script(), &t, &who, &speech, &[]).ducks, vec![(1_050, 1_850), (5_350, 6_150)]);
        let close: Speech = vec![(named("1"), 0, 2_000), (named("2"), 2_150, 6_000)];
        assert_eq!(plan(&script(), &t, &who, &close, &[]).ducks, vec![(900, 2_100), (4_900, 6_100)], "kept inside the lines");
    }

    fn two() -> Script {
        let c = |id: &str| Character { id: named(id), name: id.into(), colour: "#A98BFF".into() };
        let l = |id: &str, ch: &str, s: u64, e: u64| Line { id: named(id), character: Some(named(ch)), start_ms: s, end_ms: e, text: "x".into() };
        // Found 1 s shorter each side: v speaks 1-3 s, b speaks 2.5-5 s and 8-9 s.
        Script { characters: vec![c("v"), c("b")], lines: vec![l("1", "v", 0, 4_000), l("2", "b", 1_500, 6_000), l("3", "b", 7_000, 10_000)] }
    }
    fn two_speech() -> Speech {
        vec![(named("1"), 1_000, 3_000), (named("2"), 2_500, 5_000), (named("3"), 8_000, 9_000)]
    }

    /// Jakub, 20 Dec 15:37: "when you keep original voice on a character that overlaps another one that you are
    /// dubbing ... the original voice gets cut off".
    #[test]
    fn where_a_dubbed_line_and_one_that_stays_are_spoken_at_once_is_shared() {
        let t = Takes { takes: vec![take("1", 0, 4_000, 0, true)], ..Default::default() };
        let p = plan(&two(), &t, &who, &two_speech(), &[]);
        assert_eq!(p.ducks, vec![(900, 3_100)]);
        assert_eq!(p.shared, vec![(2_500, 3_100)]);
        assert_eq!(p.silent, vec![]);
    }

    #[test]
    fn padded_lines_that_only_touch_share_nothing() {
        let t = Takes { takes: vec![take("3", 7_000, 3_000, 0, true)], ..Default::default() };
        let p = plan(&two(), &t, &who, &two_speech(), &[]);
        assert_eq!(p.ducks, vec![(7_900, 9_100)]);
        assert_eq!(p.shared, vec![]);
        let mut s = two();
        s.lines.truncate(2);
        (s.lines[0].end_ms, s.lines[1].start_ms, s.lines[1].end_ms) = (3_000, 1_200, 5_000);
        let t = Takes { takes: vec![take("2", 1_200, 3_800, 0, true)], ..Default::default() };
        let far: Speech = vec![(named("1"), 1_000, 2_000), (named("2"), 2_200, 4_000)];
        assert_eq!(plan(&s, &t, &who, &far, &[]).shared, vec![], "the lines overlap, what is said doesn't");
    }

    /// Jakub, 20 Dec 14:34: "you should be able to mute only certain voices"; 23:09: muting is the original voice only.
    #[test]
    fn a_muted_character_is_cut_like_a_dubbed_one_and_their_takes_stay() {
        let t = Takes { takes: vec![take("1", 0, 4_000, 0, true)], ..Default::default() };
        let p = plan(&two(), &t, &who, &two_speech(), &[named("b")]);
        assert_eq!(p.takes.len(), 1);
        assert_eq!(p.ducks, vec![(900, 5_100), (7_900, 9_100)]);
        assert_eq!(p.silent, vec![(2_400, 5_100), (7_900, 9_100)]);
        assert_eq!(p.shared, vec![], "both are cut");
        assert_eq!(p.original_lines, 0, "muted lines don't use the original voice");
        let p = plan(&two(), &t, &who, &two_speech(), &[named("v")]);
        assert_eq!(p.takes.len(), 1, "a muted character's recordings stay");
        assert_eq!(p.ducks, vec![(900, 3_100)]);
        assert_eq!(p.shared, vec![(2_500, 3_100)]);
    }

    /// Jakub, 20 Dec 15:37: "treat use original as if someone actually revorded that".
    #[test]
    fn each_line_that_keeps_the_original_voice_has_it_as_a_take() {
        let t = Takes { takes: vec![take("1", 0, 4_000, 0, true)], ..Default::default() };
        let p = plan(&two(), &t, &who, &two_speech(), &[]);
        let got: Vec<_> = p.originals.iter().map(|o| (o.line, o.at_ms, o.length_ms, format!("{}/{}", o.dir, o.file))).collect();
        assert_eq!(got, vec![(named("2"), 2_500, 2_500, "b, Original voice/001.wav".to_string()), (named("3"), 8_000, 1_000, "b, Original voice/002.wav".to_string())]);
        let p = plan(&two(), &t, &who, &two_speech(), &[named("b")]);
        assert_eq!(p.originals, vec![], "a muted character has none");
    }

    #[test]
    fn a_muted_character_is_silent_at_every_level() {
        let t = Takes { takes: vec![take("1", 0, 4_000, 0, true)], ..Default::default() };
        let p = plan(&two(), &t, &who, &two_speech(), &[named("b")]);
        let m = f32::NEG_INFINITY;
        assert_eq!(under_takes(&p, -10.0), vec![(900, 2_400, -10.0), (2_400, 5_100, m), (7_900, 9_100, m)]);
    }

    /// Jakub, 18 Dec 03:56: "when voices overlap and we do mute the other characters get muted (if not dubbed)".
    #[test]
    /// Changed 20 Dec 04:41: "slider on the right (Muted) ... I can still hear the original". Muted is silent there
    /// too; every other setting still keeps them audible.
    fn where_someone_nobody_dubbed_speaks_only_muted_silences_the_original() {
        let c = |id: &str| Character { id: named(id), name: id.into(), colour: "#A98BFF".into() };
        let l = |id: &str, ch: &str, s: u64, e: u64| Line { id: named(id), character: Some(named(ch)), start_ms: s, end_ms: e, text: "x".into() };
        let s = Script { characters: vec![c("v"), c("b")], lines: vec![l("1", "v", 1_000, 2_000), l("2", "b", 1_500, 3_000)] };
        let t = Takes { takes: vec![take("1", 1_000, 1_000, 0, true)], ..Default::default() };
        let p = plan(&s, &t, &who, &vec![], &[]);
        assert_eq!(p.ducks, vec![(900, 2_100)]);
        assert_eq!(p.shared, vec![(1_500, 2_100)]);
        let m = f32::NEG_INFINITY;
        assert_eq!(under_takes(&p, m), vec![(900, 2_100, m)], "Muted is silent under the whole take");
        assert_eq!(under_takes(&p, -40.0), vec![(900, 1_500, -40.0), (1_500, 2_100, -SHARED_DB)]);
        assert_eq!(under_takes(&p, -30.0), vec![(900, 1_500, -30.0), (1_500, 2_100, -SHARED_DB)]);
        assert_eq!(under_takes(&p, -10.0), vec![(900, 2_100, -10.0)], "gentler than the cap: the same all through");
    }

    #[test]
    fn takes_of_lines_that_are_gone_are_left_out() {
        let t = Takes { takes: vec![take("9", 0, 500, 0, true)], ..Default::default() };
        assert_eq!(plan(&script(), &t, &who, &vec![], &[]), Plan { takes: vec![], ducks: vec![], silent: vec![], shared: vec![], originals: plan(&script(), &Takes::default(), &who, &vec![], &[]).originals, original_lines: 3 });
    }

    #[test]
    fn voices_go_in_a_folder_per_character_and_player_numbered_in_time_order() {
        let t = Takes { takes: vec![take("3", 3_723_400, 500, 0, true), take("1", 1_000, 500, 0, true), take("2", 5_000, 500, 0, true)], ..Default::default() };
        let p = plan(&script(), &t, &who, &vec![], &[]);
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

    // Changed by DUB-33, Jakub (17 Dec 23:54): "timestamp should contain time too". Colons can't be in file names.
    #[test]
    fn the_folder_is_named_after_the_project_the_day_and_the_time() {
        assert_eq!(folder_name("Space Pirates ep3", 1_797_465_600_000), "Space Pirates ep3 2026-12-17 00-00");
        assert_eq!(folder_name("x", 0), "x 1970-01-01 00-00");
        assert_eq!(folder_name("Leap", 951_782_400_000 + (23 * 60 + 54) * 60_000 + 59_000), "Leap 2000-02-29 23-54");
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
