//! SpeechToText with whisper.cpp (through whisper-rs). Nothing of whisper-rs
//! leaves this crate: the app sees words with their times.

use letsdubit_core::detect::{no_spaces, stuck, Word};
use letsdubit_core::ports::{Language, Progress, SpeechToText};
use letsdubit_core::wav::read_mono16;
use letsdubit_core::work::watched;
use std::ffi::c_void;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use whisper_rs::{DtwMode, DtwModelPreset, DtwParameters, FullParams, SamplingStrategy, WhisperContext, WhisperContextParameters};

/// The model file is read each time, so a fresh download is picked up.
pub struct Whisper {
    model: PathBuf,
}

impl Whisper {
    pub fn new(model: impl Into<PathBuf>) -> Self {
        Self { model: model.into() }
    }
}

fn fail(what: &str, e: impl std::fmt::Display) -> io::Error {
    io::Error::other(format!("{what}: {e}"))
}

/// whisper.cpp asks this between steps; `flag` points at the watch's stop flag.
unsafe extern "C" fn abort_when_stopped(flag: *mut c_void) -> bool {
    // SAFETY: set up in `words`, where the flag outlives the run.
    !flag.is_null() && unsafe { &*(flag as *const AtomicBool) }.load(Ordering::Relaxed)
}

/// One token: its text (a leading space starts a word) and when DTW heard it. It may start or end halfway a letter
/// (DUB-154), so it's text only once it's joined to the next.
struct Piece {
    text: Vec<u8>,
    at: i64,
    seg_end: i64,
}

/// Tokens into words. A word starts at its first token and ends where the next
/// word starts, or with its segment. In a language without spaces each letter is
/// a word (DUB-215): all that is said in a video was one.
fn join_words(pieces: &[Piece]) -> Vec<Word> {
    // Each run of pieces up to the next space, and where in its text each piece starts.
    let mut runs: Vec<(Vec<u8>, Vec<(usize, &Piece)>)> = vec![];
    for p in pieces {
        if p.text.starts_with(b" ") || runs.is_empty() {
            runs.push((vec![], vec![]));
        }
        if let Some((text, at)) = runs.last_mut() {
            at.push((text.len(), p));
            text.extend(&p.text);
        }
    }
    let mut words: Vec<(i64, i64, String)> = vec![];
    for (bytes, at) in &runs {
        // A letter that can't be read would move the ones after it: the word stays whole then.
        let text = String::from_utf8_lossy(bytes);
        let mut starts = if text.len() == bytes.len() { letter_starts(&text) } else { vec![] };
        starts.insert(0, 0);
        for (k, &from) in starts.iter().enumerate() {
            let piece = at.iter().rev().find(|(start, _)| *start <= from).map_or(at[0].1, |x| x.1);
            if let Some(last) = words.last_mut() {
                last.1 = last.1.min(piece.at.max(last.0));
            }
            words.push((piece.at, piece.seg_end, text[from..starts.get(k + 1).copied().unwrap_or(text.len())].to_string()));
        }
    }
    words
        .into_iter()
        .map(|(a, b, text)| {
            // Only a letter that needs no space before it keeps the one it has.
            let needs = !text.trim_start().starts_with(no_spaces);
            Word { start_ms: ms(a), end_ms: ms(b.max(a)), text: (if needs { text.trim() } else { text.trim_end() }).to_string() }
        })
        .filter(|w| !w.text.trim().is_empty())
        .collect()
}

/// `words` with what is from `from` to `to` replaced by `again`, timed from `from`. Kept when that's nothing, or stuck too.
fn in_place_of(words: Vec<Word>, (from, to): (u64, u64), again: Vec<Word>) -> Vec<Word> {
    if again.is_empty() || !stuck(&again).is_empty() {
        return words;
    }
    let again = again.into_iter().map(|w| Word { start_ms: w.start_ms + from, end_ms: w.end_ms + from, ..w });
    let (before, rest): (Vec<Word>, Vec<Word>) = words.into_iter().partition(|w| w.start_ms < from);
    before.into_iter().chain(again).chain(rest.into_iter().filter(|w| w.start_ms >= to)).collect()
}

/// Where a new word starts inside a text without spaces: at each letter of a language that has none, and at a letter of
/// another one or a number after it. Marks stay with the letter before them, opening ones with the one after.
fn letter_starts(text: &str) -> Vec<usize> {
    // Vowel signs, tones and long sounds belong to the letter before.
    let sign = |c: char| {
        matches!(c, '\u{0E31}' | '\u{0E34}'..='\u{0E3A}' | '\u{0E47}'..='\u{0E4E}' | '\u{0EB1}' | '\u{0EB4}'..='\u{0EBC}' | '\u{0EC8}'..='\u{0ECE}' | '\u{102B}'..='\u{103E}' | '\u{17B4}'..='\u{17D3}' | '\u{3099}'..='\u{309C}' | 'ー')
    };
    let opens = |c: char| matches!(c, '「' | '『' | '（' | '《' | '“' | '(');
    let mut starts = vec![];
    // The last letter, and whether an opening mark came after it.
    let (mut last, mut open) = (None::<char>, false);
    for (i, c) in text.char_indices() {
        let letter = (c.is_alphanumeric() || no_spaces(c)) && !sign(c);
        let new = !open && (letter || opens(c)) && last.is_some_and(|l| no_spaces(l) || no_spaces(c));
        if new {
            starts.push(i);
        }
        open = opens(c) || open && !letter;
        last = if letter { Some(c) } else { last };
    }
    starts
}

/// The text Whisper starts from: tags in it nudge it to write laughs and sighs down too (DUB-30).
const PROMPT: &str = "(sighs) Well... (laughs) Oh!";

/// Whisper times are in hundredths of a second.
fn ms(t: i64) -> u64 {
    t.max(0) as u64 * 10
}

/// whisper.cpp's names are lower case: "haitian creole" is Haitian Creole.
fn capitals(name: &str) -> String {
    name.split(' ').map(|w| w[..1].to_uppercase() + &w[1..]).collect::<Vec<_>>().join(" ")
}

impl SpeechToText for Whisper {
    /// The ones large-v3 models know, which is all of whisper.cpp's list.
    fn languages(&self) -> Vec<Language> {
        (0..=whisper_rs::get_lang_max_id())
            .filter_map(|id| Some(Language { code: whisper_rs::get_lang_str(id)?.into(), name: capitals(whisper_rs::get_lang_str_full(id)?) }))
            .collect()
    }

    fn words(&self, wav: &Path, language: Option<&str>, progress: Progress) -> io::Result<Vec<Word>> {
        // whisper.cpp writes a lot to the console; this sends it to `log`, which the app doesn't show.
        whisper_rs::install_logging_hooks();
        let (samples, rate) = read_mono16(wav)?;
        if rate != 16_000 {
            return Err(io::Error::new(io::ErrorKind::InvalidData, format!("the sound is {rate} Hz, not 16000")));
        }
        let model = self.model.clone();
        let language = language.unwrap_or("auto").to_string();
        watched(
            move |watch| {
                // DTW times each token from the model's attention: far closer to when
                // a word is said than whisper's own timestamps, which put the first
                // word of a sentence at the end of the one before.
                let mut cp = WhisperContextParameters::default();
                cp.dtw_parameters(DtwParameters { mode: DtwMode::ModelPreset { model_preset: DtwModelPreset::LargeV3Turbo }, ..Default::default() });
                let ctx = WhisperContext::new_with_params(&model, cp).map_err(|e| fail("can't load the speech model", e))?;
                let mut state = ctx.create_state().map_err(|e| fail("can't start the speech model", e))?;
                // The words in `samples`; `again` is without the text before, and doesn't count as progress.
                let mut hear = |samples: &[f32], language: &str, again: bool| -> io::Result<(Vec<Word>, String)> {
                    let mut p = FullParams::new(SamplingStrategy::Greedy { best_of: 1 });
                    p.set_language(Some(language));
                    p.set_n_threads(std::thread::available_parallelism().map_or(4, |n| n.get()).min(8) as i32);
                    p.set_token_timestamps(true);
                    // Laughs and sighs are non-speech tags: let Whisper write them (DUB-30).
                    p.set_suppress_nst(false);
                    if again {
                        p.set_n_max_text_ctx(0);
                    } else {
                        p.set_initial_prompt(PROMPT);
                        let w = watch.clone();
                        p.set_progress_callback_safe(move |n: i32| w.set(n.clamp(0, 99) as u8));
                    }
                    p.set_print_progress(false);
                    p.set_print_realtime(false);
                    p.set_print_special(false);
                    p.set_print_timestamps(false);
                    // Not set_abort_callback_safe: in whisper-rs 0.16 it reads its closure as the
                    // wrong type, so whisper.cpp stopped at random with "Error code: -6".
                    // SAFETY: `watch` outlives `state.full`, which is the only caller.
                    unsafe {
                        p.set_abort_callback(Some(abort_when_stopped));
                        p.set_abort_callback_user_data(watch.stop_flag() as *const AtomicBool as *mut c_void);
                    }
                    let ran = state.full(p, samples);
                    if watch.stopped() {
                        return Err(io::ErrorKind::Interrupted.into());
                    }
                    ran.map_err(|e| fail("can't write down the words", e))?;
                    let eot = ctx.token_eot();
                    let mut pieces = vec![];
                    for seg in state.as_iter() {
                        let end = seg.end_timestamp();
                        for i in 0..seg.n_tokens() {
                            let Some(tok) = seg.get_token(i) else { continue };
                            if tok.token_id() >= eot {
                                continue; // timestamps and other special tokens
                            }
                            let text = tok.to_bytes().map_err(|e| fail("can't read a word", e))?.to_vec();
                            pieces.push(Piece { text, at: tok.token_data().t_dtw, seg_end: end });
                        }
                    }
                    let spoken = whisper_rs::get_lang_str(state.full_lang_id_from_state()).unwrap_or(language).to_string();
                    Ok((join_words(&pieces), spoken))
                };
                let (mut words, spoken) = hear(&samples, &language, false)?;
                // Each window starts from the text before it, and that text can feed on itself: one sentence over and
                // over, in place of what is said (DUB-215). Without it all through, sentences and full stops go missing.
                for (from, to) in stuck(&words) {
                    let at = |ms: u64| (ms.min(u64::MAX / 16) as usize * 16).min(samples.len());
                    let (again, _) = hear(&samples[at(from)..at(to)], &spoken, true)?;
                    words = in_place_of(words, (from, to), again);
                }
                watch.set(100);
                Ok(words)
            },
            progress,
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tokens_join_into_words_that_end_where_the_next_starts() {
        let p = |text: &str, at: i64| Piece { text: text.into(), at, seg_end: 300 };
        let w = join_words(&[p(" Hel", 10), p("lo", 20), p(",", 25), p(" there", 120), p(" ", 200)]);
        assert_eq!(w.iter().map(|w| (w.start_ms, w.end_ms, w.text.as_str())).collect::<Vec<_>>(), [(100, 1200, "Hello,"), (1200, 2000, "there")]);
    }

    /// DUB-154: a letter in two tokens was two �. The model has no token for Ą, Ć, Ę, Ń and Ź, and has Ł, Ś and Ż only after a space.
    #[test]
    fn a_letter_in_two_tokens_stays_whole() {
        let p = |text: &[u8], at: i64| Piece { text: text.into(), at, seg_end: 300 };
        let w = join_words(&[p(b" \xc5", 10), p(b"\xb9le", 20), p(b" \xc4", 30), p(b"\x86wicz\xc4\x99", 40), p(b"\xe8", 50), p(b"\xb0\xa2\xe8", 60), p(b"\xb0\xa2", 70)]);
        assert_eq!(w.iter().map(|w| (w.start_ms, w.end_ms, w.text.as_str())).collect::<Vec<_>>(), [(100, 300, "Źle"), (300, 500, "Ćwiczę"), (500, 600, "谢"), (600, 3000, "谢")]);
    }

    /// DUB-215: all that was said in Japanese was one word, so one line for one person however long.
    #[test]
    fn each_letter_of_a_language_without_spaces_is_a_word_with_its_marks() {
        let p = |text: &str, at: i64| Piece { text: text.into(), at, seg_end: 300 };
        let w = join_words(&[p("学校", 10), p("。「", 20), p("ラー", 30), p("50", 40), p("円", 50), p(" ok", 60), p(" 谢", 70)]);
        assert_eq!(w.iter().map(|w| (w.start_ms, w.end_ms, w.text.as_str())).collect::<Vec<_>>(),
            [(100, 100, "学"), (100, 200, "校。"), (200, 400, "「ラー"), (400, 500, "50"), (500, 600, "円"), (600, 700, "ok"), (700, 3000, " 谢")]);
    }

    /// DUB-215: what is heard the second time replaces the stretch where Whisper repeated itself, unless it's no better.
    #[test]
    fn a_stretch_heard_again_replaces_only_itself() {
        let w = |at: u64, text: &str| Word { start_ms: at, end_ms: at + 100, text: text.into() };
        let words = || vec![w(0, "Hello."), w(1000, "Go."), w(1000, "Go."), w(5000, "Bye.")];
        let texts = |again: Vec<Word>| in_place_of(words(), (900, 5000), again).iter().map(|w| (w.start_ms, w.text.clone())).collect::<Vec<_>>();
        assert_eq!(texts(vec![w(100, "No"), w(300, "way.")]), [(0, "Hello.".into()), (1000, "No".into()), (1200, "way.".into()), (5000, "Bye.".to_string())]);
        assert_eq!(texts(vec![]).len(), 4);
        let stuck_too: Vec<Word> = ["Go", "away", "now."].repeat(3).into_iter().map(|x| w(100, x)).collect();
        assert_eq!(texts(stuck_too).len(), 4);
    }

    /// DUB-135 (Jakub, 25 Dec: "should contain all model's supported language").
    #[test]
    fn every_language_of_the_model_is_there_with_its_name() {
        let all = Whisper::new("").languages();
        assert_eq!(all.len(), 100);
        let name = |code: &str| all.iter().find(|l| l.code == code).map(|l| l.name.as_str());
        assert_eq!((name("pl"), name("ht"), name("yue")), (Some("Polish"), Some("Haitian Creole"), Some("Cantonese")));
    }

    #[test]
    fn abort_follows_the_stop_flag() {
        let flag = AtomicBool::new(false);
        let p = &flag as *const AtomicBool as *mut c_void;
        assert!(!unsafe { abort_when_stopped(p) });
        flag.store(true, Ordering::Relaxed);
        assert!(unsafe { abort_when_stopped(p) });
        assert!(!unsafe { abort_when_stopped(std::ptr::null_mut()) });
    }

    /// DUB-30 (Jakub, 17 Dec: "weren't you supposed to use the whisper for this?"): Whisper writes laughs and sighs.
    #[test]
    fn whisper_may_write_sound_tags_and_is_nudged_to() {
        let src = include_str!("lib.rs");
        assert!(src.contains(&["set_suppress_nst(", "false)"].concat()), "non-speech tags are not suppressed");
        assert!(src.contains(&["set_initial_prompt(", "PROMPT)"].concat()));
        assert!(PROMPT.contains("(laughs)") && PROMPT.contains("(sighs)"), "{PROMPT}");
    }

    /// Regression: whisper-rs 0.16's set_abort_callback_safe casts its closure to the
    /// wrong type, so Find lines failed with "Generic whisper error ... -6".
    #[test]
    fn does_not_use_the_broken_safe_abort_callback() {
        let src = include_str!("lib.rs");
        let call = ["set_abort_callback", "_safe("].concat();
        assert!(!src.contains(&call));
    }
}
