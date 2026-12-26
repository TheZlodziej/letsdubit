//! The client's WebSocket adapter against the real relay.

use letsdubit_core::ports::{FrameReceiver, FrameSender, RelayConnector};
use letsdubit_protocol::{ClientFrame, RelayFrame};
use letsdubit_relay::adapters::web::{self_signed, Site};
use letsdubit_relay::adapters::{random::OsRandom, ws::WsListener};
use letsdubit_relay::rooms::{Hub, HOST_AWAY_LIMIT};
use letsdubit_relay_ws::WsConnector;
use std::io::ErrorKind;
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

/// A Local party's server as the app starts it, with a certificate for another address: the host's can change.
async fn local() -> String {
    let (cert_pem, key_pem) = self_signed(vec!["192.168.1.20".into()]).unwrap();
    let listener = WsListener::bind_site("127.0.0.1:0", Site { dir: std::env::temp_dir(), cert_pem, key_pem }).await.unwrap();
    let at = listener.local_addr().to_string();
    tokio::spawn(letsdubit_relay::serve(listener, Hub::one_lobby(OsRandom, HOST_AWAY_LIMIT)));
    at
}

// DUB-164 (Jakub, 26 Dec: "I think you can force encrypted one because its safer").
#[tokio::test]
async fn a_local_party_is_joined_encrypted_with_the_hosts_own_certificate() {
    let at = local().await;
    let (mut tx, mut rx) = WsConnector.connect(&format!("local://{at}")).await.expect("connect");
    tx.send(ClientFrame::CreateLobby { install_id: "dp-test".into(), host_name: "Host".into() }).await.unwrap();
    let reply = tokio::time::timeout(Duration::from_secs(5), rx.recv()).await.unwrap();
    assert!(matches!(reply, Some(RelayFrame::LobbyCreated { .. })), "{reply:?}");
    tx.close().await;
}

#[tokio::test]
async fn any_other_server_must_have_a_certificate_that_checks_out() {
    assert!(WsConnector.connect(&format!("wss://{}", local().await)).await.is_err());
}

#[tokio::test]
async fn a_local_server_that_cant_encrypt_says_so_and_gets_no_plain_connection() {
    let listener = WsListener::bind("127.0.0.1:0").await.unwrap();
    let at = listener.local_addr();
    tokio::spawn(letsdubit_relay::serve(listener, Hub::new(OsRandom, HOST_AWAY_LIMIT)));
    let kind = |r: std::io::Result<_>| r.err().map(|e| e.kind());
    assert_eq!(kind(WsConnector.connect(&format!("local://{at}")).await.map(|_| ())), Some(ErrorKind::Unsupported));
    // Nothing there at all is another thing.
    assert_ne!(kind(WsConnector.connect("local://127.0.0.1:9").await.map(|_| ())), Some(ErrorKind::Unsupported));
}
