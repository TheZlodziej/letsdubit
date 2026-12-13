//! DUB-4 AC3, AC4, AC6: the host's lobby session, without any network.

use dubparty_core::host::{Effect, HostSession, Status};
use dubparty_protocol::{ClientFrame, Device, ErrorCode, PlayerInfo, RelayFrame};
use std::time::Duration;

const CODE: &str = "KXR428";
const TOKEN: &str = "0123456789abcdef0123456789abcdef";

fn open_session() -> HostSession {
    let mut s = HostSession::new("install-1".into(), "wss://dub.example.net/relay".into());
    s.host();
    s.connected();
    s.frame(RelayFrame::LobbyCreated { code: CODE.into(), host_token: TOKEN.into() });
    s
}

#[test]
fn hosting_connects_then_asks_for_a_lobby() {
    let mut s = HostSession::new("install-1".into(), "ws://localhost:7777".into());
    assert_eq!(s.view().status, Status::Idle);
    assert_eq!(s.host(), vec![Effect::Connect("ws://localhost:7777".into())]);
    assert_eq!(s.view().status, Status::Connecting);
    assert_eq!(s.connected(), vec![Effect::Send(ClientFrame::CreateLobby { install_id: "install-1".into() })]);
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
    let mut s = HostSession::new("install-1".into(), "ws://nowhere:1".into());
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
    assert_eq!(
        s.view().players,
        vec![PlayerInfo { peer: 2, name: "Sam".into(), device: Device::Desktop, connected: true }]
    );
}

#[test]
fn resuming_replaces_the_player_list() {
    let mut s = open_session();
    s.frame(RelayFrame::PeerJoined { peer: 1, name: "Ola".into(), device: Device::Browser, rejoined: false });
    s.connection_lost();
    s.retry_due();
    s.connected();
    let players = vec![PlayerInfo { peer: 3, name: "Marek".into(), device: Device::Desktop, connected: true }];
    s.frame(RelayFrame::HostResumed { code: CODE.into(), players: players.clone() });
    assert_eq!(s.view().players, players);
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
