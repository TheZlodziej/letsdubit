//! AC1, AC2 over a real WebSocket: start the relay on a free port and talk to it.

use letsdubit_relay::adapters::{random::OsRandom, ws::WsListener};
use letsdubit_relay::rooms::{Hub, HOST_AWAY_LIMIT};
use letsdubit_relay::serve;
use futures_util::{SinkExt, StreamExt};
use std::time::Duration;
use tokio_tungstenite::{connect_async, tungstenite::Message};

async fn start_relay() -> String {
    let listener = WsListener::bind("127.0.0.1:0").await.expect("bind");
    let addr = listener.local_addr();
    tokio::spawn(serve(listener, Hub::new(OsRandom, HOST_AWAY_LIMIT)));
    format!("ws://{addr}")
}

async fn next_text(ws: &mut (impl StreamExt<Item = Result<Message, tokio_tungstenite::tungstenite::Error>> + Unpin)) -> String {
    loop {
        let msg = tokio::time::timeout(Duration::from_secs(5), ws.next())
            .await
            .expect("reply within 5 s")
            .expect("connection open")
            .expect("valid frame");
        // Binary frames are protocol answers (an error for the garbage below).
        if let Message::Text(t) = msg {
            return t.to_string();
        }
    }
}

#[tokio::test]
async fn ping_gets_pong() {
    let (mut ws, _) = connect_async(start_relay().await).await.expect("connect");
    ws.send(Message::text("ping")).await.unwrap();
    assert_eq!(next_text(&mut ws).await, "pong");
}

#[tokio::test]
async fn unknown_message_keeps_connection_open() {
    let (mut ws, _) = connect_async(start_relay().await).await.expect("connect");
    ws.send(Message::text("what is this")).await.unwrap();
    ws.send(Message::binary(vec![0u8, 1, 2])).await.unwrap();
    ws.send(Message::text("ping")).await.unwrap();
    assert_eq!(next_text(&mut ws).await, "pong");
}

#[tokio::test]
async fn serves_several_clients_at_once() {
    let url = start_relay().await;
    let (mut a, _) = connect_async(&url).await.expect("connect a");
    let (mut b, _) = connect_async(&url).await.expect("connect b");
    b.send(Message::text("ping")).await.unwrap();
    a.send(Message::text("ping")).await.unwrap();
    assert_eq!(next_text(&mut a).await, "pong");
    assert_eq!(next_text(&mut b).await, "pong");
}

/// DUB-20 AC1: the default address listens on IPv6 and IPv4 at once.
#[tokio::test]
async fn any_address_listens_on_ipv6_and_ipv4() {
    let listener = WsListener::bind("[::]:0").await.expect("bind");
    let port = listener.local_addr().port();
    tokio::spawn(serve(listener, Hub::new(OsRandom, HOST_AWAY_LIMIT)));
    for url in [format!("ws://[::1]:{port}"), format!("ws://127.0.0.1:{port}")] {
        let (mut ws, _) = connect_async(&url).await.unwrap_or_else(|e| panic!("connect {url}: {e}"));
        ws.send(Message::text("ping")).await.unwrap();
        assert_eq!(next_text(&mut ws).await, "pong", "{url}");
    }
}

/// Found checking DUB-50 in the app: on Windows a port another program listens on was taken as "no IPv6" and opened on
/// IPv4 anyway, so a local party opened on somebody else's port without a word.
#[tokio::test]
async fn a_port_in_use_is_refused_whichever_address_has_it() {
    for taken in ["[::]:0", "0.0.0.0:0", "127.0.0.1:0"] {
        let other = std::net::TcpListener::bind(taken).expect("bind");
        let port = other.local_addr().unwrap().port();
        let e = WsListener::bind(("::", port)).await.err().unwrap_or_else(|| panic!("{taken} is taken, but the server opened"));
        assert_eq!(e.kind(), std::io::ErrorKind::AddrInUse, "{taken}");
    }
    let ours = WsListener::bind("[::]:0").await.expect("bind");
    let e = WsListener::bind(("::", ours.local_addr().port())).await.err().expect("another Let's dub it! has it");
    assert_eq!(e.kind(), std::io::ErrorKind::AddrInUse);
}
