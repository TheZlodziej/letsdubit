//! The original voices as takes (DUB-56): where each character really speaks, each line's own voice kept in the
//! project, and which of two voices split out of an overlap is whose. The model work is `ports::Separator`.

use crate::clip::{first_ms, joined};
use crate::fir::{band_pass, Fir};
use crate::id::Id;
use crate::ports::{Media, Progress, ProjectStore, Separator, Speakers, TwoVoices};
use crate::script::{Line, Script};
use crate::detect::{Turn, LINE_PAD_MS};
use crate::wav::{encode_mono16, mixed_down, read_mono16, read_pcm16, write_pcm16, WavReader, WavWriter};
use std::io;
use std::path::{Path, PathBuf};

/// Each found line's speech: (line id, from, to), before the line was made longer to dub.
pub type Speech = Vec<(Id, u64, u64)>;

/// Made files, next to the playback copy; cut along with the video (`kept`, DUB-111).
pub const SPEECH_FILE: &str = "speech.txt";
/// The video's whole sound at 16 kHz mono, made to find the lines.
pub const SOUND16_FILE: &str = "speech.wav";
pub const VOICES_FILE: &str = "voices.wav";
pub const BACKGROUND_FILE: &str = "background.wav";
/// The folder of the original takes (DUB-56): each line's own voice, kept with the project.
pub const TAKES_DIR: &str = "original";
const INDEX_FILE: &str = "index.txt";
/// The overlaps whose two voices weren't told apart: `<line>\t<line>\t<from>\t<to>` a row.
const UNSURE_FILE: &str = "unsure.txt";
/// Takes fade in and out this long, so nothing clicks where one starts.
pub const FADE_MS: u64 = 5;
/// Lines spoken at once for less than this share the sound instead of being split.
pub const SPLIT_MIN_MS: u64 = 200;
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
            Some((Id::parse(id)?, a, b))
        })
        .collect()
}

/// The lines' times as they were found, before `detect::pad`.
pub fn found(script: &Script) -> Speech {
    script.lines.iter().map(|l| (l.id, l.start_ms, l.end_ms)).collect()
}

/// The saved spans of a project; none when its lines weren't found for it.
pub fn load(store: &impl ProjectStore, id: &str) -> Speech {
    std::fs::read_to_string(store.cache_path(id, SPEECH_FILE)).map(|t| from_text(&t)).unwrap_or_default()
}

/// The first row of a `SPEECH_FILE` whose spans go out to where the voices are heard ([`hear`]).
const HEARD: &str = "heard";

/// Whether the project's spans go out to where the voices are heard; until DUB-127 they were the words' times.
pub fn is_heard(store: &impl ProjectStore, id: &str) -> bool {
    std::fs::read_to_string(store.cache_path(id, SPEECH_FILE)).is_ok_and(|t| t.lines().next() == Some(HEARD))
}

/// [`to_text`] of spans that go out to where the voices are heard.
pub fn heard_text(speech: &Speech) -> String {
    format!("{HEARD}\n{}", to_text(speech))
}

/// How much further than its turn a voice is taken to be heard: a turn's ends are a few hundredths off.
const TURN_PAD_MS: u64 = 50;
/// How far from a character's turns their words may be timed and still be said in them.
const TURN_SLACK_MS: u64 = 200;
/// How long a line goes on past its character's last turn when its end was missed by the turns: words are timed up to
/// 350 ms off.
const MISSED_MS: u64 = 400;

fn shared(a: (u64, u64), b: (u64, u64)) -> u64 {
    a.1.min(b.1).saturating_sub(a.0.max(b.0))
}

/// Which character each turn is, from when each is `said` to speak: who says most in it, counting how much of what they
/// say is in this voice, so that a few words over someone's long line aren't taken for theirs. One nobody speaks in is
/// whoever has most of that voice's other turns.
fn whose(script: &Script, turns: &[Turn], said: &[(Option<Id>, u64, u64)]) -> Vec<Option<Id>> {
    let says = |c: &Id, t: &Turn| said.iter().filter(|s| s.0 == Some(*c)).map(|s| shared((s.1, s.2), (t.start_ms, t.end_ms))).sum::<u64>();
    // Of everything a character says, the thousandths in each voice.
    let of_voice = |c: &Id, voice: u32| {
        let all = said.iter().filter(|s| s.0 == Some(*c)).map(|s| s.2.saturating_sub(s.1)).sum::<u64>().max(1);
        turns.iter().filter(|t| t.speaker == voice).map(|t| says(c, t)).sum::<u64>() * 1000 / all
    };
    let most = |much: &dyn Fn(&Id) -> u64| script.characters.iter().map(|c| (much(&c.id), c.id)).filter(|m| m.0 > 0).max_by_key(|m| m.0).map(|m| m.1);
    turns.iter().map(|t| most(&|c| says(c, t) * of_voice(c, t.speaker)).or_else(|| most(&|c| of_voice(c, t.speaker)))).collect()
}

/// The found spans, out to where the turn of voice around their first and last word starts and ends (DUB-127). Words are
/// timed late, by up to 350 ms at the start of a line, and never at the same time as another's, so where two people
/// talk at once a span missed the overlap. A span goes into another character's only where both are heard, and at most
/// half the way to the same character's next line.
pub fn heard(script: &Script, speech: &Speech, turns: &[Turn]) -> Speech {
    let of = |id: &Id| script.lines.iter().find(|l| l.id == *id).and_then(|l| l.character);
    let said: Vec<(Option<Id>, u64, u64)> = speech.iter().map(|(id, a, b)| (of(id), *a, *b)).collect();
    let turns: Vec<(Id, u64, u64)> = turns.iter().zip(whose(script, turns, &said)).filter_map(|(t, who)| Some((who?, t.start_ms, t.end_ms))).collect();
    // The parts of a line's span where its character has no turn: nobody else is heard there.
    let alone = |&(who, a, b): &(Option<Id>, u64, u64)| {
        let own = turns.iter().filter(|t| Some(t.0) == who).map(|t| (t.1.saturating_sub(TURN_SLACK_MS), t.2 + TURN_SLACK_MS)).collect();
        let (mut out, mut from) = (Vec::new(), a);
        for (s, e) in joined(own) {
            if s > from && from < b {
                out.push((from, s.min(b)));
            }
            from = from.max(e);
        }
        if from < b {
            out.push((from, b));
        }
        out
    };
    let widened = |n: usize| {
        let (id, (who, a, b)) = (speech[n].0, said[n]);
        let own = || turns.iter().filter(|t| Some(t.0) == who);
        let mut from = own().filter(|t| t.1 <= a && a < t.2).map(|t| t.1.saturating_sub(TURN_PAD_MS)).min().unwrap_or(a).min(a);
        let mut to = own().filter(|t| t.1 < b && b <= t.2).map(|t| t.2 + TURN_PAD_MS).max().unwrap_or(b).max(b);
        for (_, other) in said.iter().enumerate().filter(|(k, _)| *k != n) {
            if other.0 == who {
                if other.1 < a {
                    from = from.max(if other.2 < a { (other.2 + a) / 2 } else { a });
                }
                if other.2 > b {
                    to = to.min(if other.1 > b { (b + other.1) / 2 } else { b });
                }
                continue;
            }
            for (s, e) in alone(other) {
                if s < a {
                    from = from.max(e.min(a));
                }
                if e > b {
                    to = to.min(s.max(b));
                }
            }
        }
        (id, from, to)
    };
    (0..speech.len()).map(widened).collect()
}

/// A line's edges without [`crate::detect::pad`]'s room, `None` where how much was added can't be told: at the video's
/// start, and where two lines of the character meet half way.
fn without_room(script: &Script, l: &Line) -> (Option<u64>, Option<u64>) {
    let meets = |edge: fn(&Line) -> u64, at: u64| script.lines.iter().any(|o| o.id != l.id && o.character == l.character && edge(o).abs_diff(at) <= 1);
    let from = (l.start_ms > 0 && !meets(|o| o.end_ms, l.start_ms)).then_some(l.start_ms + LINE_PAD_MS);
    let to = (!meets(|o| o.start_ms, l.end_ms)).then_some(l.end_ms.saturating_sub(LINE_PAD_MS));
    // One shorter than its room is as the host made it.
    if from.unwrap_or(l.start_ms) < to.unwrap_or(l.end_ms) { (from, to) } else { (Some(l.start_ms), Some(l.end_ms)) }
}

/// Who says each line, and when without its room.
fn cores(script: &Script) -> Vec<(Option<Id>, u64, u64)> {
    let core = |l: &Line| {
        let (from, to) = without_room(script, l);
        (l.character, from.unwrap_or(l.start_ms), to.unwrap_or(l.end_ms))
    };
    script.lines.iter().map(core).collect()
}

/// Where each line is spoken in a project that has no saved spans, as one from before DUB-56 or without found lines: the
/// line without [`crate::detect::pad`]'s room, out to its character's turns of voice in it. A line none is found in has no
/// span, so it's taken whole as before.
pub fn guessed(script: &Script, turns: &[Turn]) -> Speech {
    let edges = |l: &Line| without_room(script, l);
    let said = cores(script);
    let whose = whose(script, turns, &said);
    let of = |(l, core): (&Line, &(Option<Id>, u64, u64))| {
        // Not the end of what is said before the line, or the start of what comes after.
        let mine = |t: (u64, u64)| shared((core.1, core.2), t) > 0 || shared((l.start_ms, l.end_ms), t) * 2 > t.1 - t.0;
        let own: Vec<(u64, u64)> = turns.iter().zip(&whose).filter(|(_, who)| l.character.is_some() && **who == l.character).map(|(t, _)| (t.start_ms, t.end_ms)).filter(|t| mine(*t)).collect();
        if own.is_empty() {
            return None;
        }
        let (from, to) = edges(l);
        let from = own.iter().map(|t| t.0).chain(from).min().unwrap_or(l.start_ms).max(l.start_ms);
        let to = own.iter().map(|t| t.1).chain(to).max().unwrap_or(l.end_ms).min(l.end_ms);
        Some((l.id, from, to))
    };
    script.lines.iter().zip(&said).filter_map(of).collect()
}

/// [`guessed`] spans, brought out by [`heard`], with the ends that no turn has. A line's last words can be in the turn of
/// whoever talks next, when that turn began before them. The host may have left the line less than the room, so its span
/// goes to the line's own end then. The next line's stays: the two voices are told apart there. Only an end, and only
/// with such a turn over it: a span brought out anywhere else reached into the line before and let dubbed voices back.
/// (Saul at 1:16, 25 Dec: Clifford's "far" was only in Saul's next line, so it was heard with Clifford dubbed.)
pub fn with_missed_ends(script: &Script, speech: &Speech, turns: &[Turn]) -> Speech {
    let said = cores(script);
    let whose = whose(script, turns, &said);
    let end = |&(id, from, to): &(Id, u64, u64)| {
        let Some(l) = script.lines.iter().find(|l| l.id == id) else { return (id, from, to) };
        let Some(end) = without_room(script, l).1.filter(|end| *end == to) else { return (id, from, to) };
        let of = |c: Option<Id>| turns.iter().zip(&whose).filter(move |(_, who)| c.is_some() && **who == c).map(|(t, _)| (t.start_ms, t.end_ms));
        let Some(last) = of(l.character).filter(|t| shared(*t, (from, to)) > 0).map(|t| t.1).max().filter(|last| last + MISSED_MS < end) else { return (id, from, to) };
        // The next line, of someone whose turn goes on from before those words to after them, begins in this one's room.
        let next = said.iter().zip(&script.lines).any(|(o, line)| o.0 != l.character && o.1 > end && line.start_ms < l.end_ms && of(o.0).any(|t| t.0 < last && t.1 > l.end_ms));
        (id, from, if next { l.end_ms } else { to })
    };
    speech.iter().map(end).collect()
}

/// Brings the saved spans of a project from before DUB-127 out to where the voices are heard, and finds them when it has
/// none. Its lines stay as they are.
pub fn hear(store: &impl ProjectStore, media: &impl Media, speakers: &impl Speakers, id: &str, script: &Script, progress: Progress) -> io::Result<()> {
    if script.lines.is_empty() || is_heard(store, id) {
        return Ok(());
    }
    // Made again: old versions kept the one from before a cut.
    let wav = store.cache_path(id, SOUND16_FILE);
    media.speech(&store.proxy_path(id), &wav)?;
    let turns = speakers.turns(&wav, progress)?;
    let saved = load(store, id);
    let speech = if saved.is_empty() {
        with_missed_ends(script, &heard(script, &guessed(script, &turns), &turns), &turns)
    } else {
        heard(script, &saved, &turns)
    };
    std::fs::write(store.cache_path(id, SPEECH_FILE), heard_text(&speech))
}

/// Where the line's character speaks: its found span, kept inside the line. The whole line when it has none, and
/// out to an edge the host moved more than the padding past it.
pub fn span(line: &Line, speech: &Speech) -> (u64, u64) {
    let whole = (line.start_ms, line.end_ms);
    let Some(&(_, s, e)) = speech.iter().find(|x| x.0 == line.id) else { return whole };
    let from = if line.start_ms + LINE_PAD_MS < s { line.start_ms } else { s.max(line.start_ms) };
    let to = if e + LINE_PAD_MS < line.end_ms { line.end_ms } else { e.min(line.end_ms) };
    if from >= to {
        return whole;
    }
    // A word found as a sliver ("Yep." in 200 ms) is longer than that: give it SPAN_MIN_MS, inside the line
    // (Jakub, 20 Dec 21:13: "some voices are completely muted").
    let short = SPAN_MIN_MS.saturating_sub(to - from);
    let from = from.saturating_sub(short / 2).max(line.start_ms);
    let to = (to + short / 2).min(line.end_ms);
    (from, to)
}

/// The shortest a found span is taken to be.
pub const SPAN_MIN_MS: u64 = 600;

/// Over a line, the voices less than this much louder than the background (about 6 dB) means the split took some of
/// the line's speech for music (a voice in a jingle, a processed voice): it's moved back into the voices there. It was
/// 10 dB quieter, but Voc FT splits such a voice in two, half in each (Jakub, 21 Dec 00:58: "It didnt really mute all
/// of the lines for players": Dan's line, voices only 2.4 dB above the background).
pub const RECLAIM: f32 = 1.5;
/// Where the voices and the background are compared: speech's range only. Over the whole range the low notes of the
/// music under a line made it look as loud as the voice, and the music went into the voices (Jakub, 21 Dec 02:53,
/// One Tree Hill: "it also totally recognized music as part of the voice").
pub const RECLAIM_BAND: (f32, f32) = (300.0, 3_400.0);

/// Moves the background back into the voices over each line where the voices are much quieter than it
/// ([`RECLAIM`]), with `FADE_MS` fades, so the line's take holds what was said (Jakub, 20 Dec 21:13: "some voices
/// are completely muted even though line is detected well"). The two files still add up to the sound. The 16 kHz
/// voices are made again when anything moved. Returns whether it did.
pub fn reclaim(store: &impl ProjectStore, media: &impl Media, id: &str, script: &Script, speech: &Speech) -> io::Result<bool> {
    let (vpath, bpath) = (store.cache_path(id, VOICES_FILE), store.cache_path(id, BACKGROUND_FILE));
    let (Ok((mut voices, rate)), Ok((mut background, brate))) = (read_pcm16(&vpath), read_pcm16(&bpath)) else { return Ok(false) };
    if brate != rate || background.len() != voices.len() {
        return Ok(false);
    }
    let frames = voices.iter().chain(&background).map(Vec::len).min().unwrap_or(0);
    let at = |ms: u64| ((ms * rate as u64 / 1000) as usize).min(frames);
    let fade = (FADE_MS * rate as u64 / 1000) as usize;
    let mut moved = false;
    let filter = Fir::new(&band_pass(rate, 255, RECLAIM_BAND));
    for l in &script.lines {
        let (a, b) = span(l, speech);
        let (a, b) = (at(a), at(b));
        if b <= a {
            continue;
        }
        let rms = |ch: &[Vec<f32>]| speech_loud(ch, a, b, &filter);
        let (v, g) = (rms(&voices), rms(&background));
        if g <= 0.0 || v >= g * RECLAIM {
            continue;
        }
        moved = true;
        for (vc, bc) in voices.iter_mut().zip(background.iter_mut()) {
            for k in a..b {
                let w = ramp(k - a, b - a, fade.min((b - a) / 2));
                let part = bc[k] * w;
                vc[k] += part;
                bc[k] -= part;
            }
        }
    }
    if moved {
        write_pcm16(&vpath.with_extension("part.wav"), &voices, rate)?;
        write_pcm16(&bpath.with_extension("part.wav"), &background, rate)?;
        std::fs::rename(vpath.with_extension("part.wav"), &vpath)?;
        std::fs::rename(bpath.with_extension("part.wav"), &bpath)?;
        media.speech_of(&vpath, &store.cache_path(id, VOICES16_FILE))?;
    }
    Ok(moved)
}

/// Where only this character speaks, for their voice print: their spans minus everyone else's, in order.
pub fn alone(script: &Script, speech: &Speech, character: &Id) -> Vec<(u64, u64)> {
    let of = |mine: bool| script.lines.iter().filter(move |l| (l.character.as_ref() == Some(character)) == mine).map(|l| span(l, speech));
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

/// How alike two voice prints are: cosine similarity, 1 for the same.
pub fn alike(a: &[f32], b: &[f32]) -> f32 {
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

/// `Interrupted` once `progress` says to stop.
fn go_on(yes: bool) -> io::Result<()> {
    if yes { Ok(()) } else { Err(io::ErrorKind::Interrupted.into()) }
}

/// The voices and the background of the project's sound, made once: `VOICES_FILE`, `BACKGROUND_FILE`, `VOICES16_FILE`.
pub fn split(store: &impl ProjectStore, media: &impl Media, separator: &impl Separator, id: &str, progress: Progress) -> io::Result<()> {
    if is_split(store, id) {
        progress(100);
        return Ok(());
    }
    let path = |name: &str| store.cache_path(id, name);
    // Takes made from a split that is gone go with it.
    let _ = std::fs::remove_dir_all(path(TAKES_DIR));
    let (sound, voices, background) = (path("sound.wav"), path(VOICES_FILE), path(BACKGROUND_FILE));
    // Under other names until all three are whole, so a stopped split starts again.
    let part = |p: &Path| p.with_extension("part.wav");
    go_on(progress(0))?;
    media.sound(&store.proxy_path(id), &sound)?;
    // Silence, as of a video without sound, has nothing to split (DUB-124).
    let made = if crate::wav::is_silent(&sound) {
        [&voices, &background].into_iter().try_for_each(|to| std::fs::copy(&sound, part(to)).map(|_| ()))
    } else {
        separator.voices(&sound, &part(&voices), &part(&background), &mut |n| progress(n.min(99)))
    };
    let made = made.and_then(|()| media.speech_of(&part(&voices), &part(&path(VOICES16_FILE))));
    let _ = std::fs::remove_file(&sound);
    made?;
    for name in [BACKGROUND_FILE, VOICES16_FILE, VOICES_FILE] {
        std::fs::rename(part(&path(name)), path(name))?;
    }
    progress(100);
    Ok(())
}

/// One line's original voice, kept in the project: only its character, from `from_ms` to `to_ms` of the video.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct OriginalTake {
    pub line: Id,
    pub from_ms: u64,
    pub to_ms: u64,
    /// The character it was made for (`None` for a line nobody says).
    pub character: Option<Id>,
    pub file: PathBuf,
}

/// How loud `from..to` of the sound is in `filter`'s range, its channels taken together.
fn speech_loud(sound: &[Vec<f32>], from: usize, to: usize, filter: &Fir) -> f32 {
    loud(&sound.iter().flat_map(|channel| filter.run(channel, from, to)).collect::<Vec<_>>())
}

fn loud(samples: &[f32]) -> f32 {
    if samples.is_empty() { 0.0 } else { (samples.iter().map(|x| x * x).sum::<f32>() / samples.len() as f32).sqrt() }
}

/// What each line's take should be made from: its id, speech span and character, in the script's order.
fn wanted(script: &Script, speech: &Speech) -> Vec<(Id, u64, u64, Option<Id>)> {
    let of = |l: &Line| {
        let (from, to) = span(l, speech);
        (l.id, from, to, l.character)
    };
    script.lines.iter().map(of).collect()
}

/// The file in `TAKES_DIR` of one voice (`-a` or `-b`) split out of an overlap, for the span the split heard.
pub fn split_file((from, to): (u64, u64), voice: &str) -> String {
    format!("split-{from}-{to}{voice}.wav")
}

/// The span and the voice in a name [`split_file`] gave.
pub fn split_name(file: &str) -> Option<((u64, u64), &'static str)> {
    let name = file.strip_prefix("split-")?.strip_suffix(".wav")?;
    let (span, voice) = ["-a", "-b"].into_iter().find_map(|v| Some((name.strip_suffix(v)?, v)))?;
    let (from, to) = span.split_once('-')?;
    let span = (from.parse().ok()?, to.parse().ok()?);
    (span.0 + 2 * CONTEXT_MS <= span.1 || span.0 == 0).then_some((span, voice))
}

fn take_file(store: &impl ProjectStore, id: &str, n: usize) -> PathBuf {
    store.cache_path(id, TAKES_DIR).join(format!("{:03}.wav", n + 1))
}

/// An original take's loudness, `project::WAVEFORM_PER_SECOND` bytes a second, its channels mixed down (DUB-57:
/// each line's own voice drawn in the editor).
pub fn wave(take: &OriginalTake) -> io::Result<Vec<u8>> {
    let (channels, rate) = read_pcm16(&take.file)?;
    Ok(crate::wav::peaks(&mixed_down(&channels), rate, crate::project::WAVEFORM_PER_SECOND))
}

/// How loud the character of a line is between two times of the video, `project::WAVEFORM_PER_SECOND` bytes a second:
/// their original takes, silence between them. Empty when the line has no original take of theirs (DUB-128).
pub fn voice_wave(store: &impl ProjectStore, id: &str, line: &Id, character: &Id, from_ms: u64, to_ms: u64) -> Vec<u8> {
    const STEP_MS: u64 = 1000 / crate::project::WAVEFORM_PER_SECOND as u64;
    let mut takes = takes(store, id);
    takes.retain(|t| t.character.as_ref() == Some(character));
    if !takes.iter().any(|t| t.line == *line) {
        return vec![];
    }
    let mut out = vec![0; to_ms.saturating_sub(from_ms).div_ceil(STEP_MS) as usize];
    for t in takes.iter().filter(|t| t.from_ms < to_ms && t.to_ms > from_ms) {
        for (k, loud) in wave(t).unwrap_or_default().into_iter().enumerate() {
            let at = (t.from_ms + k as u64 * STEP_MS).checked_sub(from_ms).map(|ms| (ms / STEP_MS) as usize);
            if let Some(o) = at.and_then(|at| out.get_mut(at)) {
                *o = loud.max(*o);
            }
        }
    }
    out
}

/// The original takes the project holds, in the order they were made (`TAKES_DIR/index.txt`: one line per take,
/// `id<TAB>from<TAB>to<TAB>character`, the character empty for nobody; take n is `00n.wav`).
pub fn takes(store: &impl ProjectStore, id: &str) -> Vec<OriginalTake> {
    let text = std::fs::read_to_string(store.cache_path(id, TAKES_DIR).join(INDEX_FILE)).unwrap_or_default();
    text.lines()
        .enumerate()
        .filter_map(|(n, l)| {
            let mut parts = l.split('\t');
            let (line, from_ms, to_ms, character) = (parts.next()?, parts.next()?.parse().ok()?, parts.next()?.parse().ok()?, parts.next()?);
            Some(OriginalTake { line: Id::parse(line)?, from_ms, to_ms, character: Id::parse(character), file: take_file(store, id, n) })
        })
        .collect()
}

/// How loud the original voice of a line is (`level::speech`), for its takes to match (DUB-64): its original take
/// when the voices are split, else the video's sound where the line is spoken, made now if the project doesn't have it
/// (DUB-97). None when nobody is heard there, or the video has no sound.
pub fn loudness(store: &impl ProjectStore, media: &impl Media, id: &str, script: &Script, line: Id) -> Option<f32> {
    let l = script.lines.iter().find(|l| l.id == line)?;
    if let Some(t) = takes(store, id).into_iter().find(|t| t.line == line)
        && let Ok((channels, rate)) = read_pcm16(&t.file)
    {
        return crate::level::speech(&mixed_down(&channels), rate);
    }
    let (from, to) = span(l, &load(store, id));
    let wav = store.cache_path(id, SOUND16_FILE);
    if !wav.exists() {
        media.speech(&store.proxy_path(id), &wav).ok()?;
    }
    let (sound, rate) = crate::wav::read_mono16_span(&wav, from, to).ok()?;
    crate::level::speech(&sound, rate)
}

/// Whether every line has its original take, made for the speech and character it has now.
pub fn takes_made(store: &impl ProjectStore, id: &str, script: &Script, speech: &Speech) -> bool {
    let have = takes(store, id);
    have.iter().map(|t| (t.line, t.from_ms, t.to_ms, t.character)).collect::<Vec<_>>() == wanted(script, speech)
        && have.iter().all(|t| t.file.is_file())
}

/// Whether the project's voices match its lines (DUB-102): its sound is split and every line has its take. A project
/// without lines needs none.
pub fn voices_made(store: &impl ProjectStore, id: &str, script: &Script) -> bool {
    script.lines.is_empty() || (is_split(store, id) && takes_made(store, id, script, &load(store, id)))
}

/// Drops the split sound and the original takes, to make them all again from the video.
pub fn forget_voices(store: &impl ProjectStore, id: &str) {
    for name in [VOICES_FILE, BACKGROUND_FILE, VOICES16_FILE] {
        let _ = std::fs::remove_file(store.cache_path(id, name));
    }
    let _ = std::fs::remove_dir_all(store.cache_path(id, TAKES_DIR));
}

/// What a line's take holds where it and another line are spoken at once.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Part {
    /// The first or the second of the two voices split apart.
    A,
    B,
    /// Both voices, as they are.
    Both,
    /// Both voices at half level: with the other line's half they add up to what was there.
    Half,
    Nothing,
}

/// What two lines spoken at once each get, from which voice each one's character was picked as (`None`: that
/// character never speaks alone, so there's no print to pick by).
pub fn share(first: Option<Pick>, second: Option<Pick>) -> (Part, Part) {
    use Pick::*;
    match (first, second) {
        (Some(A), Some(A)) | (Some(B), Some(B)) => (Part::Half, Part::Half),
        (Some(A), _) | (_, Some(B)) => (Part::A, Part::B),
        (Some(B), _) | (_, Some(A)) => (Part::B, Part::A),
        // Only one voice is heard, and it isn't this line's.
        (Some(Neither), Some(Neither)) => (Part::Half, Part::Half),
        (Some(Neither), _) => (Part::Nothing, Part::Both),
        (_, Some(Neither)) => (Part::Both, Part::Nothing),
        _ => (Part::Half, Part::Half),
    }
}

/// What two lines that sound like the same of two voices get, from how alike each one's character is to the two: the
/// voice goes to the one it is, when it clearly isn't the other's. A few words say little of a voice, so theirs may
/// seem a bit like the wrong one (Saul, 25 Dec: Kevin's "No, no, no" over Saul's line took Saul's words with it).
fn settled(first: (f32, f32), second: (f32, f32)) -> (Part, Part) {
    // Which voice `mine` is surely like, and `theirs` seems like but isn't.
    let one = |mine: (f32, f32), theirs: (f32, f32)| {
        let whose = |m: f32, other: f32, t: f32| m >= SAME_VOICE && t < SAME_VOICE && m - other >= PICK_MARGIN && m - t >= PICK_MARGIN;
        if theirs.0 >= theirs.1 && whose(mine.0, mine.1, theirs.0) {
            Some(Part::A)
        } else if theirs.1 > theirs.0 && whose(mine.1, mine.0, theirs.1) {
            Some(Part::B)
        } else {
            None
        }
    };
    match (one(first, second), one(second, first)) {
        (Some(Part::A), _) | (_, Some(Part::B)) => (Part::A, Part::B),
        (Some(Part::B), _) | (_, Some(Part::A)) => (Part::B, Part::A),
        _ => (Part::Half, Part::Half),
    }
}

/// What `prepare` is doing.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Stage {
    Split,
    Takes,
}

/// Brings the project's original takes up to date: splits the sound if it isn't yet, and makes the takes again when
/// a line or its character changed. Runs when lines are found, when the host asks for it and before Export.
#[allow(clippy::too_many_arguments)]
pub fn prepare(
    store: &impl ProjectStore,
    media: &impl Media,
    separator: &impl Separator,
    speakers: &impl Speakers,
    id: &str,
    script: &Script,
    speech: &Speech,
    progress: &mut dyn FnMut(Stage, u8) -> bool,
) -> io::Result<()> {
    split(store, media, separator, id, &mut |n| progress(Stage::Split, n))?;
    if !takes_made(store, id, script, speech) {
        make_takes(store, media, separator, speakers, id, script, speech, &mut |n| progress(Stage::Takes, n))?;
    }
    Ok(())
}

/// 0 to 1 across `len` samples, rising and falling over `fade` samples at the ends.
fn ramp(i: usize, len: usize, fade: usize) -> f32 {
    let edge = i.min(len - 1 - i);
    if fade == 0 || edge >= fade { 1.0 } else { (edge + 1) as f32 / (fade + 1) as f32 }
}

/// Makes every line's original take from the split voices (`split` first): the voices over the line's speech, and
/// where another line is spoken at once, only this line's character (two speakers split apart, each given to the
/// line whose character's voice print it is more like). Kept in `TAKES_DIR` with the split of each overlap, so
/// making them again after the lines change only splits what's new. Files there that these takes don't use are deleted
/// (DUB-110).
#[allow(clippy::too_many_arguments)]
pub fn make_takes(
    store: &impl ProjectStore,
    media: &impl Media,
    separator: &impl Separator,
    speakers: &impl Speakers,
    id: &str,
    script: &Script,
    speech: &Speech,
    progress: Progress,
) -> io::Result<()> {
    let dir = store.cache_path(id, TAKES_DIR);
    std::fs::create_dir_all(&dir)?;
    let _ = std::fs::remove_file(dir.join(INDEX_FILE));
    let moved = reclaim(store, media, id, script, speech)?;
    if moved {
        // The voices changed under the old splits of overlaps: they're made again.
        for e in std::fs::read_dir(&dir)?.flatten() {
            if e.file_name().to_string_lossy().starts_with("split-") {
                let _ = std::fs::remove_file(e.path());
            }
        }
    }
    let (voices, rate) = read_pcm16(&store.cache_path(id, VOICES_FILE))?;
    let voices16 = store.cache_path(id, VOICES16_FILE);
    let (small, small_rate) = read_mono16(&voices16)?;
    let frames = voices[0].len();
    let at = |ms: u64| ((ms * rate as u64 / 1000) as usize).min(frames);
    let at16 = |ms: u64| ((ms * small_rate as u64 / 1000) as usize).min(small.len());
    let want = wanted(script, speech);
    let mut made: Vec<Vec<Vec<f32>>> = want.iter().map(|(_, a, b, _)| voices.iter().map(|c| c[at(*a)..at(*b)].to_vec()).collect()).collect();

    // Every two lines spoken at once.
    let mut overlaps = Vec::new();
    for i in 0..want.len() {
        for j in i + 1..want.len() {
            let (from, to) = (want[i].1.max(want[j].1), want[i].2.min(want[j].2));
            if from < to {
                overlaps.push((i, j, from, to));
            }
        }
    }
    // The two voices of each overlap, those not split before all at once (DUB-111).
    let mut prints: Vec<(Id, Option<Vec<f32>>)> = Vec::new();
    let mut new: Vec<TwoVoices> = Vec::new();
    let mut files: Vec<Option<TwoVoices>> = Vec::new();
    for &(i, j, from, to) in &overlaps {
        files.push(None);
        let (Some(first), Some(second)) = (want[i].3, want[j].3) else { continue };
        if first == second || to - from < SPLIT_MIN_MS {
            continue;
        }
        for character in [first, second] {
            if !prints.iter().any(|p| p.0 == character) {
                let mut spans = alone(script, speech, &character);
                first_ms(&mut spans, PRINT_MS);
                // Too little said alone gives no print: that character is then picked by the other's.
                let print = if spans.is_empty() { None } else { speakers.print(&voices16, &spans).ok() };
                prints.push((character, print));
            }
        }
        if !prints.iter().any(|p| (p.0 == first || p.0 == second) && p.1.is_some()) {
            continue;
        }
        // The split hears a little more on each side, which tells the voices apart better.
        let wide = (from.saturating_sub(CONTEXT_MS), to + CONTEXT_MS);
        let file = |voice: &str| dir.join(split_file(wide, voice));
        let two = TwoVoices { both: file(""), a: file("-a"), b: file("-b") };
        if !(two.a.is_file() && two.b.is_file()) && !new.contains(&two) {
            std::fs::write(&two.both, encode_mono16(&small[at16(wide.0)..at16(wide.1)], small_rate))?;
            new.push(two.clone());
        }
        *files.last_mut().expect("just added") = Some(two);
    }
    // Splitting takes nearly all of the time.
    let split_share = if new.is_empty() { 0 } else { 95 };
    if !new.is_empty() {
        let done = separator.speakers(&new, &mut |n| progress((n.min(100) as u16 * split_share / 100) as u8));
        for two in &new {
            let _ = std::fs::remove_file(&two.both);
        }
        done?;
    }
    let mut unsure = String::new();
    let mut used = vec![dir.join(UNSURE_FILE), dir.join(INDEX_FILE)];
    for (n, &(i, j, from, to)) in overlaps.iter().enumerate() {
        go_on(progress(split_share as u8 + (n * (100 - split_share as usize) / overlaps.len()) as u8))?;
        let (first, second) = (want[i].3, want[j].3);
        let mut parts = (Part::Half, Part::Half);
        let mut split: Option<[Vec<f32>; 2]> = None;
        if let (Some(first), Some(second), Some(TwoVoices { a, b, .. })) = (first, second, &files[n]) {
            let print = |c: Id| prints.iter().find(|p| p.0 == c).and_then(|p| p.1.clone());
            let (print_first, print_second) = (print(first), print(second));
            used.extend([a.clone(), b.clone()]);
            let (sa, sb) = (read_mono16(a)?.0, read_mono16(b)?.0);
            let (la, lb) = (loud(&sa), loud(&sb));
            let whole = |s: &[f32]| [(0, s.len() as u64 * 1000 / small_rate as u64)];
            // A silent voice has no print to take.
            let pa = if la > 0.0 && la >= lb * QUIET { speakers.print(a, &whole(&sa)).unwrap_or_default() } else { Vec::new() };
            let pb = if lb > 0.0 && lb >= la * QUIET { speakers.print(b, &whole(&sb)).unwrap_or_default() } else { Vec::new() };
            let picked = |keep: &Option<Vec<f32>>| keep.as_ref().map(|k| pick(k, &Voice { loud: la, print: &pa }, &Voice { loud: lb, print: &pb }));
            parts = share(picked(&print_first), picked(&print_second));
            // One voice heard, and both lines' characters sound like it: they took turns over the overlap rather
            // than talking at once. It goes whole to the one it sounds more like, not half to each (Jakub, 21 Dec
            // 15:35, Riverdale: "you can hear the other guy's voice too").
            if parts == (Part::Half, Part::Half) {
                if let (Some(first), Some(second)) = (&print_first, &print_second) {
                    let lone = if lb < la * QUIET { Some(&pa) } else if la < lb * QUIET { Some(&pb) } else { None };
                    if let Some(voice) = lone.filter(|v| !v.is_empty()) {
                        let more = alike(first, voice) - alike(second, voice);
                        if more >= PICK_MARGIN {
                            parts = (Part::Both, Part::Nothing);
                        } else if more <= -PICK_MARGIN {
                            parts = (Part::Nothing, Part::Both);
                        }
                    }
                    if lone.is_none() {
                        parts = settled((alike(first, &pa), alike(first, &pb)), (alike(second, &pa), alike(second, &pb)));
                    }
                }
            }
            if matches!(parts.0, Part::A | Part::B) {
                // At the sound's own rate, to go into the takes.
                let mut both = [Vec::new(), Vec::new()];
                for (k, small_file) in [a, b].into_iter().enumerate() {
                    let big = small_file.with_extension("big.wav");
                    media.sound(small_file, &big)?;
                    let (mut channels, big_rate) = read_pcm16(&big)?;
                    let _ = std::fs::remove_file(&big);
                    if big_rate != rate {
                        return Err(io::Error::new(io::ErrorKind::InvalidData, "the split voices aren't at the sound's rate"));
                    }
                    let skip = (((from - from.saturating_sub(CONTEXT_MS)) * rate as u64 / 1000) as usize).min(channels[0].len());
                    both[k] = channels.swap_remove(0).split_off(skip);
                }
                split = Some(both);
            }
        }
        if split.is_none() && parts == (Part::Half, Part::Half) {
            unsure.push_str(&format!("{}\t{}\t{from}\t{to}\n", want[i].0, want[j].0));
        }
        let (start, len) = (at(from), at(to) - at(from));
        let fade = ((FADE_MS * rate as u64 / 1000) as usize).min(len / 2);
        for (line, part) in [(i, parts.0), (j, parts.1)] {
            let offset = start - at(want[line].1);
            for channel in &mut made[line] {
                for k in 0..len.min(channel.len().saturating_sub(offset)) {
                    let old = channel[offset + k];
                    let new = match (part, &split) {
                        (Part::A, Some(s)) => s[0].get(k).copied().unwrap_or(0.0),
                        (Part::B, Some(s)) => s[1].get(k).copied().unwrap_or(0.0),
                        (Part::Half, _) => old * 0.5,
                        (Part::Nothing, _) => 0.0,
                        _ => old,
                    };
                    let w = ramp(k, len, fade);
                    channel[offset + k] = old * (1.0 - w) + new * w;
                }
            }
        }
    }
    for (n, channels) in made.iter().enumerate() {
        let file = take_file(store, id, n);
        write_pcm16(&file, channels, rate)?;
        used.push(file);
    }
    std::fs::write(dir.join(UNSURE_FILE), unsure)?;
    // The index last: without it the takes don't count as made.
    let index: String = want.iter().map(|(line, a, b, c)| format!("{line}\t{a}\t{b}\t{}\n", c.map(|c| c.to_string()).unwrap_or_default())).collect();
    std::fs::write(dir.join(INDEX_FILE), index)?;
    for e in std::fs::read_dir(&dir)?.flatten().filter(|e| !used.contains(&e.path())) {
        let _ = std::fs::remove_file(e.path());
    }
    progress(100);
    Ok(())
}

/// The voices of the dubbed video, written to `out`: what is said in no line as it is, and the original take of each
/// line `stays` says yes to. A line it says no to is dubbed or muted: its character's voice goes over the whole line, not only its found speech,
/// so nothing of it is heard under the take (Jakub, 20 Dec 23:09: "You can still hear the original voice line even if
/// i recorded empty line"). Takes fade in and out over `FADE_MS`, against what's around them, so a take that stays
/// sounds exactly as the original did.
pub fn bed(store: &impl ProjectStore, id: &str, script: &Script, stays: &dyn Fn(&Id) -> bool, out: &Path) -> io::Result<()> {
    bed_with(store, id, script, stays, true, None, out)
}

/// The whole sound is worked on in parts of this many samples a channel, about 6 seconds: two hours of it at once took
/// the app to 7 GB (DUB-191).
const PART: usize = 1 << 18;

/// `0..frames` in parts.
fn parts(frames: usize) -> impl Iterator<Item = (usize, usize)> {
    parts_of((0, frames))
}

/// `from..to` in parts.
fn parts_of((from, to): (usize, usize)) -> impl Iterator<Item = (usize, usize)> {
    (from..to).step_by(PART).map(move |at| (at, (at + PART).min(to)))
}

/// A stretch of the video (ms) in a sound's samples; all of it for `None`.
fn stretch(span: Option<(u64, u64)>, rate: u32, frames: usize) -> (usize, usize) {
    let at = |ms: u64| ((ms * rate as u64 / 1000) as usize).min(frames);
    span.map_or((0, frames), |(from, to)| (at(from), at(to)))
}

/// [`bed`], leaving a take that stays whole over its unsure overlaps when `cut_unsure` is false. `only` makes just that
/// stretch of it (ms).
fn bed_with(store: &impl ProjectStore, id: &str, script: &Script, stays: &dyn Fn(&Id) -> bool, cut_unsure: bool, only: Option<(u64, u64)>, out: &Path) -> io::Result<()> {
    let mut voices = WavReader::open(&store.cache_path(id, VOICES_FILE))?;
    let (rate, frames) = (voices.rate, voices.frames);
    let at = |ms: u64| ((ms * rate as u64 / 1000) as usize).min(frames);
    let fade = (FADE_MS * rate as u64 / 1000) as usize;
    let all = takes(store, id);
    // Where a line that stays was spoken at once with one that goes and the two voices weren't told apart, its take
    // has the other's voice too: it's left out there (Jakub, 21 Dec 00:19: "You can clearly hear the original still").
    let unsure: Vec<(Id, Id, u64, u64)> = std::fs::read_to_string(store.cache_path(id, TAKES_DIR).join(UNSURE_FILE))
        .unwrap_or_default()
        .lines()
        .filter_map(|row| {
            let mut f = row.split('\t');
            Some((Id::parse(f.next()?)?, Id::parse(f.next()?)?, f.next()?.parse().ok()?, f.next()?.parse().ok()?))
        })
        .collect();
    /// A take that stays: where it goes, as long as it is, and where in it the other's voice is left out.
    struct Kept<'a> {
        file: &'a Path,
        start: usize,
        len: usize,
        frames: usize,
        shared: Vec<(usize, usize)>,
    }
    let mut kept = Vec::new();
    for t in all.iter().filter(|t| stays(&t.line)) {
        let shared: Vec<(usize, usize)> = if !cut_unsure { Vec::new() } else { unsure
            .iter()
            .filter_map(|(a, b, from, to)| {
                let other = if *a == t.line { b } else if *b == t.line { a } else { return None };
                (!stays(other)).then(|| (at(*from).saturating_sub(at(t.from_ms)), at(*to).saturating_sub(at(t.from_ms))))
            })
            .collect() };
        // Unless that's most of the line: then it would be gone from the dub, so it stays as it is (Jakub's Breaking Bad
        // export, 21 Dec: "That's not how it happened", said inside a long dubbed line, was missing).
        let len = at(t.to_ms) - at(t.from_ms);
        let shared = if shared.iter().map(|(a, b)| b.min(&len).saturating_sub(*a)).sum::<usize>() * 2 > len { Vec::new() } else { shared };
        let take = WavReader::open(&t.file)?;
        if take.rate != rate {
            return Err(io::Error::new(io::ErrorKind::InvalidData, "an original take isn't at the sound's rate"));
        }
        kept.push(Kept { file: &t.file, start: at(t.from_ms), len, frames: take.frames, shared });
    }
    // What belongs to a line: its take's span, and all of a line that goes.
    let gone = script.lines.iter().filter(|l| !stays(&l.id)).map(|l| (l.start_ms, l.end_ms));
    let owned: Vec<(usize, usize)> = all.iter().map(|t| (t.from_ms, t.to_ms)).chain(gone).map(|(from, to)| (at(from), at(to).saturating_sub(at(from)))).collect();
    let (first, last) = stretch(only, rate, frames);
    let mut made = WavWriter::create(out, voices.channels(), rate, last - first)?;
    for (from, to) in parts_of((first, last)) {
        let mut mixed = voices.read(from, to)?;
        // How much of each moment belongs to a line.
        let mut covered = vec![0.0f32; to - from];
        for &(start, len) in &owned {
            for i in from.max(start)..to.min(start + len) {
                covered[i - from] = covered[i - from].max(ramp(i - start, len, fade.min(len / 2)));
            }
        }
        for channel in &mut mixed {
            for (x, w) in channel.iter_mut().zip(&covered) {
                *x *= 1.0 - w;
            }
        }
        for t in &kept {
            let (a, b) = (from.max(t.start), to.min(t.start + t.len.min(t.frames)));
            if a >= b {
                continue;
            }
            let take = WavReader::open(t.file)?.read(a - t.start, b - t.start)?;
            for (c, channel) in mixed.iter_mut().enumerate() {
                let said = &take[c.min(take.len() - 1)];
                for (i, x) in (a..b).zip(said) {
                    let k = i - t.start;
                    let out = t.shared.iter().map(|&(a, b)| if k >= a && k < b { ramp(k - a, b - a, fade.min((b - a) / 2)) } else { 0.0 }).fold(0.0, f32::max);
                    channel[i - from] += x * ramp(k, t.len, fade.min(t.len / 2)) * (1.0 - out);
                }
            }
        }
        made.write(&mixed)?;
    }
    made.finish()
}

/// How far the voice range of the music is turned down under a dubbed line (Jakub, 21 Dec 00:24: the faint voice
/// the split leaves in the music; he picked the duck over a second split, 00:49).
pub const SPEECH_DUCK_DB: f32 = 30.0;
/// The same in Record, under the character being recorded: milder, so the room and the music go on under your line
/// (Jakub, 21 Dec 01:15: "The quality of that is very bad"; at 30 dB the line was nearly a silent hole).
pub const RECORD_DUCK_DB: f32 = 12.0;
/// The voice range, in Hz: all of it, the low hum and the s and t sounds too ("I still hear some noise").
pub const SPEECH_BAND: (f32, f32) = (120.0, 10_000.0);
/// The duck fades in and out over this long.
const DUCK_FADE_MS: u64 = 50;

/// Turns a band (Hz) of a sound down over some spans, fading over `DUCK_FADE_MS`; the rest is untouched.
struct Duck {
    filter: Fir,
    /// How much of the band goes.
    cut: f32,
    fade: usize,
    spans: Vec<(usize, usize)>,
}

impl Duck {
    /// `db` down over each span (ms) of a sound `frames` long.
    fn new(rate: u32, frames: usize, spans: &[(u64, u64)], band: (f32, f32), db: f32) -> Self {
        let at = |ms: u64| ((ms * rate as u64 / 1000) as usize).min(frames);
        // Fades that would meet become one span, so nothing is turned down twice or jumps between them.
        let spans = joined(spans.iter().map(|&(from, to)| (from.saturating_sub(DUCK_FADE_MS), to + DUCK_FADE_MS)).collect());
        Self {
            filter: Fir::new(&band_pass(rate, DUCK_TAPS, band)),
            cut: 1.0 - 10f32.powf(-db / 20.0),
            fade: (DUCK_FADE_MS * rate as u64 / 1000) as usize,
            spans: spans.into_iter().map(|(from, to)| (at(from), at(to))).collect(),
        }
    }

    /// The samples `from..to` of `sound`, turned down.
    fn read(&self, sound: &mut WavReader, from: usize, to: usize) -> io::Result<Vec<Vec<f32>>> {
        let mut out = sound.read(from, to)?;
        for &(start, end) in &self.spans {
            let (a, b) = (from.max(start), to.min(end));
            if a >= b {
                continue;
            }
            // The filter hears this much on each side.
            let first = a.saturating_sub(DUCK_TAPS / 2);
            let around = sound.read(first, b + DUCK_TAPS / 2)?;
            let len = end - start;
            for (channel, around) in out.iter_mut().zip(&around) {
                for (i, band) in (a..b).zip(self.filter.run(around, a - first, b - first)) {
                    channel[i - from] -= band * self.cut * ramp(i - start, len, self.fade.min(len / 2));
                }
            }
        }
        Ok(out)
    }
}

/// How long the duck's filter is: an odd number of samples.
const DUCK_TAPS: usize = 1023;

/// The background of the dubbed video, written to `out`: the voice range turned down under each line that goes
/// (dubbed or muted), so what the split left there of the original voice isn't heard (`SPEECH_BAND`,
/// `SPEECH_DUCK_DB`). Elsewhere it's as it was.
pub fn ducked_background(store: &impl ProjectStore, id: &str, script: &Script, stays: &dyn Fn(&Id) -> bool, out: &Path) -> io::Result<()> {
    let mut background = WavReader::open(&store.cache_path(id, BACKGROUND_FILE))?;
    let spans: Vec<(u64, u64)> = script.lines.iter().filter(|l| !stays(&l.id)).map(|l| (l.start_ms, l.end_ms)).collect();
    let duck = Duck::new(background.rate, background.frames, &spans, SPEECH_BAND, SPEECH_DUCK_DB);
    let mut made = WavWriter::create(out, background.channels(), background.rate, background.frames)?;
    for (from, to) in parts(background.frames) {
        made.write(&duck.read(&mut background, from, to)?)?;
    }
    made.finish()
}

/// The sound without one character's voice, written to `out`: the background and every other character's original
/// takes, for dubbing that character (Jakub, 20 Dec 23:11: "I'd like to not hear the original voice lines at all when
/// I'm recording them"). Their voice goes over each of their lines whole, as in the dubbed video.
pub fn without(store: &impl ProjectStore, id: &str, script: &Script, character: &Id, out: &Path) -> io::Result<()> {
    without_in(store, id, script, character, None, out)
}

fn without_in(store: &impl ProjectStore, id: &str, script: &Script, character: &Id, only: Option<(u64, u64)>, out: &Path) -> io::Result<()> {
    let voices = out.with_extension("voices.wav");
    let theirs = |line: &Id| script.lines.iter().any(|l| l.id == *line && l.character.as_ref() == Some(character));
    // The others stay whole where they talk over the character and weren't told apart: a trace of the character under
    // them is better than losing them (Jakub, 21 Dec 01:15; his Saul and Breaking Bad clips lost the man answering).
    let made = bed_with(store, id, script, &|line| !theirs(line), false, only, &voices).and_then(|()| {
        // What the split left of their voice in the music isn't heard either.
        let spans = script.lines.iter().filter(|l| theirs(&l.id)).map(|l| (l.start_ms, l.end_ms)).collect::<Vec<_>>();
        over_background(store, id, &voices, &spans, only, out)
    });
    let _ = std::fs::remove_file(&voices);
    made
}

/// A line's two sounds for its clip, `from_ms` to `to_ms` of the video (DUB-202): the scene without its character into
/// `without`, and its own original take, silence around it, into `voice`. False when the project's voices aren't made for
/// its lines as they are.
pub fn clip_sounds(store: &impl ProjectStore, id: &str, script: &Script, line: &Id, (from_ms, to_ms): (u64, u64), without: &Path, voice: &Path) -> io::Result<bool> {
    let Some(character) = script.lines.iter().find(|l| l.id == *line).and_then(|l| l.character) else { return Ok(false) };
    if !is_split(store, id) || !takes_made(store, id, script, &load(store, id)) {
        return Ok(false);
    }
    let Some(take) = takes(store, id).into_iter().find(|t| t.line == *line) else { return Ok(false) };
    without_in(store, id, script, &character, Some((from_ms, to_ms)), without)?;
    let mut said = WavReader::open(&take.file)?;
    let rate = said.rate as u64;
    let at = |ms: u64| (ms * rate / 1000) as usize;
    let (first, last, start) = (at(from_ms), at(to_ms), at(take.from_ms));
    let mut made = WavWriter::create(voice, said.channels(), said.rate, last - first)?;
    for (from, to) in parts_of((first, last)) {
        let mut out = vec![vec![0.0f32; to - from]; said.channels()];
        let (a, b) = (from.max(start), to.min(start + said.frames));
        if a < b {
            for (channel, sound) in out.iter_mut().zip(said.read(a - start, b - start)?) {
                channel[a - from..b - from].copy_from_slice(&sound);
            }
        }
        made.write(&out)?;
    }
    made.finish()?;
    Ok(true)
}

/// `voices` and the background together, its voice range turned down a little over `spans`. `voices` is only
/// that stretch of it when there is one.
fn over_background(store: &impl ProjectStore, id: &str, voices: &Path, spans: &[(u64, u64)], only: Option<(u64, u64)>, out: &Path) -> io::Result<()> {
    let mut voices = WavReader::open(voices)?;
    let mut background = WavReader::open(&store.cache_path(id, BACKGROUND_FILE))?;
    if background.rate != voices.rate {
        return Err(io::Error::new(io::ErrorKind::InvalidData, "the background isn't at the voices' rate"));
    }
    let duck = Duck::new(background.rate, background.frames, spans, SPEECH_BAND, RECORD_DUCK_DB);
    let mut made = WavWriter::create(out, voices.channels(), voices.rate, voices.frames)?;
    let (first, _) = stretch(only, voices.rate, background.frames);
    for (from, to) in parts(voices.frames) {
        let mut mixed = voices.read(from, to)?;
        let music = duck.read(&mut background, first + from, first + to)?;
        for (c, channel) in mixed.iter_mut().enumerate() {
            for (x, b) in channel.iter_mut().zip(&music[c.min(music.len() - 1)]) {
                *x += b;
            }
        }
        made.write(&mixed)?;
    }
    made.finish()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::wav::encode_pcm16;
    use crate::id::ids::named;

    fn tone(hz: f32, rate: u32, secs: f32) -> Vec<f32> {
        (0..(rate as f32 * secs) as usize).map(|i| 0.5 * (2.0 * std::f32::consts::PI * hz * i as f32 / rate as f32).sin()).collect()
    }
    fn rms(x: &[f32]) -> f32 {
        (x.iter().map(|v| v * v).sum::<f32>() / x.len() as f32).sqrt()
    }

    fn duck_speech(sound: &mut Vec<Vec<f32>>, rate: u32, spans: &[(u64, u64)], band: (f32, f32), db: f32) {
        let file = std::env::temp_dir().join(format!("letsdubit-duck-{}-{:?}.wav", std::process::id(), std::thread::current().id()));
        write_pcm16(&file, sound, rate).unwrap();
        let mut wav = WavReader::open(&file).unwrap();
        *sound = Duck::new(rate, wav.frames, spans, band, db).read(&mut wav, 0, sound[0].len()).unwrap();
        std::fs::remove_file(file).unwrap();
    }

    /// Jakub, 21 Dec 00:24: the faint voice left in the music. Its speech range goes down 12 dB under a dubbed line;
    /// a bass and the music elsewhere stay as they are.
    #[test]
    fn the_speech_range_of_the_music_goes_down_under_a_dubbed_line_only() {
        let rate = 8_000;
        let (mut voice, mut bass) = (vec![tone(1_000.0, rate, 3.0)], vec![tone(80.0, rate, 3.0)]);
        duck_speech(&mut voice, rate, &[(1_000, 2_000)], (300.0, 3_400.0), 12.0);
        duck_speech(&mut bass, rate, &[(1_000, 2_000)], (300.0, 3_400.0), 12.0);
        let middle = |c: &[f32]| rms(&c[1_200 * 8..1_800 * 8]);
        let ratio = middle(&voice[0]) / rms(&tone(1_000.0, rate, 0.6));
        assert!((ratio - 0.251).abs() < 0.02, "1 kHz down 12 dB: {ratio}");
        assert!((middle(&bass[0]) / rms(&tone(80.0, rate, 0.6)) - 1.0).abs() < 0.05, "80 Hz as it was");
        assert!((rms(&voice[0][..800 * 8]) / rms(&tone(1_000.0, rate, 0.8)) - 1.0).abs() < 0.01, "before the line as it was");
    }

    #[test]
    fn a_minute_of_ducking_takes_a_few_seconds_at_most() {
        let mut sound = vec![tone(1_000.0, 44_100, 60.0), tone(1_000.0, 44_100, 60.0)];
        let t = std::time::Instant::now();
        duck_speech(&mut sound, 44_100, &[(0, 60_000)], SPEECH_BAND, SPEECH_DUCK_DB);
        assert!(t.elapsed().as_secs() < 10, "{:?}", t.elapsed());
    }
    use crate::script::Character;

    fn line(id: &str, ch: &str, s: u64, e: u64) -> Line {
        Line { id: named(id), character: Some(named(ch)), start_ms: s, end_ms: e, text: "x".into() }
    }
    fn script(lines: Vec<Line>) -> Script {
        let c = |id: &str| Character { id: named(id), name: id.into(), colour: "#A98BFF".into() };
        Script { characters: vec![c("v"), c("b")], lines }
    }

    #[test]
    fn spans_are_written_and_read_back() {
        let s: Speech = vec![(named("1"), 1_000, 2_000), (named("l 2"), 0, 15)];
        assert_eq!(to_text(&s), format!("{}\t1000\t2000\n{}\t0\t15\n", s[0].0, s[1].0));
        assert_eq!(from_text(&to_text(&s)), s);
        assert_eq!(from_text(&format!("{0}\t5\t9\nrubbish\n{0}\tx\t3\n\n", named("1"))), vec![(named("1"), 5, 9)]);
    }

    #[test]
    fn found_spans_are_the_lines_before_padding() {
        let s = script(vec![line("1", "v", 1_000, 2_000), line("2", "b", 2_300, 3_000)]);
        assert_eq!(found(&s), vec![(named("1"), 1_000, 2_000), (named("2"), 2_300, 3_000)]);
    }

    /// The coordinator's note, 20 Dec 15:37: found lines are 1 s longer each side, and that second reached into the
    /// other character's voice.
    #[test]
    fn a_padded_line_speaks_only_in_its_found_span() {
        let speech: Speech = vec![(named("1"), 1_000, 2_000)];
        assert_eq!(span(&line("1", "v", 0, 3_000), &speech), (1_000, 2_000));
    }

    #[test]
    fn a_line_without_a_found_span_speaks_from_start_to_end() {
        assert_eq!(span(&line("9", "v", 500, 900), &vec![(named("1"), 1_000, 2_000)]), (500, 900));
    }

    #[test]
    fn the_span_follows_edges_the_host_moved() {
        let speech: Speech = vec![(named("1"), 5_000, 6_000)];
        assert_eq!(span(&line("1", "v", 5_400, 5_800), &speech), (5_400, 5_800), "made shorter: inside the line");
        assert_eq!(span(&line("1", "v", 3_000, 7_000), &speech), (3_000, 6_000), "start moved more than the padding out");
        assert_eq!(span(&line("1", "v", 4_000, 7_500), &speech), (5_000, 7_500), "end moved more than the padding out");
        assert_eq!(span(&line("1", "v", 8_000, 9_000), &speech), (8_000, 9_000), "moved off it: the whole line");
    }

    #[test]
    fn a_character_is_alone_where_nobody_else_speaks() {
        let s = script(vec![line("1", "v", 0, 3_000), line("2", "b", 1_500, 4_500), line("3", "v", 6_000, 7_000), line("4", "b", 8_000, 9_000)]);
        let speech: Speech = vec![(named("1"), 1_000, 2_000), (named("2"), 1_800, 3_500)];
        assert_eq!(alone(&s, &speech, &named("v")), vec![(1_000, 1_800), (6_000, 7_000)]);
        assert_eq!(alone(&s, &speech, &named("b")), vec![(2_000, 3_500), (8_000, 9_000)]);
        assert_eq!(alone(&s, &speech, &named("nobody")), vec![]);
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
    fn two_lines_spoken_at_once_each_get_their_own_voice_or_share() {
        use Pick::*;
        assert_eq!(share(Some(A), Some(B)), (Part::A, Part::B));
        assert_eq!(share(Some(B), Some(A)), (Part::B, Part::A));
        assert_eq!(share(Some(A), Some(Unsure)), (Part::A, Part::B), "one sure is enough");
        assert_eq!(share(None, Some(A)), (Part::B, Part::A), "a character with no print gets the other voice");
        assert_eq!(share(Some(A), Some(A)), (Part::Half, Part::Half), "both can't be the same voice");
        assert_eq!(share(Some(Unsure), Some(Unsure)), (Part::Half, Part::Half));
        assert_eq!(share(None, None), (Part::Half, Part::Half));
        assert_eq!(share(Some(Neither), Some(Unsure)), (Part::Nothing, Part::Both), "only the other is heard");
        assert_eq!(share(Some(Unsure), Some(Neither)), (Part::Both, Part::Nothing));
    }

    /// Saul at 1:14, 25 Dec: Kevin's "No, no, no" sounds a little more like Saul's voice than like his own.
    #[test]
    fn a_voice_both_lines_sound_like_goes_to_the_one_it_clearly_is() {
        assert_eq!(settled((0.77, 0.13), (0.22, 0.07)), (Part::A, Part::B));
        assert_eq!(settled((0.22, 0.07), (0.77, 0.13)), (Part::B, Part::A));
        assert_eq!(settled((0.13, 0.77), (0.07, 0.22)), (Part::B, Part::A));
        assert_eq!(settled((0.07, 0.22), (0.13, 0.77)), (Part::A, Part::B));
        // Like neither, or like both: not told apart, so a dubbed voice can't come back.
        assert_eq!(settled((0.2, 0.1), (0.35, 0.1)), (Part::Half, Part::Half));
        assert_eq!(settled((0.7, 0.1), (0.5, 0.1)), (Part::Half, Part::Half));
        // Like both voices, as when a third one is in them (1:14 again: Kevin came back with Saul).
        assert_eq!(settled((0.42, 0.37), (0.15, 0.09)), (Part::Half, Part::Half));
    }

    #[test]
    fn one_voice_and_silence_is_theirs_or_nobodys() {
        let keep = [1.0, 0.0];
        let quiet = Voice { loud: 0.001, print: &[0.0, 1.0] };
        assert_eq!(pick(&keep, &Voice { loud: 0.2, print: &[0.9, 0.1] }, &quiet), Pick::A);
        assert_eq!(pick(&keep, &quiet, &Voice { loud: 0.2, print: &[0.9, 0.1] }), Pick::B);
        assert_eq!(pick(&keep, &Voice { loud: 0.2, print: &[0.1, 0.9] }, &quiet), Pick::Neither, "only the dubbed character speaks");
    }

    #[test]
    fn a_takes_wave_is_its_loudness_50_times_a_second() {
        let dir = std::env::temp_dir().join(format!("dub57-wave-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let file = dir.join("001.wav");
        // One second of silence, then one of a loud tone in the right channel only.
        let rate = 8_000;
        let left = vec![0.0f32; 2 * rate];
        let right: Vec<f32> = (0..2 * rate).map(|i| if i < rate { 0.0 } else if i % 2 == 0 { 0.9 } else { -0.9 }).collect();
        std::fs::write(&file, encode_pcm16(&[&left, &right], rate as u32)).unwrap();
        let take = OriginalTake { line: named("a"), from_ms: 0, to_ms: 2_000, character: Some(named("v")), file };
        let w = wave(&take).unwrap();
        assert_eq!(w.len(), 100);
        assert!(w[..50].iter().all(|&b| b == 0));
        assert!(w[50..].iter().all(|&b| b > 100), "{:?}", &w[50..]);
        std::fs::remove_dir_all(&dir).ok();
    }

    // Jakub, 20 Dec 21:13: "Yep." was found as 200 ms, so its take was a sliver of the word.
    #[test]
    fn a_sliver_of_found_speech_is_taken_as_span_min_ms_inside_the_line() {
        let speech: Speech = vec![(named("1"), 24_320, 24_520)];
        assert_eq!(span(&line("1", "v", 23_320, 25_520), &speech), (24_120, 24_720));
        assert_eq!(span(&line("1", "v", 24_300, 24_600), &speech), (24_300, 24_600), "kept inside the line");
    }
}
