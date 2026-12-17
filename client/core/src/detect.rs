//! Turning what was said (words with times) and who said it (voice turns)
//! into characters and lines for the line editor.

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

/// A pause this long starts a new line.
pub const PAUSE_MS: u64 = 800;
/// A line is cut once it runs this long.
pub const LINE_MAX_MS: u64 = 12_000;
/// The shortest line the editor accepts.
pub const LINE_MIN_MS: u64 = 200;

/// The voice a word belongs to: the turn it overlaps most, or else the nearest one.
fn voice_of(w: &Word, turns: &[Turn]) -> Option<u32> {
    let overlap = |t: &Turn| {
        w.end_ms
            .min(t.end_ms)
            .saturating_sub(w.start_ms.max(t.start_ms))
    };
    let gap = |t: &Turn| {
        if t.end_ms < w.start_ms {
            w.start_ms - t.end_ms
        } else {
            t.start_ms.saturating_sub(w.end_ms)
        }
    };
    let best = turns
        .iter()
        .max_by_key(|t| (overlap(t), u64::MAX - gap(t)))?;
    Some(best.speaker)
}

/// Characters (Person 1, Person 2, … in order of first line) and their lines.
/// A line ends when the voice changes, after a pause of [`PAUSE_MS`], or once it
/// runs [`LINE_MAX_MS`]. Words nobody's voice covers go to the nearest voice;
/// with no voices at all every line is said by nobody.
pub fn script(words: &[Word], turns: &[Turn], length_ms: u64) -> Script {
    let mut words: Vec<&Word> = words
        .iter()
        .filter(|w| !w.text.trim().is_empty() && w.start_ms < length_ms)
        .collect();
    words.sort_by_key(|w| w.start_ms);
    let mut groups: Vec<(Option<u32>, u64, u64, Vec<&str>)> = Vec::new();
    for w in words {
        let v = voice_of(w, turns);
        let end = w.end_ms.min(length_ms).max(w.start_ms);
        match groups.last_mut() {
            Some((gv, start, gend, text))
                if *gv == v
                    && w.start_ms.saturating_sub(*gend) < PAUSE_MS
                    && end - *start <= LINE_MAX_MS =>
            {
                *gend = (*gend).max(end);
                text.push(w.text.trim());
            }
            _ => groups.push((v, w.start_ms, end, vec![w.text.trim()])),
        }
    }
    let mut order: Vec<u32> = Vec::new();
    let mut lines = Vec::new();
    for (i, (v, start, end, text)) in groups.into_iter().enumerate() {
        if let Some(v) = v
            && !order.contains(&v)
        {
            order.push(v);
        }
        let end = end.max(start + LINE_MIN_MS).min(length_ms);
        let start = start.min(end.saturating_sub(LINE_MIN_MS));
        lines.push(Line {
            id: format!("l{}", i + 1),
            character: v
                .map(|v| format!("v{}", order.iter().position(|o| *o == v).unwrap_or(0) + 1)),
            start_ms: start,
            end_ms: end,
            text: join(&text),
        });
    }
    let characters = (0..order.len())
        .map(|i| Character {
            id: format!("v{}", i + 1),
            name: format!("Person {}", i + 1),
            colour: PALETTE[i % PALETTE.len()].to_string(),
        })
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

/// Each line a little longer on both sides, kept inside the video.
pub fn pad(mut s: Script, length_ms: u64) -> Script {
    for l in &mut s.lines {
        l.start_ms = l.start_ms.saturating_sub(LINE_PAD_MS);
        l.end_ms = (l.end_ms + LINE_PAD_MS).min(length_ms.max(l.end_ms));
    }
    s
}

#[cfg(test)]
mod tests {
    #[test]
    fn pad_adds_a_second_each_side_inside_the_video() {
        let line = |id: &str, a: u64, b: u64| crate::script::Line {
            id: id.into(),
            character: None,
            start_ms: a,
            end_ms: b,
            text: String::new(),
        };
        let s = Script {
            characters: vec![],
            lines: vec![
                line("a", 400, 2000),
                line("b", 5000, 6000),
                line("c", 9500, 9900),
            ],
        };
        let p = super::pad(s, 10_000);
        assert_eq!(
            p.lines
                .iter()
                .map(|l| (l.start_ms, l.end_ms))
                .collect::<Vec<_>>(),
            [(0, 3000), (4000, 7000), (8500, 10_000)]
        );
    }

    use super::*;

    fn w(start_ms: u64, end_ms: u64, text: &str) -> Word {
        Word {
            start_ms,
            end_ms,
            text: text.into(),
        }
    }
    fn t(start_ms: u64, end_ms: u64, speaker: u32) -> Turn {
        Turn {
            start_ms,
            end_ms,
            speaker,
        }
    }

    #[test]
    fn each_voice_becomes_a_character_in_order_of_first_line() {
        let words = [
            w(1000, 1400, "Hold"),
            w(1400, 1700, "the"),
            w(1700, 2200, "course."),
            w(2300, 2600, "Aye,"),
            w(2600, 3100, "captain!"),
            w(3500, 3900, "Now."),
        ];
        let turns = [t(900, 2250, 4), t(2250, 3200, 1), t(3400, 4000, 4)];
        let s = script(&words, &turns, 10_000);
        assert_eq!(
            s.characters
                .iter()
                .map(|c| (c.id.as_str(), c.name.as_str(), c.colour.as_str()))
                .collect::<Vec<_>>(),
            [
                ("v1", "Person 1", PALETTE[0]),
                ("v2", "Person 2", PALETTE[1])
            ]
        );
        let lines: Vec<_> = s
            .lines
            .iter()
            .map(|l| {
                (
                    l.character.as_deref(),
                    l.start_ms,
                    l.end_ms,
                    l.text.as_str(),
                )
            })
            .collect();
        assert_eq!(
            lines,
            [
                (Some("v1"), 1000, 2200, "Hold the course."),
                (Some("v2"), 2300, 3100, "Aye, captain!"),
                (Some("v1"), 3500, 3900, "Now."),
            ]
        );
    }

    #[test]
    fn a_pause_or_a_long_stretch_starts_a_new_line() {
        let words = [
            w(0, 500, "One"),
            w(1400, 1800, "two"),
            w(1800, 2000, "three"),
        ];
        let s = script(&words, &[t(0, 3000, 0)], 30_000);
        assert_eq!(
            s.lines.iter().map(|l| l.text.as_str()).collect::<Vec<_>>(),
            ["One", "two three"]
        );
        let long: Vec<Word> = (0..30).map(|i| w(i * 500, i * 500 + 450, "la")).collect();
        let s = script(&long, &[t(0, 20_000, 0)], 30_000);
        assert!(
            s.lines.len() == 2 && s.lines.iter().all(|l| l.end_ms - l.start_ms <= LINE_MAX_MS),
            "{:?}",
            s.lines
        );
    }

    #[test]
    fn a_word_between_turns_goes_to_the_nearest_voice_and_without_voices_to_nobody() {
        let s = script(
            &[w(5000, 5300, "Hm.")],
            &[t(0, 1000, 0), t(5400, 6000, 1)],
            10_000,
        );
        assert_eq!(s.lines[0].character.as_deref(), Some("v1"));
        assert_eq!(
            s.characters[0].name, "Person 1",
            "Jakub, 16 Dec: \"Instead of Voice 1, Voice 2, call them Person 1, Person 2\""
        );
        let s = script(&[w(0, 300, "Hi.")], &[], 10_000);
        assert_eq!(
            (s.characters.len(), s.lines[0].character.clone()),
            (0, None)
        );
    }

    #[test]
    fn lines_are_at_least_200_ms_and_inside_the_video() {
        let s = script(
            &[
                w(0, 50, "Oh."),
                w(9_950, 10_400, "End."),
                w(12_000, 12_500, "Past."),
            ],
            &[t(0, 11_000, 0)],
            10_000,
        );
        let spans: Vec<_> = s.lines.iter().map(|l| (l.start_ms, l.end_ms)).collect();
        assert_eq!(spans, [(0, 200), (9_800, 10_000)]);
        assert!(crate::script::check_script(&s, 10_000).is_ok());
    }

    #[test]
    fn punctuation_sticks_to_the_word_before() {
        let s = script(
            &[
                w(0, 300, "Well"),
                w(300, 400, ","),
                w(400, 800, "no"),
                w(800, 900, "!"),
            ],
            &[t(0, 1000, 0)],
            10_000,
        );
        assert_eq!(s.lines[0].text, "Well, no!");
    }
}
