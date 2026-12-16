//! DUB-4 AC3, AC4, AC6: the host's lobby session, without any network.

#[path = "support/table_codec.rs"]
mod table_codec;

use letsdubit_core::game::{Character, GameMessage, Part, Person, Role};
use letsdubit_core::host::{HostSession, Status};
use letsdubit_core::session::{Effect, Session};
use letsdubit_protocol::{ClientFrame, Device, ErrorCode, PlayerInfo, RelayFrame, Route};
use std::time::Duration;
use table_codec::{deliver, sent_message, TableCodec};

fn session(relay: &str) -> HostSession<TableCodec> {
    HostSession::new("install-1".into(), relay.into(), "Jakub".into(), TableCodec::default())
}

fn person(peer: u32, name: &str, device: Device, connected: bool, mic_ready: bool) -> Person {
    Person { peer, name: name.into(), device, connected, mic_ready }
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
    assert_eq!(s.view().players, vec![person(2, "Sam", Device::Desktop, true, false)]);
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
    assert_eq!(s.view().players, vec![person(3, "Marek", Device::Desktop, true, false)]);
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
    let [Effect::Send(f)] = &fx[..] else { panic!("{fx:?}") };
    assert_eq!(
        sent_message(&codec, f),
        Some((
            Route::AllPlayers,
            GameMessage::LobbyState { host_name: "Jakub".into(), roles: vec![], players: vec![person(1, "Ola", Device::Browser, true, false)] }
        ))
    );
    assert_eq!(s.frame(RelayFrame::PeerAway { peer: 1 }).len(), 1);
    assert_eq!(s.frame(RelayFrame::PeerLeft { peer: 1 }).len(), 1);
}

#[test]
fn a_player_reporting_mic_ready_shows_and_is_shared() {
    let codec = TableCodec::default();
    let mut s = HostSession::new("install-1".into(), "ws://x".into(), "Jakub".into(), codec.clone());
    s.host();
    s.connected();
    s.frame(RelayFrame::LobbyCreated { code: CODE.into(), host_token: TOKEN.into() });
    s.frame(RelayFrame::PeerJoined { peer: 1, name: "Ola".into(), device: Device::Browser, rejoined: false });
    let fx = s.frame(deliver(&codec, 1, &GameMessage::PlayerStatus { mic_ready: true }));
    assert!(s.view().players[0].mic_ready);
    let [Effect::Send(f)] = &fx[..] else { panic!("{fx:?}") };
    let Some((_, GameMessage::LobbyState { players, .. })) = sent_message(&codec, f) else { panic!() };
    assert!(players[0].mic_ready);
    // Garbage from a player changes nothing.
    assert_eq!(s.frame(RelayFrame::Deliver { from: 1, payload: vec![9, 9] }), vec![]);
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
        Character { id: "c1".into(), name: "Vela".into(), colour: "#A98BFF".into(), lines: 31 },
        Character { id: "c2".into(), name: "Bolt".into(), colour: "#F57BBE".into(), lines: 24 },
        Character { id: "c3".into(), name: "Narrator".into(), colour: "#FFA36B".into(), lines: 12 },
    ]
}

fn last_roles(codec: &TableCodec, effects: &[Effect]) -> Vec<Role> {
    let Some(Effect::Send(f)) = effects.last() else { panic!("nothing sent: {effects:?}") };
    let Some((Route::AllPlayers, GameMessage::LobbyState { roles, .. })) = sent_message(codec, f) else { panic!() };
    roles
}

fn role(name: &str, lines: u32, colour: &str, by: Option<&str>) -> Role {
    Role { name: name.into(), colour: colour.into(), lines, played_by: by.map(Into::into) }
}

#[test]
fn a_new_cast_starts_with_nobody_and_parts_are_shared() {
    let codec = TableCodec::default();
    let mut s = HostSession::new("install-1".into(), "ws://r".into(), "Jakub".into(), codec.clone());
    s.host();
    s.connected();
    s.frame(RelayFrame::LobbyCreated { code: CODE.into(), host_token: TOKEN.into() });
    s.frame(RelayFrame::PeerJoined { peer: 1, name: "Ola".into(), device: Device::Browser, rejoined: false });
    let e = s.set_cast(chars());
    assert_eq!(last_roles(&codec, &e).iter().map(|r| r.played_by.clone()).collect::<Vec<_>>(), vec![None, None, None]);
    assert!(s.view().cast.iter().all(|c| c.part == Part::Nobody));
    s.assign("c1", Part::Player("Ola".into()));
    s.assign("c2", Part::Host);
    let e = s.assign("c3", Part::Original);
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
    assert_eq!(s.assign("c1", Part::Host), vec![]);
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
    s.assign("c1", Part::Player("Ola".into()));
    s.assign("c2", Part::Player("Sam".into()));
    s.frame(RelayFrame::PeerAway { peer: 2 });
    assert_eq!(s.view().cast[1].part, Part::Player("Sam".into()));
    let e = s.frame(RelayFrame::PeerLeft { peer: 1 });
    assert_eq!(s.view().cast[0].part, Part::Nobody);
    assert_eq!(last_roles(&codec, &e)[0].played_by, None);
    let e = s.frame(RelayFrame::PeerJoined { peer: 2, name: "Sam".into(), device: Device::Desktop, rejoined: true });
    assert_eq!(last_roles(&codec, &e)[1].played_by.as_deref(), Some("Sam"));
}

#[test]
fn a_part_for_an_unknown_character_is_ignored() {
    let mut s = open_session();
    s.set_cast(chars());
    assert_eq!(s.assign("nope", Part::Host), vec![]);
}
