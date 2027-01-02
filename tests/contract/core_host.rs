//! DUB-4 AC3, AC4, AC6: the host's lobby session, without any network.

#[path = "support/ids.rs"]
mod ids;
#[path = "support/table_codec.rs"]
mod table_codec;

use ids::named;
use letsdubit_core::id::Id;
use letsdubit_core::game::{Character, GameMessage, LineInfo, NameError, Part, Person, Role};
use letsdubit_core::host::{HostSession, Status, Wanted};
use letsdubit_core::session::{Effect, Session};
use letsdubit_protocol::chunk::Assembler;
use letsdubit_protocol::{ClientFrame, Device, ErrorCode, Payload, PlayerInfo, RelayFrame, Route};
use std::time::Duration;
use table_codec::{deliver, sent_message, TableCodec};

fn session(relay: &str) -> HostSession<TableCodec> {
    HostSession::new("install-1".into(), relay.into(), "Jakub".into(), TableCodec::default())
}

fn person(peer: u32, name: &str, device: Device, connected: bool) -> Person {
    Person { peer, name: name.into(), device, connected, in_lobby: true }
}

const CODE: &str = "KXR428";
const TOKEN: &str = "0123456789abcdef0123456789abcdef";

fn open_session() -> HostSession<TableCodec> {
    let mut s = session("wss://dub.example.net/relay");
    s.host();
    s.connected();
    s.frame(RelayFrame::LobbyCreated { code: CODE.into(), host_token: TOKEN.into() });
    s
}

#[test]
fn hosting_connects_then_asks_for_a_lobby() {
    let mut s = session("ws://localhost:7777");
    assert_eq!(s.view().status, Status::Idle);
    assert_eq!(s.host(), vec![Effect::Connect("ws://localhost:7777".into())]);
    assert_eq!(s.view().status, Status::Connecting);
    assert_eq!(s.connected(), vec![Effect::Send(ClientFrame::CreateLobby { install_id: "install-1".into(), host_name: "Jakub".into() })]);
}

#[test]
fn the_lobby_opens_with_a_display_code_and_link() {
    let v = open_session().view();
    assert_eq!(v.status, Status::Open);
    assert_eq!(v.code.as_deref(), Some("KXR-428"));
    assert_eq!(v.join_link.as_deref(), Some("https://dub.example.net/j/KXR-428"));
}

#[test]
fn an_unreachable_relay_is_reported_and_can_be_retried() {
    let mut s = session("ws://nowhere:1");
    s.host();
    assert_eq!(s.connection_lost(), vec![]);
    assert_eq!(s.view().status, Status::Unreachable);
    assert_eq!(s.host(), vec![Effect::Connect("ws://nowhere:1".into())]);
}

// DUB-31: a local server holds one party.
#[test]
fn a_server_that_has_a_party_already_says_so_and_can_be_retried() {
    let mut s = session("ws://192.168.1.20:6767");
    s.host();
    s.connected();
    assert_eq!(s.frame(RelayFrame::Error(ErrorCode::LobbyExists)), vec![Effect::Disconnect]);
    assert_eq!(s.view().status, Status::Taken);
    assert_eq!(s.host(), vec![Effect::Connect("ws://192.168.1.20:6767".into())]);
}

// DUB-74
#[test]
fn a_server_of_another_version_says_so_and_can_be_retried() {
    let mut s = session("ws://192.168.1.20:6767");
    s.host();
    s.connected();
    assert_eq!(s.frame(RelayFrame::Error(ErrorCode::VersionMismatch)), vec![Effect::Disconnect]);
    assert_eq!(s.view().status, Status::Outdated);
    assert_eq!(s.host(), vec![Effect::Connect("ws://192.168.1.20:6767".into())]);
}

#[test]
fn a_drop_reconnects_with_backoff_and_resumes() {
    let mut s = open_session();
    let mut waits = Vec::new();
    for _ in 0..6 {
        let fx = s.connection_lost();
        assert_eq!(s.view().status, Status::Reconnecting);
        let [Effect::RetryAfter(d)] = fx[..] else { panic!("expected one RetryAfter, got {fx:?}") };
        waits.push(d.as_secs());
        assert_eq!(s.retry_due(), vec![Effect::Connect("wss://dub.example.net/relay".into())]);
    }
    assert_eq!(waits, vec![1, 2, 4, 8, 15, 15]);
    assert_eq!(
        s.connected(),
        vec![Effect::Send(ClientFrame::ResumeHost { code: CODE.into(), host_token: TOKEN.into() })]
    );
    s.frame(RelayFrame::HostResumed { code: CODE.into(), players: vec![] });
    assert_eq!(s.view().status, Status::Open);
    assert_eq!(s.view().code.as_deref(), Some("KXR-428"));
    // The backoff starts over after a successful resume.
    let [Effect::RetryAfter(d)] = s.connection_lost()[..] else { panic!() };
    assert_eq!(d, Duration::from_secs(1));
}

#[test]
fn a_forgotten_lobby_closes_the_session() {
    let mut s = open_session();
    s.connection_lost();
    s.retry_due();
    s.connected();
    s.frame(RelayFrame::Error(ErrorCode::NoSuchLobby));
    assert_eq!(s.view().status, Status::Closed);
    assert_eq!(s.view().code, None);
}

#[test]
fn players_are_tracked_from_relay_frames() {
    let mut s = open_session();
    s.frame(RelayFrame::PeerJoined { peer: 1, name: "Ola".into(), device: Device::Browser, rejoined: false });
    s.frame(RelayFrame::PeerJoined { peer: 2, name: "Sam".into(), device: Device::Desktop, rejoined: false });
    s.frame(RelayFrame::PeerAway { peer: 2 });
    let v = s.view();
    assert_eq!(v.players.len(), 2);
    assert!(v.players[0].connected && !v.players[1].connected);
    s.frame(RelayFrame::PeerLeft { peer: 1 });
    s.frame(RelayFrame::PeerJoined { peer: 2, name: "Sam".into(), device: Device::Desktop, rejoined: true });
    assert_eq!(s.view().players, vec![person(2, "Sam", Device::Desktop, true)]);
}

#[test]
fn resuming_replaces_the_player_list() {
    let mut s = open_session();
    s.frame(RelayFrame::PeerJoined { peer: 1, name: "Ola".into(), device: Device::Browser, rejoined: false });
    s.connection_lost();
    s.retry_due();
    s.connected();
    let players = vec![PlayerInfo { peer: 3, name: "Marek".into(), device: Device::Desktop, connected: true }];
    s.frame(RelayFrame::HostResumed { code: CODE.into(), players });
    assert_eq!(s.view().players, vec![person(3, "Marek", Device::Desktop, true)]);
}

#[test]
fn leaving_tells_the_relay_and_resets() {
    let mut s = open_session();
    assert_eq!(s.leave(), vec![Effect::Send(ClientFrame::Leave), Effect::Disconnect]);
    assert_eq!(s.view().status, Status::Idle);
    assert_eq!(s.view().code, None);
}

#[test]
fn a_late_drop_after_leaving_does_nothing() {
    let mut s = open_session();
    s.leave();
    assert_eq!(s.connection_lost(), vec![]);
    assert_eq!(s.view().status, Status::Idle);
}

#[test]
fn every_change_in_people_is_sent_to_all_players() {
    let codec = TableCodec::default();
    let mut s = HostSession::new("install-1".into(), "ws://x".into(), "Jakub".into(), codec.clone());
    s.host();
    s.connected();
    s.frame(RelayFrame::LobbyCreated { code: CODE.into(), host_token: TOKEN.into() });
    let fx = s.frame(RelayFrame::PeerJoined { peer: 1, name: "Ola".into(), device: Device::Browser, rejoined: false });
    // After which game it is, for them alone (DUB-121).
    let [Effect::Send(_), Effect::Send(f)] = &fx[..] else { panic!("{fx:?}") };
    assert_eq!(
        sent_message(&codec, f),
        Some((
            Route::AllPlayers,
            GameMessage::LobbyState { host_in_lobby: true, host_name: "Jakub".into(), project: String::new(), origin: String::new(), roles: vec![], recording: false, cancelled: false, players: vec![person(1, "Ola", Device::Browser, true)] }
        ))
    );
    assert_eq!(s.frame(RelayFrame::PeerAway { peer: 1 }).len(), 1);
    assert_eq!(s.frame(RelayFrame::PeerLeft { peer: 1 }).len(), 1);
}

#[test]
fn a_player_out_of_the_lobby_shows_and_is_shared() {
    let codec = TableCodec::default();
    let mut s = HostSession::new("install-1".into(), "ws://x".into(), "Jakub".into(), codec.clone());
    s.host();
    s.connected();
    s.frame(RelayFrame::LobbyCreated { code: CODE.into(), host_token: TOKEN.into() });
    s.frame(RelayFrame::PeerJoined { peer: 1, name: "Ola".into(), device: Device::Browser, rejoined: false });
    let fx = s.frame(deliver(&codec, 1, &GameMessage::PlayerStatus { in_lobby: false }));
    assert!(!s.view().players[0].in_lobby);
    let [Effect::Send(f)] = &fx[..] else { panic!("{fx:?}") };
    let Some((_, GameMessage::LobbyState { players, .. })) = sent_message(&codec, f) else { panic!() };
    assert!(!players[0].in_lobby);
    // Garbage from a player changes nothing.
    assert_eq!(s.frame(RelayFrame::Deliver { from: 1, payload: vec![9, 9] }), vec![]);
}

/// DUB-138: players hear when the host leaves the lobby for a game and when they are back, once each.
#[test]
fn the_host_in_the_lobby_or_out_of_it_is_shared() {
    let codec = TableCodec::default();
    let mut s = HostSession::new("install-1".into(), "ws://x".into(), "Jakub".into(), codec.clone());
    assert_eq!(s.set_in_lobby(false), vec![], "no party to tell");
    s.set_in_lobby(true);
    s.host();
    s.connected();
    s.frame(RelayFrame::LobbyCreated { code: CODE.into(), host_token: TOKEN.into() });
    assert_eq!(s.set_in_lobby(true), vec![], "nothing new");
    let told = |fx: Vec<Effect>| {
        let [Effect::Send(f)] = &fx[..] else { panic!("{fx:?}") };
        let Some((Route::AllPlayers, GameMessage::LobbyState { host_in_lobby, .. })) = sent_message(&codec, f) else { panic!() };
        host_in_lobby
    };
    assert!(!told(s.set_in_lobby(false)));
    assert!(told(s.set_in_lobby(true)));
}

/// Jakub, 20 Dec 04:31: "host could start another game before everyone pressed back to lobby" (DUB-49).
#[test]
fn a_game_starts_only_when_every_connected_player_is_in_the_lobby() {
    let codec = TableCodec::default();
    let mut s = HostSession::new("install-1".into(), "ws://x".into(), "Jakub".into(), codec.clone());
    s.host();
    s.connected();
    s.frame(RelayFrame::LobbyCreated { code: CODE.into(), host_token: TOKEN.into() });
    s.frame(RelayFrame::PeerJoined { peer: 1, name: "Ola".into(), device: Device::Browser, rejoined: false });
    assert!(s.view().players[0].in_lobby, "someone who just joined is in the lobby");
    s.frame(deliver(&codec, 1, &GameMessage::PlayerStatus { in_lobby: false }));
    assert!(!s.view().players[0].in_lobby);
    assert_eq!(s.start_recording(), vec![]);
    assert!(!s.view().recording);
    s.frame(deliver(&codec, 1, &GameMessage::PlayerStatus { in_lobby: true }));
    s.start_recording();
    assert!(s.view().recording);
    // Someone whose connection dropped doesn't hold the next one up.
    s.frame(deliver(&codec, 1, &GameMessage::PlayerStatus { in_lobby: false }));
    s.stop_recording();
    s.frame(RelayFrame::PeerAway { peer: 1 });
    s.start_recording();
    assert!(s.view().recording);
}

#[test]
fn the_host_can_remove_a_player_who_is_there() {
    let mut s = open_session();
    s.frame(RelayFrame::PeerJoined { peer: 2, name: "Sam".into(), device: Device::Desktop, rejoined: false });
    assert_eq!(s.remove(2), vec![Effect::Send(ClientFrame::Kick { peer: 2 })]);
    assert_eq!(s.remove(9), vec![], "nobody with that peer");
    s.frame(RelayFrame::PeerLeft { peer: 2 });
    assert_eq!(s.view().players, vec![]);
}

/// Jakub, 26 Dec: "when kicking someone from lobby, the notification shouldnt say that that person left but was kicked"
/// (DUB-193). The players hear who was removed before that they are gone, and so does who comes later.
#[test]
fn everyone_hears_who_was_removed_and_not_who_left() {
    let codec = TableCodec::default();
    let joins = |peer, name: &str| RelayFrame::PeerJoined { peer, name: name.into(), device: Device::Browser, rejoined: false };
    let removal = |e: &[Effect]| told(&codec, e).into_iter().filter(|(_, m)| matches!(m, GameMessage::Removed { .. })).collect::<Vec<_>>();
    let mut s = open_with(&codec);
    for (peer, name) in [(1, "Ola"), (2, "Sam"), (3, "Marek")] {
        assert_eq!(removal(&s.frame(joins(peer, name))), []);
    }
    assert_eq!(removal(&s.frame(RelayFrame::PeerLeft { peer: 1 })), [], "she left by herself");
    s.remove(2);
    let e = told(&codec, &s.frame(RelayFrame::PeerLeft { peer: 2 }));
    assert_eq!(e[0], (Route::AllPlayers, GameMessage::Removed { peers: vec![2] }));
    assert!(matches!(e[1], (Route::AllPlayers, GameMessage::LobbyState { .. })));
    // Remove in the Local server's list: the server disconnects them itself.
    assert_eq!(s.server_removes("Marek"), vec![]);
    assert_eq!(removal(&s.frame(RelayFrame::PeerLeft { peer: 3 })), [(Route::AllPlayers, GameMessage::Removed { peers: vec![2, 3] })]);
    assert_eq!(s.view().removed, vec![2, 3]);
    assert_eq!(removal(&s.frame(joins(4, "Ela"))), [(Route::Peer(4), GameMessage::Removed { peers: vec![2, 3] })]);
}

/// Jakub: "Copy browser link" gave the relay's websocket address. A bare relay
/// has no web client, so there is no link unless the app was built with a join page.
#[test]
fn a_bare_relay_gives_no_browser_link_unless_built_with_a_join_page() {
    for (web, link) in [("", None), ("http://localhost:8080", Some("http://localhost:8080/j/KXR-428"))] {
        let mut s = session("ws://localhost:7777").with_web_url(web.into());
        s.host();
        s.connected();
        s.frame(RelayFrame::LobbyCreated { code: CODE.into(), host_token: TOKEN.into() });
        assert_eq!(s.view().join_link.as_deref(), link);
    }
}

/// Changing the browser link base in Settings updates a party that is open.
#[test]
fn changing_the_link_base_updates_an_open_party() {
    let mut s = open_session();
    s.set_web_url("http://localhost:8080".into());
    assert_eq!(s.view().join_link.as_deref(), Some("http://localhost:8080/j/KXR-428"));
}

// DUB-9: the host gives each character a part, and every player hears who plays what.

fn chars() -> Vec<Character> {
    vec![
        Character { id: named("c1"), name: "Vela".into(), colour: "#A98BFF".into(), lines: 31 },
        Character { id: named("c2"), name: "Bolt".into(), colour: "#F57BBE".into(), lines: 24 },
        Character { id: named("c3"), name: "Narrator".into(), colour: "#FFA36B".into(), lines: 12 },
    ]
}

fn last_roles(codec: &TableCodec, effects: &[Effect]) -> Vec<Role> {
    let Some(Effect::Send(f)) = effects.last() else { panic!("nothing sent: {effects:?}") };
    let Some((Route::AllPlayers, GameMessage::LobbyState { roles, .. })) = sent_message(codec, f) else { panic!() };
    roles
}

fn role(name: &str, lines: u32, colour: &str, by: Option<&str>) -> Role {
    Role { name: name.into(), colour: colour.into(), lines, played_by: by.map(Into::into), left: None, kept: 0, takes: 0 }
}

#[test]
fn a_new_cast_keeps_the_original_voices_and_parts_are_shared() {
    let codec = TableCodec::default();
    let mut s = HostSession::new("install-1".into(), "ws://r".into(), "Jakub".into(), codec.clone());
    s.host();
    s.connected();
    s.frame(RelayFrame::LobbyCreated { code: CODE.into(), host_token: TOKEN.into() });
    s.frame(RelayFrame::PeerJoined { peer: 1, name: "Ola".into(), device: Device::Browser, rejoined: false });
    let e = s.set_cast(chars());
    assert_eq!(last_roles(&codec, &e).iter().map(|r| r.played_by.clone()).collect::<Vec<_>>(), vec![None, None, None]);
    // "it should by default select Keep original voice for every character" (Jakub, 19 Dec 20:12).
    assert!(s.view().cast.iter().all(|c| c.part == Part::Original));
    s.assign(&named("c1"), Part::Player("Ola".into()));
    s.assign(&named("c2"), Part::Host);
    let e = s.assign(&named("c3"), Part::Original);
    assert_eq!(last_roles(&codec, &e), vec![
        role("Vela", 31, "#A98BFF", Some("Ola")),
        role("Bolt", 24, "#F57BBE", Some("Jakub")),
        role("Narrator", 12, "#FFA36B", None),
    ]);
    assert_eq!(s.view().cast[2].part, Part::Original);
}

#[test]
fn a_cast_set_before_the_lobby_opens_sends_nothing_yet() {
    let mut s = session("ws://r");
    assert_eq!(s.set_cast(chars()), vec![]);
    assert_eq!(s.assign(&named("c1"), Part::Host), vec![]);
    assert_eq!(s.view().cast[0].part, Part::Host);
}

#[test]
fn someone_who_leaves_frees_their_parts_but_a_dropout_keeps_them() {
    let codec = TableCodec::default();
    let mut s = HostSession::new("install-1".into(), "ws://r".into(), "Jakub".into(), codec.clone());
    s.host();
    s.connected();
    s.frame(RelayFrame::LobbyCreated { code: CODE.into(), host_token: TOKEN.into() });
    s.frame(RelayFrame::PeerJoined { peer: 1, name: "Ola".into(), device: Device::Browser, rejoined: false });
    s.frame(RelayFrame::PeerJoined { peer: 2, name: "Sam".into(), device: Device::Desktop, rejoined: false });
    s.set_cast(chars());
    s.assign(&named("c1"), Part::Player("Ola".into()));
    s.assign(&named("c2"), Part::Player("Sam".into()));
    s.frame(RelayFrame::PeerAway { peer: 2 });
    assert_eq!(s.view().cast[1].part, Part::Player("Sam".into()));
    let e = s.frame(RelayFrame::PeerLeft { peer: 1 });
    // Back to the default: there is no "nobody" any more (Jakub, 19 Dec 21:14).
    assert_eq!(s.view().cast[0].part, Part::Original);
    assert_eq!(last_roles(&codec, &e)[0].played_by, None);
    let e = s.frame(RelayFrame::PeerJoined { peer: 2, name: "Sam".into(), device: Device::Desktop, rejoined: true });
    assert_eq!(last_roles(&codec, &e)[1].played_by.as_deref(), Some("Sam"));
}

/// DUB-220 (J17): a player who left during the recording was gone from Progress, and their lines from its total.
#[test]
fn who_left_the_recording_is_still_told_by_their_characters() {
    let codec = TableCodec::default();
    let mut s = HostSession::new("install-1".into(), "ws://r".into(), "Jakub".into(), codec.clone());
    s.host();
    s.connected();
    s.frame(RelayFrame::LobbyCreated { code: CODE.into(), host_token: TOKEN.into() });
    s.frame(RelayFrame::PeerJoined { peer: 1, name: "Max".into(), device: Device::Browser, rejoined: false });
    s.set_cast(chars());
    s.assign(&named("c1"), Part::Player("Max".into()));
    s.start_recording();
    let e = s.frame(RelayFrame::PeerLeft { peer: 1 });
    assert_eq!((s.view().cast[0].left.as_deref(), s.view().cast[1].left.as_deref()), (Some("Max"), None));
    assert_eq!((last_roles(&codec, &e)[0].left.as_deref(), last_roles(&codec, &e)[0].played_by.as_deref()), (Some("Max"), None));
    // Someone else has it from now on, or the recording is over.
    let e = s.assign(&named("c1"), Part::Host);
    assert_eq!(last_roles(&codec, &e)[0].left, None);
}

/// DUB-220 (J21): players waited for the host to export a video that was exported already, but couldn't be sent.
#[test]
fn players_hear_that_the_video_couldnt_be_sent_until_it_is() {
    let codec = TableCodec::default();
    let mut s = party(&codec);
    let told = |e: &[Effect]| e.iter().filter_map(|x| match x { Effect::Send(f) => sent_message(&codec, f), _ => None }).map(|(_, m)| m).collect::<Vec<_>>();
    assert!(told(&s.result_failed()).contains(&GameMessage::ResultFailed));
    assert!(s.view().result_failed);
    let e = s.frame(RelayFrame::PeerJoined { peer: 7, name: "Late".into(), device: Device::Browser, rejoined: false });
    assert!(told(&e).contains(&GameMessage::ResultFailed), "whoever joins later too");
    // Sent again, or exported again: then they wait for that.
    s.share_result(vec![1, 2, 3], "a.zip".into(), String::new(), String::new());
    assert!(!s.view().result_failed);
    s.result_failed();
    assert!(told(&s.withdraw_result()).contains(&GameMessage::ResultWithdrawn));
    assert!(!s.view().result_failed);
}

// DUB-118 (24 Dec tests): the last party's players stayed in the cast, so its clips never went and Start stayed grey.
#[test]
fn a_new_party_keeps_the_project_but_not_who_played_whom() {
    let mut last = party(&TableCodec::default());
    last.set_project("Space Pirates".into());
    last.assign(&named("c1"), Part::Player("Ola".into()));
    last.assign(&named("c2"), Part::Host);
    assert!(last.view().cast.iter().any(|c| c.part == Part::Player("Ola".into())));
    last.leave();
    let next = session("ws://r").following(&last);
    assert_eq!(next.project(), "Space Pirates");
    assert_eq!(next.lines(), last.lines());
    assert_eq!(next.view().cast.len(), 3);
    assert!(next.view().cast.iter().all(|c| c.part == Part::Original));
}

// DUB-118 (24 Dec tests): the desktop app makes no clip twice in one round, so a round of the last party must not come again.
#[test]
fn a_friends_clips_are_wanted_anew_in_the_next_party() {
    let codec = TableCodec::default();
    let mut last = party(&codec);
    last.assign(&named("c1"), Part::Player("Ola".into()));
    let before = last.wanted();
    assert!(!before.is_empty());
    last.leave();
    let mut next = session("ws://r").following(&last);
    next.host();
    next.connected();
    next.frame(RelayFrame::LobbyCreated { code: CODE.into(), host_token: TOKEN.into() });
    next.frame(RelayFrame::PeerJoined { peer: 1, name: "Ola".into(), device: Device::Browser, rejoined: false });
    next.assign(&named("c1"), Part::Player("Ola".into()));
    let after = next.wanted();
    assert_eq!(after.iter().map(|w| w.line.id).collect::<Vec<_>>(), before.iter().map(|w| w.line.id).collect::<Vec<_>>());
    assert!(after.iter().all(|w| !before.contains(w)));
}

#[test]
fn a_party_that_reconnects_keeps_its_parts() {
    let mut s = open_session();
    s.frame(RelayFrame::PeerJoined { peer: 1, name: "Ola".into(), device: Device::Browser, rejoined: false });
    s.set_cast(chars());
    s.assign(&named("c1"), Part::Player("Ola".into()));
    s.connection_lost();
    s.retry_due();
    s.connected();
    s.frame(RelayFrame::HostResumed { code: CODE.into(), players: vec![PlayerInfo { peer: 1, name: "Ola".into(), device: Device::Browser, connected: true }] });
    assert_eq!(s.view().cast[0].part, Part::Player("Ola".into()));
}

#[test]
fn a_part_for_an_unknown_character_is_ignored() {
    let mut s = open_session();
    s.set_cast(chars());
    assert_eq!(s.assign(&named("nope"), Part::Host), vec![]);
}

// DUB-10: each player gets a clip of every line of their characters.

fn lines() -> Vec<LineInfo> {
    vec![
        LineInfo { id: named("1"), character: named("c1"), start_ms: 2000, end_ms: 3000, text: "Hi".into() },
        LineInfo { id: named("2"), character: named("c1"), start_ms: 5000, end_ms: 6000, text: "Go".into() },
        LineInfo { id: named("3"), character: named("c2"), start_ms: 8000, end_ms: 9000, text: "No".into() },
    ]
}

fn party(codec: &TableCodec) -> HostSession<TableCodec> {
    let mut s = HostSession::new("install-1".into(), "ws://r".into(), "Jakub".into(), codec.clone());
    s.host();
    s.connected();
    s.frame(RelayFrame::LobbyCreated { code: CODE.into(), host_token: TOKEN.into() });
    s.frame(RelayFrame::PeerJoined { peer: 1, name: "Ola".into(), device: Device::Browser, rejoined: false });
    s.set_cast(chars());
    s.set_lines(lines());
    s
}

/// The clip of a line for Ola, as it's wanted now, or as it would be if it were.
fn clip_of(s: &HostSession<TableCodec>, line: &str) -> Wanted {
    s.wanted().into_iter().find(|w| w.line.id == named(line)).unwrap_or_else(|| Wanted { player: "Ola".into(), line: s.lines().iter().find(|l| l.id == named(line)).unwrap().clone(), round: 1 })
}

fn send(s: &mut HostSession<TableCodec>, line: &str, lead_ms: u64, bytes: Vec<u8>) -> Vec<Effect> {
    let w = clip_of(s, line);
    s.send_clip(&w, lead_ms, vec![0, 180], bytes)
}

/// Every piece on its way to Ola is in, and whatever waited for that.
fn arrives(codec: &TableCodec, s: &mut HostSession<TableCodec>) {
    for _ in 0..50 {
        s.frame(deliver(codec, 1, &GameMessage::Got));
    }
}

fn counts(s: &HostSession<TableCodec>) -> Vec<(u32, u32, u32)> {
    s.view().cast.iter().map(|c| (c.clips.sent, c.clips.failed, c.clips.total)).collect()
}

#[test]
fn a_players_lines_are_wanted_once_they_have_a_part() {
    let codec = TableCodec::default();
    let mut s = party(&codec);
    assert!(s.wanted().is_empty(), "nobody has a part yet");
    s.assign(&named("c1"), Part::Player("Ola".into()));
    s.assign(&named("c2"), Part::Host);
    let w: Vec<(String, Id)> = s.wanted().into_iter().map(|w| (w.player, w.line.id)).collect();
    assert_eq!(w, vec![("Ola".into(), named("1")), ("Ola".into(), named("2"))]);
    assert_eq!(counts(&s), vec![(0, 0, 2), (0, 0, 1), (0, 0, 0)]);
}

#[test]
fn a_clip_goes_to_that_player_only_announced_then_in_pieces() {
    let codec = TableCodec::default();
    let mut s = party(&codec);
    s.assign(&named("c1"), Part::Player("Ola".into()));
    let bytes = vec![7u8; 300 * 1024];
    let e = send(&mut s, "1", 2000, bytes.clone());
    let frames: Vec<&ClientFrame> = e.iter().map(|x| match x { Effect::Send(f) => f, _ => panic!("{x:?}") }).collect();
    assert_eq!(frames.len(), 1 + 2, "announcement and two pieces");
    let Some((Route::Peer(1), GameMessage::Clip { line, character, lead_ms, voice, file_id })) = sent_message(&codec, frames[0]) else { panic!() };
    assert_eq!((line.id, line.text.as_str(), character.as_str(), lead_ms), (named("1"), "Hi", "Vela", 2000));
    // DUB-128: the player's Record draws only their character's voice.
    assert_eq!(voice, [0, 180]);
    let mut pieces = Vec::new();
    for f in &frames[1..] {
        let ClientFrame::Send { to: Route::Peer(1), payload } = f else { panic!() };
        let Ok(Payload::Chunk(c)) = Payload::decode(payload) else { panic!() };
        assert_eq!(c.file_id, file_id);
        pieces.push(c);
    }
    let mut a = Assembler::new(&pieces[0]);
    for c in pieces { a.add(c).unwrap(); }
    assert_eq!(a.finish().unwrap(), bytes);
    let w: Vec<Id> = s.wanted().into_iter().map(|w| w.line.id).collect();
    assert_eq!(w, vec![named("2")]);
    assert_eq!(counts(&s)[0], (0, 0, 2), "on its way");
    arrives(&codec, &mut s);
    assert_eq!(counts(&s)[0], (1, 0, 2));
}

#[test]
fn nothing_is_sent_to_someone_who_is_away_or_not_playing_that_line() {
    let codec = TableCodec::default();
    let mut s = party(&codec);
    s.assign(&named("c1"), Part::Player("Ola".into()));
    assert_eq!(send(&mut s, "3", 0, vec![1]), vec![], "line 3 is Bolt's");
    s.frame(RelayFrame::PeerAway { peer: 1 });
    assert!(s.wanted().is_empty());
    assert_eq!(send(&mut s, "1", 0, vec![1]), vec![]);
}

#[test]
fn a_player_who_comes_back_is_sent_everything_again() {
    let codec = TableCodec::default();
    let mut s = party(&codec);
    s.assign(&named("c1"), Part::Player("Ola".into()));
    send(&mut s, "1", 0, vec![1]);
    send(&mut s, "2", 0, vec![1]);
    assert!(s.wanted().is_empty());
    s.frame(RelayFrame::PeerAway { peer: 1 });
    s.frame(RelayFrame::PeerJoined { peer: 1, name: "Ola".into(), device: Device::Browser, rejoined: true });
    assert_eq!(s.wanted().len(), 2);
    assert_eq!(counts(&s)[0], (0, 0, 2));
}

#[test]
fn a_failed_clip_is_counted_and_not_wanted_until_the_part_is_given_again() {
    let codec = TableCodec::default();
    let mut s = party(&codec);
    s.assign(&named("c1"), Part::Player("Ola".into()));
    let w = clip_of(&s, "1");
    s.clip_failed(&w);
    assert_eq!(s.wanted().len(), 1);
    assert_eq!(counts(&s)[0], (0, 1, 2));
    // Try again in the lobby gives the same part once more (Jakub, 19 Dec 21:15); what was sent stays sent.
    send(&mut s, "2", 0, vec![1]);
    arrives(&codec, &mut s);
    s.assign(&named("c1"), Part::Player("Ola".into()));
    assert_eq!(s.wanted().iter().map(|w| w.line.id).collect::<Vec<_>>(), vec![named("1")]);
    assert_eq!(counts(&s)[0], (1, 0, 2));
    let w = clip_of(&s, "1");
    s.clip_failed(&w);
    s.assign(&named("c1"), Part::Host);
    s.assign(&named("c1"), Part::Player("Ola".into()));
    assert_eq!(s.wanted().len(), 2);
}

// DUB-12: takes come back from players; everyone sees what is kept.

#[derive(Clone, Default)]
struct Sink(std::sync::Arc<std::sync::Mutex<Vec<(Id, u64, Vec<u8>, bool)>>>);
impl letsdubit_core::ports::TakeSink for Sink {
    fn take(&self, line: &Id, start_ms: u64, wav: &[u8], normalize: bool) -> std::io::Result<()> {
        self.0.lock().unwrap().push((*line, start_ms, wav.to_vec(), normalize));
        Ok(())
    }
}

fn take_frames(codec: &TableCodec, from: u32, line: &str, file_id: u64, wav: &[u8]) -> Vec<RelayFrame> {
    take_frames_normalized(codec, from, line, file_id, wav, true)
}

fn take_frames_normalized(codec: &TableCodec, from: u32, line: &str, file_id: u64, wav: &[u8], normalize: bool) -> Vec<RelayFrame> {
    let mut v = vec![deliver(codec, from, &GameMessage::Take { line: named(line), start_ms: 2100, file_id, tries: 1, normalize, game: None })];
    for c in letsdubit_protocol::chunk::split(file_id, wav.to_vec()) {
        v.push(RelayFrame::Deliver { from, payload: Payload::Chunk(c).encode() });
    }
    v
}

fn last_state(codec: &TableCodec, e: &[Effect]) -> Option<(Route, GameMessage)> {
    told(codec, e).into_iter().rfind(|(_, m)| matches!(m, GameMessage::LobbyState { .. }))
}

fn roles_now(codec: &TableCodec, e: &[Effect]) -> (bool, Vec<u32>) {
    let Some((Route::AllPlayers, GameMessage::LobbyState { roles, recording, .. })) = last_state(codec, e) else { panic!("nothing sent: {e:?}") };
    (recording, roles.iter().map(|r| r.kept).collect())
}

#[test]
fn starting_recording_is_shared_with_everyone() {
    let codec = TableCodec::default();
    let mut s = party(&codec);
    assert!(!s.view().recording);
    let e = s.start_recording();
    assert!(s.view().recording);
    assert!(roles_now(&codec, &e).0);
}

// DUB-26: leaving Record while hosting ends the recording for everyone.
#[test]
fn ending_recording_is_shared_with_everyone() {
    let codec = TableCodec::default();
    let mut s = party(&codec);
    s.start_recording();
    let e = s.stop_recording();
    assert!(!s.view().recording);
    assert!(!roles_now(&codec, &e).0);
}

fn cancelled_now(codec: &TableCodec, e: &[Effect]) -> (bool, bool) {
    let Some((Route::AllPlayers, GameMessage::LobbyState { recording, cancelled, .. })) = last_state(codec, e) else { panic!("nothing sent: {e:?}") };
    (recording, cancelled)
}

// DUB-62: the host going back to the lobby during a game cancels it, and the players hear it was cancelled, not ended.
#[test]
fn cancelling_a_game_sends_everyone_back_to_the_lobby() {
    let codec = TableCodec::default();
    let mut s = party(&codec);
    assert_eq!(s.cancel_game(), vec![], "no game, nothing to cancel");
    s.start_recording();
    let e = s.cancel_game();
    assert!(!s.view().recording);
    assert_eq!(cancelled_now(&codec, &e), (false, true));
    // The next game, or one ended with End recording, isn't cancelled.
    assert_eq!(cancelled_now(&codec, &s.start_recording()), (true, false));
    assert_eq!(cancelled_now(&codec, &s.stop_recording()), (false, false));
}

#[test]
fn a_players_take_is_saved_and_counted_for_everyone() {
    let codec = TableCodec::default();
    let sink = Sink::default();
    let mut s = party(&codec).with_takes(Box::new(sink.clone()));
    s.assign(&named("c1"), Part::Player("Ola".into()));
    s.start_recording();
    let wav = vec![5u8; 400 * 1024];
    let mut last = vec![];
    for f in take_frames(&codec, 1, "2", 4, &wav) {
        last = s.frame(f);
    }
    assert_eq!(*sink.0.lock().unwrap(), vec![(named("2"), 2100, wav, true)]);
    assert_eq!(roles_now(&codec, &last).1, vec![1, 0, 0]);
    assert_eq!(s.view().cast[0].kept, 1);
}

/// DUB-64: a player's Normalize loudness goes with their take.
#[test]
fn a_players_take_says_whether_to_normalize_its_loudness() {
    let codec = TableCodec::default();
    let sink = Sink::default();
    let mut s = party(&codec).with_takes(Box::new(sink.clone()));
    s.assign(&named("c1"), Part::Player("Ola".into()));
    s.start_recording();
    for f in take_frames_normalized(&codec, 1, "2", 4, b"wav", false) {
        s.frame(f);
    }
    assert_eq!(sink.0.lock().unwrap().iter().map(|t| t.3).collect::<Vec<_>>(), [false]);
}

#[test]
fn a_take_for_a_line_the_player_does_not_play_is_dropped() {
    let codec = TableCodec::default();
    let sink = Sink::default();
    let mut s = party(&codec).with_takes(Box::new(sink.clone()));
    s.assign(&named("c1"), Part::Player("Ola".into()));
    s.start_recording();
    for f in take_frames(&codec, 1, "3", 4, b"wav") {
        s.frame(f);
    }
    assert!(sink.0.lock().unwrap().is_empty());
    assert_eq!(s.view().cast[1].kept, 0);
}

#[test]
fn the_hosts_own_kept_takes_count_too() {
    let codec = TableCodec::default();
    let mut s = party(&codec);
    s.assign(&named("c2"), Part::Host);
    s.set_kept(vec![named("3")]);
    assert_eq!(s.view().cast[1].kept, 1);
    s.kept(named("3"), false);
    assert_eq!(s.view().cast[1].kept, 0);
}

// DUB-14: the dubbed video goes to every player.
fn result_to(codec: &TableCodec, e: &[Effect]) -> Vec<(u32, String, Vec<u8>)> {
    let mut out = Vec::new();
    let mut pieces: std::collections::BTreeMap<(u32, u64), Assembler> = Default::default();
    let mut srts: std::collections::BTreeMap<(u32, u64), String> = Default::default();
    for x in e {
        let Effect::Send(f) = x else { continue };
        if let Some((Route::Peer(p), GameMessage::Result { file_id, name, srt, vtt, .. })) = sent_message(codec, f) {
            assert!(vtt.starts_with("WEBVTT"));
            assert_eq!(name, "Space Pirates.zip", "the zip's name goes along (Jakub, 17 Dec 22:14)");
            srts.insert((p, file_id), srt);
            continue;
        }
        let ClientFrame::Send { to: Route::Peer(p), payload } = f else { continue };
        let Ok(Payload::Chunk(c)) = Payload::decode(payload) else { continue };
        let k = (*p, c.file_id);
        pieces.entry(k).or_insert_with(|| Assembler::new(&c)).add(c).unwrap();
    }
    for (k, a) in pieces {
        out.push((k.0, srts.remove(&k).expect("announced"), a.finish().unwrap()));
    }
    out
}

#[test]
fn the_result_goes_to_every_player_there() {
    let codec = TableCodec::default();
    let mut s = party(&codec);
    s.frame(RelayFrame::PeerJoined { peer: 2, name: "Sam".into(), device: Device::Desktop, rejoined: false });
    s.frame(RelayFrame::PeerAway { peer: 2 });
    let video = vec![5u8; 300 * 1024];
    let e = s.share_result(video.clone(), "Space Pirates.zip".into(), "1\n".into(), "WEBVTT\n".into());
    assert_eq!(result_to(&codec, &e), vec![(1, "1\n".to_string(), video)], "Sam is away");
}

#[test]
fn someone_who_joins_after_the_export_gets_the_result_too() {
    let codec = TableCodec::default();
    let mut s = party(&codec);
    s.share_result(vec![1, 2, 3], "Space Pirates.zip".into(), "1\n".into(), "WEBVTT\n".into());
    let e = s.frame(RelayFrame::PeerJoined { peer: 2, name: "Sam".into(), device: Device::Desktop, rejoined: false });
    assert_eq!(result_to(&codec, &e), vec![(2, "1\n".to_string(), vec![1, 2, 3])]);
}

#[test]
fn nothing_is_shared_before_there_is_a_party() {
    let codec = TableCodec::default();
    let mut s = HostSession::new("install-1".into(), "ws://r".into(), "Jakub".into(), codec.clone());
    assert!(s.share_result(vec![1], "x.zip".into(), String::new(), "WEBVTT\n".into()).is_empty());
}

/// Jakub, 17 Dec 21:26: a new game in the same lobby: someone who joins then doesn't get the last game's video.
#[test]
fn the_next_game_forgets_the_last_result() {
    let codec = TableCodec::default();
    let mut s = party(&codec);
    s.share_result(vec![1, 2, 3], "Space Pirates.zip".into(), "1\n".into(), "WEBVTT\n".into());
    arrives(&codec, &mut s);
    s.start_recording();
    let e = s.frame(RelayFrame::PeerJoined { peer: 2, name: "Sam".into(), device: Device::Desktop, rejoined: false });
    assert!(result_to(&codec, &e).is_empty());
}

/// Jakub, 17 Dec 22:24: every game starts clean, so the last game's kept takes don't count.
#[test]
fn a_new_game_starts_with_nothing_kept() {
    let codec = TableCodec::default();
    let mut s = party(&codec);
    s.assign(&named("c2"), Part::Host);
    s.set_kept(vec![named("3")]);
    assert_eq!(s.view().cast[1].kept, 1);
    s.start_recording();
    assert_eq!(s.view().cast[1].kept, 0);
}

// DUB-36: Name in the lobby renames the host, and players see the project by name.

fn lobby_state(codec: &TableCodec, effects: &[Effect]) -> GameMessage {
    let Some(Effect::Send(f)) = effects.last() else { panic!("nothing sent: {effects:?}") };
    let Some((Route::AllPlayers, m)) = sent_message(codec, f) else { panic!("{effects:?}") };
    m
}

fn open_with(codec: &TableCodec) -> HostSession<TableCodec> {
    let mut s = HostSession::new("install-1".into(), "ws://x".into(), "Jakub".into(), codec.clone());
    s.host();
    s.connected();
    s.frame(RelayFrame::LobbyCreated { code: CODE.into(), host_token: TOKEN.into() });
    s
}

#[test]
fn the_project_name_goes_to_the_players_and_carries_over() {
    let codec = TableCodec::default();
    let mut s = open_with(&codec);
    let fx = s.set_project("Night bus - pilot scene".into());
    let GameMessage::LobbyState { project, .. } = lobby_state(&codec, &fx) else { panic!() };
    assert_eq!(project, "Night bus - pilot scene");
    assert_eq!(s.project(), "Night bus - pilot scene");
    // Before a party, it is only kept.
    let mut idle = session("ws://x");
    assert_eq!(idle.set_project("Riverdale".into()), vec![]);
    assert_eq!(idle.project(), "Riverdale");
}

#[test]
fn the_host_renames_through_the_relay_and_players_hear_it() {
    let codec = TableCodec::default();
    let mut s = open_with(&codec);
    assert_eq!(s.view().name, "Jakub");
    assert_eq!(s.rename(" Kuba "), vec![Effect::Send(ClientFrame::Rename { name: "Kuba".into() })]);
    assert_eq!(s.view().name, "Jakub", "not until the relay says so");
    let fx = s.frame(RelayFrame::Renamed { peer: 0, name: "Kuba".into() });
    assert_eq!(s.view().name, "Kuba");
    let GameMessage::LobbyState { host_name, .. } = lobby_state(&codec, &fx) else { panic!() };
    assert_eq!(host_name, "Kuba");
}

#[test]
fn a_taken_name_is_refused_and_said() {
    let mut s = open_session();
    s.frame(RelayFrame::PeerJoined { peer: 1, name: "Ola".into(), device: Device::Browser, rejoined: false });
    s.rename("Ola");
    assert_eq!(s.frame(RelayFrame::Error(ErrorCode::NameTaken)), vec![]);
    assert_eq!(s.view().rename_error, Some(NameError::Taken));
    assert_eq!(s.view().status, Status::Open, "the party goes on");
    assert_eq!(s.view().name, "Jakub");
    s.rename("Kuba");
    assert_eq!(s.view().rename_error, None);
}

#[test]
fn renaming_outside_a_party_is_the_next_partys_name() {
    let mut s = session("ws://x");
    assert_eq!(s.rename("Kuba"), vec![]);
    s.host();
    assert_eq!(s.connected(), vec![Effect::Send(ClientFrame::CreateLobby { install_id: "install-1".into(), host_name: "Kuba".into() })]);
}

#[test]
fn a_renamed_player_keeps_their_characters_and_clips() {
    let codec = TableCodec::default();
    let mut s = open_with(&codec);
    s.set_cast(chars());
    s.set_lines(vec![LineInfo { id: named("l1"), character: named("c1"), start_ms: 0, end_ms: 1000, text: "Hi".into() }]);
    s.frame(RelayFrame::PeerJoined { peer: 1, name: "Ola".into(), device: Device::Browser, rejoined: false });
    s.assign(&named("c1"), Part::Player("Ola".into()));
    send(&mut s, "l1", 0, vec![1, 2, 3]);
    arrives(&codec, &mut s);
    let fx = s.frame(RelayFrame::Renamed { peer: 1, name: "Ola K".into() });
    assert_eq!(s.view().players[0].name, "Ola K");
    assert_eq!(s.view().cast[0].part, Part::Player("Ola K".into()));
    assert_eq!(s.view().cast[0].clips.sent, 1, "the clip is not sent again");
    assert!(s.wanted().is_empty());
    let GameMessage::LobbyState { roles, players, .. } = lobby_state(&codec, &fx) else { panic!() };
    assert_eq!(roles[0].played_by.as_deref(), Some("Ola K"));
    assert_eq!(players[0].name, "Ola K");
}

/// Jakub, 17 Dec 23:54: "when re-exporting do not allow players to download (and cancel the downloads if they had
/// any...)". Exporting again takes the last result back from everyone until the new one is shared.
#[test]
fn exporting_again_takes_the_result_back() {
    let codec = TableCodec::default();
    let mut s = party(&codec);
    s.share_result(vec![1, 2, 3], "Space Pirates.zip".into(), "1\n".into(), "WEBVTT\n".into());
    let e = s.withdraw_result();
    let told: Vec<_> = e.iter().filter_map(|x| if let Effect::Send(f) = x { sent_message(&codec, f) } else { None }).collect();
    assert_eq!(told, vec![(Route::Peer(1), GameMessage::ResultWithdrawn)]);
    let e = s.frame(RelayFrame::PeerJoined { peer: 2, name: "Sam".into(), device: Device::Desktop, rejoined: false });
    assert!(result_to(&codec, &e).is_empty(), "nothing to download meanwhile");
}

/// Jakub, 17 Dec 23:54: "when we were playing it kicked one of the players, she couldn't rejoin and couldn't download
/// fully exported version". The whole export went to the relay at once; it drops a player whose queue overflows (64
/// frames), and every rejoin sent it all again. Pieces now go a few at a time, as the player says they arrived.
fn chunks_to(e: &[Effect], peer: u32) -> usize {
    e.iter()
        .filter(|x| matches!(x, Effect::Send(ClientFrame::Send { to: Route::Peer(p), payload }) if *p == peer && matches!(Payload::decode(payload), Ok(Payload::Chunk(_)))))
        .count()
}

#[test]
fn a_big_result_goes_a_window_at_a_time() {
    let codec = TableCodec::default();
    let mut s = party(&codec);
    let e = s.share_result(vec![1u8; 40 * 256 * 1024], "Space Pirates.zip".into(), "1\n".into(), "WEBVTT\n".into());
    assert_eq!(chunks_to(&e, 1), 32, "no more than 32 pieces on their way");
    let mut more = 0;
    for _ in 0..5 {
        more += chunks_to(&s.frame(deliver(&codec, 1, &GameMessage::Got)), 1);
    }
    assert_eq!(more, 5, "one more for each that arrived");
    let mut rest = 0;
    for _ in 0..40 {
        rest += chunks_to(&s.frame(deliver(&codec, 1, &GameMessage::Got)), 1);
    }
    assert_eq!(rest, 3, "then the last ones, and nothing more");
}

#[test]
fn someone_who_drops_out_gets_the_rest_of_it_a_window_at_a_time() {
    let codec = TableCodec::default();
    let mut s = party(&codec);
    let e = s.share_result(vec![1u8; 40 * 256 * 1024], "Space Pirates.zip".into(), "1\n".into(), "WEBVTT\n".into());
    let file_id = told(&codec, &e).into_iter().find_map(|(_, m)| if let GameMessage::Result { file_id, .. } = m { Some(file_id) } else { None }).unwrap();
    s.frame(RelayFrame::PeerAway { peer: 1 });
    let e = s.frame(RelayFrame::PeerJoined { peer: 1, name: "Ola".into(), device: Device::Browser, rejoined: true });
    assert_eq!(chunks_to(&e, 1), 0, "it waits for which piece they need");
    assert_eq!(chunks_to(&s.frame(deliver(&codec, 1, &GameMessage::ResultFrom { file_id, from: 10 })), 1), 30);
    // Their page was reloaded, and has nothing of it.
    s.frame(RelayFrame::PeerAway { peer: 1 });
    s.frame(RelayFrame::PeerJoined { peer: 1, name: "Ola".into(), device: Device::Browser, rejoined: true });
    let e = s.frame(deliver(&codec, 1, &GameMessage::ResultFrom { file_id, from: 0 }));
    assert_eq!(chunks_to(&e, 1), 32);
}

/// DUB-216, B51: "sent 18 of 18" while the last clips were still on their way.
#[test]
fn a_clip_counts_as_sent_once_all_of_it_arrived() {
    let codec = TableCodec::default();
    let mut s = party(&codec);
    s.assign(&named("c1"), Part::Player("Ola".into()));
    send(&mut s, "1", 0, vec![1u8; 2 * 256 * 1024]);
    send(&mut s, "2", 0, vec![1]);
    for sent in [0, 1, 2] {
        assert_eq!(counts(&s)[0], (sent, 0, 2));
        assert!(s.wanted().is_empty(), "and isn't made again");
        for _ in 0..if sent == 0 { 2 } else { 1 } {
            s.frame(deliver(&codec, 1, &GameMessage::Got));
        }
    }
}

/// DUB-216, B52: a player who was saving the project saw the dubbed video only after all of it.
#[test]
fn the_dubbed_video_goes_before_the_rest_of_the_project() {
    let codec = TableCodec::default();
    let mut s = party(&codec);
    s.offer_project(vec![1u8; 80 * 256 * 1024], "Space Pirates.dubit".into());
    s.frame(deliver(&codec, 1, &GameMessage::WantProject));
    s.share_result(vec![2u8; 40 * 256 * 1024], "Space Pirates.zip".into(), "1\n".into(), "WEBVTT\n".into());
    assert_eq!(s.view().result_sent, Some(false));
    let mut answers = 0;
    while s.view().result_sent == Some(false) {
        s.frame(deliver(&codec, 1, &GameMessage::Got));
        answers += 1;
        assert!(answers < 200);
    }
    assert_eq!(answers, 32 + 40, "after what was on its way already");
}

/// Jakub, 17 Dec 23:54: "fun stats like who did how many takes for each character". A kept take says how many
/// takes its line took; the host counts its own; each character adds them up, from zero each game.
#[test]
fn takes_are_counted_for_the_stats_at_the_end() {
    let codec = TableCodec::default();
    let mut s = party(&codec);
    s.assign(&named("c1"), Part::Player("Ola".into()));
    s.assign(&named("c2"), Part::Host);
    s.start_recording();
    s.tried(named("3"));
    s.tried(named("3"));
    s.frame(deliver(&codec, 1, &GameMessage::Take { line: named("1"), start_ms: 2100, file_id: 9, tries: 4, normalize: true, game: None }));
    s.frame(deliver(&codec, 1, &GameMessage::Take { line: named("2"), start_ms: 5100, file_id: 10, tries: 1, normalize: true, game: None }));
    // Kept again after more takes: the newer count stands.
    s.frame(deliver(&codec, 1, &GameMessage::Take { line: named("1"), start_ms: 2100, file_id: 11, tries: 6, normalize: true, game: None }));
    assert_eq!(s.view().cast.iter().map(|c| c.takes).collect::<Vec<_>>(), vec![7, 2, 0]);
    let roles = last_roles(&codec, &s.tried(named("3")));
    assert_eq!(roles.iter().map(|r| r.takes).collect::<Vec<_>>(), vec![7, 3, 0]);
    s.start_recording();
    assert_eq!(s.view().cast.iter().map(|c| c.takes).collect::<Vec<_>>(), vec![0, 0, 0], "a new game starts from zero");
}

/// Found playing online, 18 Dec: after Ola rejoined she got 2 of her 3 clips. The clip maker remembers what it made
/// for each player, and a rejoin asks for the same lines again. Each time someone comes back is a new round.
#[test]
fn someone_who_comes_back_is_wanted_in_a_new_round() {
    let codec = TableCodec::default();
    let mut s = party(&codec);
    s.assign(&named("c1"), Part::Player("Ola".into()));
    let before: Vec<u32> = s.wanted().iter().map(|w| w.round).collect();
    s.frame(RelayFrame::PeerAway { peer: 1 });
    s.frame(RelayFrame::PeerJoined { peer: 1, name: "Ola".into(), device: Device::Browser, rejoined: true });
    let after: Vec<u32> = s.wanted().iter().map(|w| w.round).collect();
    assert_eq!(before.len(), 2);
    assert_eq!(after.len(), 2);
    assert!(after.iter().all(|a| before.iter().all(|b| a > b)), "{before:?} then {after:?}");
}

/// Jakub, 18 Dec 12:52: "I went back to lobby ... and changed player's assignment but the old lines stayed" (DUB-38).
/// The player drops the clips of a character they lost, so getting it back sends them again.
#[test]
fn a_character_taken_away_and_given_back_is_sent_again() {
    let codec = TableCodec::default();
    let mut s = party(&codec);
    s.assign(&named("c1"), Part::Player("Ola".into()));
    let round = s.wanted()[0].round;
    send(&mut s, "1", 0, vec![1]);
    send(&mut s, "2", 0, vec![1]);
    s.assign(&named("c1"), Part::Player("Ola".into()));
    assert!(s.wanted().is_empty(), "the same part again changes nothing");
    s.assign(&named("c1"), Part::Host);
    s.assign(&named("c1"), Part::Player("Ola".into()));
    let w = s.wanted();
    assert_eq!(w.len(), 2);
    assert!(w[0].round > round, "a clip made before is made again");
}

/// What still waits to go of a character taken away never goes.
#[test]
fn clips_still_waiting_to_go_stop_when_the_character_moves_on() {
    let codec = TableCodec::default();
    let mut s = party(&codec);
    s.assign(&named("c1"), Part::Player("Ola".into()));
    send(&mut s, "1", 0, vec![1; 40 * letsdubit_protocol::chunk::CHUNK_SIZE]);
    assert_eq!(send(&mut s, "2", 0, vec![1]), vec![], "waits behind the first");
    s.assign(&named("c1"), Part::Host);
    for _ in 0..32 {
        assert_eq!(s.frame(deliver(&codec, 1, &GameMessage::Got)), vec![]);
    }
}

/// Found lines are l1, l2… in every project: the next project's clips were taken as already sent.
#[test]
fn another_project_starts_with_the_original_voices_and_nothing_sent() {
    let codec = TableCodec::default();
    let mut s = party(&codec);
    s.assign(&named("c1"), Part::Player("Ola".into()));
    send(&mut s, "1", 0, vec![1]);
    send(&mut s, "2", 0, vec![1]);
    s.new_project();
    s.set_lines(lines());
    s.set_cast(chars());
    assert!(s.view().cast.iter().all(|c| c.part == Part::Original));
    s.assign(&named("c1"), Part::Player("Ola".into()));
    assert_eq!(s.wanted().len(), 2);
}

// DUB-122: lines changed while the lobby is open reach players who already have their clips.

/// Ola plays Vela and has both her clips.
fn sent_party(codec: &TableCodec) -> HostSession<TableCodec> {
    let mut s = party(codec);
    s.assign(&named("c1"), Part::Player("Ola".into()));
    send(&mut s, "1", 0, vec![1]);
    send(&mut s, "2", 0, vec![1]);
    assert!(s.wanted().is_empty());
    s
}

fn wanted_lines(s: &HostSession<TableCodec>) -> Vec<Id> {
    s.wanted().into_iter().map(|w| w.line.id).collect()
}

#[test]
fn only_the_clips_of_changed_lines_are_sent_again() {
    let codec = TableCodec::default();
    let mut s = sent_party(&codec);
    arrives(&codec, &mut s);
    s.set_lines(lines());
    s.set_cast(chars());
    assert!(s.wanted().is_empty(), "nothing changed");
    let mut edited = lines();
    edited[1].start_ms = 4000;
    s.set_lines(edited.clone());
    s.set_cast(chars());
    assert_eq!(wanted_lines(&s), vec![named("2")]);
    assert_eq!(counts(&s)[0], (1, 0, 2), "Start recording waits for it");
    send(&mut s, "2", 0, vec![1]);
    edited[0].text = "Hello".into();
    s.set_lines(edited);
    assert_eq!(wanted_lines(&s), vec![named("1")]);
}

#[test]
fn a_clip_made_before_the_line_changed_is_not_sent() {
    let codec = TableCodec::default();
    let mut s = party(&codec);
    s.assign(&named("c1"), Part::Player("Ola".into()));
    let old = clip_of(&s, "1");
    let mut edited = lines();
    edited[0].end_ms = 3500;
    s.set_lines(edited);
    assert_eq!(s.send_clip(&old, 0, vec![], vec![1]), vec![]);
    s.clip_failed(&old);
    assert_eq!(wanted_lines(&s), vec![named("1"), named("2")]);
    assert!(clip_of(&s, "1").round > old.round, "so it's made again");
}

#[test]
fn after_a_cut_every_clip_is_sent_again() {
    let codec = TableCodec::default();
    let mut s = sent_party(&codec);
    s.video_changed();
    assert_eq!(s.wanted().len(), 2);
}

#[test]
fn a_renamed_character_s_clips_are_sent_again() {
    let codec = TableCodec::default();
    let mut s = sent_party(&codec);
    let mut cast = chars();
    cast[0].name = "Vella".into();
    s.set_cast(cast);
    assert_eq!(s.wanted().len(), 2, "the player keeps clips under the character's name");
}

/// Finding 9: a line moved to another character stayed with the player who had it.
#[test]
fn a_player_is_told_which_lines_they_play() {
    let codec = TableCodec::default();
    let mut s = sent_party(&codec);
    let mut edited = lines();
    edited[0].character = named("c2");
    s.set_lines(edited);
    let told_ola = |e: &[Effect]| told(&codec, e).into_iter().filter_map(|(to, m)| if let (Route::Peer(1), GameMessage::YourLines { lines }) = (to, m) { Some(lines) } else { None }).collect::<Vec<_>>();
    let e = s.set_cast(chars());
    assert_eq!(told_ola(&e), vec![vec![named("2")]]);
    // One who was away while it changed hears it on the way back, and so does everyone once the host is back.
    let e = s.frame(RelayFrame::PeerJoined { peer: 1, name: "Ola".into(), device: Device::Browser, rejoined: true });
    assert_eq!(told_ola(&e), vec![vec![named("2")]]);
    s.connection_lost();
    let e = s.frame(RelayFrame::HostResumed { code: CODE.into(), players: vec![PlayerInfo { peer: 1, name: "Ola".into(), device: Device::Browser, connected: true }] });
    assert_eq!(told_ola(&e), vec![vec![named("2")]]);
}

/// DUB-123: a reloaded page or a restarted app showed the lines it had kept as not recorded.
#[test]
fn a_player_who_comes_back_to_a_game_hears_which_of_their_lines_are_kept() {
    let codec = TableCodec::default();
    let kept = |e: &[Effect]| told(&codec, e).into_iter().filter_map(|(to, m)| if let (Route::Peer(1), GameMessage::KeptLines { lines }) = (to, m) { Some(lines) } else { None }).collect::<Vec<_>>();
    let back = || RelayFrame::PeerJoined { peer: 1, name: "Ola".into(), device: Device::Browser, rejoined: true };
    let mut s = sent_party(&codec);
    s.start_recording();
    assert!(kept(&s.frame(back())).is_empty(), "none yet");
    // "3" is Bolt's, which isn't Ola's.
    s.kept(named("2"), true);
    s.kept(named("3"), true);
    assert_eq!(kept(&s.frame(back())), vec![vec![named("2")]]);
    // The host's own connection dropped, and Ola reloaded meanwhile.
    s.connection_lost();
    let e = s.frame(RelayFrame::HostResumed { code: CODE.into(), players: vec![PlayerInfo { peer: 1, name: "Ola".into(), device: Device::Browser, connected: true }] });
    assert_eq!(kept(&e), vec![vec![named("2")]]);
    // Given another character during the game.
    assert_eq!(kept(&s.assign(&named("c2"), Part::Player("Ola".into()))), vec![vec![named("2"), named("3")]]);
    // The next game starts clean.
    s.cancel_game();
    s.start_recording();
    assert!(kept(&s.frame(back())).is_empty());
}

// DUB-55: players save the party's project, when the host allows it (Jakub, 20 Dec 14:34).

fn told(codec: &TableCodec, e: &[Effect]) -> Vec<(Route, GameMessage)> {
    e.iter().filter_map(|x| if let Effect::Send(f) = x { sent_message(codec, f) } else { None }).collect()
}

fn offered(size: u64) -> GameMessage {
    GameMessage::ProjectOffered { name: "Space Pirates.dubit".into(), size }
}

#[test]
fn allowing_players_to_save_the_project_tells_everyone_there_but_sends_nothing_yet() {
    let codec = TableCodec::default();
    let mut s = party(&codec);
    s.frame(RelayFrame::PeerJoined { peer: 2, name: "Sam".into(), device: Device::Desktop, rejoined: false });
    s.frame(RelayFrame::PeerAway { peer: 2 });
    assert!(!s.view().project_offered);
    let e = s.offer_project(vec![7u8; 600 * 1024], "Space Pirates.dubit".into());
    assert_eq!(told(&codec, &e), vec![(Route::Peer(1), offered(600 * 1024))], "Sam is away");
    assert_eq!(chunks_to(&e, 1), 0, "the project goes only to a player who asks");
    assert!(s.view().project_offered);
    let e = s.frame(RelayFrame::PeerJoined { peer: 3, name: "Kai".into(), device: Device::Browser, rejoined: false });
    assert!(told(&codec, &e).contains(&(Route::Peer(3), offered(600 * 1024))), "and whoever joins later");
}

#[test]
fn a_player_who_asks_gets_the_whole_project_file_a_window_at_a_time() {
    let codec = TableCodec::default();
    let mut s = party(&codec);
    s.frame(RelayFrame::PeerJoined { peer: 2, name: "Sam".into(), device: Device::Desktop, rejoined: false });
    let file: Vec<u8> = (0..40 * 256 * 1024).map(|i| (i % 251) as u8).collect();
    s.offer_project(file.clone(), "Space Pirates.dubit".into());
    let mut e = s.frame(deliver(&codec, 1, &GameMessage::WantProject));
    assert_eq!(told(&codec, &e), vec![(Route::Peer(1), GameMessage::ProjectFile { file_id: 1, pieces: 40 })]);
    assert_eq!(chunks_to(&e, 1), 32);
    assert_eq!(chunks_to(&e, 2), 0, "Sam didn't ask");
    for _ in 0..40 {
        e.extend(s.frame(deliver(&codec, 1, &GameMessage::Got)));
    }
    let mut a: Option<Assembler> = None;
    for x in e {
        if let Effect::Send(ClientFrame::Send { to: Route::Peer(1), payload }) = x
            && let Ok(Payload::Chunk(c)) = Payload::decode(&payload)
        {
            a.get_or_insert_with(|| Assembler::new(&c)).add(c).unwrap();
        }
    }
    assert_eq!(a.unwrap().finish().unwrap(), file);
}

#[test]
fn nobody_gets_the_project_unless_the_host_allows_it() {
    let codec = TableCodec::default();
    let mut s = party(&codec);
    assert!(s.frame(deliver(&codec, 1, &GameMessage::WantProject)).is_empty());
    s.offer_project(vec![1u8; 40 * 256 * 1024], "Space Pirates.dubit".into());
    let e = s.frame(deliver(&codec, 1, &GameMessage::WantProject));
    assert_eq!(chunks_to(&e, 1), 32);
    let e = s.withdraw_project();
    assert_eq!(told(&codec, &e), vec![(Route::Peer(1), GameMessage::ProjectWithdrawn)]);
    assert!(!s.view().project_offered);
    let mut rest = 0;
    for _ in 0..40 {
        rest += chunks_to(&s.frame(deliver(&codec, 1, &GameMessage::Got)), 1);
    }
    assert_eq!(rest, 0, "what hadn't gone yet stays");
    assert!(s.frame(deliver(&codec, 1, &GameMessage::WantProject)).is_empty());
    let e = s.frame(RelayFrame::PeerJoined { peer: 2, name: "Sam".into(), device: Device::Desktop, rejoined: false });
    assert!(!told(&codec, &e).iter().any(|(_, m)| matches!(m, GameMessage::ProjectOffered { .. })));
}

#[test]
fn the_next_game_takes_the_project_back() {
    let codec = TableCodec::default();
    let mut s = party(&codec);
    s.offer_project(vec![1, 2, 3], "Space Pirates.dubit".into());
    let e = s.start_recording();
    assert!(told(&codec, &e).contains(&(Route::Peer(1), GameMessage::ProjectWithdrawn)));
    assert!(!s.view().project_offered, "the box is off for the next game");
}

#[test]
fn exporting_again_keeps_the_project_offered() {
    let codec = TableCodec::default();
    let mut s = party(&codec);
    s.offer_project(vec![1, 2, 3], "Space Pirates.dubit".into());
    s.share_result(vec![1, 2, 3], "Space Pirates.zip".into(), "1\n".into(), "WEBVTT\n".into());
    s.withdraw_result();
    assert!(s.view().project_offered);
}

// DUB-119: "Exporting right after End recording leaves out takes that are still on their way."
#[test]
fn after_recording_the_host_knows_whose_takes_may_still_come() {
    let codec = TableCodec::default();
    let mut s = party(&codec).with_takes(Box::new(Sink::default()));
    s.assign(&named("c1"), Part::Player("Ola".into()));
    assert!(!s.takes_coming());
    s.start_recording();
    assert!(!s.takes_coming());
    s.stop_recording();
    assert!(s.takes_coming() && !s.take_arriving());
    let mut frames = take_frames(&codec, 1, "1", 4, &vec![1; 300 * 1024]);
    let last = frames.pop().unwrap();
    for f in frames {
        s.frame(f);
    }
    assert!(s.take_arriving(), "half of it is in");
    s.frame(last);
    assert_eq!(s.view().cast[0].kept, 1, "a take sent before the end still counts");
    assert!(s.takes_coming(), "she may have kept more");
    for peer in s.view().players.iter().map(|p| p.peer).collect::<Vec<_>>() {
        s.frame(deliver(&codec, peer, &GameMessage::TakesSent));
    }
    assert!(!s.takes_coming());
}

#[test]
fn a_player_who_is_gone_isnt_waited_for() {
    let codec = TableCodec::default();
    let mut s = party(&codec);
    s.start_recording();
    s.stop_recording();
    for peer in s.view().players.iter().map(|p| p.peer).collect::<Vec<_>>() {
        s.frame(RelayFrame::PeerAway { peer });
    }
    assert!(!s.takes_coming());
}

/// DUB-119: the export's zip is read from the disk as it goes. If it can't be, nobody waits for the rest.
#[test]
fn a_result_that_cant_be_read_any_more_is_taken_back() {
    struct Gone(std::sync::Arc<std::sync::atomic::AtomicBool>);
    impl letsdubit_protocol::chunk::Source for Gone {
        fn size(&self) -> u64 {
            40 * 256 * 1024
        }
        fn read(&self, _: u64, len: usize) -> std::io::Result<Vec<u8>> {
            if self.0.load(std::sync::atomic::Ordering::Relaxed) { Err(std::io::ErrorKind::NotFound.into()) } else { Ok(vec![1; len]) }
        }
    }
    let codec = TableCodec::default();
    let mut s = party(&codec);
    let gone = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
    let zip = letsdubit_protocol::chunk::File::open(Gone(gone.clone())).unwrap();
    s.share_result(zip, "Space Pirates.zip".into(), "1\n".into(), "WEBVTT\n".into());
    gone.store(true, std::sync::atomic::Ordering::Relaxed);
    let e = s.frame(deliver(&codec, 1, &GameMessage::Got));
    let told: Vec<_> = e.iter().filter_map(|x| match x { Effect::Send(f) => sent_message(&codec, f), _ => None }).map(|(_, m)| m).collect();
    assert!(told.contains(&GameMessage::ResultFailed), "{told:?}");
    // DUB-220: and the host is told, to send it again.
    assert!(s.view().result_failed && s.view().result_sent.is_none());
}

// DUB-121: the host's connection drops and comes back.

fn info(peer: u32, name: &str) -> PlayerInfo {
    PlayerInfo { peer, name: name.into(), device: Device::Browser, connected: true }
}

/// The connection drops, `meanwhile` happens to the session, and the relay says who is there now.
fn back_after(s: &mut HostSession<TableCodec>, players: Vec<PlayerInfo>, meanwhile: impl FnOnce(&mut HostSession<TableCodec>)) -> Vec<Effect> {
    s.connection_lost();
    meanwhile(s);
    s.retry_due();
    s.connected();
    s.frame(RelayFrame::HostResumed { code: CODE.into(), players })
}

/// Finding 117: pieces that were on their way never got their answer, so nothing went to that player any more.
#[test]
fn after_the_hosts_connection_drops_players_get_their_clips_again() {
    let codec = TableCodec::default();
    let mut s = party(&codec);
    s.assign(&named("c1"), Part::Player("Ola".into()));
    send(&mut s, "1", 0, vec![1u8; 40 * 256 * 1024]);
    let second = s.wanted().remove(0);
    let before = second.round;
    // The app makes line 2's clip while the host is away: it can't go.
    back_after(&mut s, vec![info(1, "Ola")], |s| assert!(s.send_clip(&second, 0, vec![], vec![1]).is_empty()));
    assert_eq!(counts(&s)[0], (0, 0, 2));
    let w = s.wanted();
    assert_eq!(w.iter().map(|w| w.line.id).collect::<Vec<_>>(), vec![named("1"), named("2")]);
    assert!(w.iter().all(|w| w.round > before), "a new round, so the app makes them again");
    let e = send(&mut s, "1", 0, vec![1u8; 40 * 256 * 1024]);
    assert_eq!(chunks_to(&e, 1), 32, "the whole window is free again");
}

#[test]
fn after_the_hosts_connection_drops_players_get_the_result_and_the_project() {
    let codec = TableCodec::default();
    let mut s = party(&codec);
    s.offer_project(vec![1, 2, 3], "Space Pirates.dubit".into());
    // Exported while the host was away.
    let e = back_after(&mut s, vec![info(1, "Ola")], |s| {
        assert!(s.share_result(vec![4, 5, 6], "Space Pirates.zip".into(), "1\n".into(), "WEBVTT\n".into()).is_empty());
    });
    assert_eq!(result_to(&codec, &e), vec![(1, "1\n".to_string(), vec![4, 5, 6])]);
    assert!(told(&codec, &e).contains(&(Route::Peer(1), offered(3))));
    // Half of it on its way: again from the start.
    s.share_result(vec![1u8; 40 * 256 * 1024], "Space Pirates.zip".into(), "1\n".into(), "WEBVTT\n".into());
    let mut away = info(1, "Ola");
    away.connected = false;
    let e = back_after(&mut s, vec![away, info(2, "Sam")], |_| {});
    assert_eq!((chunks_to(&e, 1), chunks_to(&e, 2)), (0, 32), "Ola is away");
}

/// A player who has all of it says so: it isn't sent again after every short drop.
#[test]
fn a_player_who_has_the_result_isnt_sent_the_rest_of_it() {
    let codec = TableCodec::default();
    let mut s = party(&codec);
    let id = |e: &[Effect]| told(&codec, e).into_iter().find_map(|(_, m)| if let GameMessage::Result { file_id, .. } = m { Some(file_id) } else { None });
    let e = s.share_result(vec![1u8; 40 * 256 * 1024], "Space Pirates.zip".into(), "1\n".into(), "WEBVTT\n".into());
    let first = id(&e).unwrap();
    let e = back_after(&mut s, vec![info(1, "Ola")], |_| {});
    assert_eq!(id(&e), Some(first), "the same export has the same id, so it's recognised");
    s.frame(deliver(&codec, 1, &GameMessage::ResultFrom { file_id: first, from: 40 }));
    let mut rest = 0;
    for _ in 0..40 {
        rest += chunks_to(&s.frame(deliver(&codec, 1, &GameMessage::Got)), 1);
    }
    assert_eq!(rest, 0);
    let e = s.share_result(vec![2, 3], "Space Pirates.zip".into(), "1\n".into(), "WEBVTT\n".into());
    assert_ne!(id(&e), Some(first), "a new export is another file");
}

/// Finding 158: "A player who leaves or renames while the host is offline stays in the cast, with an empty Played by."
#[test]
fn who_left_or_renamed_while_the_host_was_away_is_right_in_the_cast() {
    let codec = TableCodec::default();
    let mut s = party(&codec);
    s.frame(RelayFrame::PeerJoined { peer: 2, name: "Sam".into(), device: Device::Desktop, rejoined: false });
    s.assign(&named("c1"), Part::Player("Ola".into()));
    s.assign(&named("c2"), Part::Player("Sam".into()));
    // Sam left; Ola took his name.
    let e = back_after(&mut s, vec![info(1, "Sam")], |_| {});
    let parts: Vec<Part> = s.view().cast.iter().map(|c| c.part.clone()).collect();
    assert_eq!(parts[..2], [Part::Player("Sam".into()), Part::Original]);
    // Each player's own lines follow it (DUB-122).
    let roles = told(&codec, &e).into_iter().find_map(|(_, m)| if let GameMessage::LobbyState { roles, .. } = m { Some(roles) } else { None }).unwrap();
    assert_eq!(roles.iter().map(|r| r.played_by.clone()).collect::<Vec<_>>()[..2], [Some("Sam".to_string()), None]);
    // Someone who is only away keeps theirs.
    let mut away = info(1, "Sam");
    away.connected = false;
    back_after(&mut s, vec![away], |_| {});
    assert_eq!(s.view().cast[0].part, Part::Player("Sam".into()));
}

fn game_told(codec: &TableCodec, e: &[Effect]) -> Option<(Route, u32)> {
    told(codec, e).into_iter().find_map(|(to, m)| if let GameMessage::Game { number } = m { Some((to, number)) } else { None })
}

/// Finding 116: the player sends a take again until the host says it's in.
#[test]
fn the_host_answers_each_take_once_all_of_it_is_in() {
    let codec = TableCodec::default();
    let sink = Sink::default();
    let mut s = party(&codec).with_takes(Box::new(sink.clone()));
    s.assign(&named("c1"), Part::Player("Ola".into()));
    s.start_recording();
    let answered = |e: &[Effect]| told(&codec, e).iter().filter(|(to, m)| *to == Route::Peer(1) && *m == GameMessage::TakeIn { file_id: 4 }).count();
    let mut frames = take_frames(&codec, 1, "1", 4, &vec![1; 300 * 1024]);
    let last = frames.pop().unwrap();
    for f in frames {
        assert_eq!(answered(&s.frame(f)), 0);
    }
    assert_eq!(answered(&s.frame(last)), 1);
    assert_eq!(sink.0.lock().unwrap().len(), 1);
    // One the host has no use for is answered too, or the player's next takes would wait behind it.
    let mut answers = 0;
    for f in take_frames(&codec, 1, "3", 4, &[1]) {
        answers += answered(&s.frame(f));
    }
    assert_eq!((answers, sink.0.lock().unwrap().len()), (1, 1));
}

/// DUB-123: players keep a game's takes under its number, so two parties don't count from the same one. The highest
/// number is followed by 0, not by a crash.
#[test]
fn games_are_counted_from_the_number_given() {
    let codec = TableCodec::default();
    let mut s = party(&codec).counting_from(u32::MAX);
    assert_eq!(game_told(&codec, &s.start_recording()), Some((Route::AllPlayers, 0)));
}

#[test]
fn players_hear_which_game_it_is_when_they_join_when_it_starts_and_when_the_host_is_back() {
    let codec = TableCodec::default();
    let mut s = party(&codec);
    let (to, none) = game_told(&codec, &s.start_recording()).unwrap();
    assert_eq!(to, Route::AllPlayers);
    let e = s.frame(RelayFrame::PeerJoined { peer: 2, name: "Sam".into(), device: Device::Desktop, rejoined: false });
    assert_eq!(game_told(&codec, &e), Some((Route::Peer(2), none)));
    let e = back_after(&mut s, vec![info(1, "Ola")], |_| {});
    assert_eq!(game_told(&codec, &e), Some((Route::AllPlayers, none)), "still the same game");
    let (_, cancelled) = game_told(&codec, &s.cancel_game()).unwrap();
    assert_ne!(cancelled, none, "a cancelled game's takes don't count any more");
    let (_, next) = game_told(&codec, &s.start_recording()).unwrap();
    assert_ne!(next, cancelled);
}

/// A take half in when its game ended doesn't land in the next one.
#[test]
fn a_new_game_drops_the_last_ones_unfinished_takes() {
    let codec = TableCodec::default();
    let sink = Sink::default();
    let mut s = party(&codec).with_takes(Box::new(sink.clone()));
    s.assign(&named("c1"), Part::Player("Ola".into()));
    s.start_recording();
    let mut frames = take_frames(&codec, 1, "1", 4, &vec![1; 300 * 1024]);
    let last = frames.pop().unwrap();
    for f in frames {
        s.frame(f);
    }
    s.cancel_game();
    s.start_recording();
    s.frame(last);
    assert!(sink.0.lock().unwrap().is_empty());
}

/// DUB-121 with DUB-122: a line edited while the host's connection was down.
#[test]
fn a_line_edited_while_the_host_was_away_goes_with_its_new_clip_only() {
    let codec = TableCodec::default();
    let mut s = party(&codec);
    s.assign(&named("c1"), Part::Player("Ola".into()));
    let old = s.wanted().remove(0);
    s.send_clip(&old, 0, vec![], vec![1]);
    let mut edited = lines();
    edited[0].start_ms = 1500;
    edited.remove(1);
    let new = edited[0].clone();
    let e = back_after(&mut s, vec![info(1, "Ola")], |s| {
        s.set_lines(edited);
        assert!(told(&codec, &s.set_cast(chars())).is_empty(), "nobody hears it yet");
    });
    let said = told(&codec, &e);
    assert!(said.contains(&(Route::Peer(1), GameMessage::YourLines { lines: vec![named("1")] })), "the removed line's clip goes: {said:?}");
    let w = s.wanted();
    assert_eq!(w.iter().map(|w| w.line.clone()).collect::<Vec<_>>(), vec![new]);
    // The clip of the old times, made just before the edit, comes too late.
    assert!(s.send_clip(&old, 0, vec![], vec![1]).is_empty());
    let e = s.send_clip(&w[0], 0, vec![], vec![1]);
    assert_eq!(chunks_to(&e, 1), 1);
    assert!(s.wanted().is_empty());
}

/// Who played each character in the game, and with how many takes.
fn played(s: &HostSession<TableCodec>) -> Vec<(Option<String>, u32)> {
    s.view().played.into_iter().map(|(_, r)| (r.played_by, r.kept)).collect()
}

/// A game Ola recorded line 2 in, and the host line 3.
fn recorded(codec: &TableCodec) -> HostSession<TableCodec> {
    let mut s = party(codec).with_takes(Box::new(Sink::default()));
    s.assign(&named("c1"), Part::Player("Ola".into()));
    s.assign(&named("c2"), Part::Host);
    assert_eq!(played(&s), []);
    s.start_recording();
    for f in take_frames(codec, 1, "2", 4, b"wav") {
        s.frame(f);
    }
    s.kept(named("3"), true);
    s
}

fn ola_and_jakub() -> Vec<(Option<String>, u32)> {
    vec![(Some("Ola".into()), 1), (Some("Jakub".into()), 1), (None, 0)]
}

/// DUB-127: "A player who left disappears from the cast in Result and Library", though their voice is in the video.
#[test]
fn a_player_who_left_stays_in_the_cast_of_the_game() {
    let codec = TableCodec::default();
    let mut s = recorded(&codec);
    s.frame(RelayFrame::PeerLeft { peer: 1 });
    assert_eq!(s.view().cast[0].part, Part::Original, "in the lobby the character is free again");
    assert_eq!(played(&s), ola_and_jakub());
    s.stop_recording();
    assert_eq!(played(&s), ola_and_jakub());
    // One who left without a kept take isn't in the video.
    let mut s = party(&codec);
    s.assign(&named("c1"), Part::Player("Ola".into()));
    s.start_recording();
    s.frame(RelayFrame::PeerLeft { peer: 1 });
    s.stop_recording();
    assert_eq!(played(&s)[0], (None, 0));
}

/// DUB-127: "The cast on a finished Result changes when characters are handed out for the next game."
#[test]
fn the_cast_of_a_game_that_ended_doesnt_follow_the_lobby() {
    let codec = TableCodec::default();
    let mut s = recorded(&codec);
    s.stop_recording();
    s.assign(&named("c1"), Part::Host);
    s.assign(&named("c2"), Part::Original);
    s.set_cast(vec![]);
    s.frame(RelayFrame::Renamed { peer: 1, name: "Olga".into() });
    assert_eq!(played(&s), ola_and_jakub());
    s.frame(deliver(&codec, 1, &GameMessage::PlayerStatus { in_lobby: true }));
    s.set_cast(chars());
    s.start_recording();
    assert_eq!(played(&s).iter().map(|p| p.1).collect::<Vec<_>>(), [0, 0, 0], "the next game's own");
}

#[test]
fn a_character_two_people_recorded_names_both_and_a_new_name_during_the_game_counts() {
    let codec = TableCodec::default();
    let mut s = recorded(&codec);
    s.frame(RelayFrame::Renamed { peer: 1, name: "Olga".into() });
    s.frame(RelayFrame::PeerLeft { peer: 1 });
    s.assign(&named("c1"), Part::Host);
    s.kept(named("1"), true);
    s.stop_recording();
    let who = played(&s)[0].0.clone().unwrap();
    let mut names: Vec<_> = who.split(", ").collect();
    names.sort();
    assert_eq!((names, played(&s)[0].1), (vec!["Jakub", "Olga"], 2));
}

#[test]
fn players_are_told_who_played_when_the_recording_ends_and_when_they_join_later() {
    let codec = TableCodec::default();
    let mut s = recorded(&codec);
    let cast = |e: &[Effect]| {
        told(&codec, e).into_iter().filter_map(|(to, m)| if let GameMessage::Played { roles } = m { Some((to, roles.into_iter().map(|r| r.played_by).collect::<Vec<_>>())) } else { None }).collect::<Vec<_>>()
    };
    let names = vec![Some("Ola".to_string()), Some("Jakub".to_string()), None];
    assert_eq!(cast(&s.stop_recording()), [(Route::AllPlayers, names.clone())]);
    let e = s.frame(RelayFrame::PeerJoined { peer: 2, name: "Sam".into(), device: Device::Desktop, rejoined: false });
    assert_eq!(cast(&e), [(Route::Peer(2), names)]);
    let e = s.start_recording();
    assert_eq!(cast(&e), []);
}

/// What the session told the server about its lobby waiting for a game.
fn idle_in(fx: &[Effect]) -> Vec<bool> {
    fx.iter().filter_map(|e| if let Effect::Send(ClientFrame::Idle { on }) = e { Some(*on) } else { None }).collect()
}

/// DUB-196, Jakub, 27 Dec: "lobby open for 15 mins - close it, even after playing a game when sitting in lobby". The
/// server counts, so it hears when the lobby waits for a game.
#[test]
fn the_server_hears_when_the_lobby_waits_for_a_game() {
    let mut s = session("wss://dub.example.net/relay");
    s.host();
    s.connected();
    assert_eq!(idle_in(&s.frame(RelayFrame::LobbyCreated { code: CODE.into(), host_token: TOKEN.into() })), [true]);
    // The runner says how many frames wait after each one it sent.
    assert_eq!(idle_in(&s.waiting(0)), [], "it knows already");
    // A game, its Result, and back in the lobby.
    s.start_recording();
    s.set_in_lobby(false);
    assert_eq!(idle_in(&s.waiting(0)), [false]);
    s.stop_recording();
    assert_eq!(idle_in(&s.waiting(0)), [], "still on Result");
    // The players' video is still being made, however long that takes.
    assert_eq!(idle_in(&s.set_exporting(true)), []);
    s.set_in_lobby(true);
    assert_eq!(idle_in(&s.waiting(0)), []);
    assert_eq!(idle_in(&s.set_exporting(false)), [true]);
    // Back after a lost connection, the server hears it again.
    s.connection_lost();
    s.retry_due();
    s.connected();
    assert_eq!(idle_in(&s.frame(RelayFrame::HostResumed { code: CODE.into(), players: vec![] })), [true]);
}

#[test]
fn a_lobby_does_not_wait_while_its_video_goes_to_the_players() {
    let mut s = open_session();
    s.frame(RelayFrame::PeerJoined { peer: 1, name: "Ola".into(), device: Device::Browser, rejoined: false });
    s.share_result(vec![1u8; 10], "Pilot.zip".into(), String::new(), String::new());
    assert_eq!(idle_in(&s.waiting(0)), [false]);
    // Nothing more is on its way.
    s.frame(RelayFrame::PeerAway { peer: 1 });
    assert_eq!(idle_in(&s.waiting(0)), [true]);
}

#[test]
fn a_lobby_the_server_closes_for_waiting_says_so() {
    let mut s = open_session();
    s.frame(RelayFrame::Closing { seconds: Some(300) });
    assert_eq!((s.view().status, s.view().closes_in), (Status::Open, Some(300)));
    s.frame(RelayFrame::Closing { seconds: None });
    assert_eq!(s.view().closes_in, None);
    s.frame(RelayFrame::Closing { seconds: Some(0) });
    assert_eq!(s.frame(RelayFrame::LobbyClosed), vec![Effect::Disconnect]);
    assert_eq!((s.view().status, s.view().closes_in), (Status::Closed, Some(0)));
    s.host();
    assert_eq!(s.view().closes_in, None);

    // Closed for another reason.
    let mut s = open_session();
    s.frame(RelayFrame::Closing { seconds: Some(60) });
    s.frame(RelayFrame::LobbyClosed);
    assert_eq!(s.view().closes_in, None);
}

#[test]
fn a_server_without_room_says_so_and_can_be_retried() {
    for (code, status) in [(ErrorCode::TooMany, Status::TooMany), (ErrorCode::ServerFull, Status::ServerFull)] {
        let mut s = session("ws://localhost:7777");
        s.host();
        s.connected();
        assert_eq!(s.frame(RelayFrame::Error(code)), vec![Effect::Disconnect]);
        assert_eq!(s.view().status, status);
        assert_eq!(s.host(), vec![Effect::Connect("ws://localhost:7777".into())]);
    }
    // A party that comes back tries again by itself.
    let mut s = open_session();
    s.connection_lost();
    s.retry_due();
    s.connected();
    assert!(matches!(s.frame(RelayFrame::Error(ErrorCode::TooMany))[..], [Effect::Disconnect, Effect::RetryAfter(_)]));
    assert_eq!(s.view().status, Status::Reconnecting);
}

/// DUB-213: of what picking a project gives to do, only the last part was carried out. With it went the end of a pause,
/// and the players heard nothing from the host any more.
#[test]
fn players_hear_of_every_project_picked_however_often() {
    let codec = TableCodec::default();
    let mut s = open_with(&codec);
    s.frame(RelayFrame::PeerJoined { peer: 1, name: "Ola".into(), device: Device::Browser, rejoined: false });
    let cast = || vec![Character { id: named("v"), name: "Vela".into(), colour: "#A98BFF".into(), lines: 0 }];
    let mut heard = Vec::new();
    for n in 0..60 {
        let mut fx = s.pick_project(true, format!("Project {n}"), vec![], vec![], cast());
        while let Some(i) = fx.iter().position(|e| matches!(e, Effect::RetryAfter(_))) {
            fx.remove(i);
            fx.extend(s.retry_due());
        }
        heard.extend(fx.iter().filter_map(|e| match e {
            Effect::Send(f) => match sent_message(&codec, f) {
                Some((_, GameMessage::LobbyState { project, .. })) => Some(project),
                _ => None,
            },
            _ => None,
        }));
        assert_eq!(heard.last(), Some(&format!("Project {n}")));
    }
}

// DUB-219: what isn't here yet.

fn ola_says(codec: &TableCodec, s: &mut HostSession<TableCodec>, m: GameMessage) {
    s.frame(deliver(codec, 1, &m));
}

#[test]
fn the_host_knows_which_players_have_takes_on_their_way() {
    let codec = TableCodec::default();
    let mut s = party(&codec);
    s.start_recording();
    let now = |s: &HostSession<TableCodec>| (s.view().sending, s.view().taking);
    assert_eq!(now(&s), (vec![], vec![]));
    ola_says(&codec, &mut s, GameMessage::PlayerTakes { waiting: 2, taking: true });
    assert_eq!(now(&s), (vec![(1, 2)], vec![1]));
    // Away, the takes still wait on their side, but nobody knows of a take being made.
    s.frame(RelayFrame::PeerAway { peer: 1 });
    assert_eq!(now(&s), (vec![(1, 2)], vec![]));
    s.frame(RelayFrame::PeerJoined { peer: 1, name: "Ola".into(), device: Device::Browser, rejoined: true });
    assert_eq!(now(&s), (vec![], vec![]), "who is back says it again");
    ola_says(&codec, &mut s, GameMessage::PlayerTakes { waiting: 1, taking: false });
    s.frame(RelayFrame::PeerLeft { peer: 1 });
    assert_eq!(now(&s), (vec![], vec![]));
}

#[test]
fn a_game_starts_only_when_everyone_has_the_dubbed_video() {
    let codec = TableCodec::default();
    let mut s = party(&codec);
    let big = vec![0; letsdubit_protocol::chunk::CHUNK_SIZE * 10];
    s.share_result(big.clone(), "Space Pirates.zip".into(), String::new(), "WEBVTT\n".into());
    assert_eq!(s.view().getting, vec![(1, 0)]);
    assert!(s.start_recording().is_empty() && !s.view().recording);
    for _ in 0..5 {
        s.frame(deliver(&codec, 1, &GameMessage::Got));
    }
    let [(1, half)] = s.view().getting[..] else { panic!("{:?}", s.view().getting) };
    assert!((30..70).contains(&half), "{half}");
    // Away, they still lack it, and get the rest once they're back.
    s.frame(RelayFrame::PeerAway { peer: 1 });
    assert_eq!(s.view().getting, vec![(1, half)]);
    assert!(s.start_recording().is_empty() && !s.view().recording);
    let e = s.frame(RelayFrame::PeerJoined { peer: 1, name: "Ola".into(), device: Device::Browser, rejoined: true });
    assert_eq!(s.view().getting, vec![(1, half)]);
    let Some(file_id) = told(&codec, &e).into_iter().find_map(|(_, m)| if let GameMessage::Result { file_id, .. } = m { Some(file_id) } else { None }) else { panic!("{e:?}") };
    ola_says(&codec, &mut s, GameMessage::ResultFrom { file_id, from: 9 });
    assert_eq!(s.view().getting, vec![(1, 90)]);
    arrives(&codec, &mut s);
    assert_eq!(s.view().getting, vec![]);
    s.start_recording();
    assert!(s.view().recording);
}

#[test]
fn someone_who_wont_come_back_for_the_dubbed_video_can_be_removed() {
    let codec = TableCodec::default();
    let mut s = party(&codec);
    s.share_result(vec![1], "Space Pirates.zip".into(), String::new(), "WEBVTT\n".into());
    s.frame(RelayFrame::PeerAway { peer: 1 });
    assert!(!s.view().getting.is_empty());
    s.frame(RelayFrame::PeerLeft { peer: 1 });
    s.start_recording();
    assert!(s.view().recording);
}

#[test]
fn a_clip_its_player_couldnt_keep_has_failed_until_its_sent_again() {
    let codec = TableCodec::default();
    for again in ["host", "player"] {
        let mut s = party(&codec);
        s.assign(&named("c1"), Part::Player("Ola".into()));
        let round = clip_of(&s, "2").round;
        for line in ["1", "2"] {
            send(&mut s, line, 0, vec![1]);
            arrives(&codec, &mut s);
        }
        assert!(s.wanted().is_empty(), "both are there");
        ola_says(&codec, &mut s, GameMessage::ClipLost { line: named("2"), disk_full: true });
        let clips = |s: &HostSession<TableCodec>| { let c = s.view().cast[0].clips; (c.sent, c.failed, c.disk_full) };
        assert_eq!(clips(&s), (1, 1, true));
        assert!(s.wanted().is_empty(), "not by itself");
        match again {
            "host" => { s.assign(&named("c1"), Part::Player("Ola".into())); }
            _ => ola_says(&codec, &mut s, GameMessage::WantClips),
        }
        assert_eq!(clips(&s), (1, 0, false));
        // A new round, so the app makes it once more.
        let w = s.wanted();
        assert_eq!(w.iter().map(|w| w.line.id).collect::<Vec<_>>(), vec![named("2")], "{again}");
        assert!(w[0].round > round, "{again}");
    }
}

#[test]
fn players_hear_which_project_it_is_whatever_their_copy_is_called() {
    let codec = TableCodec::default();
    let mut s = party(&codec);
    s.set_origin("first-export".into());
    let fx = s.set_project("Kitchen stories".into());
    assert!(matches!(lobby_state(&codec, &fx), GameMessage::LobbyState { origin, .. } if origin == "first-export"));
}
