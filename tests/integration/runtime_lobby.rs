//! DUB-5 AC1, AC2, AC4, AC5: a host and players, each a core session on the
//! runtime, through the real relay over WebSockets.

use letsdubit_codec_json::JsonCodec;
use letsdubit_core::host::{HostSession, LobbyView, Status};
use letsdubit_core::player::{EndReason, JoinError, PlayerSession, PlayerStatus, PlayerView};
use letsdubit_protocol::Device;
use letsdubit_relay::adapters::{random::OsRandom, ws::WsListener};
use letsdubit_relay::rooms::{Hub, HOST_AWAY_LIMIT};
use letsdubit_relay_ws::WsConnector;
use letsdubit_runtime::{channel, run, Handle};
use std::time::Duration;
use tokio::sync::watch;

async fn relay() -> String {
    let listener = WsListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("ws://{}", listener.local_addr());
    tokio::spawn(letsdubit_relay::serve(listener, Hub::new(OsRandom, HOST_AWAY_LIMIT)));
    url
}

fn host(url: &str) -> (Handle<HostSession<JsonCodec>>, watch::Receiver<LobbyView>) {
    let s = HostSession::new("dp-test".into(), url.into(), "Jakub".into(), JsonCodec);
    let (view_tx, view_rx) = watch::channel(s.view());
    let (h, cmds) = channel();
    tokio::spawn(run(WsConnector, s, cmds, move |s: &HostSession<JsonCodec>| {
        let _ = view_tx.send(s.view());
    }));
    h.act(|s| s.host());
    (h, view_rx)
}

fn player(url: &str, code: &str, name: &str) -> (Handle<PlayerSession<JsonCodec>>, watch::Receiver<PlayerView>) {
    let s = PlayerSession::new(url.into(), code.into(), name.into(), Device::Browser, JsonCodec);
    let (view_tx, view_rx) = watch::channel(s.view());
    let (h, cmds) = channel();
    tokio::spawn(run(WsConnector, s, cmds, move |s: &PlayerSession<JsonCodec>| {
        let _ = view_tx.send(s.view());
    }));
    h.act(|s| s.join());
    (h, view_rx)
}

async fn until<T: Clone + std::fmt::Debug>(rx: &mut watch::Receiver<T>, ok: impl Fn(&T) -> bool) -> T {
    let got = tokio::time::timeout(Duration::from_secs(5), rx.wait_for(|v| ok(v))).await.map(|v| v.unwrap().clone());
    got.unwrap_or_else(|_| panic!("timed out; last view: {:?}", *rx.borrow()))
}

#[tokio::test]
async fn players_join_see_each_other_and_the_host_sees_their_mic() {
    let url = relay().await;
    let (_h, mut hv) = host(&url);
    let code = until(&mut hv, |v| v.status == Status::Open).await.code.unwrap();

    let (ola, mut ov) = player(&url, &code, "Ola");
    until(&mut ov, |v| v.status == PlayerStatus::Joined).await;
    let (_marek, mut mv) = player(&url, &code.to_lowercase().replace('-', ""), "Marek");
    let seen = until(&mut mv, |v| v.people.len() == 2).await;
    assert_eq!(seen.host_name.as_deref(), Some("Jakub"));
    assert_eq!(seen.people.iter().map(|p| p.name.as_str()).collect::<Vec<_>>(), ["Ola", "Marek"]);

    ola.act(|s| s.set_mic_ready(true));
    until(&mut hv, |v| v.players.iter().any(|p| p.name == "Ola" && p.mic_ready)).await;
    until(&mut mv, |v| v.people.iter().any(|p| p.name == "Ola" && p.mic_ready)).await;
}

#[tokio::test]
async fn a_taken_name_or_a_wrong_code_is_refused() {
    let url = relay().await;
    let (_h, mut hv) = host(&url);
    let code = until(&mut hv, |v| v.status == Status::Open).await.code.unwrap();
    let (_ola, mut ov) = player(&url, &code, "Ola");
    until(&mut ov, |v| v.status == PlayerStatus::Joined).await;

    let (_copy, mut cv) = player(&url, &code, "OLA");
    until(&mut cv, |v| v.status == PlayerStatus::Refused(JoinError::NameTaken)).await;
    let (_lost, mut lv) = player(&url, "ZZZ-999", "Sam");
    until(&mut lv, |v| v.status == PlayerStatus::Refused(JoinError::NoSuchLobby)).await;
}

#[tokio::test]
async fn players_learn_the_party_ended_when_the_host_leaves() {
    let url = relay().await;
    let (h, mut hv) = host(&url);
    let code = until(&mut hv, |v| v.status == Status::Open).await.code.unwrap();
    let (_ola, mut ov) = player(&url, &code, "Ola");
    until(&mut ov, |v| v.status == PlayerStatus::Joined).await;
    h.leave(Duration::from_secs(2)).await;
    until(&mut ov, |v| v.status == PlayerStatus::Ended(EndReason::LobbyClosed)).await;
}

#[tokio::test]
async fn a_player_who_leaves_frees_the_name() {
    let url = relay().await;
    let (_h, mut hv) = host(&url);
    let code = until(&mut hv, |v| v.status == Status::Open).await.code.unwrap();
    let (ola, mut ov) = player(&url, &code, "Ola");
    until(&mut ov, |v| v.status == PlayerStatus::Joined).await;
    until(&mut hv, |v| v.players.len() == 1).await;
    ola.leave(Duration::from_secs(2)).await;
    until(&mut hv, |v| v.players.is_empty()).await;
    let (_again, mut av) = player(&url, &code, "Ola");
    until(&mut av, |v| v.status == PlayerStatus::Joined).await;
}
