//! DUB-4 AC3-AC5 over a real WebSocket: lobbies, host tokens, resume, leave.

use letsdubit_protocol::{normalize_code, ClientFrame, Device, ErrorCode, RelayFrame, Route, VERSION};
use letsdubit_relay::adapters::{random::OsRandom, ws::WsListener};
use letsdubit_relay::rooms::{Hub, HOST_AWAY_LIMIT};
use letsdubit_relay::serve;
use futures_util::{SinkExt, StreamExt};
use std::time::Duration;
use tokio::net::TcpStream;
use tokio_tungstenite::{connect_async, tungstenite::Message, MaybeTlsStream, WebSocketStream};

type Ws = WebSocketStream<MaybeTlsStream<TcpStream>>;

async fn start_relay() -> String {
    let listener = WsListener::bind("127.0.0.1:0").await.expect("bind");
    let addr = listener.local_addr();
    tokio::spawn(serve(listener, Hub::new(OsRandom, HOST_AWAY_LIMIT)));
    format!("ws://{addr}")
}

async fn connect(url: &str) -> Ws {
    connect_async(url).await.expect("connect").0
}

async fn send(ws: &mut Ws, f: ClientFrame) {
    ws.send(Message::binary(f.encode())).await.expect("send");
}

async fn recv(ws: &mut Ws) -> RelayFrame {
    loop {
        let msg = tokio::time::timeout(Duration::from_secs(5), ws.next())
            .await
            .expect("reply within 5 s")
            .expect("connection open")
            .expect("valid frame");
        if let Message::Binary(b) = msg {
            return RelayFrame::decode(&b).expect("relay frame");
        }
    }
}

async fn create(ws: &mut Ws) -> (String, String) {
    send(ws, ClientFrame::CreateLobby { install_id: "test-install".into(), host_name: "Host".into() }).await;
    match recv(ws).await {
        RelayFrame::LobbyCreated { code, host_token } => (code, host_token),
        other => panic!("expected LobbyCreated, got {other:?}"),
    }
}

#[tokio::test]
async fn host_gets_a_code_and_a_token() {
    let url = start_relay().await;
    let mut host = connect(&url).await;
    let (code, token) = create(&mut host).await;
    assert_eq!(normalize_code(&code), Some(code.clone()), "code {code} has the KXR428 shape");
    assert!(token.len() >= 32, "token is long enough to guess-proof");
}

#[tokio::test]
async fn two_hosts_get_different_codes() {
    let url = start_relay().await;
    let (a, _) = create(&mut connect(&url).await).await;
    let (b, _) = create(&mut connect(&url).await).await;
    assert_ne!(a, b);
}

#[tokio::test]
async fn host_takes_the_lobby_back_after_a_drop() {
    let url = start_relay().await;
    let mut host = connect(&url).await;
    let (code, token) = create(&mut host).await;
    let mut player = connect(&url).await;
    send(&mut player, ClientFrame::Join { code: code.clone(), name: "Ola".into(), device: Device::Browser, key: String::new(), last: String::new() }).await;
    assert!(matches!(recv(&mut player).await, RelayFrame::Joined { .. }));

    drop(host);
    assert_eq!(recv(&mut player).await, RelayFrame::HostAway);

    let mut host = connect(&url).await;
    send(&mut host, ClientFrame::ResumeHost { code: code.clone(), host_token: token }).await;
    match recv(&mut host).await {
        RelayFrame::HostResumed { code: c, players } => {
            assert_eq!(c, code);
            assert_eq!(players.len(), 1);
            assert_eq!(players[0].name, "Ola");
        }
        other => panic!("expected HostResumed, got {other:?}"),
    }
    assert_eq!(recv(&mut player).await, RelayFrame::HostBack);
}

#[tokio::test]
async fn a_wrong_token_is_refused() {
    let url = start_relay().await;
    let mut host = connect(&url).await;
    let (code, _) = create(&mut host).await;
    let mut thief = connect(&url).await;
    send(&mut thief, ClientFrame::ResumeHost { code, host_token: "0".repeat(32) }).await;
    assert_eq!(recv(&mut thief).await, RelayFrame::Error(ErrorCode::BadToken));
}

#[tokio::test]
async fn leaving_closes_the_lobby_and_frees_the_code() {
    let url = start_relay().await;
    let mut host = connect(&url).await;
    let (code, _) = create(&mut host).await;
    let mut player = connect(&url).await;
    send(&mut player, ClientFrame::Join { code: code.clone(), name: "Ola".into(), device: Device::Desktop, key: String::new(), last: String::new() }).await;
    recv(&mut player).await;

    send(&mut host, ClientFrame::Leave).await;
    assert_eq!(recv(&mut player).await, RelayFrame::LobbyClosed);

    let mut late = connect(&url).await;
    send(&mut late, ClientFrame::Join { code, name: "Sam".into(), device: Device::Desktop, key: String::new(), last: String::new() }).await;
    assert_eq!(recv(&mut late).await, RelayFrame::Error(ErrorCode::NoSuchLobby));
}

#[tokio::test]
async fn messages_reach_the_right_peer() {
    let url = start_relay().await;
    let mut host = connect(&url).await;
    let (code, _) = create(&mut host).await;
    let mut ola = connect(&url).await;
    send(&mut ola, ClientFrame::Join { code, name: "Ola".into(), device: Device::Browser, key: String::new(), last: String::new() }).await;
    let RelayFrame::Joined { peer, .. } = recv(&mut ola).await else { panic!("joined") };
    assert!(matches!(recv(&mut host).await, RelayFrame::PeerJoined { .. }));

    send(&mut host, ClientFrame::Send { to: Route::Peer(peer), payload: b"hi".to_vec() }).await;
    assert_eq!(recv(&mut ola).await, RelayFrame::Deliver { from: 0, payload: b"hi".to_vec() });
    send(&mut ola, ClientFrame::Send { to: Route::Host, payload: b"yo".to_vec() }).await;
    assert_eq!(recv(&mut host).await, RelayFrame::Deliver { from: peer, payload: b"yo".to_vec() });
}

#[tokio::test]
async fn another_protocol_version_is_told_to_update() {
    let url = start_relay().await;
    let mut ws = connect(&url).await;
    ws.send(Message::binary(vec![VERSION + 1, 6])).await.unwrap();
    assert_eq!(recv(&mut ws).await, RelayFrame::Error(ErrorCode::VersionMismatch));
}

/// DUB-157: a player who sent faster than the host's network takes it filled the host's outbox, and the server dropped
/// the host.
#[tokio::test]
async fn a_player_who_sends_a_lot_at_once_doesnt_cost_the_host_the_connection() {
    let url = start_relay().await;
    let mut host = connect(&url).await;
    let (code, _) = create(&mut host).await;
    let mut ola = connect(&url).await;
    send(&mut ola, ClientFrame::Join { code, name: "Ola".into(), device: Device::Browser, key: String::new(), last: String::new() }).await;
    assert!(matches!(recv(&mut ola).await, RelayFrame::Joined { .. }));
    assert!(matches!(recv(&mut host).await, RelayFrame::PeerJoined { .. }));
    const FRAMES: u32 = 300;
    let sending = tokio::spawn(async move {
        for n in 0..FRAMES {
            let mut payload = vec![0u8; 256 << 10];
            payload[..4].copy_from_slice(&n.to_le_bytes());
            send(&mut ola, ClientFrame::Send { to: Route::Host, payload }).await;
        }
        ola
    });
    // The host reads nothing for a moment.
    tokio::time::sleep(Duration::from_secs(1)).await;
    for n in 0..FRAMES {
        let RelayFrame::Deliver { payload, .. } = recv(&mut host).await else { panic!("not a piece") };
        assert_eq!(payload[..4], n.to_le_bytes(), "all of it, in order");
    }
    sending.await.unwrap();
}
