//! Contract: any relay Connection gets "pong" for "ping" and survives unknown input.
//! Runs against the in-memory fake here; tests/integration/relay_ws.rs runs the same
//! checks against the real WebSocket adapter.

use dubparty_relay::adapters::fake::FakeConnection;
use dubparty_relay::ports::{Incoming, Outgoing};
use dubparty_relay::rooms::serve_connection;

#[tokio::test]
async fn answers_ping_with_pong() {
    let mut conn = FakeConnection::new(vec![Incoming::Text("ping".into())]);
    serve_connection(&mut conn).await;
    assert_eq!(conn.sent(), &[Outgoing::Text("pong".into())]);
}

#[tokio::test]
async fn ignores_unknown_messages_and_keeps_serving() {
    let mut conn = FakeConnection::new(vec![
        Incoming::Text("hello?".into()),
        Incoming::Binary(vec![1, 2, 3]),
        Incoming::Text("ping".into()),
    ]);
    serve_connection(&mut conn).await;
    assert_eq!(conn.sent(), &[Outgoing::Text("pong".into())]);
}
