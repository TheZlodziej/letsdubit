//! DUB-157: what a player sends can't fill the host's memory or spoil the export, and the host knows when the players have
//! the dubbed video.

#[path = "support/ids.rs"]
mod ids;
#[path = "support/table_codec.rs"]
mod table_codec;

use ids::named;
use letsdubit_core::game::{Character, GameMessage, LineInfo, Part};
use letsdubit_core::host::{HostSession, OPEN_FRAMES};
use letsdubit_core::id::Id;
use letsdubit_core::session::{Effect, Session};
use letsdubit_core::take::sent_bytes_max;
use letsdubit_protocol::chunk::{split, CHUNK_SIZE};
use letsdubit_protocol::{ClientFrame, Device, Payload, RelayFrame, Route};
use std::sync::{Arc, Mutex};
use table_codec::{deliver, sent_message, TableCodec};

type Host = HostSession<TableCodec>;

#[derive(Clone, Default)]
struct Saved(Arc<Mutex<Vec<(Id, usize)>>>);
impl letsdubit_core::ports::TakeSink for Saved {
    fn take(&self, line: &Id, _: u64, wav: &[u8], _: bool) -> std::io::Result<()> {
        self.0.lock().unwrap().push((*line, wav.len()));
        Ok(())
    }
}

/// Ola plays Vela, the host Bolt. Line 1 is a second long and Vela's, line 2 is Bolt's.
fn game(codec: &TableCodec, saved: &Saved) -> Host {
    let mut s = HostSession::new("i".into(), "ws://r".into(), "Jakub".into(), codec.clone()).with_takes(Box::new(saved.clone()));
    s.host();
    s.connected();
    s.frame(RelayFrame::LobbyCreated { code: "KXR428".into(), host_token: "t".into() });
    s.frame(RelayFrame::PeerJoined { peer: 1, name: "Ola".into(), device: Device::Browser, rejoined: false });
    let line = |n: u64, who: &str| LineInfo { id: named(&n.to_string()), character: named(who), start_ms: n * 5000, end_ms: n * 5000 + 1000, text: String::new() };
    let who = |name: &str| Character { id: named(name), name: name.into(), colour: "#A98BFF".into(), lines: 1 };
    s.set_lines(vec![line(1, "Vela"), line(2, "Bolt")]);
    s.set_cast(vec![who("Vela"), who("Bolt")]);
    s.assign(&named("Vela"), Part::Player("Ola".into()));
    s.assign(&named("Bolt"), Part::Host);
    s.start_recording();
    s
}

fn told(codec: &TableCodec, fx: &[Effect]) -> Vec<GameMessage> {
    fx.iter().filter_map(|e| if let Effect::Send(f) = e { sent_message(codec, f) } else { None }).filter(|(to, _)| *to == Route::Peer(1)).map(|(_, m)| m).collect()
}

fn pieces(fx: &[Effect]) -> usize {
    fx.iter().filter(|e| matches!(e, Effect::Send(ClientFrame::Send { payload, .. }) if matches!(Payload::decode(payload), Ok(Payload::Chunk(_))))).count()
}

fn announce(s: &mut Host, codec: &TableCodec, line: &str, file_id: u64, tries: u32) -> Vec<Effect> {
    s.frame(deliver(codec, 1, &GameMessage::Take { line: named(line), start_ms: 5000, file_id, tries, normalize: false, game: None }))
}

/// The first piece of a file this big.
fn piece(s: &mut Host, file_id: u64, total_size: u64) -> Vec<Effect> {
    s.frame(RelayFrame::Deliver { from: 1, payload: Payload::Chunk(split(file_id, vec![0; total_size as usize]).remove(0)).encode() })
}

/// The dubbed video, 100 MB, on its way: a player's window of it went at once.
fn sharing(s: &mut Host) {
    assert_eq!(pieces(&s.share_result(vec![0u8; 400 * CHUNK_SIZE], "x.zip".into(), String::new(), String::new())), 32);
}

/// Finding 130: a take longer than anyone records isn't gathered, and its player goes on with the next one.
#[test]
fn a_take_far_longer_than_its_line_is_refused_at_its_first_piece() {
    let codec = TableCodec::default();
    let mut s = game(&codec, &Saved::default());
    announce(&mut s, &codec, "1", 5, 1);
    let max = sent_bytes_max(1000);
    assert_eq!(max, 31_000 * 2 * 192, "30 s more than the line, 16 bits at 192 kHz");
    assert_eq!(told(&codec, &piece(&mut s, 5, max + 1)), [GameMessage::TakeIn { file_id: 5 }, GameMessage::TakeLost { line: named("1") }]);
    // One that long is still taken.
    announce(&mut s, &codec, "1", 6, 1);
    assert!(told(&codec, &piece(&mut s, 6, max)).is_empty());
}

/// Finding 130: takes begun and never finished stayed in the host's memory, each its own.
#[test]
fn only_the_take_a_player_sends_now_is_kept_in_memory() {
    let codec = TableCodec::default();
    let saved = Saved::default();
    let mut s = game(&codec, &saved);
    announce(&mut s, &codec, "1", 5, 1);
    piece(&mut s, 5, 300_000);
    announce(&mut s, &codec, "1", 6, 1);
    let rest = Payload::Chunk(split(5, vec![0; 300_000]).remove(1)).encode();
    s.frame(RelayFrame::Deliver { from: 1, payload: rest });
    assert!(saved.0.lock().unwrap().is_empty());
    assert_eq!(told(&codec, &piece(&mut s, 6, 100)), [GameMessage::TakeIn { file_id: 6 }]);
    assert_eq!(*saved.0.lock().unwrap(), [(named("1"), 100)]);
}

/// Finding 130: a take of somebody else's line isn't gathered either; an honest player whose part was just given away goes on.
#[test]
fn a_take_of_a_line_they_dont_play_is_answered_at_once() {
    let codec = TableCodec::default();
    let saved = Saved::default();
    let mut s = game(&codec, &saved);
    for (line, file_id) in [("2", 5), ("nobody", 6)] {
        assert_eq!(told(&codec, &announce(&mut s, &codec, line, file_id, 1)), [GameMessage::TakeIn { file_id }]);
        assert!(piece(&mut s, file_id, 100).is_empty());
    }
    assert!(saved.0.lock().unwrap().is_empty());
}

#[test]
fn a_made_up_number_of_takes_stays_a_number() {
    let codec = TableCodec::default();
    let mut s = game(&codec, &Saved::default());
    announce(&mut s, &codec, "1", 5, u32::MAX);
    assert_eq!(s.view().cast[0].takes, 9_999);
}

/// Finding 130: a player who says pieces arrived before they went had the whole file read into the host's memory.
#[test]
fn pieces_wait_on_disk_while_many_wait_to_be_sent() {
    let codec = TableCodec::default();
    let mut s = game(&codec, &Saved::default());
    sharing(&mut s);
    let mut waiting = 32;
    for _ in 0..2_000 {
        s.waiting(waiting);
        waiting += s.frame(deliver(&codec, 1, &GameMessage::Got)).len();
    }
    assert_eq!(waiting, OPEN_FRAMES);
    // They go on once there is room, and to the end.
    let mut sent = OPEN_FRAMES;
    for _ in 0..400 {
        let fx = s.waiting(0);
        sent += pieces(&fx) + pieces(&s.frame(deliver(&codec, 1, &GameMessage::Got)));
    }
    assert_eq!(sent, 400);
}

/// Finding 130: every take a player announces was told to everyone, so one player without end had the relay drop the
/// others, whose queues hold 64 frames.
#[test]
fn a_flood_of_takes_isnt_told_to_everyone_one_by_one() {
    let codec = TableCodec::default();
    let mut s = game(&codec, &Saved::default());
    s.retry_due();
    let state = |fx: &[Effect]| fx.iter().filter_map(|e| if let Effect::Send(f) = e { sent_message(&codec, f) } else { None }).filter(|(_, m)| matches!(m, GameMessage::LobbyState { .. })).count();
    let mut fx = vec![];
    for tries in 1..=5_000 {
        s.waiting(0);
        fx.extend(announce(&mut s, &codec, "1", u64::from(tries), tries));
    }
    assert_eq!(state(&fx), 20);
    // After a pause they hear how it is now.
    assert_eq!(fx.iter().filter(|e| matches!(e, Effect::RetryAfter(_))).count(), 1);
    assert_eq!(state(&s.waiting(0)), 0);
    assert_eq!(state(&s.retry_due()), 1);
    assert_eq!(state(&s.retry_due()), 0);
}

/// With too much waiting to be sent, requests aren't answered at all.
#[test]
fn a_flood_of_requests_doesnt_pile_up() {
    let codec = TableCodec::default();
    let mut s = game(&codec, &Saved::default());
    let mut waiting = 0;
    for n in 0..5_000 {
        s.waiting(waiting);
        waiting += announce(&mut s, &codec, "2", n, 1).len();
    }
    assert!(waiting <= 4 * OPEN_FRAMES + 1, "{waiting} frames");
}

/// Finding 132: the host read "Sent to the players" as soon as the first pieces went.
#[test]
fn the_dubbed_video_is_sent_once_every_player_there_has_all_of_it() {
    let codec = TableCodec::default();
    let mut s = game(&codec, &Saved::default());
    s.stop_recording();
    assert_eq!(s.view().result_sent, None, "nothing to send");
    sharing(&mut s);
    for left in (0..400).rev() {
        assert_eq!(s.view().result_sent, Some(false), "{left} pieces left");
        s.frame(deliver(&codec, 1, &GameMessage::Got));
    }
    assert_eq!(s.view().result_sent, Some(true));
    // Somebody who joins later gets it too.
    s.frame(RelayFrame::PeerJoined { peer: 2, name: "Ania".into(), device: Device::Browser, rejoined: false });
    assert_eq!(s.view().result_sent, Some(false));
    s.frame(RelayFrame::PeerLeft { peer: 2 });
    assert_eq!(s.view().result_sent, Some(true));
    s.frame(RelayFrame::PeerLeft { peer: 1 });
    assert_eq!(s.view().result_sent, None, "nobody there");
    s.withdraw_result();
    assert_eq!(s.view().result_sent, None);
}
