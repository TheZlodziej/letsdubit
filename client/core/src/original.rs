//! The original voices as takes (DUB-56): where each character really speaks, and which of two
//! voices split out of an overlap is whose. The model work is `ports::Separator`.

use crate::export::{Plan, Split};
use crate::ports::{Media, ProjectStore, Separator, Speakers};
use crate::script::{Line, Script};
use crate::detect::LINE_PAD_MS;
use crate::wav::{encode_mono16, read_mono16};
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
/// How alike a lone voice must be to the kept character to be theirs (tried 20 Dec: the same voice scored 0.62 to
/// 0.83, another 0.15 to 0.33).
pub const SAME_VOICE: f32 = 0.4;
/// How much of a character speaking alone their voice print is made from.
pub const PRINT_MS: u64 = 30_000;
/// How much more than the overlap the two-speaker split hears on each side.
pub const CONTEXT_MS: u64 = 1_000;

/// One line per span: `id<TAB>from<TAB>to`.
pub fn to_text(speech: &Speech) -> String {
    speech.iter().map(|(id, a, b)| format!("{id}\t{a}\t{b}\n")).collect()
}

/// Lines that don't read as a span are skipped.
pub fn from_text(text: &str) -> Speech {
    text.lines()
        .filter_map(|l| {
            let mut parts = l.split('\t');
            let (id, a, b) = (parts.next()?, parts.next()?.parse().ok()?, parts.next()?.parse().ok()?);
            (!id.is_empty()).then(|| (id.to_string(), a, b))
        })
        .collect()
}

/// The lines' times as they were found, before `detect::pad`.
pub fn found(script: &Script) -> Speech {
    script.lines.iter().map(|l| (l.id.clone(), l.start_ms, l.end_ms)).collect()
}

/// The saved spans of a project; none when it was found before DUB-56 or its video was cut since.
pub fn load(store: &impl ProjectStore, id: &str) -> Speech {
    std::fs::read_to_string(store.cache_path(id, SPEECH_FILE)).map(|t| from_text(&t)).unwrap_or_default()
}

/// Where the line's character speaks: its found span, kept inside the line. The whole line when it has none, and
/// out to an edge the host moved more than the padding past it.
pub fn span(line: &Line, speech: &Speech) -> (u64, u64) {
    let whole = (line.start_ms, line.end_ms);
    let Some(&(_, s, e)) = speech.iter().find(|x| x.0 == line.id) else { return whole };
    let from = if line.start_ms + LINE_PAD_MS < s { line.start_ms } else { s.max(line.start_ms) };
    let to = if e + LINE_PAD_MS < line.end_ms { line.end_ms } else { e.min(line.end_ms) };
    if from < to { (from, to) } else { whole }
}

/// Where only this character speaks, for their voice print: their spans minus everyone else's, in order.
pub fn alone(script: &Script, speech: &Speech, character: &str) -> Vec<(u64, u64)> {
    let of = |mine: bool| script.lines.iter().filter(move |l| (l.character.as_deref() == Some(character)) == mine).map(|l| span(l, speech));
    let others: Vec<(u64, u64)> = of(false).collect();
    let mut out: Vec<(u64, u64)> = Vec::new();
    for (mut a, b) in of(true) {
        let mut over: Vec<_> = others.iter().filter(|o| o.0 < b && o.1 > a).copied().collect();
        over.sort();
        for (s, e) in over {
            if s > a {
                out.push((a, s));
            }
            a = a.max(e);
        }
        if a < b {
            out.push((a, b));
        }
    }
    out.sort();
    out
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

fn alike(a: &[f32], b: &[f32]) -> f32 {
    let dot: f32 = a.iter().zip(b).map(|(x, y)| x * y).sum();
    let len = |v: &[f32]| v.iter().map(|x| x * x).sum::<f32>().sqrt();
    let by = len(a) * len(b);
    if by > 0.0 { dot / by } else { 0.0 }
}

/// Which of two split voices is the kept character's.
pub fn pick(keep: &[f32], a: &Voice, b: &Voice) -> Pick {
    let lone = |v: &Voice, it: Pick| if alike(keep, v.print) >= SAME_VOICE { it } else { Pick::Neither };
    if a.loud <= 0.0 && b.loud <= 0.0 {
        return Pick::Neither;
    }
    if b.loud < a.loud * QUIET {
        return lone(a, Pick::A);
    }
    if a.loud < b.loud * QUIET {
        return lone(b, Pick::B);
    }
    let more = alike(keep, a.print) - alike(keep, b.print);
    if more >= PICK_MARGIN {
        Pick::A
    } else if more <= -PICK_MARGIN {
        Pick::B
    } else {
        Pick::Unsure
    }
}

/// Whether the project's sound is split already.
pub fn is_split(store: &impl ProjectStore, id: &str) -> bool {
    [VOICES_FILE, BACKGROUND_FILE, VOICES16_FILE].iter().all(|f| store.cache_path(id, f).is_file())
}

/// The voices and the background of the project's sound, made once: `VOICES_FILE`, `BACKGROUND_FILE`, `VOICES16_FILE`.
pub fn split(store: &impl ProjectStore, media: &impl Media, separator: &impl Separator, id: &str, progress: &mut dyn FnMut(u8)) -> io::Result<()> {
    if is_split(store, id) {
        progress(100);
        return Ok(());
    }
    let path = |name: &str| store.cache_path(id, name);
    let (sound, voices, background) = (path("sound.wav"), path(VOICES_FILE), path(BACKGROUND_FILE));
    // Under other names until all three are whole, so a stopped split starts again.
    let part = |p: &Path| p.with_extension("part.wav");
    progress(0);
    media.sound(&store.proxy_path(id), &sound)?;
    let made = separator
        .voices(&sound, &part(&voices), &part(&background), &mut |n| progress(n.min(99)))
        .and_then(|()| media.speech_of(&part(&voices), &part(&path(VOICES16_FILE))));
    let _ = std::fs::remove_file(&sound);
    made?;
    for name in [BACKGROUND_FILE, VOICES16_FILE, VOICES_FILE] {
        std::fs::rename(part(&path(name)), path(name))?;
    }
    progress(100);
    Ok(())
}

/// What `patches` gives Export.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct Patches {
    /// The kept character's voice in each overlap (16 kHz WAV) and where it goes, like a take.
    pub laid: Vec<(PathBuf, u64)>,
    /// `plan.ducks` minus the overlaps that couldn't be told apart: where the voices are silent.
    pub cuts: Vec<(u64, u64)>,
}

fn loud(samples: &[f32]) -> f32 {
    if samples.is_empty() { 0.0 } else { (samples.iter().map(|x| x * x).sum::<f32>() / samples.len() as f32).sqrt() }
}

/// `spans` without `hole`.
fn without(spans: &[(u64, u64)], hole: (u64, u64)) -> Vec<(u64, u64)> {
    spans.iter().flat_map(|&(a, b)| [(a, b.min(hole.0)), (a.max(hole.1), b)]).filter(|(a, b)| a < b).collect()
}

/// Splits each of the plan's overlaps into two speakers (files go in `dir`) and picks the kept character's.
/// The split hears `CONTEXT_MS` more on each side, which tells the voices apart better; only the overlap is laid back.
#[allow(clippy::too_many_arguments)]
pub fn patches(
    voices16: &Path,
    dir: &Path,
    script: &Script,
    speech: &Speech,
    plan: &Plan,
    separator: &impl Separator,
    speakers: &impl Speakers,
    progress: &mut dyn FnMut(u8),
) -> io::Result<Patches> {
    let mut out = Patches { laid: Vec::new(), cuts: plan.ducks.clone() };
    if plan.splits.is_empty() {
        progress(100);
        return Ok(out);
    }
    let (all, rate) = read_mono16(voices16)?;
    let at = |ms: u64| ((ms * rate as u64 / 1000) as usize).min(all.len());
    let mut prints: Vec<(String, Option<Vec<f32>>)> = Vec::new();
    for (i, Split { from_ms, to_ms, keep }) in plan.splits.iter().enumerate() {
        progress((i * 100 / plan.splits.len()) as u8);
        if !prints.iter().any(|p| p.0 == *keep) {
            let mut spans = alone(script, speech, keep);
            let mut left = PRINT_MS;
            spans.retain_mut(|s| {
                s.1 = s.1.min(s.0 + left);
                left -= s.1 - s.0;
                s.1 > s.0
            });
            let print = if spans.is_empty() { None } else { Some(speakers.print(voices16, &spans)?) };
            prints.push((keep.clone(), print));
        }
        let Some(print) = prints.iter().find(|p| p.0 == *keep).and_then(|p| p.1.as_ref()) else {
            out.cuts = without(&out.cuts, (*from_ms, *to_ms));
            continue;
        };
        let (wide_from, wide_to) = (from_ms.saturating_sub(CONTEXT_MS), to_ms + CONTEXT_MS);
        let file = |what: &str| dir.join(format!("overlap-{i}{what}.wav"));
        let (mix, a, b) = (file(""), file("-a"), file("-b"));
        std::fs::write(&mix, encode_mono16(&all[at(wide_from)..at(wide_to)], rate))?;
        separator.speakers(&mix, &a, &b)?;
        let _ = std::fs::remove_file(&mix);
        let (sa, sb) = (read_mono16(&a)?.0, read_mono16(&b)?.0);
        let whole = |s: &[f32]| [(0, s.len() as u64 * 1000 / rate as u64)];
        let (la, lb) = (loud(&sa), loud(&sb));
        // A silent voice has no print to take.
        let pa = if la > 0.0 && la >= lb * QUIET { speakers.print(&a, &whole(&sa))? } else { Vec::new() };
        let pb = if lb > 0.0 && lb >= la * QUIET { speakers.print(&b, &whole(&sb))? } else { Vec::new() };
        let picked = match pick(print, &Voice { loud: la, print: &pa }, &Voice { loud: lb, print: &pb }) {
            Pick::A => Some(sa),
            Pick::B => Some(sb),
            Pick::Neither => None,
            Pick::Unsure => {
                out.cuts = without(&out.cuts, (*from_ms, *to_ms));
                None
            }
        };
        let _ = (std::fs::remove_file(&a), std::fs::remove_file(&b));
        if let Some(voice) = picked {
            let skip = at(*from_ms) - at(wide_from);
            let len = (at(*to_ms) - at(*from_ms)).min(voice.len().saturating_sub(skip));
            let laid = file("-kept");
            std::fs::write(&laid, encode_mono16(&voice[skip..skip + len], rate))?;
            out.laid.push((laid, *from_ms));
        }
    }
    progress(100);
    Ok(out)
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
