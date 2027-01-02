//! DUB-196: what one address may take from a server on the internet, over real WebSockets behind a proxy.

use futures_util::{SinkExt, StreamExt};
use letsdubit_protocol::{ClientFrame, Device, ErrorCode, RelayFrame, Route};
use letsdubit_relay::adapters::{random::OsRandom, ws::WsListener};
use letsdubit_relay::limits::{Limits, Rate};
use letsdubit_relay::rooms::{Hub, HOST_AWAY_LIMIT};
use letsdubit_relay::serve_limited;
use std::time::{Duration, Instant};
use tokio::net::TcpStream;
use tokio_tungstenite::tungstenite::client::IntoClientRequest;
use tokio_tungstenite::{connect_async, tungstenite::Message, MaybeTlsStream, WebSocketStream};

type Ws = WebSocketStream<MaybeTlsStream<TcpStream>>;

const ANN: &str = "203.0.113.7";
const BOB: &str = "203.0.113.8";

async fn start(limits: Limits) -> String {
    let listener = WsListener::bind("127.0.0.1:0").await.expect("bind").with_ip_header("CF-Connecting-IP");
    let url = format!("ws://{}", listener.local_addr());
    tokio::spawn(serve_limited(listener, Hub::new(OsRandom, HOST_AWAY_LIMIT), limits));
    url
}

/// Connects as our proxy does for someone at `from`.
async fn connect(url: &str, from: Option<&str>) -> Ws {
    let mut asked = url.into_client_request().unwrap();
    if let Some(ip) = from {
        asked.headers_mut().insert("CF-Connecting-IP", ip.parse().unwrap());
    }
    connect_async(asked).await.expect("connect").0
}

async fn send(ws: &mut Ws, f: ClientFrame) {
    ws.send(Message::binary(f.encode())).await.expect("send");
}

async fn recv(ws: &mut Ws) -> Option<RelayFrame> {
    loop {
        match tokio::time::timeout(Duration::from_secs(5), ws.next()).await.expect("within 5 s") {
            Some(Ok(Message::Binary(b))) => return Some(RelayFrame::decode(&b).expect("relay frame")),
            Some(Ok(Message::Close(_))) | None | Some(Err(_)) => return None,
            Some(Ok(_)) => {}
        }
    }
}

async fn host(ws: &mut Ws) -> RelayFrame {
    send(ws, ClientFrame::CreateLobby { install_id: "i".into(), host_name: "Jakub".into() }).await;
    recv(ws).await.expect("an answer")
}

#[tokio::test]
async fn one_address_has_only_so_many_connections_and_reads_why() {
    let url = start(Limits { connections_per_address: 2, ..Limits::ONLINE }).await;
    let (mut a, mut b) = (connect(&url, Some(ANN)).await, connect(&url, Some(ANN)).await);
    assert!(matches!(host(&mut a).await, RelayFrame::LobbyCreated { .. }));
    assert!(matches!(host(&mut b).await, RelayFrame::LobbyCreated { .. }));
    let mut third = connect(&url, Some(ANN)).await;
    assert_eq!(host(&mut third).await, RelayFrame::Error(ErrorCode::TooMany));
    assert_eq!(recv(&mut third).await, None, "closed");
    assert!(matches!(host(&mut connect(&url, Some(BOB)).await).await, RelayFrame::LobbyCreated { .. }));
}

/// Jakub, 27 Dec: "is the relay safe and stops one ip from making thousands of games?"
#[tokio::test]
async fn one_address_has_only_so_many_lobbies() {
    let url = start(Limits::ONLINE).await;
    for _ in 0..Limits::ONLINE.lobbies_per_address {
        assert!(matches!(host(&mut connect(&url, Some(ANN)).await).await, RelayFrame::LobbyCreated { .. }));
    }
    assert_eq!(host(&mut connect(&url, Some(ANN)).await).await, RelayFrame::Error(ErrorCode::TooMany));
    assert!(matches!(host(&mut connect(&url, Some(BOB)).await).await, RelayFrame::LobbyCreated { .. }));
}

/// A proxy that doesn't say whose connection it is mustn't make everyone share one address's room.
#[tokio::test]
async fn players_nobody_knows_the_address_of_do_not_share_a_limit() {
    let url = start(Limits { connections_per_address: 1, lobbies_per_address: 1, ..Limits::ONLINE }).await;
    let (mut a, mut b) = (connect(&url, None).await, connect(&url, None).await);
    assert!(matches!(host(&mut a).await, RelayFrame::LobbyCreated { .. }));
    assert!(matches!(host(&mut b).await, RelayFrame::LobbyCreated { .. }));
}

#[tokio::test]
async fn an_address_that_sends_a_lot_is_read_slower_and_loses_nothing() {
    let url = start(Limits { bytes: Rate { burst: 100_000.0, per_second: 200_000.0 }, ..Limits::ONLINE }).await;
    let mut a = connect(&url, Some(ANN)).await;
    let RelayFrame::LobbyCreated { code, .. } = host(&mut a).await else { panic!("no lobby") };
    let mut b = connect(&url, Some(BOB)).await;
    send(&mut b, ClientFrame::Join { code, name: "Ola".into(), device: Device::Browser, key: String::new(), last: String::new() }).await;
    assert!(matches!(recv(&mut b).await, Some(RelayFrame::Joined { .. })));

    let began = Instant::now();
    for n in 0..5u8 {
        send(&mut a, ClientFrame::Send { to: Route::AllPlayers, payload: vec![n; 50_000] }).await;
    }
    for n in 0..5u8 {
        let Some(RelayFrame::Deliver { payload, .. }) = recv(&mut b).await else { panic!("piece {n} is lost") };
        assert_eq!((payload.len(), payload[0]), (50_000, n));
    }
    // 200 KB are read before the last one, and 100 KB of them at once.
    assert!(began.elapsed() >= Duration::from_millis(400), "{:?}", began.elapsed());
}
