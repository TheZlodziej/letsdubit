//! Contract: the relay runtime over any Connection answers "ping", answers
//! protocol frames, and survives garbage. Runs on the in-memory fake here;
//! tests/integration runs the same over real WebSockets.

use letsdubit_protocol::{ClientFrame, ErrorCode, RelayFrame};
use letsdubit_relay::adapters::fake::{FakeConnection, FakeListener, SentLog};
use letsdubit_relay::adapters::random::OsRandom;
use letsdubit_relay::ports::{Incoming, Outgoing};
use letsdubit_relay::rooms::{Hub, HOST_AWAY_LIMIT};
use letsdubit_relay::serve;
use std::time::Duration;

async fn run(input: Vec<Incoming>, expect: usize) -> Vec<Outgoing> {
    let (conn, sent): (FakeConnection, SentLog) = FakeConnection::open(input);
    tokio::spawn(serve(FakeListener::new(vec![conn]), Hub::new(OsRandom, HOST_AWAY_LIMIT)));
    for _ in 0..200 {
        if sent.lock().unwrap().len() >= expect {
            break;
        }
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
    sent.lock().unwrap().clone()
}

fn relay_frame(o: &Outgoing) -> RelayFrame {
    match o {
        Outgoing::Binary(b) => RelayFrame::decode(b).unwrap(),
        other => panic!("expected a binary frame, got {other:?}"),
    }
}

#[tokio::test]
async fn answers_ping_with_pong() {
    assert_eq!(run(vec![Incoming::Text("ping".into())], 1).await, vec![Outgoing::Text("pong".into())]);
}

#[tokio::test]
async fn answers_garbage_with_an_error_and_keeps_serving() {
    let sent = run(vec![Incoming::Text("hello?".into()), Incoming::Binary(vec![letsdubit_protocol::VERSION, 200, 3]), Incoming::Text("ping".into())], 2).await;
    assert_eq!(sent.len(), 2, "{sent:?}");
    assert!(sent.contains(&Outgoing::Text("pong".into())));
    assert!(sent.iter().any(|o| matches!(o, Outgoing::Binary(_)) && relay_frame(o) == RelayFrame::Error(ErrorCode::Malformed)));
}

#[tokio::test]
async fn creates_a_lobby() {
    let sent = run(vec![Incoming::Binary(ClientFrame::CreateLobby { install_id: "i".into(), host_name: "Host".into() }.encode())], 1).await;
    assert!(matches!(relay_frame(&sent[0]), RelayFrame::LobbyCreated { .. }));
}
