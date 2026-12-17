//! DUB-11: takes for each line, kept, redone, moved or left for later, with a fake disk.

use letsdubit_core::ports::TakeStore;
use letsdubit_core::script::{Line, Script};
use letsdubit_core::take::{
    LineState, OFFSET_MAX_MS, TakeError, Takes, keep_take, leave_for_later, line_takes, move_take,
    save_take, start_over,
};
use letsdubit_core::wav::{encode_mono16, mono16};
use std::cell::RefCell;
use std::collections::BTreeMap;
use std::io;

#[derive(Default)]
struct Disk {
    takes: RefCell<BTreeMap<String, Takes>>,
    audio: RefCell<BTreeMap<(String, String), Vec<u8>>>,
}

impl TakeStore for Disk {
    fn load_takes(&self, project: &str) -> io::Result<Takes> {
        Ok(self
            .takes
            .borrow()
            .get(project)
            .cloned()
            .unwrap_or_default())
    }
    fn save_takes(&self, project: &str, takes: &Takes) -> io::Result<()> {
        self.takes
            .borrow_mut()
            .insert(project.into(), takes.clone());
        Ok(())
    }
    fn write_take_audio(&self, project: &str, line: &str, wav: &[u8]) -> io::Result<()> {
        self.audio
            .borrow_mut()
            .insert((project.into(), line.into()), wav.to_vec());
        Ok(())
    }
    fn remove_take_audio(&self, project: &str, line: &str) -> io::Result<()> {
        self.audio
            .borrow_mut()
            .remove(&(project.into(), line.into()));
        Ok(())
    }
}

fn line(id: &str, start_ms: u64, end_ms: u64) -> Line {
    Line {
        id: id.into(),
        character: None,
        start_ms,
        end_ms,
        text: format!("line {id}"),
    }
}

/// Stored out of time order on purpose.
fn script() -> Script {
    Script {
        characters: vec![],
        lines: vec![
            line("b", 10_000, 12_000),
            line("a", 1_200, 2_000),
            line("c", 20_000, 21_500),
        ],
    }
}

fn states(v: &[letsdubit_core::take::LineTake]) -> Vec<(&str, LineState)> {
    v.iter().map(|t| (t.line.as_str(), t.state)).collect()
}

const VOICE: [f32; 4] = [0.0, 0.5, -0.5, 0.25];

#[test]
fn every_line_is_listed_in_time_order_with_nothing_recorded() {
    let disk = Disk::default();
    let all = line_takes(&disk, "p", &script()).unwrap();
    assert_eq!(
        states(&all),
        vec![
            ("a", LineState::Todo),
            ("b", LineState::Todo),
            ("c", LineState::Todo)
        ]
    );
    assert!(all.iter().all(|t| t.take.is_none()));
}

#[test]
fn a_recording_is_saved_as_a_wav_where_it_started_and_not_kept_yet() {
    let disk = Disk::default();
    let all = save_take(&disk, "p", &script(), "b", 10_000, &VOICE, 48_000).unwrap();
    assert_eq!(states(&all)[1], ("b", LineState::Recorded));
    let t = all[1].take.clone().unwrap();
    assert_eq!(
        (
            t.start_ms,
            t.offset_ms,
            t.kept,
            t.line_start_ms,
            t.line_end_ms
        ),
        (10_000, 0, false, 10_000, 12_000)
    );
    let (samples, rate) =
        mono16(&disk.audio.borrow()[&("p".to_string(), "b".to_string())]).unwrap();
    assert_eq!(rate, 48_000);
    assert_eq!(samples.len(), VOICE.len());
}

#[test]
fn a_retake_replaces_the_old_one() {
    let disk = Disk::default();
    save_take(&disk, "p", &script(), "b", 10_000, &VOICE, 48_000).unwrap();
    keep_take(&disk, "p", &script(), "b").unwrap();
    let all = save_take(&disk, "p", &script(), "b", 10_040, &[0.1; 10], 48_000).unwrap();
    assert_eq!(
        states(&all)[1],
        ("b", LineState::Recorded),
        "a new recording waits to be kept again"
    );
    assert_eq!(all[1].take.as_ref().unwrap().start_ms, 10_040);
    assert_eq!(disk.load_takes("p").unwrap().takes.len(), 1);
    let (samples, _) = mono16(&disk.audio.borrow()[&("p".to_string(), "b".to_string())]).unwrap();
    assert_eq!(samples.len(), 10);
}

#[test]
fn keeping_ticks_the_line_and_removes_its_later_flag() {
    let disk = Disk::default();
    let all = leave_for_later(&disk, "p", &script(), "b", true).unwrap();
    assert_eq!(states(&all)[1], ("b", LineState::Later));
    let all = save_take(&disk, "p", &script(), "b", 10_000, &VOICE, 48_000).unwrap();
    assert_eq!(
        states(&all)[1],
        ("b", LineState::Later),
        "the flag stays until the take is kept"
    );
    let all = keep_take(&disk, "p", &script(), "b").unwrap();
    assert_eq!(states(&all)[1], ("b", LineState::Kept));
    assert!(disk.load_takes("p").unwrap().later.is_empty());
    let all = leave_for_later(&disk, "p", &script(), "a", true).unwrap();
    let all2 = leave_for_later(&disk, "p", &script(), "a", false).unwrap();
    assert_eq!(
        (states(&all)[0].1, states(&all2)[0].1),
        (LineState::Later, LineState::Todo)
    );
}

#[test]
fn keeping_or_moving_needs_a_take_and_a_line() {
    let disk = Disk::default();
    assert!(matches!(
        keep_take(&disk, "p", &script(), "a"),
        Err(TakeError::NoTake)
    ));
    assert!(matches!(
        move_take(&disk, "p", &script(), "a", 100),
        Err(TakeError::NoTake)
    ));
    assert!(matches!(
        save_take(&disk, "p", &script(), "zz", 0, &VOICE, 48_000),
        Err(TakeError::NoSuchLine)
    ));
    assert!(matches!(
        leave_for_later(&disk, "p", &script(), "zz", true),
        Err(TakeError::NoSuchLine)
    ));
}

#[test]
fn a_take_moves_by_its_offset_up_to_two_seconds() {
    let disk = Disk::default();
    save_take(&disk, "p", &script(), "b", 10_000, &VOICE, 48_000).unwrap();
    let all = move_take(&disk, "p", &script(), "b", -100).unwrap();
    assert_eq!(all[1].take.as_ref().unwrap().offset_ms, -100);
    let all = move_take(&disk, "p", &script(), "b", 9_000).unwrap();
    assert_eq!(all[1].take.as_ref().unwrap().offset_ms, OFFSET_MAX_MS);
    let all = move_take(&disk, "p", &script(), "b", 0).unwrap();
    assert_eq!(all[1].take.as_ref().unwrap().offset_ms, 0);
}

#[test]
fn everything_is_read_back_from_the_store() {
    let disk = Disk::default();
    save_take(&disk, "p", &script(), "b", 10_000, &VOICE, 48_000).unwrap();
    move_take(&disk, "p", &script(), "b", 200).unwrap();
    keep_take(&disk, "p", &script(), "b").unwrap();
    leave_for_later(&disk, "p", &script(), "c", true).unwrap();
    let all = line_takes(&disk, "p", &script()).unwrap();
    assert_eq!(
        states(&all),
        vec![
            ("a", LineState::Todo),
            ("b", LineState::Kept),
            ("c", LineState::Later)
        ]
    );
    assert_eq!(all[1].take.as_ref().unwrap().offset_ms, 200);
}

#[test]
fn a_moved_line_asks_for_a_new_take_and_a_deleted_one_loses_its_take() {
    let disk = Disk::default();
    save_take(&disk, "p", &script(), "b", 10_000, &VOICE, 48_000).unwrap();
    keep_take(&disk, "p", &script(), "b").unwrap();
    save_take(&disk, "p", &script(), "c", 20_000, &VOICE, 48_000).unwrap();
    let mut edited = script();
    edited.lines[0].start_ms = 10_500; // b moved
    edited.lines.retain(|l| l.id != "c"); // c deleted
    let all = line_takes(&disk, "p", &edited).unwrap();
    assert_eq!(
        states(&all),
        vec![("a", LineState::Todo), ("b", LineState::Moved)]
    );
    assert!(
        all[1].take.is_some(),
        "the old take stays until it is replaced"
    );
    assert_eq!(
        disk.load_takes("p")
            .unwrap()
            .takes
            .iter()
            .map(|t| t.line.as_str())
            .collect::<Vec<_>>(),
        vec!["b"]
    );
    assert!(
        !disk
            .audio
            .borrow()
            .contains_key(&("p".to_string(), "c".to_string()))
    );
    // A new take at the new times is fine again.
    save_take(&disk, "p", &edited, "b", 10_500, &VOICE, 48_000).unwrap();
    let all = keep_take(&disk, "p", &edited, "b").unwrap();
    assert_eq!(states(&all)[1], ("b", LineState::Kept));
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

/// DUB-29 (Jakub, 17 Dec 03:51): a new party with the same project "continues from where you left instead of starting over".
#[test]
fn starting_over_drops_every_take_and_later_flag() {
    let disk = Disk::default();
    save_take(&disk, "p", &script(), "b", 10_000, &VOICE, 48_000).unwrap();
    keep_take(&disk, "p", &script(), "b").unwrap();
    leave_for_later(&disk, "p", &script(), "c", true).unwrap();
    save_take(&disk, "q", &script(), "a", 1_200, &VOICE, 48_000).unwrap();
    start_over(&disk, "p").unwrap();
    let all = line_takes(&disk, "p", &script()).unwrap();
    assert_eq!(
        states(&all),
        vec![
            ("a", LineState::Todo),
            ("b", LineState::Todo),
            ("c", LineState::Todo)
        ]
    );
    assert!(
        disk.audio
            .borrow()
            .get(&("p".to_string(), "b".to_string()))
            .is_none(),
        "the old recording is gone"
    );
    assert!(
        disk.audio
            .borrow()
            .get(&("q".to_string(), "a".to_string()))
            .is_some(),
        "other projects keep theirs"
    );
}
