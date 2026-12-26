//! DUB-148: takes survive when a game goes wrong: the server is gone, the app crashed, the disk is full, a friend left.

#[path = "support/ids.rs"]
mod ids;
#[path = "support/table_codec.rs"]
mod table_codec;

use ids::named;
use letsdubit_core::game::{Character, GameMessage, LineInfo, Part};
use letsdubit_core::host::{HostSession, OpenGame, OpenParty, Status};
use letsdubit_core::id::Id;
use letsdubit_core::player::PlayerSession;
use letsdubit_core::session::{Effect, Session};
use letsdubit_protocol::{chunk, ClientFrame, Device, ErrorCode, Payload, PlayerInfo, RelayFrame, Route, HOST};
use std::io::ErrorKind;
use std::sync::{Arc, Mutex};
use table_codec::{deliver, sent_message, TableCodec};

type Host = HostSession<TableCodec>;
type Player = PlayerSession<TableCodec>;

/// A disk that fails as it's told to.
#[derive(Clone, Default)]
struct Disk(Arc<Mutex<Option<ErrorKind>>>);
impl Disk {
    fn is(&self, fails: Option<ErrorKind>) {
        *self.0.lock().unwrap() = fails;
    }
}
impl letsdubit_core::ports::TakeSink for Disk {
    fn take(&self, _: &Id, _: u64, _: &[u8], _: bool) -> std::io::Result<()> {
        self.0.lock().unwrap().map_or(Ok(()), |kind| Err(kind.into()))
    }
}

fn joined(peer: u32, name: &str) -> RelayFrame {
    RelayFrame::PeerJoined { peer, name: name.into(), device: Device::Browser, rejoined: false }
}

/// Vela has lines 1, 2 and 3, Bolt line 4.
fn cast(s: &mut Host) {
    let line = |n: u64, who: &str| LineInfo { id: named(&n.to_string()), character: named(who), start_ms: n * 1000, end_ms: n * 1000 + 500, text: String::new() };
    let who = |name: &str, lines| Character { id: named(name), name: name.into(), colour: "#A98BFF".into(), lines };
    s.set_lines(vec![line(1, "Vela"), line(2, "Vela"), line(3, "Vela"), line(4, "Bolt")]);
    s.set_cast(vec![who("Vela", 3), who("Bolt", 1)]);
}

/// A party being recorded: Ola plays Vela, the host Bolt.
fn game(codec: &TableCodec, disk: &Disk) -> Host {
    let mut s = HostSession::new("i".into(), "ws://r".into(), "Jakub".into(), codec.clone()).with_takes(Box::new(disk.clone()));
    s.host();
    s.connected();
    s.frame(RelayFrame::LobbyCreated { code: "KXR428".into(), host_token: "t".into() });
    s.frame(joined(1, "Ola"));
    cast(&mut s);
    s.assign(&named("Vela"), Part::Player("Ola".into()));
    s.assign(&named("Bolt"), Part::Host);
    s.start_recording();
    s
}

fn announce(s: &mut Host, codec: &TableCodec, line: &str, file_id: u64, game: Option<u32>) -> Vec<Effect> {
    s.frame(deliver(codec, 1, &GameMessage::Take { line: named(line), start_ms: 0, file_id, tries: 1, normalize: false, game }))
}

fn pieces(s: &mut Host, file_id: u64) -> Vec<Effect> {
    chunk::split(file_id, vec![7; 10]).into_iter().flat_map(|c| s.frame(RelayFrame::Deliver { from: 1, payload: Payload::Chunk(c).encode() })).collect()
}

fn take(s: &mut Host, codec: &TableCodec, line: &str, file_id: u64) -> Vec<Effect> {
    announce(s, codec, line, file_id, None);
    pieces(s, file_id)
}

fn told(codec: &TableCodec, e: &[Effect]) -> Vec<(Route, GameMessage)> {
    e.iter().filter_map(|x| if let Effect::Send(f) = x { sent_message(codec, f) } else { None }).collect()
}

fn game_number(codec: &TableCodec, e: &[Effect]) -> u32 {
    told(codec, e).into_iter().find_map(|(_, m)| if let GameMessage::Game { number } = m { Some(number) } else { None }).expect("the game's number")
}

fn missing(s: &Host) -> Vec<u32> {
    s.view().cast.iter().map(|c| c.missing).collect()
}

/// Finding 11: the server came back without the party, and the host's game ended with it.
#[test]
fn a_game_whose_party_is_gone_keeps_who_played_it() {
    let codec = TableCodec::default();
    for gone in [RelayFrame::LobbyClosed, RelayFrame::Error(ErrorCode::NoSuchLobby), RelayFrame::Error(ErrorCode::BadToken)] {
        let mut s = game(&codec, &Disk::default());
        take(&mut s, &codec, "1", 5);
        s.connection_lost();
        s.connected();
        assert_eq!(s.frame(gone), vec![Effect::Disconnect]);
        let v = s.view();
        assert_eq!((v.status, v.recording), (Status::Closed, false));
        let who = |s: &Host| s.view().played.into_iter().map(|(_, r)| (r.played_by.unwrap_or_default(), r.kept)).collect::<Vec<_>>();
        assert_eq!(who(&s), [("Ola".to_string(), 1), ("Jakub".to_string(), 0)]);
        // The host goes on, also with a line of Ola's.
        s.kept(named("4"), true);
        s.kept(named("2"), true);
        assert_eq!(who(&s), [("Ola, Jakub".to_string(), 2), ("Jakub".to_string(), 1)]);
        s.forget_game();
        assert!(s.view().played.is_empty());
    }
}

/// The result of a game that ended before the party did stays its own too.
#[test]
fn a_party_gone_after_its_game_keeps_who_played_it() {
    let codec = TableCodec::default();
    let mut s = game(&codec, &Disk::default());
    take(&mut s, &codec, "1", 5);
    s.stop_recording();
    s.frame(RelayFrame::LobbyClosed);
    assert_eq!(s.view().played[0].1.played_by.as_deref(), Some("Ola"));
    // An open party's cast isn't forgotten by a game on its way.
    let mut s = game(&codec, &Disk::default());
    s.stop_recording();
    s.forget_game();
    assert!(!s.view().played.is_empty());
}

fn person(peer: u32, name: &str) -> PlayerInfo {
    PlayerInfo { peer, name: name.into(), device: Device::Browser, connected: true }
}

/// The app started again after a crash, with the kept takes found on disk.
fn next_run(codec: &TableCodec, party: OpenParty, kept: &[&str], now: Vec<PlayerInfo>) -> (Host, Vec<Effect>) {
    let mut s = HostSession::new("i".into(), "ws://r".into(), "Kuba".into(), codec.clone()).with_takes(Box::new(Disk::default())).counting_from(700);
    assert_eq!(s.open_party(), None);
    cast(&mut s);
    s.set_kept(kept.iter().map(|l| named(l)).collect());
    assert_eq!(s.reopen(party), vec![Effect::Connect("ws://r".into())]);
    assert_eq!(s.connected(), vec![Effect::Send(ClientFrame::ResumeHost { code: "KXR428".into(), host_token: "t".into() })]);
    let e = s.frame(RelayFrame::HostResumed { code: "KXR428".into(), players: now });
    (s, e)
}

/// Finding 12, and Jakub, 25 Dec: "it asked me but it didnt remember my character assignment or didnt resume the game so
/// what's the point of it?"
#[test]
fn a_party_left_open_goes_on_with_its_game() {
    let codec = TableCodec::default();
    let mut before = game(&codec, &Disk::default());
    let number = game_number(&codec, &before.start_recording());
    take(&mut before, &codec, "1", 5);
    let open = before.open_party().expect("open");
    // The take of line 2 was saved just before the crash, which only the disk knows.
    let (mut s, e) = next_run(&codec, open.clone(), &["1", "2"], vec![person(1, "Ola")]);
    let v = s.view();
    assert_eq!((v.status, v.name.as_str(), v.recording, v.players.len()), (Status::Open, "Jakub", true, 1));
    let parts = |s: &Host| s.view().cast.into_iter().map(|c| (c.part, c.kept)).collect::<Vec<_>>();
    assert_eq!(parts(&s), [(Part::Player("Ola".into()), 2), (Part::Host, 0)]);
    assert_eq!((v.cast[0].takes, missing(&s)), (1, vec![1, 1]));
    // Her app goes on with the same game: it keeps its takes and sends the ones it still has.
    assert_eq!(game_number(&codec, &e), number);
    let told = told(&codec, &e);
    assert!(told.iter().any(|(_, m)| matches!(m, GameMessage::LobbyState { recording: true, cancelled: false, host_in_lobby: false, .. })));
    assert!(told.contains(&(Route::Peer(1), GameMessage::KeptLines { lines: vec![named("1"), named("2")] })));
    announce(&mut s, &codec, "3", 6, Some(number));
    pieces(&mut s, 6);
    s.stop_recording();
    let played = |s: &Host| s.view().played.into_iter().map(|(_, r)| (r.played_by.unwrap_or_default(), r.kept)).collect::<Vec<_>>();
    assert_eq!(played(&s), [("Ola".to_string(), 3), ("Jakub".to_string(), 0)]);
    // A result doesn't get the number of a file a player may still have.
    let e = s.share_result(vec![1; 10], "a.zip".into(), String::new(), String::new());
    let file = |e: &[Effect]| crate::told(&codec, e).into_iter().find_map(|(_, m)| if let GameMessage::Result { file_id, .. } = m { Some(file_id) } else { None }).unwrap();
    assert!(file(&e) > 1_000_000);

    // It crashes once more, on Result.
    let open = s.open_party().unwrap();
    assert!(!open.game.as_ref().unwrap().recording);
    let (s, e) = next_run(&codec, open.clone(), &["1", "2", "3"], vec![person(1, "Ola")]);
    assert!(!s.view().recording);
    assert_eq!(played(&s), [("Ola".to_string(), 3), ("Jakub".to_string(), 0)]);
    assert!(crate::told(&codec, &e).iter().any(|(_, m)| matches!(m, GameMessage::LobbyState { recording: false, cancelled: false, .. })));
    // A party that runs isn't replaced.
    let mut s = s;
    assert_eq!(s.reopen(open), vec![]);
}

/// Who left or took a new name while the app was gone is told apart, as after a lost connection.
#[test]
fn the_people_may_have_changed_while_the_app_was_gone() {
    let codec = TableCodec::default();
    let open = game(&codec, &Disk::default()).open_party().unwrap();
    let vela = |s: &Host| s.view().cast[0].part.clone();
    assert_eq!(vela(&next_run(&codec, open.clone(), &[], vec![person(1, "Olga")]).0), Part::Player("Olga".into()));
    let (s, _) = next_run(&codec, open, &["1"], vec![person(2, "Ola")]);
    assert_eq!(vela(&s), Part::Original);
    // Her lines still miss their takes.
    assert_eq!(missing(&s), [2, 1]);
    assert!(s.view().recording);
}

#[test]
fn a_crash_in_the_lobby_keeps_the_characters() {
    let codec = TableCodec::default();
    let mut before = game(&codec, &Disk::default());
    before.cancel_game();
    let open = before.open_party().unwrap();
    assert_eq!(open.game, None);
    let (s, _) = next_run(&codec, open, &[], vec![person(1, "Ola")]);
    assert_eq!(s.view().cast.into_iter().map(|c| c.part).collect::<Vec<_>>(), [Part::Player("Ola".into()), Part::Host]);
}

/// The takes are gone from the disk: the players go back to the lobby, with their characters.
#[test]
fn a_game_whose_takes_are_gone_is_cancelled() {
    let codec = TableCodec::default();
    let mut before = game(&codec, &Disk::default());
    let old = game_number(&codec, &before.start_recording());
    let mut open = before.open_party().unwrap();
    open.lose_game();
    let (s, e) = next_run(&codec, open, &[], vec![person(1, "Ola")]);
    assert_eq!((s.view().recording, s.view().cast[0].part.clone()), (false, Part::Player("Ola".into())));
    assert_ne!(game_number(&codec, &e), old);
    assert!(told(&codec, &e).iter().any(|(_, m)| matches!(m, GameMessage::LobbyState { recording: false, cancelled: true, .. })));
}

/// The server gave the party up meanwhile: the game goes on with the host alone, as when it's lost during one.
#[test]
fn a_reopened_party_that_is_gone_leaves_its_game() {
    let codec = TableCodec::default();
    let open = OpenParty { game: Some(OpenGame { recording: true, ..OpenGame::default() }), ..game(&codec, &Disk::default()).open_party().unwrap() };
    let mut s = HostSession::new("i".into(), "ws://r".into(), "Jakub".into(), codec.clone());
    cast(&mut s);
    s.set_kept(vec![named("1")]);
    s.reopen(open);
    s.connected();
    s.frame(RelayFrame::Error(ErrorCode::NoSuchLobby));
    assert_eq!((s.view().status, s.view().played[0].1.played_by.as_deref()), (Status::Closed, Some("Ola")));
}

/// DUB-151: the party is gone when the app starts again; its game goes on alone, and Result still names its players.
#[test]
fn the_game_of_a_party_that_is_gone_goes_on_alone_after_a_crash() {
    let codec = TableCodec::default();
    let mut before = game(&codec, &Disk::default());
    take(&mut before, &codec, "1", 5);
    let open = before.open_party().unwrap();
    assert_eq!(before.game_alone(), None);
    let alone = |open: OpenParty| {
        let mut s = HostSession::new("i".into(), "ws://r".into(), "Kuba".into(), codec.clone());
        cast(&mut s);
        s.set_kept(vec![named("1")]);
        s.go_on_alone(open);
        s
    };
    let who = |s: &Host| s.view().played.into_iter().map(|(_, r)| (r.played_by.unwrap_or_default(), r.kept)).collect::<Vec<_>>();
    let s = alone(open.clone());
    assert_eq!((s.view().status, s.view().recording, s.open_party()), (Status::Closed, false, None));
    assert_eq!(who(&s), [("Ola".to_string(), 1), ("Jakub".to_string(), 0)]);
    // The app crashes once more.
    let s = alone(OpenParty { game: s.game_alone(), ..open });
    assert_eq!(who(&s), [("Ola".to_string(), 1), ("Jakub".to_string(), 0)]);
}

#[test]
fn a_party_the_server_gave_up_meanwhile_is_closed() {
    let mut s = HostSession::new("i".into(), "ws://r".into(), "Jakub".into(), TableCodec::default());
    s.reopen(OpenParty { relay_url: "ws://r".into(), code: "KXR428".into(), host_token: "t".into(), host_name: "Jakub".into(), people: vec![], cast: vec![], game: None, cancelled: false });
    s.connected();
    s.frame(RelayFrame::Error(ErrorCode::NoSuchLobby));
    assert_eq!(s.view().status, Status::Closed);
    assert_eq!(s.open_party(), None);
}

/// Finding 124: players saw Kept though the host's disk was full.
#[test]
fn a_take_that_couldnt_be_saved_is_told_and_so_is_a_full_disk() {
    let codec = TableCodec::default();
    let disk = Disk::default();
    let mut s = game(&codec, &disk);
    disk.is(Some(ErrorKind::StorageFull));
    let e = told(&codec, &take(&mut s, &codec, "1", 5));
    // An older player hears only that it came, and sends the next one.
    assert_eq!(e, [
        (Route::Peer(1), GameMessage::TakeIn { file_id: 5 }),
        (Route::Peer(1), GameMessage::TakeLost { line: named("1") }),
        (Route::AllPlayers, GameMessage::HostDisk { full: true }),
    ]);
    assert!(s.view().disk_full);
    assert_eq!(s.view().cast[0].kept, 0);
    // Everyone is told once, and whoever comes later too.
    let e = told(&codec, &take(&mut s, &codec, "1", 6));
    assert!(!e.iter().any(|(_, m)| matches!(m, GameMessage::HostDisk { .. })));
    assert!(told(&codec, &s.frame(joined(2, "Marek"))).contains(&(Route::Peer(2), GameMessage::HostDisk { full: true })));
    // With room again it's kept, and everyone hears.
    disk.is(None);
    let e = told(&codec, &take(&mut s, &codec, "1", 7));
    assert!(e.contains(&(Route::AllPlayers, GameMessage::HostDisk { full: false })));
    assert_eq!((s.view().disk_full, s.view().cast[0].kept), (false, 1));
    // Another failure loses the take, but isn't a full disk.
    disk.is(Some(ErrorKind::PermissionDenied));
    assert!(told(&codec, &take(&mut s, &codec, "2", 8)).contains(&(Route::Peer(1), GameMessage::TakeLost { line: named("2") })));
    assert!(!s.view().disk_full);
}

fn player(codec: &TableCodec) -> Player {
    let mut p = PlayerSession::new("ws://r".into(), "KXR428".into(), "Ola".into(), Device::Browser, codec.clone());
    p.join();
    p.connected();
    p.frame(RelayFrame::Joined { peer: 1, rejoined: false });
    p.frame(deliver(codec, HOST, &GameMessage::Game { number: 7 }));
    p
}

#[test]
fn a_player_hears_which_take_is_lost_until_its_kept_again() {
    let codec = TableCodec::default();
    let mut p = player(&codec);
    let e = p.send_take(named("1"), 0, vec![1], 1, false);
    let Some(GameMessage::Take { file_id, game, .. }) = told(&codec, &e).into_iter().map(|t| t.1).next() else { panic!("{e:?}") };
    // Finding 187: a take says which game it is of.
    assert_eq!(game, Some(7));
    let hear = |p: &mut Player, m: GameMessage| p.frame(deliver(&codec, HOST, &m));
    hear(&mut p, GameMessage::TakeIn { file_id });
    hear(&mut p, GameMessage::TakeLost { line: named("1") });
    hear(&mut p, GameMessage::HostDisk { full: true });
    assert_eq!((p.view().lost, p.view().host_disk_full), (vec![named("1")], true));
    p.send_take(named("1"), 0, vec![1], 2, false);
    assert!(p.view().lost.is_empty());
    // A newer take is on its way: the old one doesn't matter.
    hear(&mut p, GameMessage::TakeLost { line: named("1") });
    assert!(p.view().lost.is_empty());
    hear(&mut p, GameMessage::TakeLost { line: named("2") });
    hear(&mut p, GameMessage::Game { number: 8 });
    assert!(p.view().lost.is_empty());
    // The host says it again to whoever comes back, if it still is.
    p.frame(RelayFrame::HostBack);
    assert!(!p.view().host_disk_full);
}

/// Finding 187: a take on its way when the game ended landed in the next one.
#[test]
fn a_take_of_the_last_game_never_lands_in_this_one() {
    let codec = TableCodec::default();
    let mut s = game(&codec, &Disk::default());
    let old = game_number(&codec, &s.start_recording());
    let new = game_number(&codec, &s.start_recording());
    // Sent before the player heard of the new game.
    announce(&mut s, &codec, "1", 5, Some(old));
    assert_eq!(pieces(&mut s, 5), vec![]);
    assert_eq!((s.view().cast[0].kept, s.view().cast[0].takes), (0, 0));
    announce(&mut s, &codec, "1", 6, Some(new));
    pieces(&mut s, 6);
    assert_eq!(s.view().cast[0].kept, 1);
    // An older player's take doesn't say.
    take(&mut s, &codec, "2", 7);
    assert_eq!(s.view().cast[0].kept, 2);
}

/// Finding 45: the number of missing lines was wrong after a friend left, and while takes came in.
#[test]
fn missing_lines_are_those_without_a_take_that_will_be_used() {
    let codec = TableCodec::default();
    let mut s = game(&codec, &Disk::default());
    assert_eq!(missing(&s), [3, 1]);
    take(&mut s, &codec, "1", 5);
    assert_eq!(missing(&s), [2, 1]);
    // One that is coming in counts.
    announce(&mut s, &codec, "2", 6, None);
    assert_eq!(missing(&s), [1, 1]);
    // Ola leaves: her take stays, the one on its way is lost, and her lines still miss theirs.
    s.frame(RelayFrame::PeerLeft { peer: 1 });
    assert_eq!(s.view().cast[0].part, Part::Original);
    assert_eq!(missing(&s), [2, 1]);
    // The host takes the character over, and then gives it the original voice after all.
    s.assign(&named("Vela"), Part::Host);
    assert_eq!(missing(&s), [2, 1]);
    s.assign(&named("Vela"), Part::Original);
    assert_eq!(missing(&s), [0, 1]);
    s.kept(named("4"), true);
    assert_eq!(missing(&s), [0, 0]);
    s.stop_recording();
    assert_eq!(missing(&s), [0, 0]);
}

/// Finding 32: a friend who went back to an earlier name never got the clip that was being made as they changed it.
#[test]
fn a_name_that_comes_back_gets_its_clips_in_a_new_round() {
    let codec = TableCodec::default();
    let mut s = game(&codec, &Disk::default());
    let mut made = Vec::new();
    for name in ["Olga", "Ola", "Olga", "Ola"] {
        let w = s.wanted().remove(0);
        assert!(!made.contains(&(w.player.clone(), w.round)), "{} has had round {}", w.player, w.round);
        s.frame(RelayFrame::Renamed { peer: 1, name: name.into() });
        // Made for the old name, it isn't sent.
        assert_eq!(s.send_clip(&w, 0, vec![], vec![1]), vec![]);
        made.push((w.player, w.round));
    }
    // A name someone else had before starts without their clips.
    let w = s.wanted().remove(0);
    assert!(!s.send_clip(&w, 0, vec![], vec![1]).is_empty());
    s.frame(RelayFrame::PeerLeft { peer: 1 });
    s.frame(joined(2, "Marek"));
    s.assign(&named("Vela"), Part::Player("Marek".into()));
    s.frame(RelayFrame::Renamed { peer: 2, name: "Ola".into() });
    assert_eq!(s.wanted().len(), 3);
}

/// Finding 8: a player who left during a recording and came back had no character (Jakub, 26 Dec).
#[test]
fn a_player_who_left_the_recording_and_comes_back_has_their_character_again() {
    let codec = TableCodec::default();
    let mut s = game(&codec, &Disk::default());
    take(&mut s, &codec, "1", 5);
    s.frame(RelayFrame::PeerLeft { peer: 1 });
    // Someone else who joins doesn't get it.
    s.frame(joined(2, "Sam"));
    assert_eq!(s.view().cast[0].part, Part::Original);
    // The server takes "ola" for the same name.
    let e = told(&codec, &s.frame(joined(3, "ola")));
    assert_eq!(s.view().cast[0].part, Part::Player("ola".into()));
    assert!(e.contains(&(Route::Peer(3), GameMessage::YourLines { lines: ["1", "2", "3"].map(named).to_vec() })));
    assert!(e.contains(&(Route::Peer(3), GameMessage::KeptLines { lines: vec![named("1")] })));
    assert!(e.iter().any(|(_, m)| matches!(m, GameMessage::LobbyState { roles, .. } if roles[0].played_by.as_deref() == Some("ola"))));
    // All the clips go again: they lost them.
    assert_eq!(s.wanted().iter().map(|w| w.player.as_str()).collect::<Vec<_>>(), ["ola"; 3]);
    assert_eq!(s.view().played[0].1.played_by.as_deref(), Some("ola"));
}

#[test]
fn a_character_that_isnt_free_any_more_isnt_given_back() {
    let codec = TableCodec::default();
    let back = |between: &dyn Fn(&mut Host)| {
        let mut s = game(&codec, &Disk::default());
        between(&mut s);
        s.frame(joined(3, "Ola"));
        s.view().cast[0].part.clone()
    };
    let left = |s: &mut Host| drop(s.frame(RelayFrame::PeerLeft { peer: 1 }));
    assert_eq!(back(&left), Part::Player("Ola".into()));
    // The host gave it to someone else, or chose the original voice.
    assert_eq!(back(&|s| { left(s); s.assign(&named("Vela"), Part::Host); }), Part::Host);
    assert_eq!(back(&|s| { left(s); s.assign(&named("Vela"), Part::Host); s.assign(&named("Vela"), Part::Original); }), Part::Original);
    // The host removed them from the party.
    assert_eq!(back(&|s| { s.remove(1); left(s); }), Part::Original);
    // That recording is over, or another one began.
    assert_eq!(back(&|s| { left(s); s.stop_recording(); }), Part::Original);
    assert_eq!(back(&|s| { left(s); s.start_recording(); }), Part::Original);
    // They left the lobby, not a recording.
    assert_eq!(back(&|s| { s.stop_recording(); left(s); s.start_recording(); }), Part::Original);
}

#[test]
fn a_player_who_left_while_the_host_was_away_has_their_character_again_too() {
    let codec = TableCodec::default();
    let mut s = game(&codec, &Disk::default());
    s.connection_lost();
    s.retry_due();
    s.connected();
    s.frame(RelayFrame::HostResumed { code: "KXR428".into(), players: vec![] });
    assert_eq!(s.view().cast[0].part, Part::Original);
    s.frame(joined(2, "Ola"));
    assert_eq!(s.view().cast[0].part, Part::Player("Ola".into()));
}
