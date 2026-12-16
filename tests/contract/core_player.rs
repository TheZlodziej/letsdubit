//! DUB-5 AC1-AC5: the player's side of a lobby, without any network.

#[path = "support/table_codec.rs"]
mod table_codec;

use letsdubit_core::game::{Role, GameMessage, Person};
use letsdubit_core::player::{EndReason, JoinError, PlayerSession, PlayerStatus};
use letsdubit_core::session::{Effect, Session};
use letsdubit_protocol::{ClientFrame, Device, ErrorCode, RelayFrame, Route};
use std::time::Duration;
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
        vec![Effect::Send(ClientFrame::Join { code: "KXR428".into(), name: "Ola".into(), device: Device::Browser })]
    );
    s.frame(RelayFrame::Joined { peer: 3, rejoined: false });
    let v = s.view();
    assert_eq!((v.status, v.me, v.code.as_str(), v.name.as_str()), (PlayerStatus::Joined, Some(3), "KXR-428", "Ola"));
}

#[test]
fn refusals_say_why_and_hang_up() {
    for (code, why) in [
        (ErrorCode::NameTaken, JoinError::NameTaken),
        (ErrorCode::NameInvalid, JoinError::NameInvalid),
        (ErrorCode::NoSuchLobby, JoinError::NoSuchLobby),
        (ErrorCode::LobbyFull, JoinError::LobbyFull),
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
fn name_taken_while_rejoining_means_the_relay_has_not_noticed_yet_so_retry() {
    let mut s = joined(&TableCodec::default());
    s.connection_lost();
    s.retry_due();
    s.connected();
    let fx = s.frame(RelayFrame::Error(ErrorCode::NameTaken));
    assert_eq!(fx, vec![Effect::Disconnect, Effect::RetryAfter(Duration::from_secs(2))]);
    assert_eq!(s.view().status, PlayerStatus::Reconnecting);
}

#[test]
fn the_host_coming_and_going_is_shown() {
    let mut s = joined(&TableCodec::default());
    s.frame(RelayFrame::HostAway);
    assert!(s.view().host_away);
    s.frame(RelayFrame::HostBack);
    assert!(!s.view().host_away);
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

#[test]
fn people_come_from_the_host() {
    let codec = TableCodec::default();
    let mut s = joined(&codec);
    let people = vec![Person { peer: 3, name: "Ola".into(), device: Device::Browser, connected: true, mic_ready: true }];
    s.frame(deliver(&codec, 0, &GameMessage::LobbyState { host_name: "Jakub".into(), players: people.clone(), roles: vec![] }));
    assert_eq!(s.view().host_name.as_deref(), Some("Jakub"));
    assert_eq!(s.view().people, people);
}

#[test]
fn mic_status_goes_to_the_host_now_and_after_every_rejoin() {
    let codec = TableCodec::default();
    let mut s = session(&codec);
    assert_eq!(s.set_mic_ready(true), vec![], "not joined yet: remembered only");
    assert!(s.mic_ready());
    s.join();
    s.connected();
    let fx = s.frame(RelayFrame::Joined { peer: 3, rejoined: false });
    let [Effect::Send(f)] = &fx[..] else { panic!("{fx:?}") };
    assert_eq!(sent_message(&codec, f), Some((Route::Host, GameMessage::PlayerStatus { mic_ready: true })));
    let fx = s.frame(RelayFrame::HostBack);
    assert_eq!(fx.len(), 1, "the host may have missed it while away");
}

#[test]
fn leaving_tells_the_relay() {
    let mut s = joined(&TableCodec::default());
    assert_eq!(s.leave(), vec![Effect::Send(ClientFrame::Leave), Effect::Disconnect]);
    assert_eq!(s.view().status, PlayerStatus::Idle);
}

/// DUB-5: the desktop host showed a player as Connected, not Mic ready, because
/// starting a new join forgot the mic status.
#[test]
fn starting_a_new_join_keeps_the_mic_status() {
    let codec = TableCodec::default();
    let mut s = PlayerSession::new(String::new(), String::new(), String::new(), Device::Desktop, codec.clone());
    s.set_mic_ready(true);
    assert_eq!(s.start(RELAY.into(), "KXR-428".into(), "Marek".into()), vec![Effect::Connect(RELAY.into())]);
    s.connected();
    let fx = s.frame(RelayFrame::Joined { peer: 4, rejoined: false });
    let [Effect::Send(f)] = &fx[..] else { panic!("{fx:?}") };
    assert_eq!(sent_message(&codec, f), Some((Route::Host, GameMessage::PlayerStatus { mic_ready: true })));
    assert_eq!(s.start(RELAY.into(), "KXR-428".into(), "Other".into()), vec![], "already in a party");
}

/// DUB-9: the player hears who plays what.
#[test]
fn the_cast_comes_from_the_host() {
    let codec = TableCodec::default();
    let mut s = joined(&codec);
    let roles = vec![Role { name: "Vela".into(), colour: "#A98BFF".into(), lines: 31, played_by: Some("Ola".into()) }];
    s.frame(deliver(&codec, 0, &GameMessage::LobbyState { host_name: "Jakub".into(), players: vec![], roles: roles.clone() }));
    assert_eq!(s.view().roles, roles);
}
