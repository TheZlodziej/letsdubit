//! Turning what was said (words with times) and who said it (voice turns)
//! into characters and lines for the line editor.

use crate::id::Id;
use crate::ports::Random;
use crate::script::{Character, Line, LINE_TEXT_MAX, PALETTE, Script};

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
            // Whisper writes tags in the video's language: the ones the app is in too (DUB-215).
            Some(if is(&["laugh", "chuckl", "giggl", "śmiech", "śmiej", "zaśmia", "chichot", "chichocz"]) {
                Laugh
            } else if is(&["sigh", "wzdych", "westchn"]) {
                Sigh
            } else if is(&["gasp", "dysz", "sapie", "sapn"]) {
                Gasp
            } else if matches!(w, "cry" | "cries" | "crying") || is(&["sob", "whimper", "płacz", "płak", "szloch", "łka"]) {
                Cry
            } else if is(&["scream", "shout", "yell", "krzyk", "krzycz", "wrzask", "wrzeszcz"]) {
                Scream
            } else if matches!(w, "pain" | "ból" | "bólu") || is(&["groan", "grunt", "moan", "jęk", "jęcz", "stęk"]) {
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
    let words: Vec<Word> = words.iter().flat_map(apart_from_tags).collect();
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

/// "Hey!(laughs)" and "(screaming)Help!" as two words each, at the same time (DUB-215).
fn apart_from_tags(w: &Word) -> Vec<Word> {
    let text = w.text.trim();
    let cut = text.find(['(', '[']).filter(|&i| i > 0).or_else(|| {
        let i = text.find([')', ']']).filter(|_| text.starts_with(['(', '[']))? + 1;
        text[i..].contains(char::is_alphanumeric).then_some(i)
    });
    match cut {
        Some(i) => {
            let part = |text: &str| Word { text: text.to_string(), ..w.clone() };
            std::iter::once(part(&text[..i])).chain(apart_from_tags(&part(&text[i..]))).collect()
        }
        None => vec![w.clone()],
    }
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

/// A pause this long starts a new line; shorter ones keep a character's words in one line (Jakub, 23 Dec: "Make it 1 second apart now").
pub const PAUSE_MS: u64 = 1_000;
/// A line runs this long at most, unless a sentence in it does: lines end only where a sentence ends (DUB-64).
pub const LINE_MAX_MS: u64 = 20_000;
/// A line has this many letters at most, unless a sentence in it does (Jakub, 25 Dec).
pub const LINE_LETTERS: usize = 120;
/// A line this short isn't split off one that stays too long without it ("Kapujesz?").
const TINY_LETTERS: usize = 20;
/// The shortest line the editor accepts.
pub const LINE_MIN_MS: u64 = 200;

/// A sentence shorter than this makes too shaky a voice print to tell who there is.
pub const SENTENCE_PRINT_MS: u64 = 400;
/// One this long is enough to tell which of them says it: "Yes." went to whoever asked (DUB-215).
pub const REPLY_PRINT_MS: u64 = 150;
/// It goes to who it sounds like, rather than whoever speaks closest to it, when it's this much more like them.
pub const REPLY_ALIKE: f32 = 0.08;
/// Without a number from the host, people whose prints are at least this alike are one person (DUB-57, DUB-133).
pub const ONE_PERSON: f32 = 0.55;
/// Without a number from the host, a person speaks at least this long: less is somebody else's shaky print.
pub const PERSON_MS: u64 = 2_000;
/// A sentence of this many words is long enough to sound like its person rather than its words.
const LONG_WORDS: usize = 5;
/// Without a number from the host, at most this many people are found.
pub const MOST_PEOPLE: usize = 10;

/// What the host can change about how people and lines are found (DUB-142). The values above are the defaults.
#[derive(Debug, Clone, PartialEq)]
pub struct Rules {
    /// Instead of [`ONE_PERSON`].
    pub one_person: f32,
    /// Instead of [`PERSON_MS`].
    pub person_ms: u64,
    /// Instead of [`PAUSE_MS`].
    pub pause_ms: u64,
    /// Instead of [`LINE_MAX_MS`].
    pub line_ms: u64,
    /// Instead of [`LINE_LETTERS`], spaces included; `None` is no limit.
    pub line_letters: Option<usize>,
}

impl Default for Rules {
    fn default() -> Self {
        Self { one_person: ONE_PERSON, person_ms: PERSON_MS, pause_ms: PAUSE_MS, line_ms: LINE_MAX_MS, line_letters: Some(LINE_LETTERS) }
    }
}

/// A part of a sentence sounds this much more like somebody else before it's theirs: people say whole sentences.
pub const PART_ALIKE: f32 = 0.2;
/// Two parts of a sentence where the voice changes are two people's when they sound less alike than this.
const MIXED: f32 = 0.35;
/// The shortest part of a sentence that can be somebody else's.
pub const PART_MS: u64 = 700;

/// How loud the sound is, 10 ms at a time: where the pauses are, for a sentence end speech-to-text missed (DUB-133).
#[derive(Debug, Default)]
pub struct Loudness(Vec<f32>);

/// The shortest quiet inside a sentence that may be between two people.
const QUIET_MS: u64 = 120;

impl Loudness {
    pub fn of(samples: &[f32], rate: u32) -> Self {
        let step = (rate as usize / 100).max(1);
        let power: Vec<f32> = samples.chunks(step).map(|c| c.iter().map(|x| x * x).sum::<f32>() / c.len() as f32).collect();
        // Over 50 ms, or the quiet inside a single sound would count.
        Self((0..power.len()).map(|i| power[i.saturating_sub(2)..(i + 3).min(power.len())].iter().sum::<f32>() / 5.0).collect())
    }
    fn between(&self, from_ms: u64, to_ms: u64) -> &[f32] {
        let at = |ms: u64| ((ms / 10) as usize).min(self.0.len());
        &self.0[at(from_ms)..at(to_ms).max(at(from_ms))]
    }
    /// Each quiet of at least `least` between `from_ms` and `to_ms`: 17 dB under the loud parts there.
    fn quiets(&self, from_ms: u64, to_ms: u64, least: u64) -> Vec<(u64, u64)> {
        let part = self.between(from_ms, to_ms);
        let mut sorted = part.to_vec();
        sorted.sort_by(f32::total_cmp);
        let Some(quiet) = sorted.get(sorted.len() * 9 / 10).map(|x| x * 0.02) else { return Vec::new() };
        let at = |i: usize| (from_ms / 10 + i as u64) * 10;
        let mut from = 0;
        let mut out = Vec::new();
        for i in 0..=part.len() {
            if part.get(i).is_none_or(|x| *x >= quiet) {
                if at(i) - at(from) >= least {
                    out.push((at(from), at(i)));
                }
                from = i + 1;
            }
        }
        out
    }
    /// The pauses inside a sentence, each side of them at least [`PART_MS`].
    fn pauses(&self, t: &Turn) -> Vec<u64> {
        let part = self.between(t.start_ms, t.end_ms);
        let mut sorted = part.to_vec();
        sorted.sort_by(f32::total_cmp);
        // 17 dB under the loud parts.
        let Some(quiet) = sorted.get(sorted.len() * 9 / 10).map(|x| x * 0.02) else { return Vec::new() };
        let (mut cuts, mut from, mut run) = (Vec::new(), t.start_ms, 0);
        for (i, x) in part.iter().enumerate() {
            run = if *x < quiet { run + 10 } else { 0 };
            let at = (t.start_ms / 10 + i as u64) * 10;
            let middle = at.saturating_sub(QUIET_MS / 2);
            if run == QUIET_MS && middle >= from + PART_MS && t.end_ms >= at + PART_MS {
                cuts.push(middle);
                from = middle;
            }
        }
        cuts
    }
}

/// Who says each sentence, and makes each sound, by their voice prints alone (DUB-133). The diarization only tells
/// where a voice changes inside a sentence: in a quick exchange it hears two people as one, so what it says about
/// who speaks can't be gone by. The sentences are joined into `count` people, or as many as there seem to be, and
/// then each goes to the person it's most like. Where the end of a sentence was missed, the part after a pause goes
/// to somebody else if it clearly sounds like them. `prints` makes one print per turn (None when it can't); with
/// fewer prints than people the turns stay as they were.
pub fn by_voice(turns: Vec<Turn>, words: &[Said], sounds: &[Sound], count: Option<usize>, rules: &Rules, loudness: &Loudness, prints: &mut dyn FnMut(&[Turn]) -> Vec<Option<Vec<f32>>>) -> Vec<Turn> {
    let said = sentences(words, &turns);
    // Each sentence's parts: where they're heard, and the words in them.
    let parts: Vec<Vec<(Turn, Turn)>> = said.iter().map(|s| parts(s, words, loudness)).collect();
    // A sentence in one part has its print already.
    let cut = parts.iter().filter(|p| p.len() > 1).flatten().map(|p| p.0);
    let noises = sounds.iter().map(|s| Turn { start_ms: s.start_ms, end_ms: s.end_ms, speaker: 0 });
    let all: Vec<Turn> = said.iter().copied().chain(noises).chain(cut).collect();
    let made = prints(&all);
    if made.len() != all.len() {
        return turns;
    }
    let print = |i: usize, least: u64| made[i].as_deref().filter(|_| all[i].end_ms.saturating_sub(all[i].start_ms) >= least);
    // Only what is said tells people apart: a laugh doesn't sound like its owner enough to be a person.
    let after = said.len() + sounds.len();
    // Where each sentence's parts begin in `all`.
    let firsts: Vec<usize> = parts.iter().scan(after, |next, p| Some(std::mem::replace(next, *next + if p.len() > 1 { p.len() } else { 0 }))).collect();
    // Two people's words in one sentence sound like a third: those tell nobody apart.
    let mixed = |i: usize| {
        let heard: Vec<&[f32]> = (firsts[i]..firsts[i] + parts[i].len()).filter(|_| parts[i].len() > 1).filter_map(|k| print(k, SENTENCE_PRINT_MS)).collect();
        words.iter().any(|w| w.start == Start::Voice && w.word.start_ms > said[i].start_ms && w.word.end_ms <= said[i].end_ms)
            && heard.iter().enumerate().any(|(k, a)| heard[..k].iter().any(|b| crate::original::alike(a, b) < MIXED))
    };
    let sure: Vec<(Turn, &[f32])> = (0..said.len()).filter_map(|i| Some((said[i], print(i, SENTENCE_PRINT_MS)?))).collect();
    let whole: Vec<(Turn, &[f32])> = (0..said.len()).filter(|&i| !mixed(i)).filter_map(|i| Some((said[i], print(i, SENTENCE_PRINT_MS)?))).collect();
    let sure = if whole.len() >= count.unwrap_or(1) { whole } else { sure };
    let Some(mut people) = people(&sure, count, rules) else { return turns };
    // "Yes." sounds like any other "Yes.", whoever says it. With a person who repeats one word and says nothing long, who
    // there is goes by the other sentences (DUB-215).
    let inside = |t: &Turn| words.iter().map(|w| &w.word).filter(|w| w.start_ms >= t.start_ms && w.end_ms <= t.end_ms).collect::<Vec<_>>();
    let only_word = |t: &Turn| Some(inside(t)).filter(|w| w.len() == 1).map(|w| plain(w.into_iter()));
    let only_repeats = |x: &Person| {
        let theirs: Vec<&Turn> = sure.iter().filter(|(_, p)| most_alike(p, &people) == Some(x.speaker)).map(|(t, _)| t).collect();
        let alone: Vec<String> = theirs.iter().filter_map(|t| only_word(t)).collect();
        alone.iter().enumerate().any(|(i, w)| alone[..i].contains(w)) && theirs.iter().all(|t| inside(t).len() < LONG_WORDS)
    };
    let repeaters = people.iter().filter(|x| only_repeats(x)).count();
    // With everybody like that there is nothing else to go by.
    if count.is_none() && repeaters > 0 && repeaters < people.len() {
        let others: Vec<(Turn, &[f32])> = sure.iter().filter(|(t, _)| only_word(t).is_none()).copied().collect();
        people = self::people(&others, count, rules).unwrap_or(people);
    }
    let known: Vec<Option<u32>> = (0..after).map(|i| most_alike(print(i, SENTENCE_PRINT_MS)?, &people)).collect();
    let apart = |a: &Turn, b: &Turn| a.start_ms.saturating_sub(b.end_ms).max(b.start_ms.saturating_sub(a.end_ms));
    let like = |p: &[f32], speaker: u32| people.iter().find(|x| x.speaker == speaker).map_or(0.0, |x| crate::original::alike(p, &x.print));
    // Too short for a print: whoever speaks closest to it.
    let nearest = |i: usize| (0..said.len()).filter(|&j| known[j].is_some()).min_by_key(|&j| apart(&all[i], &all[j])).and_then(|j| known[j]);
    // A short reply's print is shaky, so it has to sound clearly more like somebody else.
    let reply = |i: usize| {
        let (near, print) = (nearest(i), print(i, REPLY_PRINT_MS));
        print.and_then(|p| most_alike(p, &people).filter(|&o| near.is_none_or(|n| like(p, o) > like(p, n) + REPLY_ALIKE))).or(near)
    };
    let who = |i: usize| known[i].or_else(|| reply(i));
    let mut out: Vec<Turn> = (said.len()..after).filter_map(|i| Some(Turn { speaker: who(i)?, ..all[i] })).collect();
    for (i, parts) in parts.iter().enumerate() {
        let (Some(whole), mixed) = (who(i), mixed(i)) else { continue };
        for (k, (_, words)) in parts.iter().enumerate() {
            let part = if parts.len() > 1 { print(firsts[i] + k, SENTENCE_PRINT_MS) } else { None };
            let other = part.and_then(|p| most_alike(p, &people).filter(|&o| mixed || like(p, o) > like(p, whole) + PART_ALIKE));
            out.push(Turn { speaker: other.unwrap_or(whole), ..*words });
        }
    }
    out.sort_by_key(|t| t.start_ms);
    out
}

/// A sentence in the parts its pauses make, each as where it's heard and from its first word to its last.
fn parts(said: &Turn, words: &[Said], loudness: &Loudness) -> Vec<(Turn, Turn)> {
    let inside: Vec<&Word> = words.iter().map(|w| &w.word).filter(|w| w.start_ms >= said.start_ms && w.end_ms <= said.end_ms).collect();
    let (mut out, mut heard, mut said) = (Vec::new(), *said, *said);
    let pauses = loudness.pauses(&heard).into_iter().filter_map(|cut| {
        // A word belongs to the side most of it is on.
        Some((cut, *inside.iter().find(|w| (w.start_ms + w.end_ms) / 2 >= cut)?))
    });
    let changes = words.iter().filter(|w| w.start == Start::Voice).map(|w| (w.word.start_ms, &w.word)).filter(|(at, _)| (heard.start_ms..heard.end_ms).contains(at));
    let mut cuts: Vec<(u64, &Word)> = changes.chain(pauses).collect();
    // A pause where the voice changes is one cut.
    cuts.sort_by_key(|(_, next)| next.start_ms);
    cuts.dedup_by_key(|(_, next)| next.start_ms);
    for (cut, next) in cuts {
        if next.start_ms <= said.start_ms || cut <= heard.start_ms {
            continue;
        }
        out.push((Turn { end_ms: cut, ..heard }, Turn { end_ms: next.start_ms, ..said }));
        (heard.start_ms, said.start_ms) = (cut, next.start_ms);
    }
    out.push((heard, said));
    out
}

/// Each sentence as a turn, more than one where the voice changes inside it. None without any turns.
fn sentences(words: &[Said], turns: &[Turn]) -> Vec<Turn> {
    let voices = at_sentence_ends(words, turns, Start::Sentence);
    let mut said: Vec<Turn> = Vec::new();
    for (Said { word: w, start }, v) in words.iter().zip(voices) {
        let Some(speaker) = v else { return Vec::new() };
        match said.last_mut() {
            Some(last) if last.speaker == speaker && *start < Start::Sentence => last.end_ms = last.end_ms.max(w.end_ms),
            _ => said.push(Turn { start_ms: w.start_ms, end_ms: w.end_ms, speaker }),
        }
    }
    said
}

/// The people who say `said`: `count` of them, or the most that all differ and speak long enough. None with fewer
/// sentences than people.
fn people(said: &[(Turn, &[f32])], count: Option<usize>, rules: &Rules) -> Option<Vec<Person>> {
    if said.is_empty() || count.is_some_and(|n| n == 0 || said.len() < n) {
        return None;
    }
    let like: Vec<Vec<f32>> = said.iter().map(|(_, a)| said.iter().map(|(_, b)| crate::original::alike(a, b)).collect()).collect();
    let ms: Vec<u64> = said.iter().map(|(t, _)| t.end_ms - t.start_ms).collect();
    if let Some(n) = count {
        // One who talks a lot is split before two quiet ones are told apart: whoever clearly sounds the same is joined
        // first (DUB-215).
        let most = groups(&like, &ms, n.max(SURE_FROM), n.max(SURE_FROM)).into_iter().next_back()?;
        let mut kept = alike_joined(said, most, n, rules.one_person);
        kept = groups_from(&like, &ms, kept, n, n).into_iter().next_back()?;
        return Some(settled(said, kept));
    }
    let found = groups(&like, &ms, 1, MOST_PEOPLE).into_iter().map(|g| settled(said, g));
    let differ = |p: &[Person]| p.iter().enumerate().all(|(i, a)| p[..i].iter().all(|b| crate::original::alike(&a.print, &b.print) < rules.one_person));
    let mut found: Vec<Vec<Person>> = found.collect();
    // From the most people down; the last is everyone as one person.
    let i = found.iter().position(|p| differ(p) && p.iter().all(|x| x.ms >= rules.person_ms)).unwrap_or(found.len() - 1);
    Some(found.swap_remove(i))
}

/// With a number given, the groups this many are left of are joined by how alike they are first.
const SURE_FROM: usize = 20;

/// A grouping with the two people most alike joined, over and over, while they're at least `one_person` alike and there
/// are more than `least`.
fn alike_joined(said: &[(Turn, &[f32])], mut group: Vec<usize>, least: usize, one_person: f32) -> Vec<usize> {
    loop {
        let people = persons(said, &group);
        if people.len() <= least {
            return group;
        }
        let pairs = (1..people.len()).flat_map(|b| (0..b).map(move |a| (a, b)));
        let alike = |&(a, b): &(usize, usize)| crate::original::alike(&people[a].print, &people[b].print);
        match pairs.max_by(|x, y| alike(x).total_cmp(&alike(y))).filter(|p| alike(p) >= one_person) {
            Some((a, b)) => {
                let (into, gone) = (people[a].speaker as usize, people[b].speaker as usize);
                group.iter_mut().filter(|g| **g == gone).for_each(|g| *g = into);
            }
            None => return group,
        }
    }
}

/// The people of a grouping once each sentence is with the person it's most like, over and over until none moves.
/// Nobody is left without a sentence.
fn settled(said: &[(Turn, &[f32])], mut group: Vec<usize>) -> Vec<Person> {
    let mut people = persons(said, &group);
    for _ in 0..5 {
        let moved: Vec<usize> = said.iter().zip(&group).map(|((_, p), g)| most_alike(p, &people).map_or(*g, |s| s as usize)).collect();
        let next = persons(said, &moved);
        if moved == group || next.len() < people.len() {
            break;
        }
        (group, people) = (moved, next);
    }
    people
}

/// One person: how long they speak, and the print of all their sentences together, each counting by its length.
struct Person {
    speaker: u32,
    ms: u64,
    print: Vec<f32>,
}

fn persons(said: &[(Turn, &[f32])], group: &[usize]) -> Vec<Person> {
    let mut people: Vec<Person> = Vec::new();
    for ((t, p), &g) in said.iter().zip(group) {
        let ms = t.end_ms - t.start_ms;
        let share = ms as f32 / p.iter().map(|x| x * x).sum::<f32>().sqrt().max(f32::MIN_POSITIVE);
        match people.iter_mut().find(|x| x.speaker == g as u32) {
            Some(x) => {
                x.ms += ms;
                x.print.iter_mut().zip(*p).for_each(|(s, v)| *s += v * share);
            }
            None => people.push(Person { speaker: g as u32, ms, print: p.iter().map(|v| v * share).collect() }),
        }
    }
    people
}

/// Whose voice a print is most like.
fn most_alike(print: &[f32], people: &[Person]) -> Option<u32> {
    let like = |x: &Person| crate::original::alike(print, &x.print);
    people.iter().max_by(|a, b| like(a).total_cmp(&like(b))).map(|x| x.speaker)
}

/// Which group each sentence is in, for every number of groups from `most` down to `least`: the two groups that lose
/// the least by joining join (Ward's method). The longer a sentence, the steadier its print and the more it counts,
/// so a short shaky one doesn't take up a person of its own. `like[i][j]` is how alike sentences i and j are, `ms`
/// how long each is.
fn groups(like: &[Vec<f32>], ms: &[u64], least: usize, most: usize) -> Vec<Vec<usize>> {
    groups_from(like, ms, (0..ms.len()).collect(), least, most)
}

/// [`groups`] that go on from the grouping `from`.
fn groups_from(like: &[Vec<f32>], ms: &[u64], from: Vec<usize>, least: usize, most: usize) -> Vec<Vec<usize>> {
    let mut groups: Vec<(f32, Vec<usize>)> = Vec::new();
    for g in 0..ms.len() {
        let of: Vec<usize> = (0..ms.len()).filter(|&i| from[i] == g).collect();
        if !of.is_empty() {
            groups.push((of.iter().map(|&i| weight(ms[i])).sum(), of));
        }
    }
    // How far apart two groups' sentences are on average, squared, and the sentences of one group from each other.
    let far = |a: &(f32, Vec<usize>), b: &(f32, Vec<usize>)| {
        let sum: f32 = a.1.iter().flat_map(|&i| b.1.iter().map(move |&j| (i, j))).map(|(i, j)| weight(ms[i]) * weight(ms[j]) * 2.0 * (1.0 - like[i][j])).sum();
        sum / (a.0 * b.0)
    };
    // What joining each two groups loses, kept up to date as they join.
    let mut loss: Vec<Vec<f32>> = groups
        .iter()
        .map(|a| groups.iter().map(|b| a.0 * b.0 / (a.0 + b.0) * (far(a, b) - far(a, a) / 2.0 - far(b, b) / 2.0)).collect())
        .collect();
    let mut found = Vec::new();
    loop {
        if groups.len() <= most {
            found.push((0..like.len()).map(|i| groups.iter().position(|g| g.1.contains(&i)).unwrap_or(0)).collect());
        }
        if groups.len() <= least {
            return found;
        }
        let pairs = (1..groups.len()).flat_map(|b| (0..b).map(move |a| (a, b)));
        let Some((a, b)) = pairs.min_by(|x, y| loss[x.0][x.1].total_cmp(&loss[y.0][y.1])) else { return found };
        let (wa, wb, ab) = (groups[a].0, groups[b].0, loss[a][b]);
        for g in (0..groups.len()).filter(|&g| g != a && g != b) {
            let w = groups[g].0;
            let both = ((wa + w) * loss[a][g] + (wb + w) * loss[b][g] - w * ab) / (wa + wb + w);
            loss[a][g] = both;
            loss[g][a] = both;
        }
        let (w, gone) = groups.remove(b);
        groups[a].0 += w;
        groups[a].1.extend(gone);
        loss.remove(b);
        for row in &mut loss {
            row.remove(b);
        }
    }
}

/// How much a print of `ms` of sound counts: the longer, the steadier.
fn weight(ms: u64) -> f32 {
    (ms.max(1) as f32).sqrt()
}

/// The voice a word belongs to: the turn it overlaps most, or else the nearest one. Of two turns that both cover it
/// (one person talking over another), the shorter one.
fn voice_of(w: &Word, turns: &[Turn]) -> Option<u32> {
    let overlap = |t: &Turn| w.end_ms.min(t.end_ms).saturating_sub(w.start_ms.max(t.start_ms));
    let gap = |t: &Turn| if t.end_ms < w.start_ms { w.start_ms - t.end_ms } else { t.start_ms.saturating_sub(w.end_ms) };
    let best = turns.iter().max_by_key(|t| (overlap(t), u64::MAX - gap(t), u64::MAX - (t.end_ms - t.start_ms)))?;
    Some(best.speaker)
}

/// The marks that end a sentence in the languages Whisper writes.
const ENDS: [char; 12] = ['.', '!', '?', '…', '。', '！', '？', '｡', '।', '؟', '۔', '։'];

fn ends_sentence(text: &str) -> bool {
    text.trim().trim_end_matches(['"', '\'', ')', ']', '”', '’', '»', '“', '」', '』', '）']).ends_with(ENDS)
}

/// Words that end with a dot and go on: "Mr. Wachtell", "np. jutro". Only ones that rarely end a sentence themselves
/// ("No.", "Al." and the Polish "sen." do).
const SHORTENED: [&str; 24] = [
    "mr", "mrs", "ms", "dr", "st", "prof", "lt", "sgt", "capt", "rev", "vs", "gen", "ul", "np", "św", "mgr", "inż", "hab", "ks", "tzw", "tzn", "płk", "por", "nr",
];

/// Whether a sentence ends after this word: it has the mark, and isn't a shortened word or an initial ("J. Smith").
fn ends_here(text: &str) -> bool {
    let word = text.trim().trim_start_matches(|c: char| !c.is_alphanumeric());
    let goes_on = word.strip_suffix('.').is_some_and(|x| {
        let mut chars = x.chars();
        // "So do I." is a sentence.
        let initial = matches!((chars.next(), chars.next()), (Some(c), None) if c.is_alphabetic() && !no_spaces(c) && !c.eq_ignore_ascii_case(&'i'));
        initial || SHORTENED.contains(&x.to_lowercase().as_str())
    });
    ends_sentence(text) && !goes_on
}

/// What a word starts.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum Start {
    /// Nothing: it goes on with the sentence.
    Inside,
    /// Maybe somebody else's words, where speech recognition missed the end of a sentence. Not a place to cut a line
    /// that's too long.
    Voice,
    Sentence,
    /// A sentence that is always a line of its own: Whisper wrote a dash before it, as subtitles do for somebody else.
    Line,
}

/// A word that is really said, and whether a sentence starts with it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Said {
    pub word: Word,
    pub start: Start,
}

/// Text this far from every voice is made up, however short: Whisper writes "Thank you." over silence and credits.
const FAR_MS: u64 = 3_000;
/// A sentence this long that no voice says any word of is made up, also right after speech. Shorter ones are real too
/// often: the voices miss a shout or a word or two.
const MADE_UP_LETTERS: usize = 30;
/// Words are timed this far from the voice that says them.
const VOICE_SLACK_MS: u64 = 200;
/// A passage of this many words without a single mark is one where speech recognition wrote none.
const UNMARKED_WORDS: usize = 20;
/// The pause that ends a sentence in such a passage.
const UNMARKED_PAUSE_MS: u64 = 300;
/// The quiet where a voice changes that ends a sentence speech recognition missed the end of.
const CHANGE_QUIET_MS: u64 = 200;
/// A word without any voice for this long is timed too long.
const UNVOICED_MS: u64 = 500;

/// What is said, in order of time, and where each sentence starts (DUB-215): without marks that stand alone (dots over
/// silence, a subtitle's dashes) and without text Whisper made up where nobody speaks. Besides its marks a sentence
/// ends where a voice changes at a pause, and at each pause where Whisper wrote no marks at all. `voices` are the turns
/// as they were heard; without any, nothing is taken for made up.
pub fn said(words: &[Word], voices: &[Turn], loudness: &Loudness) -> Vec<Said> {
    let mut out = without_lone_marks(words);
    let heard = heard(voices);
    if !voices.is_empty() {
        out = really_said(out, voices);
        ends_with_its_voice(&mut out, &heard);
        for cut in changes(voices, loudness) {
            part_sentence(&mut out, &heard, cut);
        }
    }
    end_at_pauses(&mut out, &heard, loudness);
    out
}

/// The last word of a sentence can start just after its voice ends and run on over the next one's: it's said where it
/// starts.
fn ends_with_its_voice(words: &mut [Said], heard: &[(u64, u64)]) {
    for w in words.iter_mut().filter(|w| w.start == Start::Inside) {
        let start = w.word.start_ms;
        let just_after = heard.iter().any(|s| s.1 <= start && s.1 + VOICE_SLACK_MS > start);
        let next = heard.iter().map(|s| s.0).find(|&s| s > start).unwrap_or(u64::MAX);
        if just_after && next >= start + UNVOICED_MS {
            w.word.end_ms = w.word.end_ms.min(start + VOICE_SLACK_MS);
        }
    }
}

/// The first word after `cut`. A word belongs to the side most of it is heard on.
fn first_after(words: &[Said], heard: &[(u64, u64)], cut: u64) -> Option<usize> {
    let middle = |w: &Said| {
        let (from, to) = voiced(&w.word, heard);
        (from + to) / 2
    };
    words.iter().position(|w| middle(w) >= cut).filter(|&i| i > 0)
}

/// The fewest words on each side of a change of voice inside a sentence: the turns are off by a word or two more often
/// than somebody says that little.
const CHANGE_WORDS: usize = 3;

/// Marks a change of voice inside a sentence at `cut`.
fn part_sentence(words: &mut [Said], heard: &[(u64, u64)], cut: u64) {
    let Some(at) = first_after(words, heard, cut) else { return };
    let inside = |w: &Said| w.start == Start::Inside;
    let before = 1 + words[..at].iter().rev().take_while(|w| inside(w)).count();
    let after = 1 + words[at + 1..].iter().take_while(|w| inside(w)).count();
    if inside(&words[at]) && before >= CHANGE_WORDS && after >= CHANGE_WORDS {
        words[at].start = Start::Voice;
    }
}

/// Each word with the marks that stand after it, and where the marks say a sentence starts.
fn without_lone_marks(words: &[Word]) -> Vec<Said> {
    let mut words: Vec<&Word> = words.iter().filter(|w| !w.text.trim().is_empty()).collect();
    words.sort_by_key(|w| w.start_ms);
    let dash = |text: &str| matches!(text, "-" | "–" | "—");
    let mark = |c: char| (c.is_ascii_punctuation() && !"&+%$=@#".contains(c)) || c.is_whitespace() || "…–—‘’“”„«»¿¡♪♫♬。、！？，「」".contains(c);
    let mut out: Vec<Said> = Vec::new();
    let mut line = false;
    for w in words {
        // After "get--" too: cut off by somebody.
        let after = out.last().is_none_or(|p| ends_sentence(&p.word.text) || p.word.text.ends_with(['-', '–', '—']));
        let text = w.text.trim();
        if text.chars().all(mark) {
            if after {
                line |= dash(text);
            } else if let Some(last) = out.last_mut().filter(|p| w.start_ms.saturating_sub(p.word.end_ms) < UNVOICED_MS) {
                if dash(text) {
                    last.word.text.push(' ');
                }
                last.word.text.push_str(text);
            }
            continue;
        }
        let glued = text.strip_prefix(['-', '–', '—']).filter(|x| after && x.starts_with(char::is_alphabetic));
        let start = match out.last() {
            _ if line || glued.is_some() => Start::Line,
            Some(p) if !ends_here(&p.word.text) => Start::Inside,
            _ => Start::Sentence,
        };
        // A space before it is kept: it tells a word from a letter in a language without spaces (`join`).
        let text = glued.map_or_else(|| w.text.clone(), str::to_string);
        out.push(Said { word: Word { text, ..*w }, start });
        line = false;
    }
    out
}

/// Where each sentence is in `words`.
fn spans(words: &[Said]) -> Vec<std::ops::Range<usize>> {
    let starts: Vec<usize> = (0..words.len()).filter(|&i| i == 0 || words[i].start != Start::Inside).collect();
    starts.iter().enumerate().map(|(k, &a)| a..starts.get(k + 1).copied().unwrap_or(words.len())).collect()
}

/// The words without the sentences nobody says, and without the copies of one where Whisper got stuck ([`stuck`]).
fn really_said(words: Vec<Said>, voices: &[Turn]) -> Vec<Said> {
    let far = |w: &Said| {
        voices.iter().map(|t| t.start_ms.saturating_sub(w.word.end_ms).max(w.word.start_ms.saturating_sub(t.end_ms))).min().unwrap_or(0)
    };
    let mut keep: Vec<Said> = Vec::new();
    let mut before = String::new();
    for span in spans(&words) {
        let part = &words[span];
        let nearest = part.iter().map(far).min().unwrap_or(0);
        let text = plain(part.iter().map(|w| &w.word));
        let made_up = nearest > FAR_MS || nearest > VOICE_SLACK_MS && letters(part.iter().map(|w| w.word.text.as_str())) >= MADE_UP_LETTERS;
        let copy = text == before && is_squeezed(part.iter().map(|w| &w.word));
        before = text;
        if !made_up && !copy {
            keep.extend_from_slice(part);
        }
    }
    keep
}

/// The middle of each quiet where one voice ends and another starts.
fn changes(voices: &[Turn], loudness: &Loudness) -> Vec<u64> {
    let mut turns = voices.to_vec();
    turns.sort_by_key(|t| t.start_ms);
    let change = |t: &[Turn]| {
        let (a, b) = (t[0], t[1]);
        // One over the other is no change.
        (a.speaker != b.speaker && a.end_ms < b.end_ms && a.end_ms <= b.start_ms + TURN_ENDS_MS).then(|| {
            let quiet = (a.end_ms + CHANGE_QUIET_MS <= b.start_ms).then_some((a.end_ms, b.start_ms));
            // The turns can leave out a pause between them: one within 0.3 s.
            let at = a.end_ms.min(b.start_ms);
            let near = |q: &(u64, u64)| q.0 <= at + TURN_ENDS_MS * 3 && q.1 + TURN_ENDS_MS * 3 >= at;
            quiet.or_else(|| loudness.quiets(at.saturating_sub(2_000), at + 2_000, CHANGE_QUIET_MS).into_iter().filter(near).max_by_key(|q| q.1 - q.0))
        })?
    };
    turns.windows(2).filter_map(change).map(|(a, b)| (a + b) / 2).collect()
}

/// How far off a turn's ends are.
const TURN_ENDS_MS: u64 = 100;

/// Starts a sentence after each pause in the passages Whisper wrote no marks in: two people were one long line (DUB-215).
fn end_at_pauses(words: &mut [Said], heard: &[(u64, u64)], loudness: &Loudness) {
    let marked = |w: &Said| w.word.text.trim().ends_with(|c: char| !c.is_alphanumeric());
    let mut from = 0;
    while from < words.len() {
        let to = (from..words.len()).find(|&i| marked(&words[i])).map_or(words.len(), |i| i + 1);
        // One long sentence has its mark at the end, and stays whole.
        let ended = marked(&words[to - 1]);
        if to - from >= UNMARKED_WORDS && !(ended && letters(words[from..to].iter().map(|w| w.word.text.as_str())) <= LINE_LETTERS * 2) {
            // Where a voice print is made from: not the next one's first words, after the pause.
            for w in &mut words[from..to] {
                (w.word.start_ms, w.word.end_ms) = voiced(&w.word, heard);
            }
            for i in from + 1..to {
                let pause = words[i].word.start_ms.saturating_sub(words[i - 1].word.end_ms);
                if pause >= UNMARKED_PAUSE_MS && words[i].start < Start::Sentence {
                    words[i].start = Start::Sentence;
                }
            }
            let (start, end) = (words[from].word.start_ms, end_of(&words[from..to]));
            for (a, b) in loudness.quiets(start, end, UNMARKED_PAUSE_MS) {
                for w in words[from..to].iter_mut().filter(|w| w.word.start_ms < a && w.word.end_ms > b) {
                    w.word.end_ms = a;
                }
                if let Some(i) = first_after(&words[from..to], heard, (a + b) / 2) {
                    words[from + i].start = words[from + i].start.max(Start::Sentence);
                }
            }
        }
        from = to;
    }
}

/// From when to when a word is said: one timed over a pause ends where its voice does, or starts where it does
/// (DUB-215). Whisper's words go on to the next one, over a jingle of 4 s too.
fn voiced(w: &Word, spans: &[(u64, u64)]) -> (u64, u64) {
    let (start, end) = (w.start_ms, w.end_ms);
    let (mut from, mut to) = (start, end);
    let mut inside = spans.iter().filter(|s| s.0 < end && s.1 > start);
    if let Some(&(a, b)) = inside.next() {
        if a >= from + UNVOICED_MS {
            from = a;
        }
        let silent_to = inside.next().map_or(to, |s| s.0.min(to));
        if silent_to >= b + UNVOICED_MS {
            to = b;
        }
    }
    (from, to)
}

/// When anybody is heard.
fn heard(voices: &[Turn]) -> Vec<(u64, u64)> {
    crate::clip::joined(voices.iter().map(|t| (t.start_ms, t.end_ms)).collect())
}

/// Words as they sound, to tell whether two sentences are the same.
fn plain<'a>(words: impl Iterator<Item = &'a Word>) -> String {
    let text: String = words.map(|w| w.text.to_lowercase() + " ").collect();
    text.split(|c: char| !c.is_alphanumeric()).filter(|w| !w.is_empty()).collect::<Vec<_>>().join(" ")
}

/// Whether most words of a sentence are at one moment: nobody says it like that.
fn is_squeezed<'a>(words: impl Iterator<Item = &'a Word>) -> bool {
    let at: Vec<u64> = words.map(|w| w.start_ms).collect();
    at.len() >= 3 && at.windows(2).filter(|t| t[1].saturating_sub(t[0]) <= 20).count() * 2 >= at.len() - 1
}

/// The stretches where Whisper got stuck (DUB-215): it wrote one sentence three times in a row or more, squeezed into
/// almost no time, over what is really said there. Each goes from the last sentence before it with a pause after it to
/// the first one after it with a pause before; the last may go to the end (`u64::MAX`).
pub fn stuck(words: &[Word]) -> Vec<(u64, u64)> {
    let words = without_lone_marks(words);
    let spans = spans(&words);
    let word = |i: usize| words[spans[i].clone()].iter().map(|w| &w.word);
    let text: Vec<String> = (0..spans.len()).map(|i| plain(word(i))).collect();
    let squeezed: Vec<bool> = (0..spans.len()).map(|i| is_squeezed(word(i))).collect();
    let start = |i: usize| words[spans[i].start].word.start_ms;
    let end = |i: usize| word(i).map(|w| w.end_ms).max().unwrap_or(0);
    let pause = |i: usize| start(i + 1).saturating_sub(end(i)) >= UNMARKED_PAUSE_MS;
    let mut out: Vec<(u64, u64)> = Vec::new();
    let mut i = 0;
    while i < spans.len() {
        let mut to = (i..spans.len()).take_while(|&k| text[k] == text[i]).count() + i;
        let next = to;
        if to - i >= 3 && squeezed[i..to].iter().filter(|s| **s).count() >= 2 {
            let mut from = i;
            while from > 0 && (squeezed[from - 1] || !pause(from - 1)) && i - from < STUCK_MORE {
                from -= 1;
            }
            while to < spans.len() && (squeezed[to] || !pause(to - 1)) && to - next < STUCK_MORE {
                to += 1;
            }
            // After the last word before it, which often has no length.
            out.push((if from == 0 { 0 } else { end(from - 1) + 1 }, if to == spans.len() { u64::MAX } else { start(to) }));
        }
        i = next;
    }
    crate::clip::joined(out)
}

/// At most this many sentences around the copies are recognized again with them.
const STUCK_MORE: usize = 5;

/// How long the rest of a sentence may be for its first voice to keep it.
const SENTENCE_MS: u64 = 4_000;

/// Word times and voice turns don't quite line up, so a line's last words can go to the next voice, or the next
/// line's first word to the last one (Jakub, 17 Dec 18:34, 19:03: "The begining of the sentence starts correct but
/// then end goes to another person"). Whoever starts a sentence keeps it to its end, unless the rest runs longer
/// than [`SENTENCE_MS`]; a change one word into a sentence moves back to its start. A turn that starts exactly with a
/// word was made from the words ([`by_voice`]): that change is right.
fn at_sentence_ends(words: &[Said], turns: &[Turn], least: Start) -> Vec<Option<u32>> {
    let mut voices: Vec<Option<u32>> = words.iter().map(|w| voice_of(&w.word, turns)).collect();
    // A sentence starts with word j.
    let boundary = |j: usize| j > 0 && j < words.len() && words[j].start >= least;
    let exact = |k: usize, v: Option<u32>| words[k].word.end_ms > words[k].word.start_ms && turns.iter().any(|t| t.start_ms == words[k].word.start_ms && Some(t.speaker) == v);
    let mut k = 1;
    while k < words.len() {
        if voices[k] == voices[k - 1] || boundary(k) || exact(k, voices[k]) {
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
            Some(j) if words[j - 1].word.end_ms.saturating_sub(words[k].word.start_ms) <= SENTENCE_MS && (j < words.len() || ends_sentence(&words[j - 1].word.text)) => {
                let v = voices[k - 1];
                voices[k..j].iter_mut().for_each(|x| *x = v);
                k = j;
            }
            _ => k += 1,
        }
    }
    voices
}

/// A line longer than `rules.line_ms` or `rules.line_letters`, in as few parts as fit them and all about as long
/// (Jakub, 25 Dec: "it should split it evenly not 120 - 20 but 70 - 70"). A sentence is never split, however long
/// (DUB-64, Jakub, 21 Dec: "do not split sentence in the middle because of the limit"), and a word or two next to one
/// that's too long anyway stay with it. Only one too long for the editor is ([`cut_to_fit`]).
fn split(line: Vec<Said>, rules: &Rules) -> Vec<Vec<Said>> {
    let ends: Vec<usize> = std::iter::once(0).chain((1..=line.len()).filter(|&i| i == line.len() || line[i].start >= Start::Sentence)).collect();
    let long = |part: &[Said]| letters(part.iter().map(|x| x.word.text.as_str()));
    let fits = |part: &[Said]| end_of(part) - part[0].word.start_ms <= rules.line_ms && long(part) <= most_letters(rules);
    // The best way to split up to each end: how many parts, their lengths squared (least when they're even), and
    // where the last one starts.
    let mut best = vec![(0, 0, 0)];
    for i in 1..ends.len() {
        let mut least = (usize::MAX, 0, 0);
        for j in (0..i).rev() {
            let part = &line[ends[j]..ends[i]];
            if j + 1 < i && !fits(part) {
                break;
            }
            least = least.min((best[j].0 + 1, best[j].1 + long(part).pow(2), j));
        }
        best.push(least);
    }
    let mut spans = Vec::new();
    let mut i = ends.len() - 1;
    while i > 0 {
        spans.push(ends[best[i].2]..ends[i]);
        i = best[i].2;
    }
    let tiny = |part: &[Said]| long(part) <= TINY_LETTERS;
    let mut parts: Vec<Vec<Said>> = Vec::new();
    for span in spans.into_iter().rev() {
        let part = &line[span];
        match parts.last_mut() {
            Some(last) if (tiny(part) && !fits(last)) || (tiny(last) && !fits(part)) => last.extend_from_slice(part),
            _ => parts.push(part.to_vec()),
        }
    }
    parts.into_iter().flat_map(cut_to_fit).collect()
}

/// When the last of some words ends.
fn end_of(words: &[Said]) -> u64 {
    words.iter().map(|w| w.word.end_ms).max().unwrap_or(0)
}

/// The most letters a line may have: no limit is as many as the editor saves.
fn most_letters(rules: &Rules) -> usize {
    rules.line_letters.unwrap_or(LINE_TEXT_MAX).min(LINE_TEXT_MAX)
}

/// A line of more letters than the editor saves, cut at its longest pause until each part fits (DUB-215).
fn cut_to_fit(line: Vec<Said>) -> Vec<Vec<Said>> {
    if line.len() < 2 || letters(line.iter().map(|w| w.word.text.as_str())) <= LINE_TEXT_MAX {
        return vec![line];
    }
    let pause = |i: usize| line[i].word.start_ms.saturating_sub(line[i - 1].word.end_ms);
    // Of pauses as long, the one nearest the middle.
    let at = (1..line.len()).max_by_key(|&i| (pause(i), std::cmp::Reverse(i.abs_diff(line.len() / 2)))).unwrap_or(1);
    [line[..at].to_vec(), line[at..].to_vec()].into_iter().flat_map(cut_to_fit).collect()
}

/// An unfinished sentence goes on in the same person's next line when they paused for less than twice
/// `rules.pause_ms` and nobody spoke between: "I'm", "down" and "my jail." were three lines (DUB-215).
fn finish_sentences(lines: Vec<(Option<u32>, Vec<Said>)>, rules: &Rules) -> Vec<(Option<u32>, Vec<Said>)> {
    let long = |words: &[Said]| letters(words.iter().map(|w| w.word.text.as_str()));
    let mut out: Vec<(Option<u32>, Vec<Said>)> = Vec::new();
    for (who, words) in lines {
        let from = words[0].word.start_ms;
        let others = out.iter().filter(|l| l.0 != who).map(|l| end_of(&l.1)).max().unwrap_or(0);
        match out.last_mut() {
            Some(last)
                if last.0 == who
                    && words[0].start < Start::Sentence
                    && others <= end_of(&last.1)
                    && from.saturating_sub(end_of(&last.1)) < rules.pause_ms * 2
                    && end_of(&words).saturating_sub(last.1[0].word.start_ms) <= rules.line_ms
                    && long(&last.1) + 1 + long(&words) <= most_letters(rules) =>
            {
                last.1.extend(words);
            }
            _ => out.push((who, words)),
        }
    }
    out
}

/// Characters (Person 1, Person 2, … in order of first line) and their lines.
/// A line ends after a pause of `rules.pause_ms` in that voice, whoever speaks in between
/// (Jakub, 19 Dec 22:17). One that's too long is split where sentences end ([`split`]). Words nobody's voice covers go to the nearest voice;
/// with no voices at all every line is said by nobody. Every character and line gets a fresh UUID (DUB-60).
///
/// `voices` are the turns as they were heard: a word is timed by them where it runs over a pause, and by how loud the
/// sound is where one line follows another.
#[allow(clippy::too_many_arguments)]
pub fn script(words: &[Said], turns: &[Turn], voices: &[Turn], loudness: &Loudness, sounds: &[Sound], length_ms: u64, rules: &Rules, random: &mut impl Random) -> Script {
    let words: Vec<Said> = words.iter().filter(|w| w.word.start_ms < length_ms).cloned().collect();
    let (who, heard) = (at_sentence_ends(&words, turns, Start::Voice), heard(voices));
    let mut lines: Vec<(Option<u32>, Vec<Said>)> = Vec::new();
    for (mut w, v) in words.into_iter().zip(who) {
        let (from, to) = voiced(&w.word, &heard);
        (w.word.start_ms, w.word.end_ms) = (from, to.min(length_ms).max(from));
        let same = lines.iter().rposition(|l| l.0 == v).filter(|&i| w.start != Start::Line && from.saturating_sub(end_of(&lines[i].1)) < rules.pause_ms);
        match same {
            Some(i) => lines[i].1.push(w),
            None => lines.push((v, vec![w])),
        }
    }
    let lines = finish_sentences(lines, rules).into_iter().flat_map(|(v, line)| split(line, rules).into_iter().map(move |part| (v, part)));
    let mut groups: Vec<Group> = lines
        .map(|(who, ws)| Group { who, start: ws[0].word.start_ms, end: end_of(&ws), last_word: ws.last().map_or(0, |w| w.word.start_ms), apart: ws[0].start == Start::Line, sound: false, text: ws.into_iter().map(|w| w.word.text).collect() })
        .collect();
    part_at_pauses(&mut groups, loudness);
    // Sounds people make, minus the time words cover (DUB-30).
    let spoken: Vec<(u64, u64)> = groups.iter().map(|g| (g.start, g.end)).collect();
    for snd in join_sounds(sounds) {
        let (start, end) = uncovered(&snd, &spoken);
        let end = end.min(length_ms);
        if start >= length_ms || end.saturating_sub(start) < SOUND_MIN_MS {
            continue;
        }
        let who = voice_of(&Word { start_ms: start, end_ms: end, text: String::new() }, turns);
        groups.push(Group { who, start, end, apart: false, sound: true, last_word: start, text: vec![snd.kind.text().into()] });
    }
    groups.sort_by_key(|g| g.start);
    // A sound next to the same voice's words, with no real pause, is part of their line (Jakub, 17 Dec 18:21).
    let mut joined: Vec<Group> = Vec::new();
    for g in groups {
        // Lines kept apart for their length stay apart; a sound may still end one.
        let most = if g.sound { LINE_TEXT_MAX } else { most_letters(rules) };
        let fits = |last: &Group| letters(last.text.iter().chain(&g.text).map(String::as_str)) <= most && g.end.max(last.end) - last.start <= rules.line_ms;
        match joined.iter_mut().rev().find(|j| j.who == g.who) {
            Some(last) if !g.apart && g.start.saturating_sub(last.end) < rules.pause_ms && fits(last) => {
                last.end = last.end.max(g.end);
                last.last_word = last.last_word.max(g.last_word);
                last.text.extend(g.text);
            }
            _ => joined.push(g),
        }
    }
    let mut order: Vec<(u32, Id)> = Vec::new();
    let mut lines = Vec::new();
    for Group { who, start, end, text, .. } in joined {
        let character = who.map(|v| match order.iter().find(|o| o.0 == v) {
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

/// Where one line of a character runs into their next one, they part at the pause there (DUB-215): a word is timed up to
/// the next one, so the cut fell on the next line's first word.
fn part_at_pauses(lines: &mut [Group], loudness: &Loudness) {
    for i in 1..lines.len() {
        let (before, rest) = lines.split_at_mut(i);
        let next = &mut rest[0];
        let Some(last) = before.iter_mut().rev().find(|l| l.who == next.who).filter(|l| l.end + TURN_ENDS_MS >= next.start && l.end <= next.start + TURN_ENDS_MS) else { continue };
        let from = last.last_word.max(next.start.saturating_sub(2_000));
        let near = |q: &(u64, u64)| q.0 > last.last_word && q.0 < next.start;
        if let Some((a, b)) = loudness.quiets(from, next.start + 500, CHANGE_QUIET_MS).into_iter().rfind(near) {
            (last.end, next.start) = (a.min(last.end), b.min(next.start));
        }
    }
}

/// One line in the making: a voice's words, or a sound.
struct Group {
    who: Option<u32>,
    start: u64,
    end: u64,
    /// Never part of the line before ([`Start::Line`]).
    apart: bool,
    sound: bool,
    /// When its last word starts.
    last_word: u64,
    text: Vec<String>,
}

/// How long words are as a line's text: their letters and the spaces between them.
fn letters<'a>(words: impl Iterator<Item = &'a str>) -> usize {
    let (mut all, mut last) = (0, "");
    for w in words {
        all += w.trim().chars().count() + usize::from(!last.is_empty() && spaced(last, w));
        last = w;
    }
    all
}

/// Whether a letter is of a language written without spaces between words: Japanese, Chinese, Thai, Lao, Burmese, Khmer.
pub fn no_spaces(c: char) -> bool {
    matches!(c, '\u{0E00}'..='\u{0EFF}' | '\u{1000}'..='\u{109F}' | '\u{1780}'..='\u{17FF}' | '\u{3005}'..='\u{3007}' | '\u{3040}'..='\u{30FF}'
        | '\u{31F0}'..='\u{31FF}' | '\u{3400}'..='\u{4DBF}' | '\u{4E00}'..='\u{9FFF}' | '\u{F900}'..='\u{FAFF}' | '\u{FF66}'..='\u{FF9F}' | '\u{20000}'..='\u{3FFFF}')
}

/// Whether there's a space between two words of a line.
fn spaced(last: &str, next: &str) -> bool {
    // Only marks: "’" alone goes to the word before, "'cause" is a word.
    if !next.contains(char::is_alphanumeric) && next.trim_start().starts_with(|c: char| ",.!?;:'’)…。、！？，」』".contains(c)) {
        return false;
    }
    let side = |c: Option<char>| c.is_some_and(no_spaces);
    let letter = |c: &char| c.is_alphanumeric() || no_spaces(*c);
    next.starts_with(' ') || !(side(last.chars().rev().find(letter)) || side(next.chars().find(letter)))
}

/// Words back into text: no space before punctuation Whisper splits off, nor in a language without spaces.
fn join(words: &[impl AsRef<str>]) -> String {
    let mut s = String::new();
    for w in words.iter().map(AsRef::as_ref) {
        if !s.is_empty() && spaced(&s, w) {
            s.push(' ');
        }
        s.push_str(w.trim());
    }
    s
}

/// Room around each found line, so it is easier to dub (Jakub, 17 Dec 13:18).
pub const LINE_PAD_MS: u64 = 1000;

/// The room goes at most this far into somebody else's speech, and a line has at least this much (DUB-215): recording
/// started while another still talked.
pub const OTHERS_PAD_MS: u64 = 300;

/// Each line with room on both sides of where it's heard (`speech`, [`crate::original::heard`]), kept inside the video
/// and off the same character's next line. A word at a line's end often has no length of its own, so the room is added
/// to where the voice ends.
pub fn pad(mut s: Script, speech: &crate::original::Speech, length_ms: u64) -> Script {
    let found: Vec<_> = s
        .lines
        .iter()
        .map(|l| {
            let (from, to) = speech.iter().find(|x| x.0 == l.id).map_or((l.start_ms, l.end_ms), |x| (x.1.min(l.start_ms), x.2.max(l.end_ms).min(length_ms.max(l.end_ms))));
            (l.character, from, to)
        })
        .collect();
    for (i, l) in s.lines.iter_mut().enumerate() {
        let (_, from, to) = found[i];
        // Half the way to the character's lines before and after, which are close where a long line was cut.
        let before = found[..i].iter().rev().find(|f| f.0 == l.character).map_or(0, |f| f.2 + from.saturating_sub(f.2) / 2);
        let after = found[i + 1..].iter().find(|f| f.0 == l.character).map_or(u64::MAX, |f| to + f.1.saturating_sub(to) / 2);
        let others = || found.iter().filter(|f| f.0 != l.character);
        let talked = others().filter(|f| f.1 < from).map(|f| f.2.min(from)).max().map_or(0, |end| end.saturating_sub(OTHERS_PAD_MS));
        let talks = others().filter(|f| f.2 > to).map(|f| f.1.max(to)).min().map_or(u64::MAX, |start| start + OTHERS_PAD_MS);
        l.start_ms = from.saturating_sub(LINE_PAD_MS).max(talked).max(before.min(from));
        l.end_ms = (to + LINE_PAD_MS).min(talks).min(length_ms.max(to)).min(after.max(to));
    }
    s
}

#[cfg(test)]
mod tests {
    fn by_voice(turns: Vec<Turn>, words: &[Word], sounds: &[Sound], count: Option<usize>, loudness: &Loudness, prints: &mut dyn FnMut(&[Turn]) -> Vec<Option<Vec<f32>>>) -> Vec<Turn> {
        super::by_voice(turns, &just(words), sounds, count, &Rules::default(), loudness, prints)
    }

    /// The words as [`said`] gives them when nothing is known of the sound.
    fn just(words: &[Word]) -> Vec<Said> {
        said(words, &[], &Loudness::default())
    }

    fn script(words: &[Word], turns: &[Turn], sounds: &[Sound], length_ms: u64, rules: &Rules, random: &mut impl Random) -> Script {
        super::script(&just(words), turns, &[], &Loudness::default(), sounds, length_ms, rules, random)
    }

    /// Sentences one after another, `ms` long each, by the people in `who`: each person's prints point their own way.
    fn talk(who: &[(u64, &'static str)]) -> (Vec<Word>, impl FnMut(&[Turn]) -> Vec<Option<Vec<f32>>>) {
        let mut at = 0;
        let said: Vec<(u64, u64, &str)> = who.iter().map(|&(ms, p)| { at += ms; (at - ms, at, p) }).collect();
        let words = said.iter().map(|x| w(x.0, x.1, "La.")).collect();
        let print = move |ts: &[Turn]| {
            let of = |t: &Turn| said.iter().find(|x| (x.0, x.1) == (t.start_ms, t.end_ms)).map(|x| match x.2 { "Cezary" => vec![1.0, 0.0, 0.1], "Bolec" => vec![0.3, 0.95, 0.0], "almost Cezary" => vec![0.8, 0.0, 0.6], _ => vec![0.0, 0.5, 0.87] });
            ts.iter().map(of).collect()
        };
        (words, print)
    }
    fn speakers(turns: &[Turn]) -> Vec<u32> {
        turns.iter().map(|t| t.speaker).collect()
    }

    /// DUB-133, Jakub, 25 Dec: "The model could not find out the differences between the two characters even though the
    /// difference is very noticible". In his Polish clip the diarization heard the quick exchanges as one voice, and
    /// the middle of the last speech as another, so every sentence was compared with two wrong voices.
    #[test]
    fn two_people_heard_as_one_voice_are_still_told_apart() {
        let clip = [(1100, "Cezary"), (700, "Bolec"), (3000, "Cezary"), (1000, "Bolec"), (9000, "Cezary"), (1000, "Bolec"), (6000, "Cezary"), (5000, "Cezary"), (3000, "Cezary")];
        let (words, mut print) = talk(&clip);
        let turns = vec![t(0, 21_800, 0), t(21_800, 26_800, 1), t(26_800, 29_800, 0)];
        for count in [Some(2), None] {
            let out = speakers(&by_voice(turns.clone(), &words, &[], count, &Loudness::default(), &mut print));
            let right: Vec<u32> = clip.iter().map(|x| if x.1 == "Cezary" { out[0] } else { out[1] }).collect();
            assert!(out[0] != out[1] && out == right, "{count:?}: {out:?}");
        }
    }

    /// `loud` stretches of a steady hum in silence, 16 kHz.
    fn hum(loud: &[(u64, u64)], length_ms: u64) -> Loudness {
        let on = |ms: u64| loud.iter().any(|&(a, b)| (a..b).contains(&ms));
        Loudness::of(&(0..length_ms * 16).map(|i| if on(i / 16) { 0.1 } else { 0.0 }).collect::<Vec<_>>(), 16_000)
    }

    /// DUB-133: Whisper sometimes misses the end of a sentence where somebody else starts to talk.
    #[test]
    fn a_part_after_a_pause_that_clearly_sounds_like_somebody_else_is_theirs() {
        let words = [w(0, 3000, "Byłeś"), w(3000, 4000, "nie"), w(4000, 6000, "byłem."), w(6000, 9000, "La.")];
        let loudness = hum(&[(0, 2800), (3000, 9000)], 9000);
        let said = |part: Vec<f32>| {
            let out = by_voice(vec![t(0, 9000, 0)], &words, &[], Some(2), &loudness, &mut |ts| {
                ts.iter().map(|t| Some(match (t.start_ms, t.end_ms) { (0, _) => vec![1.0, 0.0], (2700..3000, _) => part.clone(), _ => vec![0.0, 1.0] })).collect()
            });
            let s = found(&words, &out, &[], 9000);
            s.lines.iter().map(|l| (who(&s, l).unwrap(), l.text.clone())).collect::<Vec<_>>()
        };
        let line = |who: &'static str, text: &str| (who, text.to_string());
        assert_eq!(said(vec![0.1, 1.0]), [line("v1", "Byłeś"), line("v2", "nie byłem. La.")]);
        // Only a little more like somebody else: one sentence, one person.
        assert_eq!(said(vec![0.7, 0.8]), [line("v1", "Byłeś nie byłem."), line("v2", "La.")]);
    }

    /// Without a number: alike voices are one person (Saul found twice, DUB-57), and somebody who hardly speaks isn't
    /// one of their own.
    #[test]
    fn without_a_number_only_people_who_differ_and_speak_a_while_are_found() {
        let people = |who: &[(u64, &'static str)], count: Option<usize>| {
            let (words, mut print) = talk(who);
            let mut out = speakers(&by_voice(vec![t(0, 90_000, 0)], &words, &[], count, &Loudness::default(), &mut print));
            out.sort();
            out.dedup();
            out.len()
        };
        assert_eq!(people(&[(4000, "Cezary"), (4000, "almost Cezary")], None), 1);
        assert_eq!(people(&[(4000, "Cezary"), (4000, "almost Cezary")], Some(2)), 2, "the host's number counts");
        assert_eq!(people(&[(4000, "Cezary"), (4000, "Bolec"), (4000, "Grucha")], None), 3);
        assert_eq!(people(&[(4000, "Cezary"), (900, "Bolec")], None), 1);
        assert_eq!(people(&[(4000, "Cezary"), (900, "Bolec")], Some(2)), 2);
    }

    /// DUB-142 (Jakub, 25 Dec: "this value (and others like that) should be configurable"): how alike one person's
    /// voices are and how long a person speaks, only without a number.
    #[test]
    fn the_host_changes_what_makes_a_person() {
        let people = |who: &[(u64, &'static str)], count: Option<usize>, rules: Rules| {
            let (words, mut print) = talk(who);
            let mut out = speakers(&super::by_voice(vec![t(0, 90_000, 0)], &just(&words), &[], count, &rules, &Loudness::default(), &mut print));
            out.sort();
            out.dedup();
            out.len()
        };
        let alike = [(4000, "Cezary"), (4000, "almost Cezary")];
        let split = Rules { one_person: 0.95, ..Rules::default() };
        assert_eq!((people(&alike, None, Rules::default()), people(&alike, None, split)), (1, 2));
        let differ = [(4000, "Cezary"), (4000, "Bolec")];
        let join = Rules { one_person: 0.2, ..Rules::default() };
        assert_eq!((people(&differ, None, Rules::default()), people(&differ, None, join.clone())), (2, 1));
        let brief = [(4000, "Cezary"), (900, "Bolec")];
        let short = Rules { person_ms: 500, ..Rules::default() };
        assert_eq!((people(&brief, None, Rules::default()), people(&brief, None, short)), (1, 2));
        assert_eq!(people(&differ, Some(2), join), 2, "the host's number counts");
    }

    /// DUB-142: the pause and the time that end a line.
    #[test]
    fn the_host_changes_when_a_line_ends() {
        let words = [w(0, 900, "One."), w(1_400, 2_300, "Two."), w(4_000, 4_900, "Three.")];
        let lines = |rules: Rules| script(&words, &[t(0, 5_000, 0)], &[], 5_000, &rules, &mut Counting(0)).lines.iter().map(|l| l.text.clone()).collect::<Vec<_>>();
        assert_eq!(lines(Rules::default()), ["One. Two.", "Three."]);
        assert_eq!(lines(Rules { pause_ms: 400, ..Rules::default() }), ["One.", "Two.", "Three."]);
        assert_eq!(lines(Rules { pause_ms: 3_000, ..Rules::default() }), ["One. Two. Three."]);
        assert_eq!(lines(Rules { pause_ms: 3_000, line_ms: 3_000, ..Rules::default() }), ["One. Two.", "Three."]);
    }

    /// Sentences of these many letters, a word every 300 ms, and the lengths of the lines they become.
    fn lengths(sentences: &[usize], rules: Rules, sounds: &[Sound]) -> Vec<usize> {
        let text: Vec<String> = sentences.iter().flat_map(|&n| (0..n / 5).map(move |i| if i + 1 == n / 5 { "abcd.".into() } else { "abcd".to_string() })).collect();
        let words: Vec<Word> = text.iter().enumerate().map(|(i, x)| w(i as u64 * 300, i as u64 * 300 + 300, x)).collect();
        script(&words, &[t(0, 60_000, 0)], sounds, 60_000, &rules, &mut Counting(0)).lines.iter().map(|l| l.text.chars().count()).collect()
    }

    /// Jakub, 25 Dec: "Default limit for words should be 120", "If there is long line to split, it should split it
    /// evenly not 120 - 20 but 70 - 70."
    #[test]
    fn a_line_too_long_is_split_evenly_where_sentences_end() {
        let letters = |most: Option<usize>| Rules { line_letters: most, line_ms: 60_000, ..Rules::default() };
        // 143 letters: 71 and 71, not 107 and 35.
        assert_eq!(lengths(&[35, 35, 35, 35], Rules::default(), &[]), [71, 71]);
        assert_eq!(lengths(&[35, 35, 35, 35], letters(None), &[]), [143]);
        // Exactly enough stays one line.
        assert_eq!(lengths(&[35, 35, 35, 35], letters(Some(143)), &[]), [143]);
        // As few lines as fit, none over the limit.
        let ten = lengths(&[30; 10], letters(Some(120)), &[]);
        assert!(ten.len() == 4 && ten.iter().all(|n| (61..=92).contains(n)), "{ten:?}");
        // A sentence is never cut, and those around it still fit.
        assert_eq!(lengths(&[30, 200, 30], letters(Some(120)), &[]), [30, 200, 30]);
        // Too long in time is split evenly too: 28 words of 300 ms are 8.4 s.
        assert_eq!(lengths(&[35, 35, 35, 35], Rules { line_ms: 7_000, line_letters: None, ..Rules::default() }, &[]), [71, 71]);
        // A laugh over the split joins a line, and the lines stay apart.
        let laugh = [Sound { start_ms: 8_400, end_ms: 9_000, kind: SoundKind::Laugh }];
        assert_eq!(lengths(&[35, 35, 35, 35], Rules::default(), &laugh).len(), 2);
    }

    /// `text`'s lines, a word every 300 ms.
    fn lines_of(text: &str) -> Vec<String> {
        let words: Vec<Word> = text.split(' ').enumerate().map(|(i, x)| w(i as u64 * 300, i as u64 * 300 + 300, x)).collect();
        found(&words, &[t(0, 60_000, 0)], &[], 60_000).lines.into_iter().map(|l| l.text).collect()
    }

    /// batch13, 25 Dec, on Saul: "I think we all just heard Mr." was a line, and "…misappropriated Ms." another.
    #[test]
    fn a_line_never_ends_with_a_title_an_initial_or_a_shortened_word() {
        for short in ["Mr.", "Mrs.", "Ms.", "Dr.", "St.", "J.", "\"Mr.", "dr.", "prof.", "ul.", "np.", "św."] {
            let text = format!("I think we all just heard {short} Wachtell admit that he owns a copy of the very book that my client has written and that nobody else was allowed to read.");
            assert_eq!(lines_of(&text), [text.as_str()], "{short}");
        }
        // Short sentences still end one.
        for short in ["Nie.", "Bolec.", "No.", "Al.", "sen.", "So do I.", "Tak!"] {
            let long = "He owns a copy of the very book that my client has written and nobody was allowed to read it.";
            let first = format!("It was here before you came, {short}");
            assert_eq!(lines_of(&format!("{first} {long}")), [first.as_str(), long], "{short}");
        }
    }

    /// batch13, 25 Dec: a 189-letter line became 179 and "Kapujesz?".
    #[test]
    fn a_word_or_two_stay_with_a_sentence_that_is_too_long_anyway() {
        let long = format!("{}koniec.", "słowo ".repeat(28));
        for text in [format!("{long} Kapujesz?"), format!("Słuchaj. {long}")] {
            assert_eq!(lines_of(&text), [text.as_str()]);
        }
        // With more after them, they start the next line.
        assert_eq!(lines_of(&format!("{long} Kapujesz? Nie mów mi, że znowu o tym zapomniałeś.")), [long.as_str(), "Kapujesz? Nie mów mi, że znowu o tym zapomniałeś."]);
    }

    /// The One Tree Hill short (DUB-61): the turns as the diarization found them, and its sentences with their real
    /// voice prints cut down to its 10 strongest directions.
    const ONE_TREE_HILL_TURNS: [(u64, u64, u32); 18] = [
        (368, 2882, 0),
        (5144, 5464, 1),
        (6510, 7152, 1),
        (8232, 8873, 1),
        (9902, 11438, 1),
        (12383, 13514, 1),
        (14644, 16534, 2),
        (17766, 19960, 3),
        (19960, 20972, 4),
        (25697, 27284, 5),
        (27300, 29140, 6),
        (29342, 31131, 7),
        (31890, 32970, 6),
        (32970, 33915, 8),
        (34894, 35384, 8),
        (40328, 41222, 9),
        (43011, 47989, 9),
        (49879, 51482, 7),
    ];
    const ONE_TREE_HILL: [(u64, u64, &str, [f32; 10]); 22] = [
        (660, 1760, "So, what about you?", [-0.34, -0.21, 0.03, 0.40, -0.16, -0.01, -0.01, -0.23, 0.45, 0.07]),
        (1760, 2800, "What's your secret?", [-0.43, -0.21, 0.02, 0.42, -0.21, -0.10, 0.15, -0.27, -0.09, -0.08]),
        (5320, 5800, "Hey.", [-0.36, 0.04, 0.36, -0.15, 0.21, 0.36, -0.13, 0.16, 0.34, 0.01]),
        (6580, 7800, "What's up, guys?", [-0.44, 0.56, 0.16, 0.14, 0.05, 0.24, -0.12, -0.16, -0.05, 0.08]),
        (8360, 9800, "What's this?", [-0.16, -0.19, 0.48, -0.35, 0.24, -0.31, 0.17, -0.29, 0.01, 0.17]),
        (10100, 11800, "Well, you know Haley's my tutor, right?", [-0.45, 0.60, -0.17, -0.15, -0.11, -0.18, -0.23, 0.04, -0.12, -0.24]),
        (12440, 13800, "It's more like a date to me.", [-0.32, -0.05, 0.67, 0.28, 0.03, 0.05, -0.22, 0.01, -0.33, 0.00]),
        (14880, 15540, "No, dude, no.", [-0.43, 0.40, -0.24, -0.09, 0.22, 0.08, 0.13, -0.31, -0.15, 0.14]),
        (15540, 16800, "It's definitely not a date.", [-0.19, 0.47, -0.21, 0.13, 0.27, 0.09, -0.09, -0.36, 0.21, -0.17]),
        (18420, 19220, "Okay.", [-0.13, 0.00, 0.21, -0.23, 0.49, 0.11, 0.24, 0.01, 0.04, -0.36]),
        (19220, 19800, "If that's your story.", [-0.29, -0.11, 0.59, -0.16, -0.19, 0.00, 0.09, -0.09, -0.11, -0.14]),
        (25840, 27200, "Hey, I'm sorry about that.", [-0.23, 0.30, 0.00, 0.61, 0.29, -0.19, 0.30, 0.32, -0.12, -0.08]),
        (27420, 28800, "Are you really that embarrassed to be seen with me?", [-0.65, -0.36, -0.12, 0.19, -0.07, -0.01, -0.08, 0.14, 0.13, -0.06]),
        (29580, 30520, "No, he just...", [-0.50, 0.25, 0.15, -0.04, -0.38, 0.06, 0.02, 0.10, 0.00, 0.37]),
        (30520, 30780, "he was gonna...", [-0.26, 0.45, -0.10, -0.01, 0.09, -0.04, -0.02, 0.29, -0.06, 0.33]),
        (31020, 31600, "Hey.", [-0.06, -0.12, 0.23, -0.26, 0.00, -0.05, -0.29, 0.17, 0.12, -0.18]),
        (32140, 33820, "Why are you only nice to me when we're alone?", [-0.55, -0.35, -0.30, -0.24, -0.16, 0.42, 0.02, -0.04, -0.14, -0.08]),
        (34940, 35600, "I...", [-0.15, 0.17, 0.18, -0.07, 0.03, -0.12, -0.57, 0.01, 0.09, -0.25]),
        (40800, 41600, "You know?", [-0.49, -0.38, -0.12, -0.13, 0.20, -0.21, -0.07, 0.24, -0.04, 0.19]),
        (43120, 47860, "For a few hours, I was actually starting to think that you weren't a son of a bitch, and you just got fooled me again.", [-0.56, -0.52, -0.27, -0.05, 0.14, -0.31, -0.06, -0.05, -0.06, -0.09]),
        (50120, 51600, "No, Haley, wait.", [-0.30, 0.40, 0.03, -0.28, -0.38, -0.19, 0.35, 0.13, 0.25, -0.21]),
        (51740, 51900, "Thank you.", [-0.25, -0.08, 0.20, -0.05, 0.00, 0.38, 0.17, 0.41, 0.16, 0.09]),
    ];

    /// Jakub, 21 Dec, with 3 people given: the friend's lines and Nathan's were one character, and Nathan's "I'm sorry
    /// about that" another.
    #[test]
    fn the_one_tree_hill_short_gives_nathan_and_his_friend_their_own_lines() {
        let turns: Vec<Turn> = ONE_TREE_HILL_TURNS.iter().map(|x| t(x.0, x.1, x.2)).collect();
        let words: Vec<Word> = ONE_TREE_HILL.iter().map(|x| w(x.0, x.1, x.2)).collect();
        let mut prints = |ts: &[Turn]| -> Vec<Option<Vec<f32>>> {
            ts.iter().map(|t| ONE_TREE_HILL.iter().find(|x| (x.0, x.1) == (t.start_ms, t.end_ms)).map(|x| x.3.to_vec())).collect()
        };
        let out = by_voice(turns, &words, &[], Some(3), &Loudness::default(), &mut prints);
        let who = |text: &str| voice_of(words.iter().find(|w| w.text.contains(text)).unwrap(), &out).unwrap();
        let (haley, nathan, friend) = (who("What's your secret?"), who("Haley's my tutor"), who("What's this?"));
        assert!(haley != nathan && nathan != friend && friend != haley);
        for (person, texts) in [
            (haley, vec!["what about you?", "embarrassed", "only nice to me", "You know?", "For a few hours"]),
            (nathan, vec!["No, dude, no.", "definitely not", "sorry about that", "No, he just", "No, Haley, wait."]),
            (friend, vec!["like a date to me", "Okay.", "If that's your story."]),
        ] {
            for text in texts {
                assert_eq!(who(text), person, "{text}");
            }
        }
    }

    /// Jakub, 21 Dec 03:04: "it doesnt assign them to correct person when they are having a conversation without
    /// pauses". As in Breaking Bad: "Somebody crossed you. That's not how it happened. Who cares?" is heard as one turn.
    #[test]
    fn a_sentence_said_without_a_pause_goes_to_who_it_sounds_like() {
        let turns = vec![t(0, 6000, 0), t(9000, 11_000, 1), t(12_000, 13_000, 1)];
        let words = [
            w(0, 1000, "Somebody"), w(1000, 2000, "crossed you."),
            w(2000, 3000, "That's not"), w(3000, 4000, "how it happened."),
            w(4000, 5700, "Who cares?"), w(5700, 6000, "Hm?"), w(9000, 11_000, "Look."),
        ];
        let mut print = |ts: &[Turn]| -> Vec<Option<Vec<f32>>> {
            ts.iter().map(|t| Some(match t.start_ms { 2000 | 5700 | 9000.. => vec![0.1, 1.0], _ => vec![1.0, 0.1] })).collect()
        };
        let sigh = [snd(12_000, 13_000, SoundKind::Sigh)];
        let out = by_voice(turns.clone(), &words, &sigh, Some(2), &Loudness::default(), &mut print);
        let (a, b) = (out[0].speaker, out[1].speaker);
        // "Hm?" goes to who it clearly sounds like, short as it is (DUB-215), and so does the sigh.
        assert_eq!(out, [t(0, 2000, a), t(2000, 4000, b), t(4000, 5700, a), t(5700, 6000, b), t(9000, 11_000, b), t(12_000, 13_000, b)]);
        let s = found(&words, &out, &[], 20_000);
        assert_eq!(s.lines.iter().map(|l| (who(&s, l).unwrap(), l.text.as_str())).collect::<Vec<_>>(),
            [("v1", "Somebody crossed you."), ("v2", "That's not how it happened."), ("v1", "Who cares?"), ("v2", "Hm?"), ("v2", "Look.")]);
        // Too few prints to go by: left as they were.
        assert_eq!(by_voice(turns.clone(), &words, &[], Some(2), &Loudness::default(), &mut |_| vec![]), turns);
        assert_eq!(by_voice(turns.clone(), &words, &[], Some(2), &Loudness::default(), &mut |ts| vec![None; ts.len()]), turns);
        assert_eq!(by_voice(turns.clone(), &[], &sigh, Some(2), &Loudness::default(), &mut print), turns);
        assert_eq!(by_voice(vec![], &words, &[], None, &Loudness::default(), &mut print), []);
    }

    /// Everyone the host counted keeps at least one sentence.
    #[test]
    fn moving_sentences_never_leaves_a_person_without_any() {
        let words = [w(0, 9000, "One."), w(9000, 10_500, "Two."), w(11_000, 12_500, "Three.")];
        let mut print = |ts: &[Turn]| -> Vec<Option<Vec<f32>>> {
            ts.iter().map(|t| Some(match t.start_ms { 0 => vec![1.0, 0.0, 0.0], 9000 => vec![0.7, 0.71, 0.0], _ => vec![0.7, -0.71, 0.0] })).collect()
        };
        let mut out = speakers(&by_voice(vec![t(0, 12_500, 0)], &words, &[], Some(2), &Loudness::default(), &mut print));
        out.sort();
        out.dedup();
        assert_eq!(out.len(), 2);
    }

    #[test]
    fn a_word_two_people_talk_over_goes_to_the_shorter_turn() {
        for turns in [[t(0, 9000, 0), t(4000, 5000, 1)], [t(4000, 5000, 1), t(0, 9000, 0)]] {
            assert_eq!(voice_of(&w(4200, 4600, "No!"), &turns), Some(1));
        }
    }

    #[test]
    fn pad_adds_a_second_each_side_inside_the_video() {
        let line = |id: &str, a: u64, b: u64| crate::script::Line { id: named(id), character: None, start_ms: a, end_ms: b, text: String::new() };
        let s = Script { characters: vec![], lines: vec![line("a", 400, 2000), line("b", 5000, 6000), line("c", 9500, 9900)] };
        let p = super::pad(s, &vec![], 10_000);
        assert_eq!(p.lines.iter().map(|l| (l.start_ms, l.end_ms)).collect::<Vec<_>>(), [(0, 3000), (4000, 7000), (8500, 10_000)]);
    }

    use super::*;
    use crate::id::ids::named;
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
        script(words, turns, sounds, length_ms, &Rules::default(), &mut Counting(0))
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
        // Jakub, 23 Dec 22:15: "we join lines that are less than 5s (or 3s) apart. Make it 1 second apart now": 1 s
        // after "One." is a new line, 0.999 s after "three" is not. An unfinished sentence goes on (DUB-215).
        let words = [w(0, 500, "One."), w(1500, 1800, "two"), w(1800, 2000, "three"), w(2999, 3300, "four")];
        let s = found(&words, &[t(0, 8000, 0)], &[], 30_000);
        assert_eq!(s.lines.iter().map(|l| l.text.as_str()).collect::<Vec<_>>(), ["One.", "two three four"]);
        // Sentences of five words: the long stretch is cut where one ends.
        let long: Vec<Word> = (0..50).map(|i| w(i * 500, i * 500 + 450, if i % 5 == 4 { "la." } else { "la" })).collect();
        let s = found(&long, &[t(0, 30_000, 0)], &[], 30_000);
        assert!(s.lines.len() == 2 && s.lines.iter().all(|l| l.end_ms - l.start_ms <= LINE_MAX_MS && l.text.ends_with('.')), "{:?}", s.lines);
    }

    /// DUB-64, Jakub, 21 Dec: "if you split line because of length limit, end full sentence... (do not split sentence
    /// in the middle because of the limit)".
    #[test]
    fn a_line_too_long_ends_after_its_last_full_sentence() {
        // Two sentences of 20 words, one word every 600 ms without a pause: the limit is reached in the second one, so
        // the line ends after the first, and the whole second sentence is the next line.
        let words: Vec<Word> = (0..40).map(|i| w(i * 600, i * 600 + 500, if i % 20 == 19 { "end." } else { "word" })).collect();
        let s = found(&words, &[t(0, 30_000, 0)], &[], 30_000);
        let sentence = format!("{}end.", "word ".repeat(19));
        assert_eq!(s.lines.iter().map(|l| l.text.as_str()).collect::<Vec<_>>(), [sentence.as_str(), sentence.as_str()]);
        // A sentence that never ends stays whole however long it runs.
        let endless: Vec<Word> = (0..50).map(|i| w(i * 500, i * 500 + 450, "la")).collect();
        let s = found(&endless, &[t(0, 30_000, 0)], &[], 30_000);
        assert_eq!(s.lines.len(), 1, "{:?}", s.lines);
        // A sentence that ends exactly where the limit is reached: the next starts a new line.
        let mut words: Vec<Word> = (0..40).map(|i| w(i * 500, i * 500 + 450, if i == 39 { "la." } else { "la" })).collect();
        words.push(w(20_000, 20_400, "Next."));
        let s = found(&words, &[t(0, 30_000, 0)], &[], 30_000);
        assert_eq!(s.lines.iter().map(|l| l.text.as_str()).collect::<Vec<_>>().last(), Some(&"Next."));
    }

    /// Jakub, 19 Dec 22:17: "you once had a task to connect lines that arent at least 3 seconds apart... One of them ends
    /// at 22.9 and the other starts at 22.2 so they are one on another. This should feinitely be connected". Person 3
    /// spoke between them. The pause here is 0.9 s, under the 1 s it is now (DUB-101).
    #[test]
    fn one_persons_lines_join_across_somebody_elses() {
        let words = [w(0, 1000, "Once."), w(13_300, 17_000, "It's"), w(17_000, 21_900, "happening!"), w(22_000, 22_800, "No."), w(22_800, 26_200, "So...")];
        let turns = [t(0, 1100, 0), t(13_000, 21_950, 1), t(21_950, 22_800, 2), t(22_800, 26_500, 1)];
        let s = found(&words, &turns, &[], 60_000);
        assert_eq!(s.lines.iter().map(|l| (who(&s, l), l.start_ms, l.end_ms, l.text.as_str())).collect::<Vec<_>>(), [
            (Some("v1"), 0, 1000, "Once."),
            (Some("v2"), 13_300, 26_200, "It's happening! So..."),
            (Some("v3"), 22_000, 22_800, "No."),
        ]);
    }

    #[test]
    fn a_sound_between_one_persons_words_joins_them_all() {
        let words = [w(0, 1000, "Well"), w(3700, 4200, "fine.")];
        let s = found(&words, &[t(0, 6000, 0)], &[snd(1900, 2900, SoundKind::Sigh)], 10_000);
        assert_eq!(s.lines.iter().map(|l| l.text.as_str()).collect::<Vec<_>>(), ["Well *sighs* fine."]);
    }

    /// One person's lines never lie on each other, also where a long one is cut.
    #[test]
    fn one_persons_padded_lines_never_overlap() {
        let mut words: Vec<Word> = (0..50).map(|i| w(i * 500, i * 500 + 450, "la")).collect();
        words.push(w(10_000, 10_400, "Hey."));
        let p = pad(found(&words, &[t(0, 9_900, 0), t(9_950, 10_420, 1), t(10_430, 30_000, 0)], &[], 30_000), &vec![], 30_000);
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

    /// What each person says, in lines, when the voices are heard as `voices`.
    fn heard_as(words: &[Word], voices: &[Turn], loudness: &Loudness) -> Vec<(&'static str, String)> {
        let s = super::script(&said(words, voices, loudness), voices, voices, loudness, &[], 600_000, &Rules::default(), &mut Counting(0));
        s.lines.iter().map(|l| (who(&s, l).unwrap_or_default(), l.text.clone())).collect()
    }
    /// Loud, but for the quiet from and to each of `quiet`.
    fn loud(length_ms: u64, quiet: &[(u64, u64)]) -> Loudness {
        let at = |ms: u64| if quiet.iter().any(|q| (q.0..q.1).contains(&ms)) { 0.0 } else { 0.5 };
        Loudness::of(&(0..length_ms).flat_map(|ms| [at(ms); 16]).collect::<Vec<_>>(), 16_000)
    }
    /// Each word `ms` long, one after another from `from`.
    fn words_from(from: u64, ms: u64, text: &str) -> Vec<Word> {
        text.split(' ').enumerate().map(|(i, x)| w(from + i as u64 * ms, from + (i as u64 + 1) * ms, x)).collect()
    }

    // The bugs found in "video processing", 1 Jan 2027 (DUB-215). V1 and so on are their numbers there.

    /// V1: music made Whisper write one sentence over and over, in place of what was said there.
    #[test]
    fn one_sentence_over_and_over_in_no_time_is_heard_again_from_pause_to_pause() {
        let mut words = words_from(0, 300, "All is well.");
        words.extend(words_from(2000, 300, "Go away now."));
        for _ in 0..3 {
            words.extend(words_from(2900, 0, "Go away now."));
        }
        words.extend(words_from(9000, 300, "What is this?"));
        assert_eq!(stuck(&words), [(901, 9000)]);
        // To the end of the video when nothing comes after.
        assert_eq!(stuck(&words[..words.len() - 3]), [(901, u64::MAX)]);
        // Somebody who does say it four times takes their time.
        let real: Vec<Word> = (0..4).flat_map(|i| words_from(i * 1000, 300, "Go away now.")).collect();
        assert_eq!(stuck(&real), []);
        // The copies left are never lines.
        assert_eq!(heard_as(&words, &[t(0, 3000, 0), t(9000, 9900, 0)], &Loudness::default()).iter().map(|l| l.1.as_str()).collect::<Vec<_>>(),
            ["All is well.", "Go away now.", "What is this?"]);
    }

    /// V2: "Thank you." where nobody speaks, and a long sentence right after speech.
    #[test]
    fn text_far_from_every_voice_is_not_a_line() {
        let voices = [t(0, 1000, 0)];
        let all = |more: Vec<Word>| heard_as(&[words_from(0, 300, "Here we go."), more].concat(), &voices, &Loudness::default()).len();
        assert_eq!(all(words_from(4100, 300, "Thank you.")), 1);
        assert_eq!(all(words_from(1500, 100, "Subtitles made by the community of this video.")), 1);
        // The voices miss a short one now and then.
        assert_eq!(all(words_from(2200, 300, "No way!")), 2);
    }

    /// V3: "Yes." went to whoever asked. Its print has to be clearly like somebody else's: one so short is shaky.
    #[test]
    fn a_short_reply_goes_to_who_it_clearly_sounds_like() {
        let words = [w(0, 2000, "Are you there?"), w(2000, 2300, "Yes."), w(5000, 7000, "I am here.")];
        let who_says = |print: [f32; 2]| {
            let mut prints = |ts: &[Turn]| ts.iter().map(|t| Some(match t.start_ms { 0 => vec![1.0, 0.0], 2000 => print.to_vec(), _ => vec![0.0, 1.0] })).collect();
            let out = speakers(&by_voice(vec![t(0, 2300, 0), t(5000, 7000, 1)], &words, &[], Some(2), &Loudness::default(), &mut prints));
            (out[1] == out[0], out[1] == out[2])
        };
        assert_eq!(who_says([0.2, 1.0]), (false, true));
        assert_eq!(who_says([1.0, 1.05]), (true, false));
    }

    /// The Mac test, 2 Jan: *Anatomy of a Murder* got a fourth character with three "Yes." and "Manion?". It came
    /// back here with words timed up to 0.3 s longer. The witness says them.
    #[test]
    fn the_same_word_over_and_over_is_not_a_person() {
        let said = ["Where were you that night?", "I was at home with him.", "Yes.", "And did you see him leave?", "Yes.", "Was anybody else there then?", "Yes.", "No one that I know of."];
        let words: Vec<Word> = said.iter().enumerate().flat_map(|(i, x)| {
            if *x == "Yes." { words_from(i as u64 * 3000, 800, x) } else { words_from(i as u64 * 3000, 400, x) }
        }).collect();
        // The lawyer, the witness, and a "Yes." that is a little like the witness.
        let mut prints = |ts: &[Turn]| ts.iter().map(|t| Some(match t.start_ms / 3000 { 0 | 3 | 5 => vec![1.0, 0.0, 0.0], 1 | 7 => vec![0.0, 1.0, 0.0], _ => vec![0.0, 0.4, 0.9] })).collect();
        let out = speakers(&by_voice(vec![t(0, 24_000, 0)], &words, &[], None, &Loudness::default(), &mut prints));
        let (lawyer, witness) = (out[0], out[1]);
        assert!(lawyer != witness);
        assert_eq!(out, [lawyer, witness, witness, lawyer, witness, lawyer, witness, witness]);
    }

    /// V4: a subtitle's dash is somebody else, not a letter of the line.
    #[test]
    fn a_dash_before_a_sentence_starts_a_line_and_is_left_out() {
        let words = [w(0, 100, "-"), w(100, 500, "Where are you?"), w(600, 700, "-"), w(700, 1000, "Here."), w(1100, 1500, "-Come in.")];
        let texts = |words: &[Word]| heard_as(words, &[t(0, 2000, 0)], &Loudness::default()).into_iter().map(|l| l.1).collect::<Vec<_>>();
        assert_eq!(texts(&words), ["Where are you?", "Here.", "Come in."]);
        assert_eq!(texts(&[w(0, 300, "Wait"), w(300, 400, "-"), w(400, 700, "what?")]), ["Wait - what?"]);
    }

    /// V5, V24: Japanese was one word, and had spaces between its letters.
    #[test]
    fn a_language_without_spaces_is_written_without_them_and_split_where_sentences_end() {
        let sentence = "今日はとても寒いので、家にいます。";
        let words: Vec<Word> = sentence.repeat(10).chars().enumerate().map(|(i, c)| w(i as u64 * 50, i as u64 * 50 + 50, &c.to_string())).collect();
        let lines = heard_as(&words, &[t(0, 9000, 0)], &Loudness::default());
        assert_eq!(lines.iter().map(|l| l.1.chars().count()).collect::<Vec<_>>(), [85, 85]);
        assert!(lines.iter().all(|l| l.1 == sentence.repeat(5)), "{lines:?}");
        assert_eq!(join(&["Hello", "谢", "谢", " you", "!"]), "Hello谢谢 you!");
    }

    /// V24: "Just'cause I hit" and "Change'em back".
    #[test]
    fn a_word_that_starts_with_a_mark_keeps_its_space() {
        assert_eq!(join(&["Just", "'cause", "...I", "hit", ",", "change", "'em", "."]), "Just 'cause ...I hit, change 'em.");
    }

    /// V6: with a number given, one person who talks a lot was two, and two quiet ones were one.
    #[test]
    fn a_number_of_people_never_splits_one_who_talks_a_lot_before_two_who_differ() {
        let who: Vec<u32> = [0, 1].repeat(10).into_iter().chain([2, 3]).collect();
        let (mut words, mut at) = (vec![], 0);
        for &p in &who {
            let ms = if p < 2 { 4000 } else { 600 };
            words.push(w(at, at + ms, "La."));
            at += ms;
        }
        let starts: Vec<u64> = words.iter().map(|w| w.start_ms).collect();
        // 0 and 1 are one person, at two moods: 0.85 alike.
        let mut prints = |ts: &[Turn]| -> Vec<Option<Vec<f32>>> {
            ts.iter().map(|t| Some(match who[starts.iter().position(|s| *s == t.start_ms).unwrap()] {
                0 => vec![1.0, 0.0, 0.0, 0.0], 1 => vec![0.85, 0.527, 0.0, 0.0], 2 => vec![0.0, 0.0, 1.0, 0.0], _ => vec![0.0, 0.0, 0.3, 0.954],
            })).collect()
        };
        let out = speakers(&by_voice(vec![t(0, at, 0)], &words, &[], Some(3), &Loudness::default(), &mut prints));
        assert!(out[..20].iter().all(|s| *s == out[0]), "{out:?}");
        assert!(out[20] != out[0] && out[21] != out[0] && out[20] != out[21], "{out:?}");
    }

    /// V7: two people were one line where Whisper wrote no marks.
    #[test]
    fn without_any_marks_a_pause_ends_a_sentence() {
        let mut words = words_from(0, 200, "so I went there and I saw him and he did not say a word");
        words.extend(words_from(3400, 200, "why would he say a word to you of all people out there"));
        let (voices, pause) = ([t(0, 3000, 0), t(3400, 5800, 1)], loud(6000, &[(3000, 3400)]));
        let right = [("v1", "so I went there and I saw him and he did not say a word".to_string()), ("v2", "why would he say a word to you of all people out there".to_string())];
        assert_eq!(heard_as(&words, &voices, &pause), right);
        // Also where a word is timed over the pause.
        words[14].end_ms = 3400;
        assert_eq!(heard_as(&words, &voices, &pause), right);
        // One voice was heard for both: each still gets a voice print of their own.
        words[14].end_ms = 3000;
        let starts = |loudness: &Loudness, words: &[Word]| said(words, &[t(0, 5800, 0)], loudness).iter().filter(|w| w.start == Start::Sentence).map(|w| w.word.start_ms).collect::<Vec<_>>();
        assert_eq!(starts(&Loudness::default(), &words), [0, 3400]);
        words[14].end_ms = 3400;
        assert_eq!(starts(&pause, &words), [0, 3400]);
        // A sentence of 20 words with its mark at the end stays whole.
        let long = words_from(0, 200, "so I went there and I saw him and he did not say a word to me or to her again.");
        assert_eq!(heard_as(&long, &[t(0, 4200, 0)], &loud(6000, &[(1000, 1350)])).len(), 1);
    }

    /// V8: what the next one said stayed with the one before where Whisper missed the end of the sentence.
    #[test]
    fn a_voice_that_changes_at_a_pause_ends_a_sentence_whisper_did_not() {
        let words = [words_from(0, 300, "I told you to go"), words_from(1900, 300, "who are you anyway.")].concat();
        assert_eq!(heard_as(&words, &[t(0, 1500, 0), t(1910, 3100, 1)], &Loudness::default()),
            [("v1", "I told you to go".to_string()), ("v2", "who are you anyway.".to_string())]);
        // The turns are off by a word or two more often than somebody says that little.
        let words = [words_from(0, 300, "I told you to go"), words_from(1900, 300, "right now.")].concat();
        assert_eq!(heard_as(&words, &[t(0, 1500, 0), t(1910, 2500, 1)], &Loudness::default()), [("v1", "I told you to go right now.".to_string())]);
    }

    /// V9, V18: recording started while somebody else still talked, and the room was added to the word's end, not the voice's.
    #[test]
    fn the_room_goes_0_3_s_into_somebody_elses_speech_and_starts_where_the_voice_ends() {
        let line = |id: &str, who: &str, a: u64, b: u64| Line { id: named(id), character: Some(named(who)), start_ms: a, end_ms: b, text: String::new() };
        let s = Script { characters: vec![], lines: vec![line("a", "x", 2000, 4000), line("b", "y", 4100, 6000), line("c", "x", 9000, 9500)] };
        let p = super::pad(s, &vec![(named("c"), 9000, 9900)], 20_000);
        assert_eq!(p.lines.iter().map(|l| (l.start_ms, l.end_ms)).collect::<Vec<_>>(), [(1000, 4400), (3700, 7000), (8000, 10_900)]);
    }

    /// V10: a word is timed up to the next one, over a jingle too.
    #[test]
    fn a_word_ends_where_its_voice_does_and_starts_where_it_does() {
        let times = |words: &[Word], voices: &[Turn]| {
            let none = Loudness::default();
            let s = super::script(&said(words, voices, &none), voices, voices, &none, &[], 60_000, &Rules::default(), &mut Counting(0));
            s.lines.iter().map(|l| (l.start_ms, l.end_ms)).collect::<Vec<_>>()
        };
        let voices = [t(0, 1000, 0), t(6000, 7000, 0)];
        assert_eq!(times(&[w(0, 500, "Good"), w(500, 5900, "morning."), w(6000, 7000, "Hello!")], &voices), [(0, 1000), (6000, 7000)]);
        assert_eq!(times(&[w(0, 1000, "Morning."), w(2000, 7000, "Hello!")], &voices), [(0, 1000), (6000, 7000)]);
        // The last word starts just after its voice ends, and runs on over the next one's.
        assert_eq!(times(&[w(0, 900, "Good"), w(1010, 6800, "morning.")], &voices), [(0, 1210)]);
    }

    /// V13: "I'm", "down" and "my jail." were three lines.
    #[test]
    fn an_unfinished_sentence_goes_on_after_a_short_pause_unless_somebody_else_spoke() {
        let none = Loudness::default();
        let words = [w(0, 500, "I'm"), w(1700, 2000, "down"), w(3900, 4500, "my jail.")];
        assert_eq!(heard_as(&words, &[t(0, 5000, 0)], &none).len(), 1);
        assert_eq!(heard_as(&[w(0, 500, "I'm"), w(2500, 2800, "down.")], &[t(0, 5000, 0)], &none).len(), 2, "after 2 s");
        assert_eq!(heard_as(&[w(0, 500, "I'm."), w(1700, 2000, "Down.")], &[t(0, 5000, 0)], &none).len(), 2, "a finished one");
        let between = [w(0, 500, "I'm"), w(600, 900, "What?"), w(1700, 2000, "down.")];
        let s = script(&between, &[t(0, 500, 0), t(600, 900, 1), t(1700, 2000, 0)], &[], 9000, &Rules::default(), &mut Counting(0));
        assert_eq!(s.lines.len(), 3);
    }

    /// V14: "Mr." counted as the end of a sentence for who speaks.
    #[test]
    fn a_shortened_word_keeps_the_sentence_with_who_started_it() {
        let words = words_from(0, 400, "This is Mr. Smith speaking.");
        assert_eq!(heard_as(&words, &[t(0, 1210, 0), t(1210, 2000, 1)], &Loudness::default()), [("v1", "This is Mr. Smith speaking.".to_string())]);
    }

    /// V15: dots over silence were a line.
    #[test]
    fn marks_alone_are_no_line() {
        let words = [w(0, 500, "Fine."), w(8000, 9000, "..."), w(9000, 9500, "."), w(20_000, 20_500, "♪")];
        assert_eq!(heard_as(&words, &[], &Loudness::default()).iter().map(|l| l.1.as_str()).collect::<Vec<_>>(), ["Fine."]);
    }

    /// V17: the cut between two lines of one person fell on the next one's first word.
    #[test]
    fn two_lines_of_one_person_part_at_the_pause_between_them() {
        let words = [words_from(0, 400, &["la"; 30].join(" ")), words_from(12_000, 400, &["la"; 30].join(" "))].concat();
        let words: Vec<Word> = words.into_iter().enumerate().map(|(i, x)| if i % 30 == 29 { Word { text: "la.".into(), ..x } } else { x }).collect();
        let (sound, voices) = (loud(25_000, &[(11_700, 12_200)]), [t(0, 24_000, 0)]);
        let s = super::script(&said(&words, &voices, &sound), &voices, &voices, &sound, &[], 25_000, &Rules::default(), &mut Counting(0));
        assert_eq!(s.lines.len(), 2);
        let (end, start) = (s.lines[0].end_ms, s.lines[1].start_ms);
        assert!((11_650..=11_800).contains(&end) && (11_990..=12_000).contains(&start), "{end} {start}");
    }

    /// V19: a line of more letters than the editor saves could never be saved.
    #[test]
    fn a_line_never_has_more_letters_than_the_editor_saves() {
        let words = words_from(0, 20, &["many"; 300].join(" "));
        for line_letters in [None, Some(120)] {
            let rules = Rules { line_letters, line_ms: 600_000, ..Rules::default() };
            let s = script(&words, &[t(0, 6000, 0)], &[], 10_000, &rules, &mut Counting(0));
            assert!(s.lines.len() > 1 && s.lines.iter().all(|l| l.text.chars().count() <= LINE_TEXT_MAX), "{line_letters:?}");
            assert_eq!(s.lines.iter().map(|l| l.text.split(' ').count()).sum::<usize>(), 300);
        }
    }

    /// V26: Polish tags were read out as words, and a tag stuck to a word was part of it.
    #[test]
    fn tags_in_polish_and_ones_stuck_to_a_word_are_sounds() {
        use SoundKind::*;
        for (tag, kind) in [("(śmiech)", Laugh), ("[wzdycha]", Sigh), ("*płacze*", Cry), ("(krzyki)", Scream), ("(jęk)", Groan), ("[dyszy]", Gasp), ("(grunts)", Groan), ("(shouting)", Scream)] {
            assert_eq!(SoundKind::from_tag(tag), Some(kind), "{tag}");
        }
        assert_eq!(SoundKind::from_tag("[Muzyka]"), None);
        let (words, sounds) = split_sounds(&[w(0, 500, "Hey!(laughs)"), w(500, 900, "(screaming)Help!"), w(900, 1000, "me(n)")]);
        assert_eq!(words.iter().map(|w| w.text.as_str()).collect::<Vec<_>>()[..2], ["Hey!", "Help!"]);
        assert_eq!(sounds.iter().map(|s| s.kind).collect::<Vec<_>>(), [Laugh, Scream]);
    }
}
