//! Turning what was said (words with times) and who said it (voice turns)
//! into characters and lines for the line editor.

use crate::id::Id;
use crate::ports::Random;
use crate::script::{Character, Line, PALETTE, Script};

/// One word as speech-to-text heard it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Word {
    pub start_ms: u64,
    pub end_ms: u64,
    pub text: String,
}

/// A stretch of time when one voice speaks. Voices are numbered from 0.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Turn {
    pub start_ms: u64,
    pub end_ms: u64,
    pub speaker: u32,
}

/// A sound people make that is dubbed like a line (DUB-30, Jakub, 17 Dec: "only *laughs* and *sighs*, etc.").
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SoundKind {
    Laugh,
    Sigh,
    Gasp,
    Cry,
    Scream,
    Groan,
}

impl SoundKind {
    /// The kind a tag Whisper wrote names (its words, without the brackets), if it's one that's dubbed.
    pub fn from_tag(tag: &str) -> Option<Self> {
        use SoundKind::*;
        let lower = tag.to_lowercase();
        lower.split(|c: char| !c.is_alphabetic()).find_map(|w| {
            let is = |stems: &[&str]| stems.iter().any(|s| w.starts_with(s));
            Some(if is(&["laugh", "chuckl", "giggl"]) {
                Laugh
            } else if is(&["sigh"]) {
                Sigh
            } else if is(&["gasp"]) {
                Gasp
            } else if matches!(w, "cry" | "cries" | "crying") || is(&["sob", "whimper"]) {
                Cry
            } else if is(&["scream"]) {
                Scream
            } else if is(&["groan"]) {
                Groan
            } else {
                return None;
            })
        })
    }
    /// The line's text.
    pub fn text(self) -> &'static str {
        match self {
            SoundKind::Laugh => "*laughs*",
            SoundKind::Sigh => "*sighs*",
            SoundKind::Gasp => "*gasps*",
            SoundKind::Cry => "*cries*",
            SoundKind::Scream => "*screams*",
            SoundKind::Groan => "*groans*",
        }
    }
}

/// A sound heard from `start_ms` to `end_ms`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Sound {
    pub start_ms: u64,
    pub end_ms: u64,
    pub kind: SoundKind,
}

/// Takes the tags Whisper wrote (words in `()`, `[]` or `**`) out of the words; those naming a sound become sounds.
pub fn split_sounds(words: &[Word]) -> (Vec<Word>, Vec<Sound>) {
    let closer = |w: &str| match w.trim().chars().next() {
        Some('(') => Some(')'),
        Some('[') => Some(']'),
        Some('*') => Some('*'),
        _ => None,
    };
    let closes = |w: &str, c: char, first: bool| {
        let t = w.trim().trim_end_matches(|x: char| matches!(x, '.' | ',' | '!' | '?' | ';' | ':'));
        t.ends_with(c) && !(first && t.chars().count() < 2)
    };
    let (mut spoken, mut sounds) = (Vec::new(), Vec::new());
    let mut i = 0;
    while i < words.len() {
        let w = &words[i];
        // A tag: this word and the next few, up to the one that closes it.
        let end = closer(&w.text).and_then(|c| (i..words.len().min(i + 8)).find(|&j| closes(&words[j].text, c, j == i)));
        match end {
            Some(j) => {
                let tag: Vec<&str> = words[i..=j].iter().map(|w| w.text.as_str()).collect();
                if let Some(kind) = SoundKind::from_tag(&tag.join(" ")) {
                    sounds.push(Sound { start_ms: w.start_ms, end_ms: words[j].end_ms, kind });
                }
                i = j + 1;
            }
            None => {
                spoken.push(w.clone());
                i += 1;
            }
        }
    }
    (spoken, sounds)
}

/// Sounds of one kind at most this far apart are one sound.
pub const SOUND_GAP_MS: u64 = 500;
/// The shortest sound that becomes a line, once the words over it are cut off.
pub const SOUND_MIN_MS: u64 = 300;

/// Joins tagged windows of the same kind that touch or are at most [`SOUND_GAP_MS`] apart, in time order.
pub fn join_sounds(windows: &[Sound]) -> Vec<Sound> {
    let mut sorted = windows.to_vec();
    sorted.sort_by_key(|s| (s.start_ms, s.end_ms));
    let mut out: Vec<Sound> = Vec::new();
    for w in sorted {
        match out.iter_mut().rev().find(|o| o.kind == w.kind) {
            Some(o) if w.start_ms <= o.end_ms + SOUND_GAP_MS => o.end_ms = o.end_ms.max(w.end_ms),
            _ => out.push(w),
        }
    }
    out.sort_by_key(|s| s.start_ms);
    out
}

/// What is left of a sound once the spoken lines over it are taken out: its longest uncovered stretch.
fn uncovered(s: &Sound, spoken: &[(u64, u64)]) -> (u64, u64) {
    let mut free = vec![(s.start_ms, s.end_ms)];
    for &(a, b) in spoken {
        free = free
            .into_iter()
            .flat_map(|(x, y)| {
                if b <= x || a >= y {
                    vec![(x, y)]
                } else {
                    [(x, a.max(x)), (b.min(y), y)].into_iter().filter(|(p, q)| q > p).collect()
                }
            })
            .collect();
    }
    free.into_iter().max_by_key(|(x, y)| y - x).unwrap_or((s.start_ms, s.start_ms))
}

/// Two voices whose prints are at least this alike are one person (DUB-57, Jakub 20 Dec 21:13: "There are still
/// errors in detecting which line belongs to who"). On Saul Shows Mesa Verde, Saul's two TV ads were 0.80 alike;
/// different people 0.34 at most (and a 0.9 s sigh of Saul's 0.46, which is left apart to be safe).
pub const ONE_PERSON: f32 = 0.5;
/// How much of each voice its print is made from.
pub const MERGE_PRINT_MS: u64 = 30_000;

/// Joins voices the diarization told apart but whose prints say are one person: each voice, in order of first
/// turn, goes to the first earlier voice at least [`ONE_PERSON`] alike. `print` makes a print of those spans (None
/// when it can't).
pub fn one_voice_per_person(mut turns: Vec<Turn>, print: &mut dyn FnMut(&[(u64, u64)]) -> Option<Vec<f32>>) -> Vec<Turn> {
    let mut order: Vec<u32> = Vec::new();
    let mut sorted = turns.clone();
    sorted.sort_by_key(|t| t.start_ms);
    for t in &sorted {
        if !order.contains(&t.speaker) {
            order.push(t.speaker);
        }
    }
    let prints: Vec<(u32, Option<Vec<f32>>)> = order
        .iter()
        .map(|&v| {
            let mut spans: Vec<(u64, u64)> = sorted.iter().filter(|t| t.speaker == v).map(|t| (t.start_ms, t.end_ms)).collect();
            // The longest turns first: they make the steadiest print.
            spans.sort_by_key(|s| std::cmp::Reverse(s.1 - s.0));
            let mut left = MERGE_PRINT_MS;
            spans.retain_mut(|s| {
                s.1 = s.1.min(s.0 + left);
                left -= s.1 - s.0;
                s.1 > s.0
            });
            spans.sort();
            (v, if spans.is_empty() { None } else { print(&spans) })
        })
        .collect();
    let mut into: Vec<(u32, u32)> = Vec::new();
    for (i, (v, p)) in prints.iter().enumerate() {
        let Some(p) = p else { continue };
        let same = prints[..i]
            .iter()
            .filter(|(o, _)| !into.iter().any(|(from, _)| from == o))
            .filter_map(|(o, q)| q.as_ref().map(|q| (*o, crate::original::alike(p, q))))
            .filter(|(_, a)| *a >= ONE_PERSON)
            .max_by(|a, b| a.1.total_cmp(&b.1));
        if let Some((o, _)) = same {
            into.push((*v, o));
        }
    }
    for t in &mut turns {
        if let Some((_, o)) = into.iter().find(|(from, _)| *from == t.speaker) {
            t.speaker = *o;
        }
    }
    turns
}

/// A pause this long starts a new line; shorter ones keep a character's words in one line (Jakub, 17 Dec: "less then 3s apart you should just join them").
pub const PAUSE_MS: u64 = 3_000;
/// A line is cut once it runs this long.
pub const LINE_MAX_MS: u64 = 20_000;
/// The shortest line the editor accepts.
pub const LINE_MIN_MS: u64 = 200;

/// The voice a word belongs to: the turn it overlaps most, or else the nearest one.
fn voice_of(w: &Word, turns: &[Turn]) -> Option<u32> {
    let overlap = |t: &Turn| w.end_ms.min(t.end_ms).saturating_sub(w.start_ms.max(t.start_ms));
    let gap = |t: &Turn| if t.end_ms < w.start_ms { w.start_ms - t.end_ms } else { t.start_ms.saturating_sub(w.end_ms) };
    let best = turns.iter().max_by_key(|t| (overlap(t), u64::MAX - gap(t)))?;
    Some(best.speaker)
}

/// How long the rest of a sentence may be for its first voice to keep it.
const SENTENCE_MS: u64 = 4_000;

/// Word times and voice turns don't quite line up, so a line's last words can go to the next voice, or the next
/// line's first word to the last one (Jakub, 17 Dec 18:34, 19:03: "The begining of the sentence starts correct but
/// then end goes to another person"). Whoever starts a sentence keeps it to its end, unless the rest runs longer
/// than [`SENTENCE_MS`]; a change one word into a sentence moves back to its start.
fn at_sentence_ends(words: &[&Word], mut voices: Vec<Option<u32>>) -> Vec<Option<u32>> {
    let ends = |w: &Word| w.text.trim().trim_end_matches(['"', '\'', ')', ']', '”', '’']).ends_with(['.', '!', '?', '…']);
    // A sentence boundary before word j: word j - 1 ends a sentence.
    let boundary = |j: usize| j > 0 && j < words.len() && ends(words[j - 1]);
    let mut k = 1;
    while k < words.len() {
        if voices[k] == voices[k - 1] || boundary(k) {
            k += 1;
            continue;
        }
        if boundary(k - 1) {
            // One word into the sentence: it starts with the new voice.
            voices[k - 1] = voices[k];
            k += 1;
            continue;
        }
        let end = (k + 1..=words.len()).find(|&j| j == words.len() || boundary(j));
        match end {
            Some(j) if words[j - 1].end_ms.saturating_sub(words[k].start_ms) <= SENTENCE_MS && (j < words.len() || ends(words[j - 1])) => {
                let v = voices[k - 1];
                voices[k..j].iter_mut().for_each(|x| *x = v);
                k = j;
            }
            _ => k += 1,
        }
    }
    voices
}

/// Characters (Person 1, Person 2, … in order of first line) and their lines.
/// A line ends after a pause of [`PAUSE_MS`] in that voice, whoever speaks in between
/// (Jakub, 19 Dec 22:17), or once it runs [`LINE_MAX_MS`]. Words nobody's voice covers go to the nearest voice;
/// with no voices at all every line is said by nobody. Every character and line gets a fresh UUID (DUB-60).
pub fn script(words: &[Word], turns: &[Turn], sounds: &[Sound], length_ms: u64, random: &mut impl Random) -> Script {
    let mut words: Vec<&Word> = words.iter().filter(|w| !w.text.trim().is_empty() && w.start_ms < length_ms).collect();
    words.sort_by_key(|w| w.start_ms);
    let voices = at_sentence_ends(&words, words.iter().map(|w| voice_of(w, turns)).collect());
    let mut groups: Vec<(Option<u32>, u64, u64, Vec<&str>)> = Vec::new();
    for (w, v) in words.into_iter().zip(voices) {
        let end = w.end_ms.min(length_ms).max(w.start_ms);
        match groups.iter_mut().rev().find(|g| g.0 == v) {
            Some((_, start, gend, text)) if w.start_ms.saturating_sub(*gend) < PAUSE_MS && end - *start <= LINE_MAX_MS => {
                *gend = (*gend).max(end);
                text.push(w.text.trim());
            }
            _ => groups.push((v, w.start_ms, end, vec![w.text.trim()])),
        }
    }
    // Sounds people make, minus the time words cover (DUB-30).
    let spoken: Vec<(u64, u64)> = groups.iter().map(|g| (g.1, g.2)).collect();
    for snd in join_sounds(sounds) {
        let (start, end) = uncovered(&snd, &spoken);
        let end = end.min(length_ms);
        if start >= length_ms || end.saturating_sub(start) < SOUND_MIN_MS {
            continue;
        }
        let v = voice_of(&Word { start_ms: start, end_ms: end, text: String::new() }, turns);
        groups.push((v, start, end, vec![snd.kind.text()]));
    }
    groups.sort_by_key(|g| g.1);
    // A sound next to the same voice's words, with no real pause, is part of their line (Jakub, 17 Dec 18:21).
    let mut joined: Vec<(Option<u32>, u64, u64, Vec<&str>)> = Vec::new();
    for g in groups {
        match joined.iter_mut().rev().find(|j| j.0 == g.0) {
            Some(last) if g.1.saturating_sub(last.2) < PAUSE_MS && g.2.max(last.2) - last.1 <= LINE_MAX_MS => {
                last.2 = last.2.max(g.2);
                last.3.extend(g.3);
            }
            _ => joined.push(g),
        }
    }
    let groups = joined;
    let mut order: Vec<(u32, Id)> = Vec::new();
    let mut lines = Vec::new();
    for (v, start, end, text) in groups {
        let character = v.map(|v| match order.iter().find(|o| o.0 == v) {
            Some(o) => o.1,
            None => {
                let id = Id::new(random);
                order.push((v, id));
                id
            }
        });
        let end = end.max(start + LINE_MIN_MS).min(length_ms);
        let start = start.min(end.saturating_sub(LINE_MIN_MS));
        lines.push(Line {
            id: Id::new(random),
            character,
            start_ms: start,
            end_ms: end,
            text: join(&text),
        });
    }
    let characters = (0..order.len())
        .map(|i| Character { id: order[i].1, name: format!("Person {}", i + 1), colour: PALETTE[i % PALETTE.len()].to_string() })
        .collect();
    Script { characters, lines }
}

/// Words back into text: no space before punctuation Whisper splits off.
fn join(words: &[&str]) -> String {
    let mut s = String::new();
    for w in words {
        if !s.is_empty() && !w.starts_with(|c: char| ",.!?;:'’)…".contains(c)) {
            s.push(' ');
        }
        s.push_str(w);
    }
    s
}

/// Room around each found line, so it is easier to dub (Jakub, 17 Dec 13:18).
pub const LINE_PAD_MS: u64 = 1000;

/// Each line a little longer on both sides, kept inside the video and off the same character's next line.
pub fn pad(mut s: Script, length_ms: u64) -> Script {
    let found: Vec<_> = s.lines.iter().map(|l| (l.character, l.start_ms, l.end_ms)).collect();
    for (i, l) in s.lines.iter_mut().enumerate() {
        // Half the way to the character's lines before and after, which are close where a long line was cut.
        let before = found[..i].iter().rev().find(|f| f.0 == l.character).map_or(0, |f| f.2 + l.start_ms.saturating_sub(f.2) / 2);
        let after = found[i + 1..].iter().find(|f| f.0 == l.character).map_or(u64::MAX, |f| l.end_ms + f.1.saturating_sub(l.end_ms) / 2);
        l.start_ms = l.start_ms.saturating_sub(LINE_PAD_MS).max(before.min(l.start_ms));
        l.end_ms = (l.end_ms + LINE_PAD_MS).min(length_ms.max(l.end_ms)).min(after);
    }
    s
}

#[cfg(test)]
mod tests {
    #[test]
    fn voices_with_alike_prints_are_one_person() {
        use super::{one_voice_per_person, Turn};
        let t = |a: u64, b: u64, speaker: u32| Turn { start_ms: a, end_ms: b, speaker };
        // 0 and 2 sound the same (Saul found twice), 1 is someone else.
        let turns = vec![t(0, 1_000, 0), t(1_000, 2_000, 1), t(2_000, 3_000, 2), t(3_000, 4_000, 0)];
        let mut asked = Vec::new();
        let out = one_voice_per_person(turns, &mut |spans| {
            asked.push(spans.to_vec());
            Some(match spans[0].0 { 1_000 => vec![0.0, 1.0], 2_000 => vec![0.9, 0.2], _ => vec![1.0, 0.0] })
        });
        assert_eq!(out.iter().map(|t| t.speaker).collect::<Vec<_>>(), vec![0, 1, 0, 0]);
        assert_eq!(asked[0], vec![(0, 1_000), (3_000, 4_000)], "each voice's print from all its turns");
    }

    #[test]
    fn voices_that_are_not_alike_stay_apart() {
        use super::{one_voice_per_person, Turn};
        let t = |a: u64, b: u64, speaker: u32| Turn { start_ms: a, end_ms: b, speaker };
        let turns = vec![t(0, 1_000, 0), t(1_000, 2_000, 1)];
        let out = one_voice_per_person(turns, &mut |spans| Some(if spans[0].0 == 0 { vec![1.0, 0.0] } else { vec![0.34, 0.94] }));
        assert_eq!(out.iter().map(|t| t.speaker).collect::<Vec<_>>(), vec![0, 1]);
    }

    #[test]
    fn pad_adds_a_second_each_side_inside_the_video() {
        let line = |id: &str, a: u64, b: u64| crate::script::Line { id: Id::read(id), character: None, start_ms: a, end_ms: b, text: String::new() };
        let s = Script { characters: vec![], lines: vec![line("a", 400, 2000), line("b", 5000, 6000), line("c", 9500, 9900)] };
        let p = super::pad(s, 10_000);
        assert_eq!(p.lines.iter().map(|l| (l.start_ms, l.end_ms)).collect::<Vec<_>>(), [(0, 3000), (4000, 7000), (8500, 10_000)]);
    }

    use super::*;
    use crate::id::Id;
    use crate::ports::Random;

    /// Hands out 0, 1, 2, … so every id differs.
    struct Counting(u8);
    impl Random for Counting {
        fn fill(&mut self, buf: &mut [u8]) {
            for b in buf {
                *b = self.0;
                self.0 = self.0.wrapping_add(1);
            }
        }
    }

    fn found(words: &[Word], turns: &[Turn], sounds: &[Sound], length_ms: u64) -> Script {
        script(words, turns, sounds, length_ms, &mut Counting(0))
    }

    /// "v1" for the line's character if it is the first, "v2" for the second, …
    fn who(s: &Script, l: &Line) -> Option<&'static str> {
        const N: [&str; 8] = ["v1", "v2", "v3", "v4", "v5", "v6", "v7", "v8"];
        l.character.map(|c| N[s.characters.iter().position(|x| x.id == c).expect("a character of the script")])
    }

    /// AC1 (DUB-60): Find lines gives every character and line its own random UUID.
    #[test]
    fn every_character_and_line_gets_its_own_random_uuid() {
        let words = [w(1000, 1400, "Hold"), w(1400, 1700, "the"), w(1700, 2200, "course."), w(2300, 2600, "Aye,"), w(2600, 3100, "captain!"), w(5500, 5900, "Now.")];
        let s = found(&words, &[t(900, 2250, 4), t(2250, 3200, 1), t(5400, 6000, 4)], &[], 10_000);
        let ids: Vec<Id> = s.characters.iter().map(|c| c.id).chain(s.lines.iter().map(|l| l.id)).collect();
        assert_eq!(ids.len(), 5);
        for (i, id) in ids.iter().enumerate() {
            let text = id.to_string();
            assert_eq!(&text[14..15], "4", "version 4: {text}");
            assert!(!ids[i + 1..].contains(id), "{text} twice");
        }
    }

    fn w(start_ms: u64, end_ms: u64, text: &str) -> Word {
        Word { start_ms, end_ms, text: text.into() }
    }
    fn t(start_ms: u64, end_ms: u64, speaker: u32) -> Turn {
        Turn { start_ms, end_ms, speaker }
    }

    #[test]
    fn each_voice_becomes_a_character_in_order_of_first_line() {
        let words = [w(1000, 1400, "Hold"), w(1400, 1700, "the"), w(1700, 2200, "course."), w(2300, 2600, "Aye,"), w(2600, 3100, "captain!"), w(5500, 5900, "Now.")];
        let turns = [t(900, 2250, 4), t(2250, 3200, 1), t(5400, 6000, 4)];
        let s = found(&words, &turns, &[], 10_000);
        assert_eq!(s.characters.iter().map(|c| (c.name.as_str(), c.colour.as_str())).collect::<Vec<_>>(),
            [("Person 1", PALETTE[0]), ("Person 2", PALETTE[1])]);
        let lines: Vec<_> = s.lines.iter().map(|l| (who(&s, l), l.start_ms, l.end_ms, l.text.as_str())).collect();
        assert_eq!(lines, [
            (Some("v1"), 1000, 2200, "Hold the course."),
            (Some("v2"), 2300, 3100, "Aye, captain!"),
            (Some("v1"), 5500, 5900, "Now."),
        ]);
    }

    #[test]
    fn a_pause_or_a_long_stretch_starts_a_new_line() {
        // Jakub, 17 Dec 18:33: "if a character has lines that are like less then 3s apart you should just join them together".
        let words = [w(0, 500, "One"), w(3500, 3800, "two"), w(3800, 4000, "three"), w(6900, 7200, "four")];
        let s = found(&words, &[t(0, 8000, 0)], &[], 30_000);
        assert_eq!(s.lines.iter().map(|l| l.text.as_str()).collect::<Vec<_>>(), ["One", "two three four"]);
        let long: Vec<Word> = (0..50).map(|i| w(i * 500, i * 500 + 450, "la")).collect();
        let s = found(&long, &[t(0, 30_000, 0)], &[], 30_000);
        assert!(s.lines.len() == 2 && s.lines.iter().all(|l| l.end_ms - l.start_ms <= LINE_MAX_MS), "{:?}", s.lines);
    }

    /// Jakub, 19 Dec 22:17: "you once had a task to connect lines that arent at least 3 seconds apart... One of them ends
    /// at 22.9 and the other starts at 22.2 so they are one on another. This should feinitely be connected". Person 3
    /// spoke between them, and together they ran 12.9 s.
    #[test]
    fn one_persons_lines_join_across_somebody_elses() {
        let words = [w(0, 1000, "Once."), w(13_300, 17_000, "It's"), w(17_000, 21_900, "happening!"), w(22_200, 23_200, "No."), w(23_200, 26_200, "So...")];
        let turns = [t(0, 1100, 0), t(13_000, 22_000, 1), t(22_100, 23_200, 2), t(23_200, 26_500, 1)];
        let s = found(&words, &turns, &[], 60_000);
        assert_eq!(s.lines.iter().map(|l| (who(&s, l), l.start_ms, l.end_ms, l.text.as_str())).collect::<Vec<_>>(), [
            (Some("v1"), 0, 1000, "Once."),
            (Some("v2"), 13_300, 26_200, "It's happening! So..."),
            (Some("v3"), 22_200, 23_200, "No."),
        ]);
    }

    #[test]
    fn a_sound_between_one_persons_words_joins_them_all() {
        let words = [w(0, 1000, "Well"), w(4500, 5000, "fine.")];
        let s = found(&words, &[t(0, 6000, 0)], &[snd(2000, 3000, SoundKind::Sigh)], 10_000);
        assert_eq!(s.lines.iter().map(|l| l.text.as_str()).collect::<Vec<_>>(), ["Well *sighs* fine."]);
    }

    /// One person's lines never lie on each other, also where a long one is cut.
    #[test]
    fn one_persons_padded_lines_never_overlap() {
        let mut words: Vec<Word> = (0..50).map(|i| w(i * 500, i * 500 + 450, "la")).collect();
        words.push(w(10_000, 10_400, "Hey."));
        let p = pad(found(&words, &[t(0, 9_900, 0), t(9_950, 10_420, 1), t(10_430, 30_000, 0)], &[], 30_000), 30_000);
        for a in &p.lines {
            for b in p.lines.iter().filter(|b| b.id != a.id && b.character == a.character && b.start_ms >= a.start_ms) {
                assert!(b.start_ms >= a.end_ms, "{a:?} {b:?}");
            }
        }
    }

    #[test]
    fn a_word_between_turns_goes_to_the_nearest_voice_and_without_voices_to_nobody() {
        let s = found(&[w(5000, 5300, "Hm.")], &[t(0, 1000, 0), t(5400, 6000, 1)], &[], 10_000);
        assert_eq!(who(&s, &s.lines[0]), Some("v1"));
        assert_eq!(s.characters[0].name, "Person 1", "Jakub, 16 Dec: \"Instead of Voice 1, Voice 2, call them Person 1, Person 2\"");
        let s = found(&[w(0, 300, "Hi.")], &[], &[], 10_000);
        assert_eq!((s.characters.len(), s.lines[0].character.clone()), (0, None));
    }

    #[test]
    fn lines_are_at_least_200_ms_and_inside_the_video() {
        let s = found(&[w(0, 50, "Oh."), w(9_950, 10_400, "End."), w(12_000, 12_500, "Past.")], &[t(0, 11_000, 0)], &[], 10_000);
        let spans: Vec<_> = s.lines.iter().map(|l| (l.start_ms, l.end_ms)).collect();
        assert_eq!(spans, [(0, 200), (9_800, 10_000)]);
        assert!(crate::script::check_script(&s, 10_000).is_ok());
    }

    fn snd(start_ms: u64, end_ms: u64, kind: SoundKind) -> Sound {
        Sound { start_ms, end_ms, kind }
    }

    /// DUB-30 (Jakub, 17 Dec): "I'd like only *laughs* and *sighs*, etc. so when recording a dub, you can also do that";
    /// 17:54: "weren't you supposed to use the whisper for this?"
    #[test]
    fn whisper_tags_for_laughs_sighs_and_the_like_are_read_and_the_rest_left_out() {
        use SoundKind::*;
        let kinds: Vec<_> = ["laughs", "Laughing", "LAUGHTER", "laugh", "chuckles", "giggles", "sighs", "sighing", "gasps", "cries", "crying", "sobbing", "whimpers", "screams", "screaming", "groans", "laughs softly", "nervous laughter"]
            .iter()
            .map(|t| SoundKind::from_tag(t))
            .collect();
        assert_eq!(kinds, [Some(Laugh), Some(Laugh), Some(Laugh), Some(Laugh), Some(Laugh), Some(Laugh), Some(Sigh), Some(Sigh), Some(Gasp), Some(Cry), Some(Cry), Some(Cry), Some(Cry), Some(Scream), Some(Scream), Some(Groan), Some(Laugh), Some(Laugh)]);
        for t in ["Music", "applause", "coughs", "breathing", "BLANK_AUDIO", "speaking Polish", ""] {
            assert_eq!(SoundKind::from_tag(t), None, "{t}");
        }
        assert_eq!([Laugh, Sigh, Gasp, Cry, Scream, Groan].map(SoundKind::text), ["*laughs*", "*sighs*", "*gasps*", "*cries*", "*screams*", "*groans*"]);
    }

    #[test]
    fn tags_are_taken_out_of_the_words_and_sounds_kept() {
        let words = [
            w(0, 400, "(sighs)"),
            w(500, 900, "Well,"),
            w(900, 1200, "no."),
            w(1300, 1600, "[Laughs"),
            w(1600, 2100, "nervously]."),
            w(2200, 2600, "*gasps*"),
            w(2700, 3000, "[Music]"),
            w(3000, 3300, "(applause"),
            w(3300, 3500, "continues)"),
            w(3600, 3900, "Go"),
        ];
        let (spoken, sounds) = split_sounds(&words);
        assert_eq!(spoken.iter().map(|w| w.text.as_str()).collect::<Vec<_>>(), ["Well,", "no.", "Go"]);
        assert_eq!(sounds, [snd(0, 400, SoundKind::Sigh), snd(1300, 2100, SoundKind::Laugh), snd(2200, 2600, SoundKind::Gasp)]);
    }

    #[test]
    fn windows_of_one_kind_close_together_join_into_one_sound() {
        use SoundKind::*;
        let joined = join_sounds(&[
            snd(3500, 4500, Laugh),
            snd(0, 1000, Laugh),
            snd(500, 1500, Laugh),
            snd(1900, 2900, Laugh), // 400 ms after: the same laugh
            snd(1000, 2000, Sigh),  // another kind stays apart
        ]);
        assert_eq!(joined, [snd(0, 2900, Laugh), snd(1000, 2000, Sigh), snd(3500, 4500, Laugh)]);
    }

    #[test]
    fn a_sound_becomes_its_own_line_for_the_voice_heard_there_in_time_order() {
        // A pause of 3 s before the words, and another voice after them: lines of their own.
        let words = [w(4000, 4500, "Hold"), w(4500, 5000, "on.")];
        let turns = [t(3900, 5100, 3), t(5400, 6500, 8)];
        let s = found(&words, &turns, &[snd(5500, 6400, SoundKind::Laugh), snd(200, 1000, SoundKind::Sigh)], 10_000);
        let lines: Vec<_> = s.lines.iter().map(|l| (who(&s, l), l.start_ms, l.end_ms, l.text.as_str())).collect();
        assert_eq!(lines, [
            (Some("v1"), 200, 1000, "*sighs*"),
            (Some("v1"), 4000, 5000, "Hold on."),
            (Some("v2"), 5500, 6400, "*laughs*"),
        ]);
        assert!(crate::script::check_script(&s, 10_000).is_ok());
    }

    /// Jakub, 17 Dec 18:34: "when a line ends and another one starts, sometimes the ending goes to wrong character".
    #[test]
    fn a_voice_change_a_word_or_two_off_a_sentence_end_moves_to_it() {
        let words = [w(0, 400, "We"), w(400, 800, "go"), w(800, 1200, "home."), w(1300, 1700, "Okay,"), w(1700, 2100, "sure.")];
        let lines = |turns: &[Turn]| {
            let s = found(&words, turns, &[], 10_000);
            s.lines.iter().map(|l| (who(&s, l).unwrap_or_default().to_string(), l.text.clone())).collect::<Vec<_>>()
        };
        let right = [("v1".to_string(), "We go home.".to_string()), ("v2".to_string(), "Okay, sure.".to_string())];
        // The second voice starts early and takes "home.".
        assert_eq!(lines(&[t(0, 750, 0), t(750, 2200, 1)]), right);
        // The first voice runs late and takes "Okay,".
        assert_eq!(lines(&[t(0, 1750, 0), t(1750, 2200, 1)]), right);
        // Without a sentence end close by, the voices decide.
        let s = found(&[w(0, 400, "We"), w(400, 800, "go"), w(800, 1200, "home"), w(1300, 1700, "okay"), w(1700, 2100, "sure")], &[t(0, 750, 0), t(750, 2200, 1)], &[], 10_000);
        assert_eq!(s.lines.iter().map(|l| l.text.as_str()).collect::<Vec<_>>(), ["We go", "home okay sure"]);
    }

    /// Jakub, 17 Dec 19:03: "The begining of the sentence starts correct but then end goes to another person that has a
    /// line right after".
    #[test]
    fn whoever_starts_a_sentence_keeps_it_to_its_end() {
        let words = [w(0, 300, "I"), w(300, 600, "told"), w(600, 900, "you"), w(900, 1200, "we"), w(1200, 1500, "should"), w(1500, 1800, "turn"),
            w(1800, 2100, "back"), w(2100, 2500, "now."), w(2700, 3000, "Fine."), w(3000, 3400, "Go.")];
        let s = found(&words, &[t(0, 1000, 0), t(1000, 3500, 1)], &[], 10_000);
        assert_eq!(s.lines.iter().map(|l| (who(&s, l).unwrap_or_default().to_string(), l.text.clone())).collect::<Vec<_>>(),
            [("v1".to_string(), "I told you we should turn back now.".to_string()), ("v2".to_string(), "Fine. Go.".to_string())]);
        // A sentence that runs on too long is split where the voice changes.
        let long: Vec<Word> = (0..20).map(|i| w(i * 400, i * 400 + 350, if i == 19 { "end." } else { "la" })).collect();
        let s = found(&long, &[t(0, 1000, 0), t(1000, 9000, 1)], &[], 10_000);
        assert_eq!(s.lines.len(), 2);
    }

    /// Jakub, 17 Dec 18:21: "It detected a sigh and here we go but it put it as separate stuff even though their
    /// starting time differes in 0.6s... It even assigned them to the same person."
    #[test]
    fn a_sigh_just_before_the_same_voice_speaks_is_one_line_with_the_words() {
        let words = [w(1600, 1900, "Here"), w(1900, 2100, "we"), w(2100, 2400, "go.")];
        let turns = [t(900, 2500, 0), t(2600, 4000, 1)];
        let s = found(&words, &turns, &[snd(1000, 1500, SoundKind::Sigh), snd(2700, 3500, SoundKind::Laugh)], 10_000);
        assert_eq!(s.lines.iter().map(|l| (who(&s, l), l.start_ms, l.end_ms, l.text.as_str())).collect::<Vec<_>>(),
            [(Some("v1"), 1000, 2400, "*sighs* Here we go."), (Some("v2"), 2700, 3500, "*laughs*")]);
    }

    #[test]
    fn laughing_while_talking_stays_part_of_the_spoken_line() {
        let words = [w(1000, 1500, "Ha,"), w(1500, 2000, "funny.")];
        let turns = [t(0, 5000, 0)];
        // Covered by words: no line of its own.
        let s = found(&words, &turns, &[snd(1100, 1900, SoundKind::Laugh)], 10_000);
        assert_eq!(s.lines.iter().map(|l| l.text.as_str()).collect::<Vec<_>>(), ["Ha, funny."]);
        // Going on after the words: the part after them, in the same line (Jakub, 17 Dec 18:21).
        let s = found(&words, &turns, &[snd(1500, 3000, SoundKind::Laugh)], 10_000);
        assert_eq!(s.lines.iter().map(|l| (l.start_ms, l.end_ms, l.text.as_str())).collect::<Vec<_>>(), [(1000, 3000, "Ha, funny. *laughs*")]);
        // Less than 300 ms left: left out.
        let s = found(&words, &turns, &[snd(1500, 2250, SoundKind::Laugh)], 10_000);
        assert_eq!(s.lines.len(), 1);
    }

    #[test]
    fn punctuation_sticks_to_the_word_before() {
        let s = found(&[w(0, 300, "Well"), w(300, 400, ","), w(400, 800, "no"), w(800, 900, "!")], &[t(0, 1000, 0)], &[], 10_000);
        assert_eq!(s.lines[0].text, "Well, no!");
    }
}
