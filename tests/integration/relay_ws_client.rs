//! The client's WebSocket adapter against the real relay.

use letsdubit_core::ports::{FrameReceiver, FrameSender, RelayConnector};
use letsdubit_protocol::{ClientFrame, RelayFrame};
use letsdubit_relay::adapters::{random::OsRandom, ws::WsListener};
use letsdubit_relay::rooms::{Hub, HOST_AWAY_LIMIT};
use letsdubit_relay_ws::WsConnector;
use std::time::Duration;

#[tokio::test]
async fn creates_a_lobby_through_the_adapter() {
    let listener = WsListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("ws://{}", listener.local_addr());
    tokio::spawn(letsdubit_relay::serve(listener, Hub::new(OsRandom, HOST_AWAY_LIMIT)));

    let (mut tx, mut rx) = WsConnector.connect(&url).await.expect("connect");
    tx.send(ClientFrame::CreateLobby { install_id: "dp-test".into(), host_name: "Host".into() }).await.unwrap();
    let reply = tokio::time::timeout(Duration::from_secs(5), rx.recv()).await.unwrap();
    assert!(matches!(reply, Some(RelayFrame::LobbyCreated { .. })), "{reply:?}");
    tx.close().await;
}

#[tokio::test]
async fn an_unreachable_relay_is_an_error() {
    // Port 9 (discard) on localhost is closed on test machines.
    assert!(WsConnector.connect("ws://127.0.0.1:9").await.is_err());
}

#[tokio::test]
async fn wss_starts_a_tls_handshake_instead_of_panicking() {
    // A server that accepts and hangs up: the TLS handshake fails, cleanly.
    let tcp = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = tcp.local_addr().unwrap();
    tokio::spawn(async move {
        while let Ok((s, _)) = tcp.accept().await {
            drop(s);
        }
    });
    assert!(WsConnector.connect(&format!("wss://{addr}")).await.is_err());
}
