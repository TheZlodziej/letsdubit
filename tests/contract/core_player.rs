//! DUB-5 AC1-AC5: the player's side of a lobby, without any network.

#[path = "support/ids.rs"]
mod ids;
#[path = "support/table_codec.rs"]
mod table_codec;

use ids::named;
use letsdubit_core::id::Id;
use letsdubit_core::game::{GameMessage, LineInfo, NameError, Person, Role};
use letsdubit_core::ports::ClipStore;
use letsdubit_protocol::chunk::split;
use letsdubit_protocol::Payload;
use letsdubit_core::player::{EndReason, JoinError, PlayerSession, PlayerStatus};
use letsdubit_core::session::{Effect, Session};
use letsdubit_protocol::{ClientFrame, Device, ErrorCode, PlayerInfo, RelayFrame, Route};
use table_codec::{deliver, sent_message, TableCodec};

const RELAY: &str = "wss://dub.example.net/relay";

fn session(codec: &TableCodec) -> PlayerSession<TableCodec> {
    PlayerSession::new(RELAY.into(), "kxr-428".into(), " Ola ".into(), Device::Browser, codec.clone())
}

fn joined(codec: &TableCodec) -> PlayerSession<TableCodec> {
    let mut s = session(codec);
    s.join();
    s.connected();
    s.frame(RelayFrame::Joined { peer: 3, rejoined: false });
    s
}

#[test]
fn joining_connects_then_asks_with_the_typed_code_and_name() {
    let mut s = session(&TableCodec::default());
    assert_eq!(s.view().status, PlayerStatus::Idle);
    assert_eq!(s.join(), vec![Effect::Connect(RELAY.into())]);
    assert_eq!(
        s.connected(),
        vec![Effect::Send(ClientFrame::Join { code: "KXR428".into(), name: "Ola".into(), device: Device::Browser, key: String::new(), last: String::new() })]
    );
    s.frame(RelayFrame::Joined { peer: 3, rejoined: false });
    let v = s.view();
    assert_eq!((v.status, v.me, v.code.as_str(), v.name.as_str()), (PlayerStatus::Joined, Some(3), "KXR-428", "Ola"));
}

// DUB-31: a local server's one party is joined without a code.
#[test]
fn no_code_joins_the_servers_one_party() {
    let mut s = PlayerSession::new("ws://192.168.1.20:6767".into(), "  ".into(), "Ola".into(), Device::Browser, TableCodec::default());
    assert_eq!(s.join(), vec![Effect::Connect("ws://192.168.1.20:6767".into())]);
    assert_eq!(s.connected(), vec![Effect::Send(ClientFrame::Join { code: String::new(), name: "Ola".into(), device: Device::Browser, key: String::new(), last: String::new() })]);
    s.frame(RelayFrame::Joined { peer: 3, rejoined: false });
    assert_eq!((s.view().status, s.view().code.as_str()), (PlayerStatus::Joined, ""));
}

#[test]
fn refusals_say_why_and_hang_up() {
    for (code, why) in [
        (ErrorCode::NameTaken, JoinError::NameTaken),
        (ErrorCode::NameInvalid, JoinError::NameInvalid),
        (ErrorCode::NoSuchLobby, JoinError::NoSuchLobby),
        (ErrorCode::LobbyFull, JoinError::LobbyFull),
        (ErrorCode::TooMany, JoinError::TooMany),
        (ErrorCode::VersionMismatch, JoinError::Outdated),
    ] {
        let mut s = session(&TableCodec::default());
        s.join();
        s.connected();
        assert_eq!(s.frame(RelayFrame::Error(code)), vec![Effect::Disconnect]);
        assert_eq!(s.view().status, PlayerStatus::Refused(why));
        // Join again (with another name, say) starts over.
        assert_eq!(s.join(), vec![Effect::Connect(RELAY.into())]);
    }
}

// DUB-129 (174): removed while away, the page was opened again. It read "Can't reach this server".
#[test]
fn a_player_removed_while_away_hears_it_when_joining_again() {
    let mut s = session(&TableCodec::default());
    s.join();
    s.connected();
    assert_eq!(s.frame(RelayFrame::Kicked), vec![Effect::Disconnect]);
    assert_eq!(s.connection_lost(), vec![]);
    assert_eq!(s.view().status, PlayerStatus::Refused(JoinError::Removed));
    // The relay says it once: the next try can work.
    assert_eq!(s.join(), vec![Effect::Connect(RELAY.into())]);
}

#[test]
fn a_bad_code_is_refused_without_asking_the_relay() {
    let mut s = PlayerSession::new(RELAY.into(), "KX".into(), "Ola".into(), Device::Desktop, TableCodec::default());
    assert_eq!(s.join(), vec![]);
    assert_eq!(s.view().status, PlayerStatus::Refused(JoinError::NoSuchLobby));
}

#[test]
fn an_unreachable_relay_is_reported() {
    let mut s = session(&TableCodec::default());
    s.join();
    assert_eq!(s.connection_lost(), vec![]);
    assert_eq!(s.view().status, PlayerStatus::Unreachable);
}

#[test]
fn a_drop_rejoins_with_the_same_name() {
    let codec = TableCodec::default();
    let mut s = joined(&codec);
    let mut waits = vec![];
    for _ in 0..3 {
        let fx = s.connection_lost();
        assert_eq!(s.view().status, PlayerStatus::Reconnecting);
        let [Effect::RetryAfter(d)] = fx[..] else { panic!("{fx:?}") };
        waits.push(d.as_secs());
        assert_eq!(s.retry_due(), vec![Effect::Connect(RELAY.into())]);
    }
    assert_eq!(waits, vec![1, 2, 4]);
    assert!(matches!(s.connected()[..], [Effect::Send(ClientFrame::Join { .. })]));
    s.frame(RelayFrame::Joined { peer: 3, rejoined: true });
    assert_eq!(s.view().status, PlayerStatus::Joined);
}

#[test]
fn name_taken_while_rejoining_means_another_tab_or_device_has_the_place() {
    // DUB-220 (W15): the first device said "Reconnecting…" for ever. Its own old connection doesn't keep it out: it has its key.
    let mut s = session(&TableCodec::default()).with_keys("mine".into(), "before a reload".into());
    s.join();
    s.connected();
    s.frame(RelayFrame::Joined { peer: 3, rejoined: false });
    s.connection_lost();
    s.retry_due();
    // By itself it only asks for the place it has, not for one that was taken over.
    let keys = |fx: Vec<Effect>| match &fx[..] { [Effect::Send(ClientFrame::Join { key, last, .. })] => (key.clone(), last.clone()), _ => panic!("{fx:?}") };
    assert_eq!(keys(s.connected()), ("mine".into(), String::new()));
    assert_eq!(s.frame(RelayFrame::Error(ErrorCode::NameTaken)), vec![Effect::Disconnect]);
    assert_eq!(s.view().status, PlayerStatus::Ended(EndReason::Replaced));
    // Use this one.
    s.start(RELAY.into(), "KXR-428".into(), "Ola".into(), "new".into());
    assert_eq!(keys(s.connected()), ("new".into(), "mine".into()));
}

/// DUB-220 (J28): "The party ended." didn't say why.
#[test]
fn a_party_says_why_it_ended() {
    let ended = |frames: Vec<RelayFrame>, lost: bool| {
        let mut s = joined(&TableCodec::default());
        if lost {
            s.connection_lost();
            s.retry_due();
            s.connected();
        }
        frames.into_iter().for_each(|f| { s.frame(f); });
        s.view().status
    };
    assert_eq!(ended(vec![RelayFrame::LobbyClosed], false), PlayerStatus::Ended(EndReason::LobbyClosed));
    assert_eq!(ended(vec![RelayFrame::HostAway, RelayFrame::LobbyClosed], false), PlayerStatus::Ended(EndReason::HostLost));
    assert_eq!(ended(vec![RelayFrame::Error(ErrorCode::NoSuchLobby)], true), PlayerStatus::Ended(EndReason::ServerLost));
}

/// DUB-220 (J27): a page loaded again while the host was away showed "1 / 8" and nobody's name.
#[test]
fn who_is_there_comes_from_the_server_while_the_host_is_away() {
    let codec = TableCodec::default();
    let mut s = joined(&codec);
    let players = vec![PlayerInfo { peer: 3, name: "Ola".into(), device: Device::Browser, connected: true }, PlayerInfo { peer: 1, name: "Sam".into(), device: Device::Desktop, connected: false }];
    let people = RelayFrame::People { host_name: "Jakub".into(), players };
    s.frame(people.clone());
    s.frame(RelayFrame::HostAway);
    let v = s.view();
    assert_eq!((v.host_name.as_deref(), v.host_away), (Some("Jakub"), true));
    assert_eq!(v.people.iter().map(|p| (p.name.as_str(), p.connected)).collect::<Vec<_>>(), [("Ola", true), ("Sam", false)]);
    // What the host said stays.
    s.frame(deliver(&codec, 0, &GameMessage::LobbyState { host_in_lobby: true, host_name: "Kuba".into(), project: String::new(), origin: String::new(), players: vec![], roles: vec![], recording: false, cancelled: false }));
    s.frame(people);
    assert_eq!((s.view().host_name.as_deref(), s.view().people.len()), (Some("Kuba"), 0));
}

/// DUB-220 (J21, W24): Result knows whether the host exports again or failed to send.
#[test]
fn the_view_says_what_the_host_does_with_the_video() {
    let codec = TableCodec::default();
    let mut s = joined(&codec);
    let say = |s: &mut PlayerSession<TableCodec>, m: GameMessage| { s.frame(deliver(&codec, 0, &m)); (s.view().exporting_again, s.view().result_failed) };
    let lobby = |here: bool, recording: bool| GameMessage::LobbyState { host_in_lobby: here, host_name: "Jakub".into(), project: String::new(), origin: String::new(), players: vec![], roles: vec![], recording, cancelled: false };
    let result = |id: u64| GameMessage::Result { file_id: id, pieces: 1, sha256: [id as u8; 32], name: "a.zip".into(), srt: String::new(), vtt: String::new() };
    assert_eq!(say(&mut s, lobby(false, false)), (false, false));
    assert_eq!(say(&mut s, GameMessage::ResultFailed), (false, true));
    assert_eq!(say(&mut s, result(1)), (false, false));
    assert_eq!(say(&mut s, GameMessage::ResultWithdrawn), (true, false));
    assert_eq!(say(&mut s, result(2)), (false, false));
    say(&mut s, GameMessage::ResultWithdrawn);
    assert_eq!(say(&mut s, lobby(true, false)), (false, false), "back in the lobby, they don't export any more");
    say(&mut s, GameMessage::ResultFailed);
    assert_eq!(say(&mut s, lobby(false, true)), (false, false), "the next game");
}

/// DUB-220 (J23): Progress said 1 / 2 for lines that Record said are saved, so they were recorded again.
#[test]
fn a_players_own_takes_count_before_the_host_has_them() {
    let codec = TableCodec::default();
    let mut s = joined(&codec).with_clips(Box::new(Saved::default()));
    let lobby = |kept: u32| {
        let roles = vec![Role { name: "Vela".into(), colour: "#A98BFF".into(), lines: 2, played_by: Some("Ola".into()), left: None, kept, takes: 0 }];
        deliver(&codec, 0, &GameMessage::LobbyState { host_in_lobby: false, host_name: "Jakub".into(), project: String::new(), origin: String::new(), players: vec![], roles, recording: true, cancelled: false })
    };
    let now = |s: &PlayerSession<TableCodec>| (s.view().roles[0].kept, s.view().sending.len());
    s.frame(lobby(0));
    s.frame(deliver(&codec, 0, &GameMessage::Game { number: 4 }));
    for f in clip_frames(&codec, "1", 5, b"clip").into_iter().chain(clip_frames(&codec, "2", 6, b"clip")) { s.frame(f); }
    s.send_take(named("1"), 0, vec![1], 1, true);
    assert_eq!(now(&s), (1, 1));
    s.frame(deliver(&codec, 0, &GameMessage::TakeIn { file_id: 1 }));
    assert_eq!(now(&s), (1, 0), "the host's lobby comes a moment later");
    s.connection_lost();
    s.send_take(named("2"), 0, vec![1], 1, true);
    s.send_take(named("1"), 0, vec![2], 2, true);
    assert_eq!(now(&s), (2, 1), "a line counts once");
    // DUB-220 (W10): one the host couldn't save says which line it is.
    s.frame(RelayFrame::Joined { peer: 3, rejoined: true });
    s.frame(deliver(&codec, 0, &GameMessage::Game { number: 5 }));
    s.frame(deliver(&codec, 0, &GameMessage::TakeLost { line: named("2") }));
    assert_eq!((s.view().lost, s.view().lost_texts), (vec![named("2")], vec!["Hi".to_string()]));
}

/// DUB-220 (J31): the project file stopped coming and nothing said so.
#[test]
fn a_project_file_that_stopped_coming_says_so_until_its_asked_for_again() {
    let codec = TableCodec::default();
    let mut s = joined(&codec);
    let offer = deliver(&codec, 0, &GameMessage::ProjectOffered { name: "a.dubit".into(), size: 9 });
    let cut = |s: &PlayerSession<TableCodec>| s.view().project_file.unwrap().cut;
    s.frame(offer.clone());
    s.connection_lost();
    assert!(!cut(&s), "nobody asked for it");
    s.frame(RelayFrame::Joined { peer: 3, rejoined: true });
    s.want_project();
    s.connection_lost();
    s.connection_lost();
    assert!(cut(&s));
    s.frame(RelayFrame::Joined { peer: 3, rejoined: true });
    s.frame(offer);
    assert!(cut(&s), "the host offers it again");
    s.want_project();
    assert!(!cut(&s));
}

#[test]
fn the_host_coming_and_going_is_shown() {
    let mut s = joined(&TableCodec::default());
    s.frame(RelayFrame::HostAway);
    assert!(s.view().host_away);
    s.frame(RelayFrame::HostBack);
    assert!(!s.view().host_away);
}

/// Finding 173 (DUB-138): only who is there hears HostBack, so a player who was away reads it off the host's next word.
#[test]
fn a_host_who_came_back_while_the_player_was_away_is_shown_as_back() {
    let codec = TableCodec::default();
    let mut s = joined(&codec);
    s.frame(RelayFrame::HostAway);
    s.connection_lost();
    s.retry_due();
    s.connected();
    s.frame(RelayFrame::Joined { peer: 3, rejoined: true });
    assert!(s.view().host_away, "nobody said yet that the host is back");
    s.frame(deliver(&codec, 0, &GameMessage::Game { number: 1 }));
    assert!(!s.view().host_away);
    // The relay says so when the host is away after all.
    s.frame(RelayFrame::HostAway);
    assert!(s.view().host_away);
}

/// DUB-138: players hear when the host is back in the lobby.
#[test]
fn whether_the_host_is_in_the_lobby_comes_from_the_host() {
    let codec = TableCodec::default();
    let mut s = joined(&codec);
    assert!(s.view().host_in_lobby, "an older host doesn't say");
    for host_in_lobby in [false, true] {
        s.frame(deliver(&codec, 0, &GameMessage::LobbyState { host_in_lobby, host_name: "Jakub".into(), project: String::new(), origin: String::new(), players: vec![], roles: vec![], recording: false, cancelled: false }));
        assert_eq!(s.view().host_in_lobby, host_in_lobby);
    }
}

#[test]
fn the_party_can_end_or_the_player_be_removed() {
    let mut s = joined(&TableCodec::default());
    assert_eq!(s.frame(RelayFrame::LobbyClosed), vec![Effect::Disconnect]);
    assert_eq!(s.view().status, PlayerStatus::Ended(EndReason::LobbyClosed));
    assert_eq!(s.connection_lost(), vec![]);

    let mut s = joined(&TableCodec::default());
    s.frame(RelayFrame::Kicked);
    assert_eq!(s.view().status, PlayerStatus::Ended(EndReason::Kicked));
}

/// DUB-196: the server closes a lobby that waits too long for a game, and says so before.
#[test]
fn a_lobby_that_waits_too_long_says_when_it_closes() {
    let mut s = joined(&TableCodec::default());
    s.frame(RelayFrame::Closing { seconds: Some(300) });
    assert_eq!(s.view().closes_in, Some(300));
    s.frame(RelayFrame::Closing { seconds: None });
    assert_eq!(s.view().closes_in, None);
    s.frame(RelayFrame::Closing { seconds: Some(0) });
    s.frame(RelayFrame::LobbyClosed);
    assert_eq!((s.view().status, s.view().closes_in), (PlayerStatus::Ended(EndReason::LobbyClosed), Some(0)));
    s.join();
    assert_eq!(s.view().closes_in, None);
}

#[test]
fn people_come_from_the_host() {
    let codec = TableCodec::default();
    let mut s = joined(&codec);
    let people = vec![Person { peer: 3, name: "Ola".into(), device: Device::Browser, connected: true, in_lobby: true }];
    s.frame(deliver(&codec, 0, &GameMessage::LobbyState { host_in_lobby: true, host_name: "Jakub".into(), project: String::new(), origin: String::new(), players: people.clone(), roles: vec![], recording: false, cancelled: false }));
    // Who the host removed (DUB-193).
    s.frame(deliver(&codec, 0, &GameMessage::Removed { peers: vec![7] }));
    assert_eq!(s.view().removed, vec![7]);
    assert_eq!(s.view().host_name.as_deref(), Some("Jakub"));
    assert_eq!(s.view().people, people);
}

/// DUB-49: the host hears who is still on Progress, Record or Result.
#[test]
fn being_out_of_the_lobby_goes_to_the_host_now_and_after_every_rejoin() {
    let codec = TableCodec::default();
    let mut s = joined(&codec);
    let status = |fx: Vec<Effect>| {
        let [Effect::Send(f)] = &fx[..] else { panic!("{fx:?}") };
        sent_message(&codec, f)
    };
    let says = |in_lobby| Some((Route::Host, GameMessage::PlayerStatus { in_lobby }));
    assert_eq!(s.set_in_lobby(true), vec![], "nothing new");
    assert_eq!(status(s.set_in_lobby(false)), says(false));
    assert_eq!(status(s.frame(RelayFrame::HostBack)), says(false));
    s.connection_lost();
    s.connected();
    assert_eq!(status(s.frame(RelayFrame::Joined { peer: 3, rejoined: true })), says(false));
    assert_eq!(status(s.set_in_lobby(true)), says(true));
    // Another party starts in its lobby.
    s.set_in_lobby(false);
    s.leave();
    s.start(RELAY.into(), "KXR-428".into(), "Ola".into(), "k".into());
    s.connected();
    assert_eq!(s.frame(RelayFrame::Joined { peer: 4, rejoined: false }), vec![]);
}

#[test]
fn leaving_tells_the_relay() {
    let mut s = joined(&TableCodec::default());
    assert_eq!(s.leave(), vec![Effect::Send(ClientFrame::Leave), Effect::Disconnect]);
    assert_eq!(s.view().status, PlayerStatus::Idle);
}

#[test]
fn a_new_join_does_nothing_while_in_a_party() {
    let mut s = joined(&TableCodec::default());
    assert_eq!(s.start(RELAY.into(), "KXR-428".into(), "Other".into(), "k".into()), vec![]);
}

/// DUB-9: the player hears who plays what.
#[test]
fn the_cast_comes_from_the_host() {
    let codec = TableCodec::default();
    let mut s = joined(&codec);
    let roles = vec![Role { name: "Vela".into(), colour: "#A98BFF".into(), lines: 31, played_by: Some("Ola".into()), left: None, kept: 0, takes: 0 }];
    s.frame(deliver(&codec, 0, &GameMessage::LobbyState { host_in_lobby: true, host_name: "Jakub".into(), project: String::new(), origin: String::new(), players: vec![], roles: roles.clone(), recording: false, cancelled: false }));
    assert_eq!(s.view().roles, roles);
}

/// DUB-10: clips arrive announced, then in pieces, and are saved.
#[derive(Clone, Default)]
struct Saved(std::sync::Arc<std::sync::Mutex<Vec<(Id, u64, Vec<u8>, Vec<u8>)>>>);
impl ClipStore for Saved {
    fn save(&self, line: &LineInfo, _: &str, lead_ms: u64, voice: &[u8], bytes: &[u8]) -> std::io::Result<()> {
        self.0.lock().unwrap().push((line.id, lead_ms, voice.to_vec(), bytes.to_vec()));
        Ok(())
    }
    fn remove(&self, line: &Id) -> std::io::Result<()> {
        self.0.lock().unwrap().retain(|c| c.0 != *line);
        Ok(())
    }
}

fn clip_frames(codec: &TableCodec, id: &str, file_id: u64, bytes: &[u8]) -> Vec<RelayFrame> {
    let line = LineInfo { id: named(id), character: named("c1"), start_ms: 2000, end_ms: 3000, text: "Hi".into() };
    let mut v = vec![deliver(codec, 0, &GameMessage::Clip { line, character: "Vela".into(), lead_ms: 2000, voice: vec![0, 180], file_id })];
    for c in split(file_id, bytes.to_vec()).into_iter().rev() {
        v.push(RelayFrame::Deliver { from: 0, payload: Payload::Chunk(c).encode() });
    }
    v
}

#[test]
fn a_clip_is_saved_once_all_its_pieces_are_in_and_counted_per_character() {
    let codec = TableCodec::default();
    let saved = Saved::default();
    let mut s = joined(&codec).with_clips(Box::new(saved.clone()));
    let bytes = vec![3u8; 600 * 1024];
    let frames = clip_frames(&codec, "1", 9, &bytes);
    let n = frames.len();
    for (i, f) in frames.into_iter().enumerate() {
        s.frame(f);
        if i + 1 < n {
            assert!(saved.0.lock().unwrap().is_empty());
        }
    }
    assert_eq!(*saved.0.lock().unwrap(), vec![(named("1"), 2000, vec![0, 180], bytes)]);
    assert_eq!(s.view().clips, vec![("Vela".to_string(), 1)]);
}

/// Jakub, 20 Dec: a player's Record had no character filter and no colours. Players know characters by name (roles),
/// so a saved clip's line names its character, not the host's id for it.
#[test]
fn a_saved_clip_names_its_character() {
    #[derive(Clone, Default)]
    struct Characters(std::sync::Arc<std::sync::Mutex<Vec<String>>>);
    impl ClipStore for Characters {
        fn save(&self, _: &LineInfo, character: &str, _: u64, _: &[u8], _: &[u8]) -> std::io::Result<()> {
            self.0.lock().unwrap().push(character.to_string());
            Ok(())
        }
        fn remove(&self, _: &Id) -> std::io::Result<()> {
            Ok(())
        }
    }
    let codec = TableCodec::default();
    let saved = Characters::default();
    let mut s = joined(&codec).with_clips(Box::new(saved.clone()));
    for f in clip_frames(&codec, "1", 9, &[1, 2, 3]) {
        s.frame(f);
    }
    assert_eq!(*saved.0.lock().unwrap(), vec!["Vela".to_string()]);
}

#[test]
fn a_piece_from_someone_else_or_for_no_clip_is_ignored() {
    let codec = TableCodec::default();
    let saved = Saved::default();
    let mut s = joined(&codec).with_clips(Box::new(saved.clone()));
    for c in split(4, b"stray".to_vec()) {
        s.frame(RelayFrame::Deliver { from: 0, payload: Payload::Chunk(c).encode() });
    }
    let mut frames = clip_frames(&codec, "1", 5, b"clip");
    frames[0] = match frames.remove(0) { RelayFrame::Deliver { payload, .. } => RelayFrame::Deliver { from: 2, payload }, f => f };
    for f in frames { s.frame(f); }
    assert!(saved.0.lock().unwrap().is_empty());
    assert!(s.view().clips.is_empty());
}

#[test]
fn the_same_clip_twice_counts_once() {
    let codec = TableCodec::default();
    let saved = Saved::default();
    let mut s = joined(&codec).with_clips(Box::new(saved.clone()));
    for f in clip_frames(&codec, "1", 5, b"clip") { s.frame(f); }
    for f in clip_frames(&codec, "1", 6, b"clip") { s.frame(f); }
    assert_eq!(s.view().clips, vec![("Vela".to_string(), 1)]);
}

/// DUB-12: a kept take goes to the host, announced, then in pieces.
#[test]
fn a_take_goes_to_the_host_in_pieces() {
    let codec = TableCodec::default();
    let mut s = joined(&codec);
    let wav = vec![9u8; 300 * 1024];
    let e = s.send_take(named("2"), 2100, wav.clone(), 1, true);
    let frames: Vec<&ClientFrame> = e.iter().map(|x| match x { Effect::Send(f) => f, _ => panic!("{x:?}") }).collect();
    assert_eq!(frames.len(), 3);
    let Some((Route::Host, GameMessage::Take { line, start_ms, file_id, .. })) = sent_message(&codec, frames[0]) else { panic!() };
    assert_eq!((line, start_ms), (named("2"), 2100));
    let mut a: Option<letsdubit_protocol::chunk::Assembler> = None;
    for f in &frames[1..] {
        let ClientFrame::Send { to: Route::Host, payload } = f else { panic!() };
        let Ok(Payload::Chunk(c)) = Payload::decode(payload) else { panic!() };
        assert_eq!(c.file_id, file_id);
        a.get_or_insert_with(|| letsdubit_protocol::chunk::Assembler::new(&c)).add(c).unwrap();
    }
    assert_eq!(a.unwrap().finish().unwrap(), wav);
}

#[test]
fn no_take_is_sent_before_joining() {
    let codec = TableCodec::default();
    let mut s = session(&codec);
    assert_eq!(s.send_take(named("2"), 0, vec![1], 1, true), vec![]);
}

#[test]
fn recording_started_comes_from_the_host() {
    let codec = TableCodec::default();
    let mut s = joined(&codec);
    assert!(!s.view().recording);
    s.frame(deliver(&codec, 0, &GameMessage::LobbyState { host_in_lobby: true, host_name: "Jakub".into(), project: String::new(), origin: String::new(), players: vec![], roles: vec![], recording: true, cancelled: false }));
    assert!(s.view().recording);
}

/// DUB-62: a cancelled game sends the player back to the lobby; the next one clears it.
#[test]
fn a_cancelled_game_comes_from_the_host() {
    let codec = TableCodec::default();
    let mut s = joined(&codec);
    let state = |recording, cancelled| GameMessage::LobbyState { host_in_lobby: true, host_name: "Jakub".into(), project: String::new(), origin: String::new(), players: vec![], roles: vec![], recording, cancelled };
    s.frame(deliver(&codec, 0, &state(true, false)));
    assert!(!s.view().cancelled);
    s.frame(deliver(&codec, 0, &state(false, true)));
    assert!(!s.view().recording);
    assert!(s.view().cancelled);
    s.frame(deliver(&codec, 0, &state(true, false)));
    assert!(!s.view().cancelled);
}

/// DUB-14: the dubbed video arrives announced, then in pieces, and is saved with its subtitles.
#[derive(Clone, Default)]
struct Result(std::sync::Arc<std::sync::Mutex<Vec<letsdubit_core::ports::ResultBundle>>>);
impl letsdubit_core::ports::ResultStore for Result {
    fn save(&self, r: &letsdubit_core::ports::ResultBundle) -> std::io::Result<()> {
        self.0.lock().unwrap().push(r.clone());
        Ok(())
    }
    fn save_project(&self, _: &str, _: &[u8]) -> std::io::Result<()> {
        Ok(())
    }
}

/// The host's whole export comes as a zip (Jakub, 17 Dec 22:14).
fn result_frames(codec: &TableCodec, file_id: u64, zip: &[u8]) -> Vec<RelayFrame> {
    let mut v = vec![deliver(codec, 0, &GameMessage::Result { file_id, pieces: split(file_id, zip.to_vec()).len() as u32, sha256: letsdubit_protocol::sha256(zip), name: "Space Pirates 2026-12-17.zip".into(), srt: "1\n".into(), vtt: "WEBVTT\n".into() })];
    for c in split(file_id, zip.to_vec()) {
        v.push(RelayFrame::Deliver { from: 0, payload: Payload::Chunk(c).encode() });
    }
    v
}

#[test]
fn the_result_is_counted_as_it_comes_and_saved_once_whole() {
    let codec = TableCodec::default();
    let saved = Result::default();
    let mut s = joined(&codec).with_result(Box::new(saved.clone()));
    assert_eq!(s.view().result, None);
    let video = vec![4u8; 600 * 1024];
    let zip = letsdubit_core::zip::zip(&[
        ("Space Pirates 2026-12-17/Space Pirates (dubbed).mp4".into(), video.clone()),
        ("Space Pirates 2026-12-17/subtitles/dubbed.srt".into(), b"1\n".to_vec()),
    ]);
    let mut frames = result_frames(&codec, 7, &zip).into_iter();
    s.frame(frames.next().unwrap());
    assert_eq!(s.view().result, Some((0, 3)), "announced: three pieces to come");
    s.frame(frames.next().unwrap());
    assert_eq!(s.view().result, Some((1, 3)));
    assert!(saved.0.lock().unwrap().is_empty());
    for f in frames {
        s.frame(f);
    }
    assert_eq!(s.view().result, Some((3, 3)));
    // The whole zip to download, and the dubbed video from it to watch.
    let r = letsdubit_core::ports::ResultBundle { name: "Space Pirates 2026-12-17.zip".into(), zip, video, srt: "1\n".into(), vtt: "WEBVTT\n".into() };
    assert_eq!(*saved.0.lock().unwrap(), vec![r]);
}

#[test]
fn clips_and_the_result_arrive_side_by_side() {
    let codec = TableCodec::default();
    let saved = Result::default();
    let clips = Saved::default();
    let mut s = joined(&codec).with_clips(Box::new(clips.clone())).with_result(Box::new(saved.clone()));
    let a = clip_frames(&codec, "1", 1, &[1, 1]);
    let b = result_frames(&codec, 2, &[2, 2]);
    for f in a.into_iter().zip(b).flat_map(|(x, y)| [x, y]) {
        s.frame(f);
    }
    assert_eq!(clips.0.lock().unwrap().len(), 1);
    assert_eq!(saved.0.lock().unwrap().len(), 1);
}

/// Jakub, 17 Dec 21:26: the next game in the same lobby starts clean for the players.
#[test]
fn the_next_game_drops_the_last_result() {
    let codec = TableCodec::default();
    let mut s = joined(&codec).with_result(Box::new(Result::default()));
    for f in result_frames(&codec, 7, &[1, 2, 3]) {
        s.frame(f);
    }
    assert_eq!(s.view().result, Some((1, 1)));
    s.frame(deliver(&codec, 0, &GameMessage::LobbyState { host_in_lobby: true, host_name: "Jakub".into(), project: String::new(), origin: String::new(), players: vec![], roles: vec![], recording: false, cancelled: false }));
    assert_eq!(s.view().result, Some((1, 1)), "still the last game");
    s.frame(deliver(&codec, 0, &GameMessage::LobbyState { host_in_lobby: true, host_name: "Jakub".into(), project: String::new(), origin: String::new(), players: vec![], roles: vec![], recording: true, cancelled: false }));
    assert_eq!(s.view().result, None);
}

/// DUB-127: the cast of the game that ended stays on Result while the host hands out characters for the next one.
#[test]
fn who_played_stays_until_the_next_game() {
    let codec = TableCodec::default();
    let mut s = joined(&codec);
    let role = |who: &str| Role { name: "Vela".into(), colour: "#A98BFF".into(), lines: 1, played_by: Some(who.into()), left: None, kept: 1, takes: 1 };
    let mut state = |who: &str, recording| {
        s.frame(deliver(&codec, 0, &GameMessage::LobbyState { host_in_lobby: true, host_name: "Jakub".into(), project: String::new(), origin: String::new(), players: vec![], roles: vec![role(who)], recording, cancelled: false }));
        if who == "Ola" && !recording {
            s.frame(deliver(&codec, 0, &GameMessage::Played { roles: vec![role(who)] }));
        }
        s.view().played
    };
    assert_eq!(state("Ola", true), []);
    assert_eq!(state("Ola", false), [role("Ola")]);
    assert_eq!(state("Sam", false), [role("Ola")]);
    assert_eq!(state("Sam", true), []);
}

// DUB-36: Name in the lobby, and the host's project by name.

#[test]
fn a_player_renames_through_the_relay() {
    let codec = TableCodec::default();
    let mut s = joined(&codec);
    assert_eq!(s.rename(" Ola K "), vec![Effect::Send(ClientFrame::Rename { name: "Ola K".into() })]);
    assert_eq!(s.view().name, "Ola");
    // Someone else's new name changes nothing here; the host's lobby says it.
    s.frame(RelayFrame::Renamed { peer: 4, name: "Bolt".into() });
    assert_eq!(s.view().name, "Ola");
    s.frame(RelayFrame::Renamed { peer: 3, name: "Ola K".into() });
    assert_eq!(s.view().name, "Ola K");
    // A rejoin after a drop uses the new name.
    s.connection_lost();
    s.retry_due();
    assert_eq!(s.connected(), vec![Effect::Send(ClientFrame::Join { code: "KXR428".into(), name: "Ola K".into(), device: Device::Browser, key: String::new(), last: String::new() })]);
}

#[test]
fn a_taken_name_in_the_party_is_said_and_the_party_goes_on() {
    let codec = TableCodec::default();
    let mut s = joined(&codec);
    s.rename("Jakub");
    assert_eq!(s.frame(RelayFrame::Error(ErrorCode::NameTaken)), vec![]);
    let v = s.view();
    assert_eq!(v.status, PlayerStatus::Joined);
    assert_eq!(v.rename_error, Some(NameError::Taken));
    assert_eq!(v.name, "Ola");
    s.rename("Ola K");
    assert_eq!(s.view().rename_error, None);
}

#[test]
fn renaming_before_joining_sends_nothing() {
    let mut s = session(&TableCodec::default());
    assert_eq!(s.rename("Ola K"), vec![]);
}

#[test]
fn the_hosts_project_name_is_shown() {
    let codec = TableCodec::default();
    let mut s = joined(&codec);
    assert_eq!(s.view().project, "");
    s.frame(deliver(&codec, 0, &GameMessage::LobbyState { host_in_lobby: true, host_name: "Jakub".into(), project: "Night bus - pilot scene".into(), origin: String::new(), players: vec![], roles: vec![], recording: false, cancelled: false }));
    assert_eq!(s.view().project, "Night bus - pilot scene");
}

/// Jakub, 17 Dec 23:54: exporting again cancels a download on its way and hides the last one.
#[test]
fn a_withdrawn_result_is_dropped_even_half_way() {
    let codec = TableCodec::default();
    let saved = Result::default();
    let mut s = joined(&codec).with_result(Box::new(saved.clone()));
    let zip = vec![7u8; 600 * 1024];
    let mut frames = result_frames(&codec, 7, &zip).into_iter();
    s.frame(frames.next().unwrap());
    s.frame(frames.next().unwrap());
    s.frame(deliver(&codec, 0, &GameMessage::ResultWithdrawn));
    assert_eq!(s.view().result, None);
    for f in frames {
        s.frame(f);
    }
    assert_eq!(s.view().result, None, "the rest of the old pieces is ignored");
    assert!(saved.0.lock().unwrap().is_empty());
}

/// Jakub, 17 Dec 23:54: the host sends pieces as they arrive, so every piece is answered.
#[test]
fn every_piece_that_arrives_is_answered() {
    let codec = TableCodec::default();
    let mut s = joined(&codec).with_result(Box::new(Result::default()));
    let mut frames = result_frames(&codec, 7, &vec![7u8; 600 * 1024]).into_iter();
    assert!(!said(&codec, &s.frame(frames.next().unwrap())).contains(&GameMessage::Got), "the announcement isn't a piece");
    for f in frames {
        let e = s.frame(f);
        let told: Vec<_> = e.iter().filter_map(|x| if let Effect::Send(f) = x { sent_message(&codec, f) } else { None }).collect();
        assert_eq!(told, vec![(Route::Host, GameMessage::Got)]);
    }
}

/// DUB-36: a kept take says how many takes its line took.
#[test]
fn a_take_says_how_many_takes_it_took() {
    let codec = TableCodec::default();
    let mut s = joined(&codec);
    let e = s.send_take(named("2"), 2100, vec![9u8; 10], 5, false);
    let Some(Effect::Send(f)) = e.first() else { panic!() };
    let Some((Route::Host, GameMessage::Take { tries, normalize, .. })) = sent_message(&codec, f) else { panic!() };
    // And whether it's turned to the voice's loudness (DUB-64).
    assert_eq!((tries, normalize), (5, false));
}

fn cast_of(codec: &TableCodec, by: &str) -> RelayFrame {
    let roles = vec![Role { name: "Vela".into(), colour: "#A98BFF".into(), lines: 2, played_by: Some(by.into()), left: None, kept: 0, takes: 0 }];
    deliver(codec, 0, &GameMessage::LobbyState { host_in_lobby: true, host_name: "Jakub".into(), project: String::new(), origin: String::new(), players: vec![], roles, recording: false, cancelled: false })
}

/// Jakub, 18 Dec 12:52: "changed player's assignment but the old lines stayed" (DUB-38).
#[test]
fn clips_of_a_character_given_to_someone_else_are_dropped() {
    let codec = TableCodec::default();
    let saved = Saved::default();
    let mut s = joined(&codec).with_clips(Box::new(saved.clone()));
    let me = s.view().name;
    s.frame(cast_of(&codec, &me));
    for f in clip_frames(&codec, "1", 5, b"clip") { s.frame(f); }
    let mut late = clip_frames(&codec, "2", 6, b"clip").into_iter();
    s.frame(late.next().unwrap());
    s.frame(cast_of(&codec, &me));
    assert_eq!(saved.0.lock().unwrap().len(), 1, "still mine: kept");
    s.frame(cast_of(&codec, "Somebody"));
    assert!(saved.0.lock().unwrap().is_empty());
    assert!(s.view().clips.is_empty());
    for f in late { s.frame(f); }
    assert!(saved.0.lock().unwrap().is_empty(), "one on its way is dropped too");
}

/// DUB-131: the host's lobby can still say the old name just after the player hears their new one.
#[test]
fn a_new_name_keeps_the_clips_until_the_hosts_lobby_has_it() {
    let codec = TableCodec::default();
    let saved = Saved::default();
    let mut s = joined(&codec).with_clips(Box::new(saved.clone()));
    let lobby = |name: &str, by: &str| {
        let roles = vec![Role { name: "Vela".into(), colour: "#A98BFF".into(), lines: 2, played_by: Some(by.into()), left: None, kept: 0, takes: 0 }];
        let me = Person { peer: 3, name: name.into(), device: Device::Browser, connected: true, in_lobby: true };
        deliver(&codec, 0, &GameMessage::LobbyState { host_in_lobby: true, host_name: "Jakub".into(), project: String::new(), origin: String::new(), players: vec![me], roles, recording: false, cancelled: false })
    };
    s.frame(lobby("Ola", "Ola"));
    for f in clip_frames(&codec, "1", 5, b"clip") { s.frame(f); }
    s.frame(RelayFrame::Renamed { peer: 3, name: "Ola K".into() });
    s.frame(lobby("Ola", "Ola"));
    assert_eq!(saved.0.lock().unwrap().len(), 1, "still theirs under the old name");
    s.frame(lobby("Ola K", "Ola K"));
    assert_eq!(saved.0.lock().unwrap().len(), 1);
    s.frame(lobby("Ola K", "Ola"));
    assert!(saved.0.lock().unwrap().is_empty(), "somebody else took the old name");
}

/// DUB-122: a line removed, or moved to someone else's character, while the lobby is open.
#[test]
fn clips_of_lines_the_player_no_longer_plays_are_dropped() {
    let codec = TableCodec::default();
    let saved = Saved::default();
    let mut s = joined(&codec).with_clips(Box::new(saved.clone()));
    let me = s.view().name;
    s.frame(cast_of(&codec, &me));
    for id in ["1", "2"] {
        for f in clip_frames(&codec, id, 5, b"clip") { s.frame(f); }
    }
    let mut late = clip_frames(&codec, "3", 6, b"clip").into_iter();
    s.frame(late.next().unwrap());
    s.frame(deliver(&codec, 0, &GameMessage::YourLines { lines: vec![named("2")] }));
    for f in late { s.frame(f); }
    let left: Vec<Id> = saved.0.lock().unwrap().iter().map(|c| c.0).collect();
    assert_eq!(left, vec![named("2")]);
    assert_eq!(s.view().clips, vec![("Vela".to_string(), 1)]);
}

/// DUB-123: the lines the host has a kept take of, until the next game.
#[test]
fn the_player_knows_which_of_their_lines_the_host_has() {
    let codec = TableCodec::default();
    let mut s = joined(&codec);
    s.frame(deliver(&codec, 0, &GameMessage::Game { number: 1 }));
    s.frame(deliver(&codec, 0, &GameMessage::KeptLines { lines: vec![named("2")] }));
    // Told again after a lost connection.
    s.frame(deliver(&codec, 0, &GameMessage::Game { number: 1 }));
    assert_eq!(s.view().kept, vec![named("2")]);
    s.frame(deliver(&codec, 0, &GameMessage::Game { number: 2 }));
    assert!(s.view().kept.is_empty());
}

/// DUB-123: which game it is, and the lines whose take isn't at the host yet, so a reload can send them again.
#[test]
fn the_view_says_which_takes_the_host_doesnt_have_yet() {
    let codec = TableCodec::default();
    let mut s = joined(&codec);
    assert_eq!(s.view().game, None);
    s.frame(deliver(&codec, 0, &GameMessage::Game { number: 7 }));
    assert_eq!(s.view().game, Some(7));
    let first = takes(&codec, &s.send_take(named("1"), 0, vec![1], 1, true));
    s.send_take(named("2"), 0, vec![2], 1, true);
    assert_eq!(s.view().unsent.len(), 2);
    // Recorded again while the first one is on its way: still not all there once that one is in.
    s.send_take(named("1"), 0, vec![3], 2, true);
    s.frame(deliver(&codec, 0, &GameMessage::TakeIn { file_id: first[0].1 }));
    assert_eq!(s.view().unsent.len(), 2);
}

/// DUB-122: both characters are this player's, so the line counts once, for the one it has now.
#[test]
fn a_line_moved_between_the_players_own_characters_counts_once() {
    let codec = TableCodec::default();
    let mut s = joined(&codec).with_clips(Box::new(Saved::default()));
    for (n, character) in ["Vela", "Bolt"].into_iter().enumerate() {
        let line = LineInfo { id: named("1"), character: named(character), start_ms: 2000, end_ms: 3000, text: "Hi".into() };
        s.frame(deliver(&codec, 0, &GameMessage::Clip { line, character: character.into(), lead_ms: 0, voice: vec![], file_id: n as u64 + 5 }));
        for c in split(n as u64 + 5, b"clip".to_vec()) { s.frame(RelayFrame::Deliver { from: 0, payload: Payload::Chunk(c).encode() }); }
    }
    assert_eq!(s.view().clips, vec![("Bolt".to_string(), 1)]);
}

// DUB-55: players save the party's project, when the host allows it (Jakub, 20 Dec 14:34).

#[derive(Clone, Default)]
struct Projects(std::sync::Arc<std::sync::Mutex<Vec<(String, Vec<u8>)>>>);
impl letsdubit_core::ports::ResultStore for Projects {
    fn save(&self, _: &letsdubit_core::ports::ResultBundle) -> std::io::Result<()> {
        Ok(())
    }
    fn save_project(&self, name: &str, file: &[u8]) -> std::io::Result<()> {
        self.0.lock().unwrap().push((name.into(), file.to_vec()));
        Ok(())
    }
}

fn offer(codec: &TableCodec, size: u64) -> RelayFrame {
    deliver(codec, 0, &GameMessage::ProjectOffered { name: "Space Pirates.dubit".into(), size })
}

fn project_frames(codec: &TableCodec, file_id: u64, file: &[u8]) -> Vec<RelayFrame> {
    let mut v = vec![deliver(codec, 0, &GameMessage::ProjectFile { file_id, pieces: split(file_id, file.to_vec()).len() as u32 })];
    v.extend(split(file_id, file.to_vec()).into_iter().map(|c| RelayFrame::Deliver { from: 0, payload: Payload::Chunk(c).encode() }));
    v
}

fn offered(s: &PlayerSession<TableCodec>) -> Option<(String, u64, Option<(u32, u32)>, bool)> {
    s.view().project_file.map(|o| (o.name, o.size, o.getting, o.saved))
}

#[test]
fn the_project_is_offered_asked_for_counted_and_saved_once_whole() {
    let codec = TableCodec::default();
    let saved = Projects::default();
    let mut s = joined(&codec).with_result(Box::new(saved.clone()));
    assert_eq!(offered(&s), None);
    assert!(s.want_project().is_empty(), "nothing offered");
    let file = vec![9u8; 600 * 1024];
    s.frame(offer(&codec, file.len() as u64));
    assert_eq!(offered(&s), Some(("Space Pirates.dubit".into(), 600 * 1024, None, false)));
    let fx = s.want_project();
    let [Effect::Send(f)] = fx.as_slice() else { panic!("{fx:?}") };
    assert_eq!(sent_message(&codec, f), Some((Route::Host, GameMessage::WantProject)));
    assert_eq!(offered(&s).unwrap().2, Some((0, 0)), "asked");
    assert!(s.want_project().is_empty(), "asked once");
    let mut frames = project_frames(&codec, 5, &file).into_iter();
    s.frame(frames.next().unwrap());
    assert_eq!(offered(&s).unwrap().2, Some((0, 3)));
    s.frame(frames.next().unwrap());
    assert_eq!(offered(&s).unwrap().2, Some((1, 3)));
    for f in frames {
        s.frame(f);
    }
    assert_eq!(offered(&s).unwrap().2, None, "all in");
    assert!(offered(&s).unwrap().3, "saved");
    assert_eq!(*saved.0.lock().unwrap(), vec![("Space Pirates.dubit".to_string(), file)]);
}

#[test]
fn a_project_file_nobody_asked_for_is_not_kept() {
    let codec = TableCodec::default();
    let saved = Projects::default();
    let mut s = joined(&codec).with_result(Box::new(saved.clone()));
    s.frame(offer(&codec, 3));
    for f in project_frames(&codec, 5, &[1, 2, 3]) {
        s.frame(f);
    }
    assert!(saved.0.lock().unwrap().is_empty());
    assert_eq!(offered(&s), Some(("Space Pirates.dubit".into(), 3, None, false)));
}

#[test]
fn a_withdrawn_project_goes_away_even_halfway() {
    let codec = TableCodec::default();
    let saved = Projects::default();
    let mut s = joined(&codec).with_result(Box::new(saved.clone()));
    s.frame(offer(&codec, 600 * 1024));
    s.want_project();
    let mut frames = project_frames(&codec, 5, &vec![9u8; 600 * 1024]).into_iter();
    s.frame(frames.next().unwrap());
    s.frame(frames.next().unwrap());
    s.frame(deliver(&codec, 0, &GameMessage::ProjectWithdrawn));
    assert_eq!(offered(&s), None);
    for f in frames {
        s.frame(f);
    }
    assert!(saved.0.lock().unwrap().is_empty());
}

#[test]
fn the_next_game_takes_the_project_offer_away() {
    let codec = TableCodec::default();
    let mut s = joined(&codec);
    s.frame(offer(&codec, 3));
    s.frame(deliver(&codec, 0, &GameMessage::LobbyState { host_in_lobby: true, host_name: "Jakub".into(), project: String::new(), origin: String::new(), players: vec![], roles: vec![], recording: true, cancelled: false }));
    assert_eq!(offered(&s), None);
}

#[test]
fn a_dropped_connection_lets_the_player_ask_again() {
    let codec = TableCodec::default();
    let mut s = joined(&codec).with_result(Box::new(Projects::default()));
    s.frame(offer(&codec, 600 * 1024));
    s.want_project();
    s.frame(project_frames(&codec, 5, &vec![9u8; 600 * 1024]).remove(0));
    s.connection_lost();
    assert_eq!(offered(&s).unwrap().2, None);
    s.retry_due();
    s.connected();
    s.frame(RelayFrame::Joined { peer: 3, rejoined: true });
    assert_eq!(s.want_project().len(), 1);
}

// DUB-89: "when player presses download, allow downloading only once (unless host regenerates it or the download fails)"
// (Jakub, 22 Dec).

fn send_result(s: &mut PlayerSession<TableCodec>, codec: &TableCodec, file_id: u64, zip: &[u8]) {
    for f in result_frames(codec, file_id, zip) {
        s.frame(f);
    }
}

fn reconnect(s: &mut PlayerSession<TableCodec>) {
    s.connection_lost();
    s.retry_due();
    s.connected();
    s.frame(RelayFrame::Joined { peer: 3, rejoined: true });
}

#[test]
fn a_downloaded_result_stays_downloaded_until_the_host_exports_again() {
    let codec = TableCodec::default();
    let mut s = joined(&codec).with_result(Box::new(Result::default()));
    s.result_downloaded();
    send_result(&mut s, &codec, 1, b"first");
    assert!(!s.view().downloaded, "nothing was there to download before");
    s.result_downloaded();
    assert!(s.view().downloaded);
    s.frame(deliver(&codec, 0, &GameMessage::ResultWithdrawn));
    assert!(!s.view().downloaded);
    // Even when the new export came out the same.
    send_result(&mut s, &codec, 2, b"first");
    assert!(!s.view().downloaded);
}

#[test]
fn the_same_result_sent_again_after_a_lost_connection_stays_downloaded() {
    let codec = TableCodec::default();
    let mut s = joined(&codec).with_result(Box::new(Result::default()));
    send_result(&mut s, &codec, 1, b"first");
    s.result_downloaded();
    reconnect(&mut s);
    send_result(&mut s, &codec, 2, b"first");
    assert!(s.view().downloaded);
    // The host exported again while this player was away: never told, but it's another zip.
    reconnect(&mut s);
    send_result(&mut s, &codec, 3, b"other");
    assert!(!s.view().downloaded);
}

#[test]
fn a_save_that_ends_after_the_host_took_the_result_back_does_not_count() {
    let codec = TableCodec::default();
    let mut s = joined(&codec).with_result(Box::new(Result::default()));
    send_result(&mut s, &codec, 1, b"first");
    s.frame(deliver(&codec, 0, &GameMessage::ResultWithdrawn));
    s.result_downloaded();
    send_result(&mut s, &codec, 2, b"second");
    assert!(!s.view().downloaded);
}

#[test]
fn a_downloaded_project_stays_downloaded_until_the_host_offers_it_anew() {
    let codec = TableCodec::default();
    let mut s = joined(&codec).with_result(Box::new(Projects::default()));
    let downloaded = |s: &PlayerSession<TableCodec>| s.view().project_file.unwrap().downloaded;
    s.frame(offer(&codec, 3));
    s.project_downloaded();
    assert!(!downloaded(&s), "it isn't in yet");
    s.want_project();
    for f in project_frames(&codec, 5, &[1, 2, 3]) {
        s.frame(f);
    }
    s.project_downloaded();
    assert!(downloaded(&s));
    reconnect(&mut s);
    s.frame(offer(&codec, 3));
    assert!(downloaded(&s), "the same offer, told again");
    s.frame(offer(&codec, 4));
    assert!(!downloaded(&s), "another file");
    s.frame(deliver(&codec, 0, &GameMessage::ProjectWithdrawn));
    s.frame(offer(&codec, 3));
    assert!(!downloaded(&s));
}

/// DUB-119: the host's export waits for the takes kept before recording ended. This comes after them.
#[test]
fn when_recording_ends_the_player_says_their_takes_are_sent() {
    let codec = TableCodec::default();
    let mut s = joined(&codec);
    let state = |recording| GameMessage::LobbyState { host_in_lobby: true, host_name: "Jakub".into(), project: String::new(), origin: String::new(), players: vec![], roles: vec![], recording, cancelled: false };
    let sent = |e: Vec<Effect>| e.iter().filter_map(|x| if let Effect::Send(f) = x { sent_message(&codec, f) } else { None }).collect::<Vec<_>>();
    assert_eq!(sent(s.frame(deliver(&codec, 0, &state(true)))), vec![]);
    assert_eq!(sent(s.frame(deliver(&codec, 0, &state(false)))), vec![(Route::Host, GameMessage::TakesSent)]);
    assert_eq!(sent(s.frame(deliver(&codec, 0, &state(false)))), vec![], "once");
}

// DUB-121, finding 116: "A take kept while the connection is down never reaches the host."

fn said(codec: &TableCodec, e: &[Effect]) -> Vec<GameMessage> {
    e.iter().filter_map(|x| if let Effect::Send(f) = x { sent_message(codec, f).map(|(_, m)| m) } else { None }).collect()
}

/// The takes in these effects: their lines and file ids.
fn takes(codec: &TableCodec, e: &[Effect]) -> Vec<(Id, u64)> {
    said(codec, e).into_iter().filter_map(|m| if let GameMessage::Take { line, file_id, .. } = m { Some((line, file_id)) } else { None }).collect()
}

fn state(recording: bool) -> GameMessage {
    GameMessage::LobbyState { host_in_lobby: true, host_name: "Jakub".into(), project: String::new(), origin: String::new(), players: vec![], roles: vec![], recording, cancelled: false }
}

/// In game `number`, recording.
fn in_game(codec: &TableCodec, number: u32) -> PlayerSession<TableCodec> {
    let mut s = joined(codec);
    s.frame(deliver(codec, 0, &GameMessage::Game { number }));
    s.frame(deliver(codec, 0, &state(true)));
    s
}

fn rejoin(s: &mut PlayerSession<TableCodec>) -> Vec<Effect> {
    s.retry_due();
    s.connected();
    s.frame(RelayFrame::Joined { peer: 3, rejoined: true })
}

#[test]
fn takes_kept_while_the_player_is_offline_go_once_theyre_back() {
    let codec = TableCodec::default();
    let mut s = in_game(&codec, 1);
    // This one went, but the connection was dead already: no answer came.
    assert_eq!(takes(&codec, &s.send_take(named("1"), 0, vec![1], 1, true)).len(), 1);
    s.connection_lost();
    assert!(s.send_take(named("2"), 0, vec![2], 1, true).is_empty());
    assert!(takes(&codec, &rejoin(&mut s)).is_empty(), "first it must be the same game");
    let e = s.frame(deliver(&codec, 0, &GameMessage::Game { number: 1 }));
    let first = takes(&codec, &e);
    assert_eq!(first.iter().map(|t| t.0).collect::<Vec<_>>(), vec![named("1")], "one at a time");
    let second = takes(&codec, &s.frame(deliver(&codec, 0, &GameMessage::TakeIn { file_id: first[0].1 })));
    assert_eq!(second.iter().map(|t| t.0).collect::<Vec<_>>(), vec![named("2")]);
    assert!(takes(&codec, &s.frame(deliver(&codec, 0, &GameMessage::TakeIn { file_id: second[0].1 }))).is_empty());
    s.connection_lost();
    rejoin(&mut s);
    assert!(takes(&codec, &s.frame(deliver(&codec, 0, &GameMessage::Game { number: 1 }))).is_empty(), "the host has both");
}

#[test]
fn takes_kept_while_the_host_is_away_go_once_the_host_is_back() {
    let codec = TableCodec::default();
    let mut s = in_game(&codec, 1);
    s.frame(RelayFrame::HostAway);
    assert!(s.send_take(named("1"), 0, vec![1], 1, true).is_empty());
    // Kept once more: only the newest goes.
    assert!(s.send_take(named("1"), 50, vec![2], 2, true).is_empty());
    s.frame(RelayFrame::HostBack);
    let e = s.frame(deliver(&codec, 0, &GameMessage::Game { number: 1 }));
    assert!(matches!(said(&codec, &e)[..], [GameMessage::Take { start_ms: 50, tries: 2, .. }, GameMessage::PlayerTakes { waiting: 1, .. }]));
}

#[test]
fn takes_of_a_game_that_is_over_dont_go_to_the_next_one() {
    let codec = TableCodec::default();
    let mut s = in_game(&codec, 1);
    s.connection_lost();
    s.send_take(named("1"), 0, vec![1], 1, true);
    rejoin(&mut s);
    assert!(takes(&codec, &s.frame(deliver(&codec, 0, &GameMessage::Game { number: 2 }))).is_empty());
    assert_eq!(takes(&codec, &s.send_take(named("2"), 0, vec![1], 1, true)).len(), 1, "a take of the new game goes at once");
}

/// The export waits for TakesSent (DUB-119): it comes after the takes that still wait.
#[test]
fn takes_sent_waits_for_the_last_take() {
    let codec = TableCodec::default();
    let mut s = in_game(&codec, 1);
    let first = takes(&codec, &s.send_take(named("1"), 0, vec![1], 1, true))[0].1;
    assert!(takes(&codec, &s.send_take(named("2"), 0, vec![2], 1, true)).is_empty(), "waits for the first one's answer");
    assert!(said(&codec, &s.frame(deliver(&codec, 0, &state(false)))).is_empty());
    let e = s.frame(deliver(&codec, 0, &GameMessage::TakeIn { file_id: first }));
    let second = takes(&codec, &e)[0].1;
    assert!(!said(&codec, &e).contains(&GameMessage::TakesSent));
    assert!(said(&codec, &s.frame(deliver(&codec, 0, &GameMessage::TakeIn { file_id: second }))).contains(&GameMessage::TakesSent));
}

/// An older host says neither which game it is nor that a take is in: takes go as they did.
#[test]
fn an_older_host_gets_every_take_at_once() {
    let codec = TableCodec::default();
    let mut s = joined(&codec);
    s.frame(deliver(&codec, 0, &state(true)));
    for line in ["1", "2"] {
        assert_eq!(takes(&codec, &s.send_take(named(line), 0, vec![1], 1, true)).len(), 1);
    }
    assert_eq!(said(&codec, &s.frame(deliver(&codec, 0, &state(false)))), vec![GameMessage::TakesSent]);
}

// Finding 117: the host is back and sends the files again.

#[test]
fn a_dubbed_video_that_is_all_in_stays_when_the_host_is_back() {
    let codec = TableCodec::default();
    let mut s = joined(&codec);
    let announce = |file_id| deliver(&codec, 0, &GameMessage::Result { file_id, pieces: 1, sha256: letsdubit_protocol::sha256(&[file_id as u8]), name: "x.zip".into(), srt: String::new(), vtt: String::new() });
    s.frame(announce(7));
    for c in split(7, vec![1]) {
        s.frame(RelayFrame::Deliver { from: 0, payload: Payload::Chunk(c).encode() });
    }
    assert_eq!(s.view().result, Some((1, 1)));
    s.frame(RelayFrame::HostAway);
    s.frame(RelayFrame::HostBack);
    assert_eq!(said(&codec, &s.frame(announce(7))), vec![GameMessage::ResultFrom { file_id: 7, from: 1 }]);
    assert_eq!(s.view().result, Some((1, 1)), "still there to watch");
    // A new export replaces it.
    assert_eq!(said(&codec, &s.frame(announce(8))), vec![GameMessage::ResultFrom { file_id: 8, from: 0 }]);
    assert_eq!(s.view().result, Some((0, 1)));
}

/// DUB-208: the host's app was restarted, so the rest of the old video never comes.
#[test]
fn a_half_sent_result_is_forgotten_when_the_host_comes_back_without_it() {
    let codec = TableCodec::default();
    let mut s = joined(&codec).with_result(Box::new(Result::default()));
    for f in result_frames(&codec, 7, &vec![7u8; 600 * 1024]).into_iter().take(2) {
        s.frame(f);
    }
    s.frame(RelayFrame::HostAway);
    assert_eq!(s.view().result, Some((1, 3)), "the player sees what failed");
    s.frame(RelayFrame::HostBack);
    s.frame(deliver(&codec, 0, &GameMessage::Game { number: 1 }));
    assert_eq!(s.view().result, None);
    // And one that comes again starts over.
    send_result(&mut s, &codec, 8, b"zip");
    assert_eq!(s.view().result, Some((1, 1)));
}

/// DUB-216, B77: a phone that turned off its Wi-Fi for a moment got the whole video again from the start.
#[test]
fn a_half_sent_result_goes_on_where_it_stopped() {
    let codec = TableCodec::default();
    let saved = Result::default();
    let mut s = joined(&codec).with_result(Box::new(saved.clone()));
    let zip: Vec<u8> = (0..600 * 1024u32).map(|i| i as u8).collect();
    let frames = result_frames(&codec, 7, &zip);
    for f in frames.iter().take(3).cloned() {
        s.frame(f);
    }
    s.connection_lost();
    s.retry_due();
    s.connected();
    s.frame(RelayFrame::Joined { peer: 1, rejoined: true });
    s.frame(deliver(&codec, 0, &GameMessage::Game { number: 1 }));
    assert_eq!(said(&codec, &s.frame(frames[0].clone())), vec![GameMessage::ResultFrom { file_id: 7, from: 2 }]);
    assert_eq!(s.view().result, Some((2, 3)));
    s.frame(frames[3].clone());
    assert_eq!(s.view().result, Some((3, 3)));
    assert_eq!(saved.0.lock().unwrap()[0].zip, zip);
}

/// Another export under the same file id, as after the host's app restarted: none of the old pieces are used.
#[test]
fn another_result_never_goes_on_from_half_of_the_old_one() {
    let codec = TableCodec::default();
    let mut s = joined(&codec).with_result(Box::new(Result::default()));
    for f in result_frames(&codec, 7, &vec![7u8; 600 * 1024]).into_iter().take(3) {
        s.frame(f);
    }
    s.frame(RelayFrame::HostAway);
    s.frame(RelayFrame::HostBack);
    s.frame(deliver(&codec, 0, &GameMessage::Game { number: 1 }));
    let other = result_frames(&codec, 7, &vec![8u8; 600 * 1024]);
    assert_eq!(said(&codec, &s.frame(other[0].clone())), vec![GameMessage::ResultFrom { file_id: 7, from: 0 }]);
}

/// DUB-216, B49: the relay gives a player's place back to whoever brings its key.
#[test]
fn a_player_joins_with_their_key_and_the_one_before_it() {
    let keys = |fx: Vec<Effect>| match fx.into_iter().next() {
        Some(Effect::Send(ClientFrame::Join { key, last, .. })) => (key, last),
        other => panic!("{other:?}"),
    };
    let mut s = session(&TableCodec::default()).with_keys("one".into(), "zero".into());
    s.join();
    assert_eq!(keys(s.connected()), ("one".into(), "zero".into()));
    s.leave();
    s.start(RELAY.into(), "KXR-428".into(), "Ola".into(), "two".into());
    assert_eq!(keys(s.connected()), ("two".into(), "one".into()));
}

#[test]
fn a_project_on_its_way_is_asked_for_again_when_the_host_is_back() {
    let codec = TableCodec::default();
    let mut s = joined(&codec);
    let offer = || deliver(&codec, 0, &GameMessage::ProjectOffered { name: "x.dubit".into(), size: 5 });
    s.frame(offer());
    assert_eq!(said(&codec, &s.want_project()), vec![GameMessage::WantProject]);
    s.frame(deliver(&codec, 0, &GameMessage::ProjectFile { file_id: 3, pieces: 2 }));
    s.frame(RelayFrame::HostAway);
    s.frame(RelayFrame::HostBack);
    assert_eq!(said(&codec, &s.frame(offer())), vec![GameMessage::WantProject]);
    assert!(s.view().project_file.unwrap().getting.is_some());
}

// DUB-157: a full disk left the player at "Getting the dubbed video 100%".

/// Keeps nothing while it's told to fail.
#[derive(Clone, Default)]
struct FullDisk(std::sync::Arc<std::sync::Mutex<(Option<std::io::ErrorKind>, u32)>>);
impl FullDisk {
    fn is(&self, fails: Option<std::io::ErrorKind>) {
        self.0.lock().unwrap().0 = fails;
    }
    fn kept(&self) -> u32 {
        self.0.lock().unwrap().1
    }
    fn write(&self) -> std::io::Result<()> {
        let mut d = self.0.lock().unwrap();
        if let Some(kind) = d.0 { return Err(kind.into()); }
        d.1 += 1;
        Ok(())
    }
}
impl letsdubit_core::ports::ResultStore for FullDisk {
    fn save(&self, _: &letsdubit_core::ports::ResultBundle) -> std::io::Result<()> { self.write() }
    fn save_project(&self, _: &str, _: &[u8]) -> std::io::Result<()> { self.write() }
}

#[test]
fn a_dubbed_video_there_is_no_room_for_says_so_and_can_be_kept_later() {
    use letsdubit_core::player::NotKept;
    use std::io::ErrorKind;
    let codec = TableCodec::default();
    let disk = FullDisk::default();
    let mut s = joined(&codec).with_result(Box::new(disk.clone()));
    disk.is(Some(ErrorKind::StorageFull));
    for f in result_frames(&codec, 7, b"zip") { s.frame(f); }
    assert_eq!((s.view().result, s.view().result_not_kept), (Some((1, 1)), Some(NotKept::DiskFull)));
    s.keep_result();
    assert_eq!(s.view().result_not_kept, Some(NotKept::DiskFull), "still full");
    disk.is(Some(ErrorKind::PermissionDenied));
    s.keep_result();
    assert_eq!(s.view().result_not_kept, Some(NotKept::Other));
    disk.is(None);
    s.keep_result();
    s.keep_result();
    assert_eq!((s.view().result_not_kept, disk.kept()), (None, 1));
    // The next one starts afresh.
    disk.is(Some(ErrorKind::StorageFull));
    for f in result_frames(&codec, 8, b"zap") { s.frame(f); }
    assert!(s.view().result_not_kept.is_some());
    s.frame(deliver(&codec, 0, &GameMessage::ResultWithdrawn));
    assert_eq!(s.view().result_not_kept, None);
}

#[test]
fn a_project_there_is_no_room_for_says_so_until_its_asked_for_again() {
    use letsdubit_core::player::NotKept;
    let codec = TableCodec::default();
    let disk = FullDisk::default();
    let mut s = joined(&codec).with_result(Box::new(disk.clone()));
    disk.is(Some(std::io::ErrorKind::StorageFull));
    s.frame(offer(&codec, 4));
    s.want_project();
    for f in project_frames(&codec, 5, b"file") { s.frame(f); }
    let now = |s: &PlayerSession<TableCodec>| s.view().project_file.map(|o| (o.saved, o.not_kept)).unwrap();
    assert_eq!(now(&s), (false, Some(NotKept::DiskFull)));
    disk.is(None);
    assert!(!s.want_project().is_empty());
    assert_eq!(now(&s), (false, None));
    for f in project_frames(&codec, 6, b"file") { s.frame(f); }
    assert_eq!(now(&s), (true, None));
}

/// DUB-213: the host ended the recording while the player was speaking; what they said was not waited for.
#[test]
fn takes_sent_waits_for_what_is_being_said() {
    let codec = TableCodec::default();
    let mut s = in_game(&codec, 1);
    assert!(s.set_at_record(true).is_empty());
    assert!(said(&codec, &s.frame(deliver(&codec, 0, &state(false)))).is_empty());
    let take = takes(&codec, &s.send_take(named("1"), 0, vec![1], 1, true))[0].1;
    assert!(s.set_at_record(false).is_empty(), "the take is still on its way");
    assert!(said(&codec, &s.frame(deliver(&codec, 0, &GameMessage::TakeIn { file_id: take }))).contains(&GameMessage::TakesSent));
}

#[test]
fn takes_sent_goes_once_record_is_left_without_a_take() {
    let codec = TableCodec::default();
    let mut s = in_game(&codec, 1);
    s.set_at_record(true);
    assert!(s.set_at_record(false).is_empty(), "recording goes on");
    s.set_at_record(true);
    assert!(said(&codec, &s.frame(deliver(&codec, 0, &state(false)))).is_empty());
    assert_eq!(said(&codec, &s.set_at_record(false)), vec![GameMessage::TakesSent]);
}

// DUB-219: what the host hears of this player.

#[test]
fn the_host_hears_how_many_takes_wait_and_of_a_line_being_recorded() {
    let codec = TableCodec::default();
    let mut s = in_game(&codec, 1);
    let heard = |e: &[Effect]| said(&codec, e).into_iter().filter_map(|m| if let GameMessage::PlayerTakes { waiting, taking } = m { Some((waiting, taking)) } else { None }).collect::<Vec<_>>();
    assert_eq!(heard(&s.set_taking(true)), vec![(0, true)]);
    assert!(s.set_taking(true).is_empty(), "only when it changes");
    assert_eq!(heard(&s.set_taking(false)), vec![(0, false)]);
    let e = s.send_take(named("1"), 0, vec![1], 1, true);
    assert_eq!(heard(&e), vec![(1, false)]);
    // Offline it can't be said; the host hears it after the game.
    s.connection_lost();
    assert!(s.send_take(named("2"), 0, vec![1], 1, true).is_empty());
    rejoin(&mut s);
    let e = s.frame(deliver(&codec, 0, &GameMessage::Game { number: 1 }));
    assert_eq!(heard(&e), vec![(2, false)]);
    let file_id = takes(&codec, &e)[0].1;
    assert_eq!(heard(&s.frame(deliver(&codec, 0, &GameMessage::TakeIn { file_id }))), vec![(1, false)]);
}

#[derive(Clone, Default)]
struct Clips(std::sync::Arc<std::sync::Mutex<Option<std::io::ErrorKind>>>);
impl letsdubit_core::ports::ClipStore for Clips {
    fn save(&self, _: &LineInfo, _: &str, _: u64, _: &[u8], _: &[u8]) -> std::io::Result<()> {
        self.0.lock().unwrap().map_or(Ok(()), |kind| Err(kind.into()))
    }
    fn remove(&self, _: &Id) -> std::io::Result<()> {
        Ok(())
    }
}

#[test]
fn a_clip_there_is_no_room_for_is_said_and_asked_for_again() {
    use letsdubit_core::player::NotKept;
    let codec = TableCodec::default();
    let disk = Clips::default();
    let mut s = joined(&codec).with_clips(Box::new(disk.clone()));
    assert!(s.want_clips().is_empty(), "none is missing");
    *disk.0.lock().unwrap() = Some(std::io::ErrorKind::StorageFull);
    let sent: Vec<_> = clip_frames(&codec, "1", 5, b"clip").into_iter().flat_map(|f| s.frame(f)).collect();
    assert!(said(&codec, &sent).contains(&GameMessage::ClipLost { line: named("1"), disk_full: true }));
    assert!(said(&codec, &sent).contains(&GameMessage::Got), "the next piece still comes");
    assert_eq!((s.view().clips.len(), s.view().clips_not_kept), (0, Some(NotKept::DiskFull)));
    *disk.0.lock().unwrap() = None;
    assert_eq!(said(&codec, &s.want_clips()), vec![GameMessage::WantClips]);
    assert_eq!(s.view().clips_not_kept, None);
    for f in clip_frames(&codec, "1", 6, b"clip") { s.frame(f); }
    assert_eq!((s.view().clips.len(), s.view().clips_not_kept), (1, None));
}
