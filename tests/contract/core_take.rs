//! DUB-11: takes for each line, kept, redone, moved or left for later, with a fake disk.

#[path = "support/ids.rs"]
mod ids;
use ids::named;
use letsdubit_core::id::Id;
use letsdubit_core::ports::TakeStore;
use letsdubit_core::script::{Line, Script};
use letsdubit_core::take::{clear_take, cut_takes, keep_take, leave_for_later, line_takes, move_take, normalize_take, save_sent_take, save_take, use_take, LineState, LineTake, TakeError, Takes, OFFSET_MAX_MS, PREVIOUS_MAX};
use letsdubit_core::wav::{encode_mono16, mono16};
use std::cell::RefCell;
use std::collections::BTreeMap;
use std::io;

#[derive(Default)]
struct Disk {
    takes: RefCell<Takes>,
    audio: RefCell<BTreeMap<(Id, u32), Vec<u8>>>,
    raw: RefCell<BTreeMap<(Id, u32), Vec<u8>>>,
}

impl TakeStore for Disk {
    fn load_takes(&self) -> io::Result<Takes> {
        Ok(self.takes.borrow().clone())
    }
    fn save_takes(&self, takes: &Takes) -> io::Result<()> {
        *self.takes.borrow_mut() = takes.clone();
        Ok(())
    }
    fn write_take_audio(&self, line: &Id, number: u32, wav: &[u8]) -> io::Result<()> {
        self.audio.borrow_mut().insert((*line, number), wav.to_vec());
        Ok(())
    }
    fn write_raw_take_audio(&self, line: &Id, number: u32, wav: &[u8]) -> io::Result<()> {
        self.raw.borrow_mut().insert((*line, number), wav.to_vec());
        Ok(())
    }
    fn read_raw_take_audio(&self, line: &Id, number: u32) -> io::Result<Vec<u8>> {
        self.raw.borrow().get(&(*line, number)).cloned().ok_or_else(|| io::ErrorKind::NotFound.into())
    }
    fn remove_take_audio(&self, line: &Id, number: u32) -> io::Result<()> {
        self.audio.borrow_mut().remove(&(*line, number));
        self.raw.borrow_mut().remove(&(*line, number));
        Ok(())
    }
}

impl Disk {
    /// The line's current take, as played and exported.
    fn current(&self, line: Id) -> Vec<f32> {
        let number = self.takes.borrow().takes.iter().find(|t| t.line == line).expect("a take").number;
        mono16(&self.audio.borrow()[&(line, number)]).unwrap().0
    }
    /// The numbers of the line's takes with a recording.
    fn files(&self, line: Id) -> Vec<u32> {
        let of = |m: &BTreeMap<(Id, u32), Vec<u8>>| m.keys().filter(|(l, _)| *l == line).map(|(_, n)| *n).collect::<Vec<_>>();
        assert_eq!(of(&self.audio.borrow()), of(&self.raw.borrow()));
        of(&self.audio.borrow())
    }
}

/// The test's lines are a, b and c.
fn id(name: &str) -> Id {
    named(name)
}

fn line(name: &str, start_ms: u64, end_ms: u64) -> Line {
    Line { id: id(name), character: None, start_ms, end_ms, text: format!("line {name}") }
}

/// Stored out of time order on purpose.
fn script() -> Script {
    Script { characters: vec![], lines: vec![line("b", 10_000, 12_000), line("a", 1_200, 2_000), line("c", 20_000, 21_500)] }
}

fn name(line: Id) -> &'static str {
    ["a", "b", "c"].into_iter().find(|n| id(n) == line).expect("a test line")
}

fn states(v: &[letsdubit_core::take::LineTake]) -> Vec<(&str, LineState)> {
    v.iter().map(|t| (name(t.line), t.state)).collect()
}

const VOICE: [f32; 4] = [0.0, 0.5, -0.5, 0.25];

#[test]
fn every_line_is_listed_in_time_order_with_nothing_recorded() {
    let disk = Disk::default();
    let all = line_takes(&disk, &script()).unwrap();
    assert_eq!(states(&all), vec![("a", LineState::Todo), ("b", LineState::Todo), ("c", LineState::Todo)]);
    assert!(all.iter().all(|t| t.take.is_none()));
}

/// DUB-64, Jakub, 21 Dec: "make the recording loudness match the original audio loudness".
#[test]
fn a_recording_is_saved_as_loud_as_the_voice_it_replaces() {
    let disk = Disk::default();
    let quiet: Vec<f32> = (0..48_000).map(|i| 0.05 * (i as f32 * 0.05).sin()).collect();
    let saved = |disk: &Disk| disk.current(id("b"));
    save_take(&disk, &script(), id("b"), 10_000, &quiet, 48_000, Some(0.2), true).unwrap();
    let got = letsdubit_core::level::speech(&saved(&disk), 48_000).unwrap();
    assert!((got - 0.2).abs() < 0.005, "{got}");
    // Nothing to go by: as recorded.
    save_take(&disk, &script(), id("b"), 10_000, &quiet, 48_000, None, true).unwrap();
    let got = letsdubit_core::level::speech(&saved(&disk), 48_000).unwrap();
    assert!((got - letsdubit_core::level::speech(&quiet, 48_000).unwrap()).abs() < 0.001, "{got}");
}

/// Finding 127 (DUB-168): on Linux the microphone gave empty recordings, and they counted as takes. A quiet one, or one
/// with no sound in it, is still a take (Jakub, 24 Dec: "do not detect silent takes").
#[test]
fn an_empty_recording_is_no_take_but_a_quiet_one_is() {
    let disk = Disk::default();
    save_take(&disk, &script(), id("b"), 10_000, &VOICE, 48_000, None, true).unwrap();
    assert!(matches!(save_take(&disk, &script(), id("b"), 10_000, &[], 48_000, None, true), Err(TakeError::Empty)));
    assert_eq!((disk.files(id("b")), disk.current(id("b")).len()), (vec![1], 4), "the one before is untouched");
    for quiet in [0.0, 0.0001] {
        assert!(save_take(&disk, &script(), id("b"), 10_000, &[quiet; 480], 48_000, Some(0.2), true).is_ok());
    }
}

/// Jakub, 21 Dec 16:11: "Make this an option when recording a line next to Take start (add a split in the middle and
/// make Normalize loudness checkbox)".
#[test]
fn normalize_loudness_can_be_off_when_recording_and_turned_on_or_off_after() {
    let disk = Disk::default();
    let quiet: Vec<f32> = (0..48_000).map(|i| 0.05 * (i as f32 * 0.05).sin()).collect();
    let as_made = letsdubit_core::level::speech(&quiet, 48_000).unwrap();
    let saved = |disk: &Disk| letsdubit_core::level::speech(&disk.current(id("b")), 48_000).unwrap();
    let normalized = |all: &[letsdubit_core::take::LineTake]| all.iter().find(|t| t.line == id("b")).and_then(|t| t.take.as_ref()).map(|t| t.normalized);
    // Off: as recorded, though there's a voice to match.
    let all = save_take(&disk, &script(), id("b"), 10_000, &quiet, 48_000, Some(0.2), false).unwrap();
    assert_eq!(normalized(&all), Some(false));
    assert!((saved(&disk) - as_made).abs() < 0.001);
    // Turned on after: as loud as the voice.
    let all = normalize_take(&disk, &script(), id("b"), true, Some(0.2)).unwrap();
    assert_eq!(normalized(&all), Some(true));
    assert!((saved(&disk) - 0.2).abs() < 0.005, "{}", saved(&disk));
    // And off again: as it was made, not the normalized one turned back.
    let all = normalize_take(&disk, &script(), id("b"), false, Some(0.2)).unwrap();
    assert_eq!(normalized(&all), Some(false));
    assert!((saved(&disk) - as_made).abs() < 0.001);
    // On with nothing to go by: as recorded, and still on, as it was chosen (Jakub, 23 Dec: "normalize button does not check").
    let all = normalize_take(&disk, &script(), id("b"), true, None).unwrap();
    assert_eq!(normalized(&all), Some(true));
    assert!((saved(&disk) - as_made).abs() < 0.001);
    let all = save_take(&disk, &script(), id("b"), 10_000, &quiet, 48_000, None, true).unwrap();
    assert_eq!(normalized(&all), Some(true));
    assert!(matches!(normalize_take(&disk, &script(), id("a"), true, Some(0.2)), Err(TakeError::NoTake)));
}

#[test]
fn a_recording_is_saved_as_a_wav_where_it_started_and_not_kept_yet() {
    let disk = Disk::default();
    let all = save_take(&disk, &script(), id("b"), 10_000, &VOICE, 48_000, None, true).unwrap();
    assert_eq!(states(&all)[1], ("b", LineState::Recorded));
    let t = all[1].take.clone().unwrap();
    assert_eq!((t.start_ms, t.offset_ms, t.kept, t.line_start_ms, t.line_end_ms), (10_000, 0, false, 10_000, 12_000));
    let (samples, rate) = mono16(&disk.audio.borrow()[&(id("b"), 1)]).unwrap();
    assert_eq!(rate, 48_000);
    assert_eq!(samples.len(), VOICE.len());
}

#[test]
fn a_retake_replaces_the_old_one() {
    let disk = Disk::default();
    save_take(&disk, &script(), id("b"), 10_000, &VOICE, 48_000, None, true).unwrap();
    keep_take(&disk, &script(), id("b")).unwrap();
    let all = save_take(&disk, &script(), id("b"), 10_040, &[0.1; 10], 48_000, None, true).unwrap();
    assert_eq!(states(&all)[1], ("b", LineState::Recorded), "a new recording waits to be kept again");
    assert_eq!(all[1].take.as_ref().unwrap().start_ms, 10_040);
    assert_eq!(disk.load_takes().unwrap().takes.len(), 1);
    assert_eq!(disk.current(id("b")).len(), 10);
}

#[test]
fn recording_a_line_removes_its_later_flag_and_keeping_ticks_it() {
    let disk = Disk::default();
    let all = leave_for_later(&disk, &script(), id("b"), true).unwrap();
    assert_eq!(states(&all)[1], ("b", LineState::Later));
    let all = save_take(&disk, &script(), id("b"), 10_000, &VOICE, 48_000, None, true).unwrap();
    // DUB-123: the take was left out of the video while the flag stayed.
    assert_eq!(states(&all)[1], ("b", LineState::Recorded));
    save_take(&disk, &script(), id("b"), 10_000, &VOICE, 48_000, None, true).unwrap();
    leave_for_later(&disk, &script(), id("b"), true).unwrap();
    let all = use_take(&disk, &script(), id("b"), 1).unwrap();
    assert_eq!(states(&all)[1], ("b", LineState::Recorded), "also when going back to a previous take");
    let all = keep_take(&disk, &script(), id("b")).unwrap();
    assert_eq!(states(&all)[1], ("b", LineState::Kept));
    assert!(disk.load_takes().unwrap().later.is_empty());
    let all = leave_for_later(&disk, &script(), id("a"), true).unwrap();
    let all2 = leave_for_later(&disk, &script(), id("a"), false).unwrap();
    assert_eq!((states(&all)[0].1, states(&all2)[0].1), (LineState::Later, LineState::Todo));
}

#[test]
fn keeping_or_moving_needs_a_take_and_a_line() {
    let disk = Disk::default();
    assert!(matches!(keep_take(&disk, &script(), id("a")), Err(TakeError::NoTake)));
    assert!(matches!(move_take(&disk, &script(), id("a"), 100), Err(TakeError::NoTake)));
    assert!(matches!(save_take(&disk, &script(), id("zz"), 0, &VOICE, 48_000, None, true), Err(TakeError::NoSuchLine)));
    assert!(matches!(leave_for_later(&disk, &script(), id("zz"), true), Err(TakeError::NoSuchLine)));
}

#[test]
fn a_take_moves_by_its_offset_up_to_two_seconds() {
    let disk = Disk::default();
    save_take(&disk, &script(), id("b"), 10_000, &VOICE, 48_000, None, true).unwrap();
    let all = move_take(&disk, &script(), id("b"), -100).unwrap();
    assert_eq!(all[1].take.as_ref().unwrap().offset_ms, -100);
    let all = move_take(&disk, &script(), id("b"), 9_000).unwrap();
    assert_eq!(all[1].take.as_ref().unwrap().offset_ms, OFFSET_MAX_MS);
    let all = move_take(&disk, &script(), id("b"), 0).unwrap();
    assert_eq!(all[1].take.as_ref().unwrap().offset_ms, 0);
}

#[test]
fn everything_is_read_back_from_the_store() {
    let disk = Disk::default();
    save_take(&disk, &script(), id("b"), 10_000, &VOICE, 48_000, None, true).unwrap();
    move_take(&disk, &script(), id("b"), 200).unwrap();
    keep_take(&disk, &script(), id("b")).unwrap();
    leave_for_later(&disk, &script(), id("c"), true).unwrap();
    let all = line_takes(&disk, &script()).unwrap();
    assert_eq!(states(&all), vec![("a", LineState::Todo), ("b", LineState::Kept), ("c", LineState::Later)]);
    assert_eq!(all[1].take.as_ref().unwrap().offset_ms, 200);
}

#[test]
fn a_moved_line_asks_for_a_new_take_and_a_deleted_one_loses_its_take() {
    let disk = Disk::default();
    save_take(&disk, &script(), id("b"), 10_000, &VOICE, 48_000, None, true).unwrap();
    keep_take(&disk, &script(), id("b")).unwrap();
    save_take(&disk, &script(), id("c"), 20_000, &VOICE, 48_000, None, true).unwrap();
    save_take(&disk, &script(), id("c"), 20_000, &VOICE, 48_000, None, true).unwrap();
    let mut edited = script();
    edited.lines[0].start_ms = 10_500; // b moved
    edited.lines.retain(|l| l.id != id("c")); // c deleted
    let all = line_takes(&disk, &edited).unwrap();
    assert_eq!(states(&all), vec![("a", LineState::Todo), ("b", LineState::Moved)]);
    assert!(all[1].take.is_some(), "the old take stays until it is replaced");
    assert_eq!(disk.load_takes().unwrap().takes.iter().map(|t| name(t.line)).collect::<Vec<_>>(), vec!["b"]);
    assert_eq!(disk.files(id("c")), vec![], "the previous one's too");
    // A new take at the new times is fine again.
    save_take(&disk, &edited, id("b"), 10_500, &VOICE, 48_000, None, true).unwrap();
    let all = keep_take(&disk, &edited, id("b")).unwrap();
    assert_eq!(states(&all)[1], ("b", LineState::Kept));
}

/// Line b's takes: the current one's number, and the previous ones' in the order they're listed.
fn numbers(all: &[LineTake]) -> (u32, Vec<u32>) {
    let b = all.iter().find(|t| t.line == id("b")).unwrap();
    (b.take.as_ref().unwrap().number, b.previous.iter().map(|t| t.number).collect())
}

/// Records line b with as many samples as the take's number, so its sound tells which one it is.
fn retake(disk: &Disk, samples: usize) -> Vec<LineTake> {
    save_take(disk, &script(), id("b"), 10_000 + samples as u64, &vec![0.1; samples], 48_000, None, true).unwrap()
}

/// Jakub, 23 Dec: "if anyone presses record again by accident, or is unable to make a better recording, they can go
/// back to the previous one".
#[test]
fn a_previous_take_can_be_used_again_with_its_own_start_and_loudness() {
    let disk = Disk::default();
    retake(&disk, 1);
    move_take(&disk, &script(), id("b"), 300).unwrap();
    normalize_take(&disk, &script(), id("b"), true, Some(0.2)).unwrap();
    keep_take(&disk, &script(), id("b")).unwrap();
    assert_eq!(numbers(&retake(&disk, 2)), (2, vec![1]));
    assert_eq!(numbers(&retake(&disk, 3)), (3, vec![2, 1]), "newest first");
    let all = use_take(&disk, &script(), id("b"), 1).unwrap();
    assert_eq!(numbers(&all), (1, vec![3, 2]));
    let t = all[1].take.as_ref().unwrap();
    assert_eq!((t.start_ms, t.offset_ms, t.normalized), (10_001, 300, true));
    assert_eq!(states(&all)[1], ("b", LineState::Recorded), "it waits to be kept, as a new one does");
    assert_eq!(disk.current(id("b")).len(), 1);
    // Only the current one is moved, normalized and kept.
    let all = move_take(&disk, &script(), id("b"), -200).unwrap();
    assert!(all[1].previous.iter().all(|t| t.offset_ms == 0));
    let all = keep_take(&disk, &script(), id("b")).unwrap();
    assert!(all[1].previous.iter().all(|t| !t.kept));
    assert_eq!(numbers(&use_take(&disk, &script(), id("b"), 1).unwrap()), (1, vec![3, 2]), "the current one stays");
    assert_eq!(states(&line_takes(&disk, &script()).unwrap())[1], ("b", LineState::Kept));
}

/// Jakub, 23 Dec: "You can actually store 5 instead of 3".
#[test]
fn a_line_keeps_five_previous_takes_and_the_oldest_goes_first() {
    let disk = Disk::default();
    for n in 1..=6 {
        retake(&disk, n);
    }
    assert_eq!(PREVIOUS_MAX, 5);
    assert_eq!(disk.files(id("b")), vec![1, 2, 3, 4, 5, 6]);
    assert_eq!(numbers(&retake(&disk, 7)), (7, vec![6, 5, 4, 3, 2]));
    assert_eq!(disk.files(id("b")), vec![2, 3, 4, 5, 6, 7], "its recordings go too");
    assert!(matches!(use_take(&disk, &script(), id("b"), 1), Err(TakeError::NoTake)));
}

/// Going back to the oldest take and pressing Retake by accident must not lose it.
#[test]
fn the_take_used_until_a_retake_is_never_the_one_that_goes() {
    let disk = Disk::default();
    for n in 1..=6 {
        retake(&disk, n);
    }
    use_take(&disk, &script(), id("b"), 1).unwrap();
    assert_eq!(numbers(&retake(&disk, 7)), (7, vec![6, 5, 4, 3, 1]));
    assert_eq!(disk.files(id("b")), vec![1, 3, 4, 5, 6, 7]);
}

/// DUB-185, Jakub, 26 Dec: "pressing retake should first erase current take so you can hear clear preview".
#[test]
fn a_cleared_take_leaves_its_line_to_do_and_can_be_used_again() {
    let disk = Disk::default();
    retake(&disk, 1);
    keep_take(&disk, &script(), id("b")).unwrap();
    leave_for_later(&disk, &script(), id("b"), true).unwrap();
    let all = clear_take(&disk, &script(), id("b")).unwrap();
    assert_eq!(states(&all)[1], ("b", LineState::Todo));
    assert!(all[1].take.is_none());
    assert_eq!(all[1].previous.iter().map(|t| (t.number, t.kept)).collect::<Vec<_>>(), vec![(1, false)]);
    assert_eq!(clear_take(&disk, &script(), id("b")).unwrap(), all, "with no take there's nothing to clear");
    assert_eq!(numbers(&retake(&disk, 2)), (2, vec![1]));
    clear_take(&disk, &script(), id("b")).unwrap();
    assert_eq!(numbers(&use_take(&disk, &script(), id("b"), 1).unwrap()), (1, vec![2]));
}

#[test]
fn the_take_cleared_last_is_never_the_one_that_goes() {
    let disk = Disk::default();
    for n in 1..=6 {
        retake(&disk, n);
    }
    use_take(&disk, &script(), id("b"), 1).unwrap();
    clear_take(&disk, &script(), id("b")).unwrap();
    assert_eq!(disk.files(id("b")), vec![1, 3, 4, 5, 6]);
    assert_eq!(numbers(&retake(&disk, 7)), (7, vec![6, 5, 4, 3, 1]));
}

#[test]
fn a_previous_take_from_before_the_line_moved_asks_for_a_new_one() {
    let disk = Disk::default();
    retake(&disk, 1);
    let mut edited = script();
    edited.lines[0].start_ms = 10_500;
    let all = save_take(&disk, &edited, id("b"), 10_500, &VOICE, 48_000, None, true).unwrap();
    assert_eq!(states(&all)[1], ("b", LineState::Recorded));
    assert_eq!(states(&use_take(&disk, &edited, id("b"), 1).unwrap())[1], ("b", LineState::Moved));
}

/// DUB-12: what a player sends is kept at once. Their previous takes are on their side.
#[test]
fn a_take_a_player_sent_is_kept_and_replaces_the_one_before() {
    let disk = Disk::default();
    for n in [1, 2] {
        save_sent_take(&disk, &script(), id("b"), 10_000, &vec![0.1; n], 48_000, None, true).unwrap();
    }
    let all = line_takes(&disk, &script()).unwrap();
    assert_eq!(states(&all)[1], ("b", LineState::Kept));
    assert!(all[1].previous.is_empty());
    assert_eq!(disk.current(id("b")).len(), 2);
    assert_eq!(disk.files(id("b")).len(), 1);
}

/// DUB-157: a take no app records would spoil the export, or make it fail.
#[test]
fn a_take_no_app_records_is_refused() {
    let disk = Disk::default();
    let send = |start_ms, samples: usize, rate| save_sent_take(&disk, &script(), id("b"), start_ms, &vec![0.1; samples], rate, None, false).is_ok();
    // Its line begins at 10 s.
    assert!(!send(10_000, 0, 48_000), "empty");
    assert!(!send(10_000, 100, 1), "one sample a second");
    assert!(!send(10_000, 100, 4_000_000_000));
    assert!(!send(3_600_000, 100, 48_000), "an hour away");
    assert!(!send(u64::MAX, 100, 48_000));
    assert!(!send(10_000, 120 * 8_000, 8_000), "two minutes for one line");
    assert!(disk.takes.borrow().takes.is_empty());
    // Moved as far as the app lets anyone, and a second over the end.
    for start in [10_000 - OFFSET_MAX_MS as u64, 10_000 + OFFSET_MAX_MS as u64] {
        assert!(send(start, 5 * 8_000, 8_000));
    }
    assert!(send(10_000, 5 * 192_000, 192_000));
}

#[test]
fn wav_round_trip_keeps_rate_and_samples() {
    let bytes = encode_mono16(&[0.0, 0.5, -0.5, 1.0, -1.0, 2.0], 44_100);
    let (s, rate) = mono16(&bytes).unwrap();
    assert_eq!(rate, 44_100);
    let want = [0.0, 0.5, -0.5, 1.0, -1.0, 1.0];
    assert_eq!(s.len(), want.len());
    for (got, want) in s.iter().zip(want) {
        assert!((got - want).abs() < 1.0 / 16_000.0, "{got} vs {want}");
    }
}

/// DUB-213: after a part of the video is cut out, a take stayed at the old time and was exported seconds from its line.
#[test]
fn takes_go_with_their_lines_when_the_video_is_cut() {
    let line = |id: &str, a, b| Line { id: named(id), character: None, start_ms: a, end_ms: b, text: String::new() };
    let script = Script { characters: vec![], lines: vec![line("1", 2_000, 4_000), line("2", 12_000, 14_000), line("3", 20_000, 22_000), line("4", 30_000, 31_000)] };
    let disk = Disk::default();
    let whole = [(0, u64::MAX)];
    for (id, at) in [("1", 1_500), ("2", 11_500), ("2", 11_600), ("3", 19_500), ("4", 29_500)] {
        save_take(&disk, &script, named(id), at, &[0.1; 10], 1_000, None, false).unwrap();
        keep_take(&disk, &script, named(id)).unwrap();
    }
    move_take(&disk, &script, named("2"), 300).unwrap();
    // 6 s out before line 2, line 3 out altogether.
    let new = [(0, 5_000), (11_000, 16_000), (25_000, 60_000)];
    cut_takes(&disk, &script, &whole, &new).unwrap();
    let after = letsdubit_core::clip::move_lines(&script, &whole, &new);
    let rows = line_takes(&disk, &after).unwrap();
    let got: Vec<_> = rows.iter().map(|r| (r.line, r.take.as_ref().unwrap().start_ms, r.take.as_ref().unwrap().offset_ms, r.state)).collect();
    assert_eq!(got, vec![(named("1"), 1_500, 0, LineState::Kept), (named("2"), 5_600, 300, LineState::Kept), (named("4"), 14_500, 0, LineState::Kept)]);
    assert_eq!(rows[1].previous[0].start_ms, 5_500, "one to go back to moves too");
    // The cut undone: back where they were.
    cut_takes(&disk, &after, &new, &whole).unwrap();
    assert_eq!(disk.takes.borrow().takes.iter().map(|t| t.start_ms).collect::<Vec<_>>(), vec![1_500, 11_600, 29_500]);
}

#[test]
fn a_take_that_would_begin_before_a_cut_video_does_keeps_its_place() {
    let script = Script { characters: vec![], lines: vec![Line { id: named("1"), character: None, start_ms: 5_000, end_ms: 7_000, text: String::new() }] };
    let disk = Disk::default();
    save_take(&disk, &script, named("1"), 4_500, &[0.1; 10], 1_000, None, false).unwrap();
    cut_takes(&disk, &script, &[(0, 60_000)], &[(4_800, 60_000)]).unwrap();
    let t = &disk.takes.borrow().takes[0];
    assert_eq!((t.start_ms, t.offset_ms), (0, -300));
}
